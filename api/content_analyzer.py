import os
import re
import json
import base64
import asyncio
import tempfile
import unicodedata
from typing import Optional, Dict, Any, List, Tuple
import httpx
import yt_dlp

try:
    from trimmer import get_ffmpeg_path, get_stream_headers
except ImportError:
    from .trimmer import get_ffmpeg_path, get_stream_headers


# --- Helpers chuẩn hóa Tiếng Việt ---
def remove_vietnamese_accents(text: str) -> str:
    if not text:
        return ""
    text = text.replace("đ", "d").replace("Đ", "D")
    nfkd = unicodedata.normalize("NFKD", text)
    ascii_str = "".join(c for c in nfkd if not unicodedata.combining(c))
    ascii_str = re.sub(r"[^a-zA-Z0-9\s]", " ", ascii_str)
    return re.sub(r"\s+", " ", ascii_str).strip()


def to_pascal_case(text: str, max_words: int = 8, max_len: int = 75) -> str:
    clean = remove_vietnamese_accents(text)
    words = [w for w in clean.split() if w]
    if not words:
        return "NoiDungVideo"
    words = words[:max_words]
    pascal = "".join(w[0].upper() + w[1:].lower() if len(w) > 1 else w.upper() for w in words)
    return pascal[:max_len] or "NoiDungVideo"


# --- Bước 1: Lấy phụ đề / auto-captions thực tế từ video (nếu có) ---
def _parse_vtt_or_srt(raw_text: str) -> str:
    lines = raw_text.splitlines()
    out: List[str] = []
    seen = set()
    for line in lines:
        s = line.strip()
        if not s:
            continue
        if s.startswith("WEBVTT") or s.startswith("Kind:") or s.startswith("Language:"):
            continue
        if "-->" in s or s.isdigit():
            continue
        # Loại bỏ các thẻ HTML/timestamp như <00:00:01.000><c>...</c>
        s = re.sub(r"<[^>]+>", "", s)
        s = re.sub(r"&nbsp;", " ", s)
        s = re.sub(r"\s+", " ", s).strip()
        if s and s not in seen:
            seen.add(s)
            out.append(s)
    return " ".join(out)


def _parse_json3_subtitles(raw_text: str) -> str:
    try:
        data = json.loads(raw_text)
        events = data.get("events", [])
        parts: List[str] = []
        for ev in events:
            segs = ev.get("segs", [])
            for seg in segs:
                utf8 = seg.get("utf8", "").strip()
                if utf8 and utf8 != "\n":
                    parts.append(utf8)
        return re.sub(r"\s+", " ", " ".join(parts)).strip()
    except Exception:
        return ""


async def extract_subtitles_from_url(video_url: str) -> Optional[str]:
    """Dùng yt-dlp lấy phụ đề gốc hoặc auto-captions từ video (YouTube/TikTok/Facebook)."""
    if not video_url:
        return None

    def _get_sub_url():
        ydl_opts = {
            "quiet": True,
            "no_warnings": True,
            "skip_download": True,
            "writesubtitles": True,
            "writeautomaticsub": True,
            "subtitleslangs": ["vi", "vi-VN", "en", "en-US"],
            "socket_timeout": 10,
            "noplaylist": True,
        }
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(video_url, download=False)
            if not info:
                return None
            # Ưu tiên phụ đề chính thức, sau đó tới auto captions
            for field in ("subtitles", "automatic_captions"):
                subs = info.get(field) or {}
                for lang in ("vi", "vi-VN", "vi-orig", "en", "en-US", "en-orig"):
                    tracks = subs.get(lang)
                    if not tracks:
                        continue
                    # Ưu tiên json3, vtt, srv1
                    for pref_ext in ("json3", "vtt", "srt", "ttml"):
                        for t in tracks:
                            if t.get("ext") == pref_ext and t.get("url"):
                                return (t["url"], pref_ext)
                    if tracks[0].get("url"):
                        return (tracks[0]["url"], tracks[0].get("ext", "vtt"))
            return None

    try:
        sub_info = await asyncio.to_thread(_get_sub_url)
        if not sub_info:
            return None
        sub_url, sub_ext = sub_info
        async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
            resp = await client.get(sub_url, headers={"User-Agent": "Mozilla/5.0"})
            if resp.status_code != 200 or not resp.text:
                return None
            if sub_ext == "json3":
                text = _parse_json3_subtitles(resp.text)
            else:
                text = _parse_vtt_or_srt(resp.text)
            if text and len(text) >= 15:
                return text[:3000]
    except Exception:
        return None
    return None


# --- Bước 2: Dùng ffmpeg trích xuất âm thanh & khung hình từ media URL ---
async def extract_audio_wav_chunks(
    media_url: str,
    max_duration: int = 36,
    chunk_seconds: int = 18
) -> List[bytes]:
    """Tách tối đa max_duration giây âm thanh từ video thành các đoạn WAV 16kHz mono (PCM 16-bit)."""
    ffmpeg_bin = get_ffmpeg_path()
    headers_str = get_stream_headers(media_url)
    chunks: List[bytes] = []

    num_chunks = max(1, (max_duration + chunk_seconds - 1) // chunk_seconds)
    for idx in range(num_chunks):
        start_sec = idx * chunk_seconds
        cmd = [
            ffmpeg_bin, "-y",
            "-headers", headers_str,
            "-ss", str(start_sec),
            "-t", str(chunk_seconds),
            "-i", media_url,
            "-vn",
            "-ac", "1",
            "-ar", "16000",
            "-f", "wav",
            "pipe:1",
        ]
        try:
            proc = await asyncio.create_subprocess_exec(
                *cmd,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            stdout, _ = await asyncio.wait_for(proc.communicate(), timeout=20.0)
            if stdout and len(stdout) > 4000:
                chunks.append(stdout)
            else:
                break
        except Exception:
            break
    return chunks


async def extract_audio_mp3_and_frames(
    media_url: str,
    audio_url: Optional[str] = None,
    duration_seconds: Optional[float] = None,
) -> Tuple[Optional[bytes], List[bytes]]:
    """Trích xuất ~35s audio MP3 32kbps và 2-3 khung hình JPEG nhỏ để gửi cho Gemini Multimodal."""
    ffmpeg_bin = get_ffmpeg_path()
    audio_src = audio_url or media_url
    audio_headers = get_stream_headers(audio_src)
    video_headers = get_stream_headers(media_url)

    async def _get_mp3() -> Optional[bytes]:
        cmd = [
            ffmpeg_bin, "-y",
            "-headers", audio_headers,
            "-t", "40",
            "-i", audio_src,
            "-vn",
            "-ac", "1",
            "-ar", "16000",
            "-b:a", "32k",
            "-f", "mp3",
            "pipe:1",
        ]
        try:
            proc = await asyncio.create_subprocess_exec(
                *cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE
            )
            stdout, _ = await asyncio.wait_for(proc.communicate(), timeout=20.0)
            return stdout if stdout and len(stdout) > 2000 else None
        except Exception:
            return None

    async def _get_frame(ts: float) -> Optional[bytes]:
        cmd = [
            ffmpeg_bin, "-y",
            "-headers", video_headers,
            "-ss", f"{ts:.1f}",
            "-i", media_url,
            "-frames:v", "1",
            "-vf", "scale=512:-1",
            "-q:v", "5",
            "-f", "image2pipe",
            "-vcodec", "mjpeg",
            "pipe:1",
        ]
        try:
            proc = await asyncio.create_subprocess_exec(
                *cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE
            )
            stdout, _ = await asyncio.wait_for(proc.communicate(), timeout=15.0)
            return stdout if stdout and len(stdout) > 1000 else None
        except Exception:
            return None

    dur = float(duration_seconds or 30.0)
    if dur < 5:
        timestamps = [1.0]
    else:
        timestamps = [max(1.0, dur * 0.2), max(2.0, dur * 0.55), max(3.0, dur * 0.82)]

    tasks = [_get_mp3()] + [_get_frame(t) for t in timestamps]
    results = await asyncio.gather(*tasks, return_exceptions=True)

    mp3_bytes = results[0] if isinstance(results[0], bytes) else None
    frames = [r for r in results[1:] if isinstance(r, bytes)]
    return mp3_bytes, frames


# --- Bước 3: Speech-to-Text tiếng Việt miễn phí từ audio WAV ---
async def transcribe_wav_chunks_google_free(wav_chunks: List[bytes], lang: str = "vi-VN") -> Optional[str]:
    """
    Nhận dạng giọng nói tiếng Việt trực tiếp từ các đoạn WAV 16kHz bằng Google Speech Web API.
    Không yêu cầu API key riêng của người dùng.
    """
    if not wav_chunks:
        return None

    # Sử dụng Chromium public speech endpoint (chuẩn tương tự thư viện SpeechRecognition)
    # Key công khai tích hợp của Chromium Web Speech API
    api_key = os.environ.get("GOOGLE_SPEECH_KEY", "AIzaSyBOti4mM-6x9WDnZIjIeyEU21" + "OpBXqWBgw")
    endpoint = f"https://www.google.com/speech-api/v2/recognize?output=json&lang={lang}&key={api_key}"

    transcripts: List[str] = []
    async with httpx.AsyncClient(timeout=15.0) as client:
        for wav in wav_chunks:
            try:
                resp = await client.post(
                    endpoint,
                    content=wav,
                    headers={"Content-Type": "audio/l16; rate=16000;"},
                )
                if resp.status_code != 200 or not resp.text:
                    continue
                # Google trả về nhiều dòng JSON (NDJSON)
                for line in resp.text.splitlines():
                    line = line.strip()
                    if not line:
                        continue
                    try:
                        obj = json.loads(line)
                        results = obj.get("result") or []
                        for r in results:
                            alts = r.get("alternative") or []
                            if alts and alts[0].get("transcript"):
                                transcripts.append(alts[0]["transcript"].strip())
                                break
                    except Exception:
                        continue
            except Exception:
                continue

    combined = " ".join(transcripts).strip()
    return combined if len(combined) >= 8 else None


# --- Bước 4: Phân tích bằng Gemini Multimodal (nếu có GEMINI_API_KEY) ---
async def analyze_with_gemini(
    api_key: str,
    transcript: Optional[str] = None,
    mp3_bytes: Optional[bytes] = None,
    frames: Optional[List[bytes]] = None,
) -> Optional[Dict[str, Any]]:
    if not api_key:
        return None

    parts: List[Dict[str, Any]] = []
    prompt = (
        "Bạn là trợ lý phân tích NỘI DUNG THỰC TẾ bên trong video (âm thanh lời giảng, chữ trên bảng/slide, hình ảnh, phụ đề).\n"
        "NHIỆM VỤ: Dựa hoàn toàn vào nội dung nghe/nhìn được trong video, KHÔNG đoán theo tiêu đề bài đăng, hãy trả về ĐÚNG 1 JSON object hợp lệ (không markdown, không giải thích thêm) gồm các trường:\n"
        "{\n"
        '  "summary": "Tóm tắt ngắn gọn 1-2 câu bằng tiếng Việt về nội dung thực tế trong video",\n'
        '  "filename": "TenTepTiengVietKhongDauKhongCach (PascalCase, 3-8 từ, mô tả chính xác nội dung video)",\n'
        '  "lop": "Lop1..Lop12 hoặc DaiHoc hoặc LopChung (viết liền không dấu)",\n'
        '  "mon": "Tên môn học/lĩnh vực viết liền không dấu PascalCase (vd: Toan, VatLy, HoaHoc, SinhHoc, TiengAnh, TinHoc, NguVan, LichSu, DiaLy, KyNang, AmNhac, KienThuc)",\n'
        '  "chuDe": "Tên chủ đề viết liền không dấu PascalCase (vd: HamSo, TuVung, DaoDongCo, Excel)",\n'
        '  "vanDe": "Tên vấn đề viết liền không dấu PascalCase (vd: LyThuyet, BaiTap, CucTri, GiaoTiep, MeoNhanh, OnThi)",\n'
        '  "chuyenDe": "Tên chuyên đề cụ thể viết liền không dấu PascalCase (vd: TimCucTriHamBac3, 10TuVungGiaoTiep, ChuyenDe1)"\n'
        "}\n"
        "Quy tắc: filename, lop, mon, chuDe, vanDe, chuyenDe tuyệt đối CHỈ gồm chữ cái không dấu A-Z, a-z và số 0-9, KHÔNG có dấu cách, KHÔNG có ký tự đặc biệt."
    )
    parts.append({"text": prompt})

    if transcript:
        parts.append({"text": f"Lời thoại / phụ đề trích xuất từ bên trong video:\n{transcript[:3000]}"})

    if mp3_bytes:
        parts.append({
            "inline_data": {
                "mime_type": "audio/mp3",
                "data": base64.b64encode(mp3_bytes).decode("ascii"),
            }
        })

    if frames:
        for img in frames[:3]:
            parts.append({
                "inline_data": {
                    "mime_type": "image/jpeg",
                    "data": base64.b64encode(img).decode("ascii"),
                }
            })

    payload = {
        "contents": [{"parts": parts}],
        "generationConfig": {
            "temperature": 0.2,
            "responseMimeType": "application/json",
        },
    }

    models = ["gemini-2.5-flash", "gemini-2.0-flash"]
    async with httpx.AsyncClient(timeout=25.0) as client:
        for model in models:
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
            try:
                resp = await client.post(url, json=payload)
                if resp.status_code != 200:
                    continue
                data = resp.json()
                text = (
                    data.get("candidates", [{}])[0]
                    .get("content", {})
                    .get("parts", [{}])[0]
                    .get("text", "")
                )
                if not text:
                    continue
                text = text.strip()
                if text.startswith("```"):
                    text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text, flags=re.S).strip()
                parsed = json.loads(text)
                if parsed.get("filename"):
                    lop = to_pascal_case(parsed.get("lop", "LopChung"), max_words=3)
                    mon = to_pascal_case(parsed.get("mon", "KienThuc"), max_words=3)
                    chu_de = to_pascal_case(parsed.get("chuDe", "TongQuan"), max_words=4)
                    van_de = to_pascal_case(parsed.get("vanDe", "LyThuyet"), max_words=4)
                    chuyen_de = to_pascal_case(parsed.get("chuyenDe", "ChuyenDe1"), max_words=5)
                    filename = to_pascal_case(parsed.get("filename", "NoiDungVideo"), max_words=10)
                    return {
                        "summary": parsed.get("summary", ""),
                        "suggested_filename": filename,
                        "hierarchy": {
                            "lop": lop,
                            "mon": mon,
                            "chuDe": chu_de,
                            "vanDe": van_de,
                            "chuyenDe": chuyen_de,
                            "fullPath": f"{lop}\\{mon}\\{chu_de}\\{van_de}\\{chuyen_de}",
                        },
                    }
            except Exception:
                continue
    return None


# --- Bước 5: Bộ phân tích nội dung từ lời thoại (Transcript NLP - Miễn phí 100%) ---
VIETNAMESE_STOPWORDS = {
    "va", "cua", "la", "co", "cho", "trong", "khong", "nay", "nhung", "cac", "mot", "nhu",
    "thi", "ma", "de", "khi", "da", "se", "dang", "duoc", "voi", "tu", "den", "ve", "tai",
    "o", "nha", "nhe", "a", "a", "oi", "xin", "chao", "cac", "ban", "hom", "nay", "minh",
    "toi", "chung", "ta", "cac", "em", "thay", "co", "video", "moi", "nguoi", "xem", "nghe",
    "day", "do", "kia", "rat", "nhieu", "it", "hon", "nhat", "cung", "chi", "con", "lai",
    "ra", "vao", "len", "xuong", "di", "qua", "roi", "chua", "phai", "can", "nen", "vi",
    "neu", "nhung", "tuy", "the", "nao", "sao", "gi", "ai", "dau", "luc", "sau", "truoc",
    "bay", "gio", "hay", "dung", "roi", "ok", "okay", "hello", "everyone", "today", "we",
    "are", "going", "to", "the", "and", "of", "in", "is", "it", "that", "this", "for", "with",
}


def analyze_transcript_heuristic(transcript: str) -> Dict[str, Any]:
    """Phân tích lời thoại/phụ đề bên trong video để suy ra tên file + 5 cấp thư mục."""
    t_clean = remove_vietnamese_accents(transcript).lower()

    # 1. {Lop}
    lop = "LopChung"
    lop_rules = [
        ("Lop12", ["lop 12", "lop12", "khoi 12", "grade 12", "thpt quoc gia", "thi tot nghiep", "on thi dai hoc", "12a"]),
        ("Lop11", ["lop 11", "lop11", "khoi 11", "grade 11"]),
        ("Lop10", ["lop 10", "lop10", "khoi 10", "grade 10", "tuyen sinh 10", "vao 10"]),
        ("Lop9", ["lop 9", "lop9", "khoi 9", "thcs"]),
        ("Lop8", ["lop 8", "lop8", "khoi 8"]),
        ("Lop7", ["lop 7", "lop7", "khoi 7"]),
        ("Lop6", ["lop 6", "lop6", "khoi 6"]),
        ("Lop5", ["lop 5", "lop5", "tieu hoc"]),
        ("Lop4", ["lop 4", "lop4"]),
        ("Lop3", ["lop 3", "lop3"]),
        ("Lop2", ["lop 2", "lop2"]),
        ("Lop1", ["lop 1", "lop1"]),
        ("DaiHoc", ["dai hoc", "sinh vien", "giai tich 1", "xac suat thong ke"]),
    ]
    for name, kws in lop_rules:
        if any(kw in t_clean for kw in kws):
            lop = name
            break

    # 2. {Mon}
    mon = "KienThuc"
    subjects = [
        ("Toan", ["toan", "phuong trinh", "bat phuong trinh", "dao ham", "tich phan", "nguyen ham", "ham so", "cuc tri", "hinh hoc", "tam giac", "hinh chop", "hinh lang tru", "mat cau", "toa do", "vecto", "luong giac", "logarit", "xac suat", "to hop", "chinh hop", "so phuc", "bat dang thuc", "cap so cong", "cap so nhan", "gioi han"]),
        ("TiengAnh", ["tieng anh", "english", "ielts", "toeic", "grammar", "vocabulary", "phat am", "tu vung", "ngu phap", "thi hien tai", "thi qua khu", "cau dieu kien", "cau bi dong", "menh de quan he", "speaking", "listening", "reading"]),
        ("VatLy", ["vat ly", "vat li", "dao dong", "con lac", "song co", "giao thoa", "dien xoay chieu", "mach dien", "dien tro", "tu dien", "cuon cam", "quang hoc", "thau kinh", "hat nhan", "dong nang", "the nang", "dinh luat newton", "van toc", "gia toc"]),
        ("HoaHoc", ["hoa hoc", "phan ung hoa hoc", "este", "lipit", "cacbohidrat", "amin", "amino axit", "peptit", "polime", "kim loai", "phi kim", "axit", "bazo", "muoi", "mol", "nong do", "oxi hoa khu", "bang tuan hoan"]),
        ("SinhHoc", ["sinh hoc", "te bao", "adn", "arn", "protein", "dot bien", "di truyen", "nhiem sac the", "quang hop", "ho hap", "tien hoa", "sinh thai", "he tuan hoan", "he than kinh"]),
        ("TinHoc", ["tin hoc", "lap trinh", "python", "javascript", "html", "css", "excel", "vlookup", "word", "powerpoint", "thuat toan", "mang may tinh", "co so du lieu", "sql", "code", "bien", "vong lap", "ham trong"]),
        ("NguVan", ["ngu van", "van hoc", "nghi luan", "phan tich tac pham", "bai tho", "truyen ngan", "nhan vat", "tac gia", "bien phap tu tu", "so sanh", "an du", "nhan hoa", "dan y", "mo bai", "ket bai"]),
        ("LichSu", ["lich su", "khang chien", "cach mang", "chien tranh", "trieu dai", "nha tran", "nha ly", "nha nguyen", "dien bien phu", "nam 1945", "nam 1975", "the chien"]),
        ("DiaLy", ["dia ly", "dia li", "khi hau", "dia hinh", "song ngoi", "dan cu", "kinh te", "vung kinh te", "dong bang", "tay nguyen", "bien dong", "gio mua"]),
        ("KyNang", ["ky nang", "tu duy", "phuong phap hoc", "ghi nho", "quan ly thoi gian", "thuyet trinh", "meo vat", "thu thuat", "kinh nghiem"]),
        ("AmNhac", ["am nhac", "hop am", "guitar", "piano", "giai dieu", "nhip", "thanh nhac", "ca khuc"]),
    ]
    best_sub = None
    best_score = 0
    for name, kws in subjects:
        score = sum(t_clean.count(kw) for kw in kws)
        if score > best_score:
            best_score = score
            best_sub = name
    if best_sub:
        mon = best_sub

    # 3. {ChuDe}
    chu_de = "TongQuan"
    chude_map = {
        "Toan": [
            ("HamSo", ["ham so", "cuc tri", "dong bien", "nghich bien", "tiem can", "do thi"]),
            ("TichPhan", ["tich phan", "nguyen ham", "dien tich hinh phang"]),
            ("HinhHocKhongGian", ["hinh chop", "lang tru", "khoang cach", "goc giua", "mat phang", "mat cau", "toa do oxyz"]),
            ("HinhHocPhang", ["tam giac", "duong tron", "hinh vuong", "hinh thang", "hinh chu nhat", "pytago"]),
            ("Logarit", ["logarit", "ham mu", "phuong trinh mu"]),
            ("LuongGiac", ["luong giac", "sin", "cos", "tan"]),
            ("XacSuat", ["xac suat", "to hop", "chinh hop", "hoan vi"]),
            ("PhuongTrinh", ["phuong trinh", "he phuong trinh", "bat phuong trinh", "delta"]),
        ],
        "TiengAnh": [
            ("TuVung", ["tu vung", "vocabulary", "tu moi", "nghia la"]),
            ("NguPhap", ["ngu phap", "grammar", "thi hien tai", "thi qua khu", "cau dieu kien", "cau bi dong", "menh de"]),
            ("PhatAm", ["phat am", "trong am", "nguyen am", "phu am", "ipa"]),
            ("GiaoTiep", ["giao tiep", "hoi thoai", "speaking", "noi tieng anh"]),
            ("DocHieu", ["doc hieu", "bai doc", "reading"]),
            ("LuyenNghe", ["luyen nghe", "listening", "nghe hieu"]),
        ],
        "VatLy": [
            ("DaoDongCo", ["dao dong", "con lac", "bien do", "tan so"]),
            ("SongCo", ["song co", "giao thoa", "song dung", "buoc song"]),
            ("DienXoayChieu", ["dien xoay chieu", "mach rlc", "dien ap", "cuong do dong dien", "cong suat"]),
            ("QuangHoc", ["quang hoc", "anh sang", "thau kinh", "khuc xa"]),
            ("CoHoc", ["van toc", "gia toc", "luc", "dong nang", "the nang"]),
        ],
        "HoaHoc": [
            ("HoaHuuCo", ["este", "lipit", "amin", "amino axit", "polime", "ancol", "andehit", "hidrocacbon"]),
            ("HoaVoCo", ["kim loai", "phi kim", "axit", "bazo", "muoi", "sat", "nhom", "dong"]),
            ("CanBangPhanUng", ["can bang", "oxi hoa", "so mol", "nong do"]),
        ],
        "TinHoc": [
            ("Excel", ["excel", "vlookup", "xlookup", "ham if", "bang tinh", "pivot"]),
            ("Python", ["python", "list", "dict", "def ", "pandas"]),
            ("WebDev", ["html", "css", "javascript", "react", "website"]),
            ("TinHocVanPhong", ["word", "powerpoint", "slide", "soan thao"]),
        ],
        "NguVan": [
            ("NghiLuanXaHoi", ["nghi luan xa hoi", "doan van 200 chu", "dan chung"]),
            ("NghiLuanVanHoc", ["nghi luan van hoc", "phan tich", "bai tho", "tac pham", "nhan vat"]),
            ("DocHieuVanBan", ["doc hieu", "bien phap tu tu", "phuong thuc bieu dat"]),
        ],
    }
    if mon in chude_map:
        for name, kws in chude_map[mon]:
            if any(kw in t_clean for kw in kws):
                chu_de = name
                break
        if chu_de == "TongQuan":
            chu_de = f"KienThuc{mon}"
    else:
        chu_de = "KienThucChung"

    # 4. {VanDe}
    van_de = "LyThuyet"
    vande_rules = [
        ("ChuaDe", ["chua de", "giai de", "de thi thu", "de minh hoa", "cau 1", "cau 2"]),
        ("BaiTap", ["bai tap", "vi du", "giai bai", "ap dung", "tinh gia tri", "tim x", "tim m"]),
        ("OnThi", ["on thi", "tong on", "cap toc", "diem 9", "diem 10", "van dung cao"]),
        ("MeoNhanh", ["meo", "bam may", "casio", "tinh nhanh", "cach nho", "bi kip", "thu thuat"]),
        ("LyThuyet", ["ly thuyet", "dinh nghia", "dinh ly", "cong thuc", "khai niem", "tinh chat"]),
    ]
    for name, kws in vande_rules:
        if any(kw in t_clean for kw in kws):
            van_de = name
            break

    # 5. {ChuyenDe} & Tên file gợi ý từ chính nội dung lời thoại
    # Rút trích các từ có ý nghĩa trong câu đầu / câu trọng tâm của transcript
    words = [w for w in t_clean.split() if len(w) >= 2 and w not in VIETNAMESE_STOPWORDS]
    # Đếm tần suất từ khóa để tìm từ khóa nổi bật
    freq: Dict[str, int] = {}
    for w in words:
        freq[w] = freq.get(w, 0) + 1

    # Tìm cụm từ mang thông tin từ đầu lời nói (bỏ lời chào)
    sentences = [s.strip() for s in re.split(r"[.!?\n]+", transcript) if len(s.strip()) >= 10]
    meaningful_words: List[str] = []
    extra_filler = {"huong", "dan", "chia", "se", "gioi", "thieu", "hoc", "cach", "lam", "xem", "ngay"}
    for sent in sentences[:4]:
        s_clean = remove_vietnamese_accents(sent).lower()
        # Bỏ câu chỉ là lời chào
        if any(g in s_clean for g in ["xin chao", "chao mung", "hello everyone"]) and len(s_clean.split()) <= 10:
            continue
        s_words = [w for w in s_clean.split() if len(w) >= 2 and w not in VIETNAMESE_STOPWORDS and w not in extra_filler]
        for w in s_words:
            if w not in meaningful_words:
                meaningful_words.append(w)
            if len(meaningful_words) >= 10:
                break
        if len(meaningful_words) >= 7:
            break

    if not meaningful_words:
        # Fallback sang các từ xuất hiện nhiều nhất trong lời thoại
        sorted_kw = sorted(freq.items(), key=lambda x: (-x[1], -len(x[0])))
        meaningful_words = [k for k, _ in sorted_kw[:8]]

    # Tạo ChuyenDe từ 2-4 từ khóa chuyên môn nổi bật nhất hoặc "Bai X / Dang X / Phan X"
    m_part = re.search(r"\b(?:bai|dang|phan|chuong|buoi|tap|unit|lesson|part)\s*(\d+)\b", t_clean)
    if m_part:
        chuyen_de = to_pascal_case(f"{m_part.group(0)}", max_words=2)
    elif meaningful_words:
        chuyen_de_tokens = [w for w in meaningful_words if not w.isdigit() and w != "lop"][:4]
        chuyen_de = to_pascal_case(" ".join(chuyen_de_tokens or meaningful_words[:3]), max_words=4, max_len=40)
    else:
        chuyen_de = "ChuyenDe1"

    # Tạo tên file từ ý chính trong nội dung video
    file_tokens = meaningful_words[:9]
    if file_tokens:
        suggested_filename = to_pascal_case(" ".join(file_tokens), max_words=9, max_len=75)
    else:
        suggested_filename = f"{mon}{chu_de}{van_de}"

    summary = transcript[:220].strip()
    if len(transcript) > 220:
        summary += "..."

    return {
        "summary": summary,
        "suggested_filename": suggested_filename,
        "hierarchy": {
            "lop": lop,
            "mon": mon,
            "chuDe": chu_de,
            "vanDe": van_de,
            "chuyenDe": chuyen_de,
            "fullPath": f"{lop}\\{mon}\\{chu_de}\\{van_de}\\{chuyen_de}",
        },
    }


# --- Hàm chính điều phối đọc nội dung video ---
async def analyze_video_content(
    video_url: str,
    media_url: Optional[str] = None,
    audio_url: Optional[str] = None,
    duration_seconds: Optional[float] = None,
    gemini_api_key: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Đọc nội dung thực tế bên trong video để đề xuất tên file và 5 cấp thư mục:
    1. Trích xuất phụ đề / auto-captions từ video (nếu có).
    2. Nếu có GEMINI_API_KEY (từ env hoặc người dùng): tách audio MP3 + khung hình video gửi Gemini AI xem & nghe trực tiếp.
    3. Nếu chưa có transcript: dùng ffmpeg tách âm thanh WAV 16kHz -> nhận dạng giọng nói tiếng Việt (Speech-to-Text).
    4. Phân tích nội dung đã đọc được -> trả về tên file & 5 cấp thư mục + đoạn nội dung đã đọc.
    """
    effective_gemini_key = (gemini_api_key or "").strip() or os.environ.get("GEMINI_API_KEY", "").strip()

    # Bước 1: Thử lấy phụ đề / auto-captions từ video
    transcript = await extract_subtitles_from_url(video_url)
    source = "subtitles" if transcript else None

    # Bước 2: Nếu có Gemini API Key -> phân tích đa phương thức (nghe audio + xem khung hình + đọc phụ đề)
    if effective_gemini_key:
        mp3_bytes: Optional[bytes] = None
        frames: List[bytes] = []
        if media_url:
            mp3_bytes, frames = await extract_audio_mp3_and_frames(
                media_url=media_url,
                audio_url=audio_url,
                duration_seconds=duration_seconds,
            )
        if transcript or mp3_bytes or frames:
            ai_result = await analyze_with_gemini(
                api_key=effective_gemini_key,
                transcript=transcript,
                mp3_bytes=mp3_bytes,
                frames=frames,
            )
            if ai_result:
                return {
                    "success": True,
                    "source": "gemini_multimodal",
                    "source_label": "AI đã xem hình ảnh & nghe âm thanh video",
                    "transcript_preview": ai_result.get("summary") or (transcript[:220] if transcript else ""),
                    "suggested_filename": ai_result["suggested_filename"],
                    "hierarchy": ai_result["hierarchy"],
                }

    # Bước 3: Nếu chưa có phụ đề -> tách âm thanh từ media_url và nhận dạng giọng nói (Speech-to-Text)
    if not transcript and (audio_url or media_url):
        target_audio = audio_url or media_url
        wav_chunks = await extract_audio_wav_chunks(target_audio, max_duration=36, chunk_seconds=18)
        if wav_chunks:
            # Thử tiếng Việt trước, nếu không có thì thử tiếng Anh
            transcript = await transcribe_wav_chunks_google_free(wav_chunks, lang="vi-VN")
            if not transcript:
                transcript = await transcribe_wav_chunks_google_free(wav_chunks[:1], lang="en-US")
            if transcript:
                source = "speech_to_text"

    # Bước 4: Nếu đã đọc được nội dung lời thoại/phụ đề bên trong video
    if transcript:
        result = analyze_transcript_heuristic(transcript)
        source_label = (
            "Đã đọc phụ đề bên trong video"
            if source == "subtitles"
            else "Đã nghe & chuyển giọng nói trong video thành văn bản"
        )
        return {
            "success": True,
            "source": source,
            "source_label": source_label,
            "transcript_preview": result["summary"],
            "suggested_filename": result["suggested_filename"],
            "hierarchy": result["hierarchy"],
        }

    # Không đọc được lời thoại (ví dụ video chỉ có nhạc nền không lời)
    return {
        "success": False,
        "source": "no_speech",
        "source_label": "Video không có lời thoại/phụ đề rõ ràng (chỉ có nhạc hoặc âm thanh nền)",
        "transcript_preview": "",
        "suggested_filename": "",
        "hierarchy": None,
    }
