// TaiMP4MP3 Client Application
document.addEventListener('DOMContentLoaded', () => {
  // Defensively purge any legacy cached floating callout popup
  const legacyPopup = document.getElementById('install-callout-toast');
  if (legacyPopup) legacyPopup.remove();

  // Force service worker update if available
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations().then(regs => {
      for (let r of regs) r.update().catch(() => {});
    }).catch(() => {});
  }

  // Initialize Lucide icons
  if (window.lucide) {
    window.lucide.createIcons();
  }

  // --- State & Config ---
  const DEFAULT_API = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
    ? 'http://localhost:8000'
    : window.location.origin;

  let currentApiBase = localStorage.getItem('TAIMP4MP3_API') || DEFAULT_API;
  let currentMediaData = null;
  let currentFilter = 'all'; // 'all', 'video', 'audio'
  let deferredInstallPrompt = null;

  // Multi-Segment Trimmer State
  let trimMode = 'keep'; // 'keep' (lấy các đoạn) or 'remove' (bỏ các đoạn)
  let segments = [
    { id: 1, start: 0, end: 30 }
  ];
  let segmentCounter = 1;
  let currentDirectStreamUrl = '';
  let activeTrimTimer = null;
  let currentPhotoIndex = 0;

  // --- DOM Elements ---
  const form = document.getElementById('form-analyze');
  const inputUrl = document.getElementById('input-url');
  const btnClearUrl = document.getElementById('btn-clear-url');
  const btnPasteUrl = document.getElementById('btn-paste-url');
  const btnSubmit = document.getElementById('btn-submit');
  const platformIndicator = document.getElementById('platform-indicator');
  const platformText = document.getElementById('platform-text');
  
  const loadingSpinner = document.getElementById('loading-spinner');
  const errorBox = document.getElementById('error-box');
  const errorMessage = document.getElementById('error-message');
  const btnCloseError = document.getElementById('btn-close-error');

  const resultContainer = document.getElementById('result-container');
  const resThumbnail = document.getElementById('res-thumbnail');
  const resDuration = document.getElementById('res-duration');
  const resTitle = document.getElementById('res-title');
  const resAuthor = document.getElementById('res-author');
  const resPlatformBadge = document.getElementById('res-platform-badge');
  const formatsGrid = document.getElementById('formats-grid');
  const formatTabs = document.querySelectorAll('.format-tab');

  // In-Page Player & Multi-Segment Trimmer Elements
  const inlineVideoPlayer = document.getElementById('inline-video-player');
  const inlinePhotoGallery = document.getElementById('inline-photo-gallery');
  const photoGalleryImg = document.getElementById('photo-gallery-img');
  const btnPhotoPrev = document.getElementById('btn-photo-prev');
  const btnPhotoNext = document.getElementById('btn-photo-next');
  const photoCounter = document.getElementById('photo-counter');
  const playerSectionTitle = document.getElementById('player-section-title');
  const tabFilterImages = document.getElementById('tab-filter-images');
  const playerTimeDisplay = document.getElementById('player-time-display');
  const btnModeKeep = document.getElementById('btn-mode-keep');
  const btnModeRemove = document.getElementById('btn-mode-remove');
  const segmentsContainer = document.getElementById('segments-container');
  const btnAddSegment = document.getElementById('btn-add-segment');
  const btnPreviewAllTrim = document.getElementById('btn-preview-all-trim');
  const trimDurationBadge = document.getElementById('trim-duration-badge');
  const trimModeDesc = document.getElementById('trim-mode-desc');
  const btnDownloadTrimMp4 = document.getElementById('btn-download-trim-mp4');
  const btnDownloadTrimMp3 = document.getElementById('btn-download-trim-mp3');
  const trimLoading = document.getElementById('trim-loading');

  const btnPreviewMedia = document.getElementById('btn-preview-media');
  const modalPreview = document.getElementById('modal-preview');
  const previewPlayer = document.getElementById('preview-video-player');
  const previewTitle = document.getElementById('preview-title');
  const btnClosePreview = document.getElementById('btn-close-preview');

  const modalHistory = document.getElementById('modal-history');
  const historyList = document.getElementById('history-list');
  const btnOpenHistory = document.getElementById('btn-open-history');
  const btnCloseHistory = document.getElementById('btn-close-history');
  const btnClearHistory = document.getElementById('btn-clear-history');

  const modalSettings = document.getElementById('modal-settings');
  const inputApiUrl = document.getElementById('input-api-url');
  const btnOpenSettings = document.getElementById('btn-open-settings');
  const btnCloseSettings = document.getElementById('btn-close-settings');
  const btnSaveSettings = document.getElementById('btn-save-settings');
  const btnTestApi = document.getElementById('btn-test-api');
  const apiStatusDot = document.getElementById('api-status-dot');

  const btnPwaInstall = document.getElementById('btn-pwa-install');

  // Modal Sửa Tên Trước Khi Tải Về & Google Drive
  const modalRename = document.getElementById('modal-rename-download');
  const btnCloseRename = document.getElementById('btn-close-rename-modal');
  const btnCancelRename = document.getElementById('btn-cancel-rename');
  const btnConfirmDownload = document.getElementById('btn-confirm-download');
  const inputRenameFilename = document.getElementById('input-rename-filename');
  const labelRenameExt = document.getElementById('label-rename-ext');
  const renameBadgeIcon = document.getElementById('rename-badge-icon');
  const renameBadgeQuality = document.getElementById('rename-badge-quality');
  const renameBadgeExt = document.getElementById('rename-badge-ext');
  const renameBadgeSize = document.getElementById('rename-badge-size');
  let currentPendingDownload = null;

  // Google Drive DOM Elements
  const btnHeaderGdrive = document.getElementById('btn-header-gdrive');
  const headerGdriveLabel = document.getElementById('header-gdrive-label');
  const headerAuthIconContainer = document.getElementById('header-auth-icon-container');
  const headerUserAvatar = document.getElementById('header-user-avatar');
  const headerAuthStatusDot = document.getElementById('header-auth-status-dot');

  // Modal Account
  const modalGdriveAccount = document.getElementById('modal-gdrive-account');
  const btnCloseGdriveModal = document.getElementById('btn-close-gdrive-modal');
  const modalGdriveConnectedView = document.getElementById('modal-gdrive-connected-view');
  const modalGdriveUserAvatar = document.getElementById('modal-gdrive-user-avatar');
  const modalGdriveUserName = document.getElementById('modal-gdrive-user-name');
  const modalGdriveUserEmail = document.getElementById('modal-gdrive-user-email');
  const btnModalGdriveSwitch = document.getElementById('btn-modal-gdrive-switch');
  const btnModalGdriveLogout = document.getElementById('btn-modal-gdrive-logout');
  const modalGdriveLoginView = document.getElementById('modal-gdrive-login-view');
  const btnModalGdriveLoginDirect = document.getElementById('btn-modal-gdrive-login-direct');
  const inputModalClientId = document.getElementById('input-modal-client-id');

  const gdriveBadgeStatus = document.getElementById('gdrive-badge-status');
  const gdriveUserCard = document.getElementById('gdrive-user-card');
  const gdriveUserAvatar = document.getElementById('gdrive-user-avatar');
  const gdriveUserName = document.getElementById('gdrive-user-name');
  const gdriveUserEmail = document.getElementById('gdrive-user-email');
  const btnGdriveLogout = document.getElementById('btn-gdrive-logout');
  const gdriveAuthForm = document.getElementById('gdrive-auth-form');
  const inputGdriveClientId = document.getElementById('input-gdrive-client-id');
  const btnGdriveLogin = document.getElementById('btn-gdrive-login');

  const btnToggleUnaccentTitle = document.getElementById('btn-toggle-unaccent-title');
  const labelToggleTitleMode = document.getElementById('label-toggle-title-mode');
  const inputGdrivePath = document.getElementById('input-gdrive-path');
  const gdriveUploadStatusCard = document.getElementById('gdrive-upload-status-card');
  const gdriveProgressSpinner = document.getElementById('gdrive-progress-spinner');
  const gdriveSuccessIcon = document.getElementById('gdrive-success-icon');
  const gdriveProgressText = document.getElementById('gdrive-progress-text');
  const gdriveProgressPercent = document.getElementById('gdrive-progress-percent');
  const gdriveProgressBar = document.getElementById('gdrive-progress-bar');
  const gdriveResultLinkContainer = document.getElementById('gdrive-result-link-container');
  const linkOpenGdriveFile = document.getElementById('link-open-gdrive-file');
  const btnSaveToGdrive = document.getElementById('btn-save-to-gdrive');

  // --- Platform Detection Utility ---
  function detectPlatform(url) {
    const val = url.toLowerCase();
    if (val.includes('tiktok.com') || val.includes('douyin.com') || val.includes('vt.tiktok') || val.includes('vm.tiktok')) {
      return { name: 'TikTok', color: 'pink', badge: 'TikTok Không Logo (Có tiếng)' };
    }
    if (val.includes('youtube.com') || val.includes('youtu.be')) {
      return { name: 'YouTube', color: 'red', badge: 'YouTube MP4/MP3 (Có tiếng)' };
    }
    if (val.includes('facebook.com') || val.includes('fb.watch') || val.includes('fb.com') || val.includes('fb.gg')) {
      return { name: 'Facebook', color: 'blue', badge: 'Facebook Full HD (Có tiếng)' };
    }
    if (val.includes('instagram.com')) {
      return { name: 'Instagram', color: 'purple', badge: 'Instagram Video' };
    }
    if (val.includes('twitter.com') || val.includes('x.com')) {
      return { name: 'Twitter / X', color: 'slate', badge: 'Twitter/X Media' };
    }
    return null;
  }

  // --- Time Helpers ---
  function secondsToTimeCode(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(s / 60);
    const h = Math.floor(m / 60);
    const remM = m % 60;
    const remS = s % 60;
    return `${String(h).padStart(2, '0')}:${String(remM).padStart(2, '0')}:${String(remS).padStart(2, '0')}`;
  }

  function timeCodeToSeconds(code) {
    if (!code) return 0;
    const parts = String(code).trim().split(':').map(Number);
    if (parts.length === 3) {
      return (parts[0] || 0) * 3600 + (parts[1] || 0) * 60 + (parts[2] || 0);
    }
    if (parts.length === 2) {
      return (parts[0] || 0) * 60 + (parts[1] || 0);
    }
    return Math.max(0, parseFloat(code) || 0);
  }

  // --- Multi-Segment UI Rendering ---
  function renderSegments() {
    segmentsContainer.innerHTML = '';

    segments.forEach((seg, idx) => {
      const segEl = document.createElement('div');
      segEl.className = 'p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2.5 transition-all';
      segEl.innerHTML = `
        <div class="flex items-center justify-between pb-1.5 border-b border-slate-800/60">
          <div class="flex items-center gap-2">
            <span class="w-6 h-6 rounded-md bg-blue-500/20 text-blue-400 text-xs font-bold flex items-center justify-center">
              ${idx + 1}
            </span>
            <span class="text-xs font-bold text-white">Đoạn ${idx + 1}</span>
          </div>

          <div class="flex items-center gap-2">
            <!-- Preview single segment -->
            <button type="button" data-seg-id="${seg.id}" class="btn-preview-seg px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-semibold flex items-center gap-1 transition-colors">
              <i data-lucide="play" class="w-3 h-3 text-emerald-400"></i>
              <span>Xem đoạn này</span>
            </button>

            <!-- Delete button -->
            ${segments.length > 1 ? `
              <button type="button" data-seg-id="${seg.id}" class="btn-delete-seg p-1 rounded hover:bg-rose-500/10 text-rose-400 transition-colors" title="Xóa đoạn này">
                <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
              </button>
            ` : ''}
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <!-- Start -->
          <div class="space-y-1">
            <div class="flex items-center justify-between">
              <label class="text-[11px] font-semibold text-slate-400 flex items-center gap-1">
                <span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span> Bắt đầu:
              </label>
              <button type="button" data-seg-id="${seg.id}" class="btn-set-start-curr text-[11px] text-blue-400 hover:text-blue-300 font-semibold flex items-center gap-0.5">
                <i data-lucide="map-pin" class="w-2.5 h-2.5"></i> Vị trí đang xem
              </button>
            </div>
            <input type="text" data-seg-id="${seg.id}" data-type="start" value="${secondsToTimeCode(seg.start)}" class="input-seg-time w-full px-3 py-1.5 bg-slate-900 text-xs font-mono font-bold text-white rounded-lg border border-slate-700 text-center focus:outline-none focus:border-blue-500">
          </div>

          <!-- End -->
          <div class="space-y-1">
            <div class="flex items-center justify-between">
              <label class="text-[11px] font-semibold text-slate-400 flex items-center gap-1">
                <span class="w-1.5 h-1.5 rounded-full bg-rose-400"></span> Kết thúc:
              </label>
              <button type="button" data-seg-id="${seg.id}" class="btn-set-end-curr text-[11px] text-blue-400 hover:text-blue-300 font-semibold flex items-center gap-0.5">
                <i data-lucide="map-pin" class="w-2.5 h-2.5"></i> Vị trí đang xem
              </button>
            </div>
            <input type="text" data-seg-id="${seg.id}" data-type="end" value="${secondsToTimeCode(seg.end)}" class="input-seg-time w-full px-3 py-1.5 bg-slate-900 text-xs font-mono font-bold text-white rounded-lg border border-slate-700 text-center focus:outline-none focus:border-blue-500">
          </div>
        </div>
      `;
      segmentsContainer.appendChild(segEl);
    });

    if (window.lucide) {
      window.lucide.createIcons();
    }

    attachSegmentEvents();
    updateTrimSummary();
  }

  function attachSegmentEvents() {
    // Delete buttons
    document.querySelectorAll('.btn-delete-seg').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = parseInt(btn.getAttribute('data-seg-id'), 10);
        segments = segments.filter(s => s.id !== id);
        renderSegments();
      });
    });

    // Set current time for start
    document.querySelectorAll('.btn-set-start-curr').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = parseInt(btn.getAttribute('data-seg-id'), 10);
        const seg = segments.find(s => s.id === id);
        if (seg) {
          seg.start = inlineVideoPlayer.currentTime || 0;
          renderSegments();
          showNotification(`Đoạn ${segments.indexOf(seg) + 1} - Bắt đầu: ${secondsToTimeCode(seg.start)}`);
        }
      });
    });

    // Set current time for end
    document.querySelectorAll('.btn-set-end-curr').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = parseInt(btn.getAttribute('data-seg-id'), 10);
        const seg = segments.find(s => s.id === id);
        if (seg) {
          seg.end = inlineVideoPlayer.currentTime || 0;
          renderSegments();
          showNotification(`Đoạn ${segments.indexOf(seg) + 1} - Kết thúc: ${secondsToTimeCode(seg.end)}`);
        }
      });
    });

    // Time input edits
    document.querySelectorAll('.input-seg-time').forEach(input => {
      input.addEventListener('change', () => {
        const id = parseInt(input.getAttribute('data-seg-id'), 10);
        const type = input.getAttribute('data-type');
        const seg = segments.find(s => s.id === id);
        if (seg) {
          const valSec = timeCodeToSeconds(input.value);
          if (type === 'start') seg.start = valSec;
          else seg.end = valSec;
          updateTrimSummary();
        }
      });
    });

    // Preview single segment
    document.querySelectorAll('.btn-preview-seg').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = parseInt(btn.getAttribute('data-seg-id'), 10);
        const seg = segments.find(s => s.id === id);
        if (seg) {
          playSegment(seg.start, seg.end, `Đang phát thử Đoạn ${segments.indexOf(seg) + 1}`);
        }
      });
    });
  }

  // --- Add Segment Button ---
  btnAddSegment.addEventListener('click', () => {
    const totalDur = currentMediaData?.duration_seconds || inlineVideoPlayer.duration || 60;
    const lastSeg = segments[segments.length - 1];
    const newStart = lastSeg ? Math.min(lastSeg.end + 5, totalDur) : 0;
    const newEnd = Math.min(newStart + 30, totalDur);

    segmentCounter++;
    segments.push({
      id: segmentCounter,
      start: newStart,
      end: newEnd
    });
    renderSegments();
    showNotification(`Đã thêm Đoạn ${segments.length}`);
  });

  // --- Trim Summary Calculations ---
  function updateTrimSummary() {
    const totalDur = currentMediaData?.duration_seconds || inlineVideoPlayer.duration || 60;

    // Calculate kept duration
    let totalProcessedSec = 0;
    if (trimMode === 'keep') {
      segments.forEach(s => {
        totalProcessedSec += Math.max(0, s.end - s.start);
      });
      trimDurationBadge.textContent = `Số đoạn chọn: ${segments.length} • Thời lượng ghép: ~${secondsToTimeCode(totalProcessedSec)}`;
      trimModeDesc.textContent = `(Sẽ trích xuất ${segments.length} đoạn đã chọn và ghép nối lại thành 1 file duy nhất)`;
    } else {
      let totalRemovedSec = 0;
      segments.forEach(s => {
        totalRemovedSec += Math.max(0, s.end - s.start);
      });
      totalProcessedSec = Math.max(0, totalDur - totalRemovedSec);
      trimDurationBadge.textContent = `Số đoạn cắt bỏ: ${segments.length} • Thời lượng còn lại: ~${secondsToTimeCode(totalProcessedSec)}`;
      trimModeDesc.textContent = `(Sẽ loại bỏ ${segments.length} đoạn không mong muốn, giữ lại và ghép các phần còn lại)`;
    }
  }

  // --- Mode Toggle: Keep (Lấy ghép) vs Remove (Cắt bỏ) ---
  btnModeKeep.addEventListener('click', () => {
    trimMode = 'keep';
    btnModeKeep.className = 'px-3 py-1.5 text-xs font-bold rounded-md bg-blue-600 text-white shadow-sm flex items-center gap-1.5 transition-all';
    btnModeRemove.className = 'px-3 py-1.5 text-xs font-semibold rounded-md text-slate-400 hover:text-white flex items-center gap-1.5 transition-all';
    updateTrimSummary();
  });

  btnModeRemove.addEventListener('click', () => {
    trimMode = 'remove';
    btnModeRemove.className = 'px-3 py-1.5 text-xs font-bold rounded-md bg-rose-600 text-white shadow-sm flex items-center gap-1.5 transition-all';
    btnModeKeep.className = 'px-3 py-1.5 text-xs font-semibold rounded-md text-slate-400 hover:text-white flex items-center gap-1.5 transition-all';
    updateTrimSummary();
  });

  // --- Preview Segment Player Helper ---
  function playSegment(startSec, endSec, msg) {
    if (!inlineVideoPlayer.src) {
      showNotification('Chưa tải được video để phát thử');
      return;
    }
    if (activeTrimTimer) {
      clearInterval(activeTrimTimer);
      activeTrimTimer = null;
    }

    inlineVideoPlayer.currentTime = startSec;
    inlineVideoPlayer.play().catch(() => {});
    showNotification(`${msg}: ${secondsToTimeCode(startSec)} ➔ ${secondsToTimeCode(endSec)}`);

    activeTrimTimer = setInterval(() => {
      if (inlineVideoPlayer.currentTime >= endSec) {
        inlineVideoPlayer.pause();
        clearInterval(activeTrimTimer);
        activeTrimTimer = null;
        showNotification('Đã phát xong đoạn đã chọn!');
      }
    }, 250);
  }

  // --- Preview All Segments (Sequential Simulation) ---
  btnPreviewAllTrim.addEventListener('click', () => {
    if (!inlineVideoPlayer.src || segments.length === 0) return;

    if (activeTrimTimer) {
      clearInterval(activeTrimTimer);
      activeTrimTimer = null;
    }

    if (trimMode === 'keep') {
      // Sort segments chronologically for preview
      const sorted = [...segments].sort((a, b) => a.start - b.start);
      let curIndex = 0;

      function playNext() {
        if (curIndex >= sorted.length) {
          inlineVideoPlayer.pause();
          showNotification('Đã phát thử xong toàn bộ các đoạn ghép!');
          return;
        }

        const currentSeg = sorted[curIndex];
        inlineVideoPlayer.currentTime = currentSeg.start;
        inlineVideoPlayer.play().catch(() => {});
        showNotification(`Đang phát thử: Đoạn ${curIndex + 1}/${sorted.length} (${secondsToTimeCode(currentSeg.start)} ➔ ${secondsToTimeCode(currentSeg.end)})`);

        activeTrimTimer = setInterval(() => {
          if (inlineVideoPlayer.currentTime >= currentSeg.end) {
            clearInterval(activeTrimTimer);
            activeTrimTimer = null;
            curIndex++;
            playNext();
          }
        }, 200);
      }

      playNext();

    } else {
      // Remove mode: start from 0, jump across every removed segment
      const sorted = [...segments].sort((a, b) => a.start - b.start);
      inlineVideoPlayer.currentTime = 0;
      inlineVideoPlayer.play().catch(() => {});
      showNotification(`Đang phát thử video sau khi cắt bỏ ${sorted.length} đoạn...`);

      activeTrimTimer = setInterval(() => {
        const cur = inlineVideoPlayer.currentTime;
        for (const r of sorted) {
          if (cur >= r.start && cur < r.end) {
            inlineVideoPlayer.currentTime = r.end;
            showNotification(`Đã nhảy qua đoạn cắt bỏ đến ${secondsToTimeCode(r.end)}`);
            break;
          }
        }
        if (inlineVideoPlayer.ended) {
          clearInterval(activeTrimTimer);
          activeTrimTimer = null;
        }
      }, 200);
    }
  });

  // --- Trigger Multi-Segment Download (MP4 / MP3) ---
  async function triggerTrimDownload(mediaType, customTitle = '') {
    if (!currentMediaData || !currentDirectStreamUrl) {
      showError('Không tìm thấy nguồn video hợp lệ để cắt');
      return;
    }

    trimLoading.classList.remove('hidden');
    const safeTitle = customTitle || (currentMediaData.title ? sanitizeFilename(currentMediaData.title) : 'video');
    const totalDuration = currentMediaData.duration_seconds || inlineVideoPlayer.duration || 60;

    // Clean segments array
    const cleanSegments = segments.map(s => ({
      start: Math.round(s.start * 100) / 100,
      end: Math.round(s.end * 100) / 100
    }));

    const segmentsJson = encodeURIComponent(JSON.stringify(cleanSegments));
    const trimApiUrl = `${currentApiBase.replace(/\/$/, '')}/api/trim?url=${encodeURIComponent(currentDirectStreamUrl)}&segments=${segmentsJson}&mode=${trimMode}&type=${mediaType}&duration=${totalDuration}&title=${encodeURIComponent(safeTitle)}`;

    showNotification(`Đang gửi yêu cầu cắt ghép ${segments.length} đoạn (${mediaType.toUpperCase()})...`);

    const dlLink = document.createElement('a');
    dlLink.href = trimApiUrl;
    dlLink.setAttribute('download', `${safeTitle}.${mediaType === 'video' ? 'mp4' : 'mp3'}`);
    document.body.appendChild(dlLink);
    dlLink.click();
    dlLink.remove();

    setTimeout(() => {
      trimLoading.classList.add('hidden');
      showNotification(`File ${mediaType.toUpperCase()} đã cắt ghép đang được tải về!`);
    }, 4500);
  }

  btnDownloadTrimMp4.addEventListener('click', () => {
    if (!currentMediaData || !currentDirectStreamUrl) {
      showError('Không tìm thấy nguồn video để cắt');
      return;
    }
    const defaultName = `${currentMediaData.title || 'video'}_${trimMode === 'keep' ? 'lay' : 'bo'}_${segments.length}doan`;
    openRenameDialog({
      rawTitle: defaultName,
      ext: 'mp4',
      quality: `Video MP4 Cắt Ghép (${segments.length} đoạn)`,
      filesize_str: `${segments.length} đoạn`,
      isTrim: true,
      mediaType: 'video'
    });
  });

  btnDownloadTrimMp3.addEventListener('click', () => {
    if (!currentMediaData || !currentDirectStreamUrl) {
      showError('Không tìm thấy nguồn audio để cắt');
      return;
    }
    const defaultName = `${currentMediaData.title || 'audio'}_${trimMode === 'keep' ? 'lay' : 'bo'}_${segments.length}doan`;
    openRenameDialog({
      rawTitle: defaultName,
      ext: 'mp3',
      quality: `Âm Thanh MP3 Cắt Ghép (${segments.length} đoạn)`,
      filesize_str: `${segments.length} đoạn`,
      isTrim: true,
      mediaType: 'audio'
    });
  });

  // --- Form Submit (Analyze Media) ---
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const url = inputUrl.value.trim();
    if (!url) {
      showError('Vui lòng nhập hoặc dán đường dẫn URL cần tải');
      return;
    }
    startAnalysis(url);
  });

  async function startAnalysis(targetUrl) {
    hideError();
    resultContainer.classList.add('hidden');
    loadingSpinner.classList.remove('hidden');
    btnSubmit.disabled = true;
    btnSubmit.classList.add('opacity-70');

    try {
      const apiUrl = `${currentApiBase.replace(/\/$/, '')}/api/analyze`;
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify({ url: targetUrl })
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ detail: 'Lỗi kết nối máy chủ' }));
        throw new Error(errorData.detail || 'Không thể bóc tách liên kết');
      }

      const data = await response.json();
      currentMediaData = data;
      renderResult(data);
      saveToHistory(data);
      // Tự động đọc nội dung bên trong video ngầm ngay khi có dữ liệu
      prefetchVideoContentAnalysis(data);

    } catch (err) {
      console.error('Fetch error:', err);
      showError(err.message || 'Không thể phân tích video. Vui lòng kiểm tra lại đường dẫn hoặc cấu hình API.');
    } finally {
      loadingSpinner.classList.add('hidden');
      btnSubmit.disabled = false;
      btnSubmit.classList.remove('opacity-70');
    }
  }

  // --- Render Result Card ---
  function renderResult(data) {
    resThumbnail.src = data.thumbnail || 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=500&auto=format&fit=crop&q=60';
    resDuration.textContent = data.duration_str || 'Video';
    resTitle.textContent = data.title;
    resAuthor.querySelector('span').textContent = data.author || 'Tác giả';

    const platform = detectPlatform(data.url) || { name: data.platform.toUpperCase(), color: 'blue' };
    resPlatformBadge.textContent = platform.name;

    if (playerSectionTitle) playerSectionTitle.textContent = 'Cửa Sổ Xem Trước Video MP4';
    if (inlinePhotoGallery) inlinePhotoGallery.classList.add('hidden');
    if (tabFilterImages) tabFilterImages.classList.add('hidden');

    const firstVideoFormat = data.formats.find((f) => f.type === 'video' && (f.direct_url || f.proxy_url));
    const firstAudioFormat = data.formats.find((f) => f.type === 'audio' && (f.direct_url || f.proxy_url));
    const streamTarget = firstVideoFormat || firstAudioFormat;

    if (streamTarget) {
      currentDirectStreamUrl = streamTarget.direct_url || streamTarget.proxy_url;
      // Dùng proxy stream qua /api/stream để hỗ trợ Range seeking, ghép DASH audio và Referer chuẩn
      let streamUrl = `${currentApiBase.replace(/\/$/, '')}/api/stream?url=${encodeURIComponent(currentDirectStreamUrl)}`;
      if (streamTarget.audio_url) {
        streamUrl += `&audio_url=${encodeURIComponent(streamTarget.audio_url)}`;
      }
      if (streamTarget.id === 'tiktok-video' || (streamTarget.direct_url && streamTarget.direct_url.includes('is_slideshow=1'))) {
        streamUrl += `&is_slideshow=1`;
      }
      inlineVideoPlayer.src = streamUrl;
      inlineVideoPlayer.load();

      const dur = data.duration_seconds || 30;
      segmentCounter = 1;
      segments = [
        { id: 1, start: 0, end: Math.min(dur, 30) }
      ];
      renderSegments();
    }

    renderFormats();
    resultContainer.classList.remove('hidden');

    if (window.lucide) {
      window.lucide.createIcons();
    }

    resultContainer.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function showPhoto(idx) {
    if (!currentMediaData || !currentMediaData.images || currentMediaData.images.length === 0) return;
    if (idx < 0) idx = currentMediaData.images.length - 1;
    if (idx >= currentMediaData.images.length) idx = 0;
    currentPhotoIndex = idx;
    if (photoGalleryImg) photoGalleryImg.src = currentMediaData.images[currentPhotoIndex];
    if (photoCounter) photoCounter.textContent = `${currentPhotoIndex + 1} / ${currentMediaData.images.length}`;
  }

  if (btnPhotoPrev) {
    btnPhotoPrev.addEventListener('click', () => showPhoto(currentPhotoIndex - 1));
  }
  if (btnPhotoNext) {
    btnPhotoNext.addEventListener('click', () => showPhoto(currentPhotoIndex + 1));
  }

  // Time display on player
  inlineVideoPlayer.addEventListener('timeupdate', () => {
    const cur = secondsToTimeCode(inlineVideoPlayer.currentTime);
    const dur = secondsToTimeCode(inlineVideoPlayer.duration || currentMediaData?.duration_seconds || 0);
    playerTimeDisplay.textContent = `${cur} / ${dur}`;
  });

  // --- Real-time Input Validation ---
  inputUrl.addEventListener('input', () => {
    const text = inputUrl.value.trim();
    btnClearUrl.classList.toggle('hidden', text.length === 0);

    const platform = detectPlatform(text);
    if (platform) {
      platformIndicator.classList.remove('hidden');
      platformText.textContent = `Phát hiện: ${platform.name} (${platform.badge})`;
    } else {
      platformIndicator.classList.add('hidden');
    }
  });

  btnClearUrl.addEventListener('click', () => {
    inputUrl.value = '';
    btnClearUrl.classList.add('hidden');
    platformIndicator.classList.add('hidden');
    inputUrl.focus();
  });

  btnPasteUrl.addEventListener('click', async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.readText) {
        const text = await navigator.clipboard.readText();
        if (text) {
          inputUrl.value = text.trim();
          inputUrl.dispatchEvent(new Event('input'));
          showNotification('Đã dán liên kết từ bộ nhớ tạm');
        }
      } else {
        inputUrl.focus();
      }
    } catch {
      inputUrl.focus();
    }
  });

  // --- Format Filter Tabs & Cards ---
  formatTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      formatTabs.forEach((t) => {
        t.classList.remove('bg-blue-600', 'text-white');
        t.classList.add('bg-slate-800', 'text-slate-400');
      });
      tab.classList.add('bg-blue-600', 'text-white');
      tab.classList.remove('bg-slate-800', 'text-slate-400');

      currentFilter = tab.getAttribute('data-filter');
      renderFormats();
    });
  });

  function renderFormats() {
    if (!currentMediaData || !currentMediaData.formats) return;

    formatsGrid.innerHTML = '';
    const formats = currentMediaData.formats.filter((f) => {
      if (currentFilter === 'video') return f.type === 'video';
      if (currentFilter === 'audio') return f.type === 'audio';
      if (currentFilter === 'image') return f.type === 'image';
      return true;
    });

    if (formats.length === 0) {
      formatsGrid.innerHTML = `
        <div class="col-span-full py-8 text-center text-slate-500 text-xs">
          Không có định dạng nào phù hợp với bộ lọc đã chọn.
        </div>
      `;
      return;
    }

    formats.forEach((fmt) => {
      const isAudio = fmt.type === 'audio';
      const isImage = fmt.type === 'image';
      const isNoWm = fmt.id.includes('nowatermark') || fmt.id.includes('nowm');
      const targetDownloadUrl = fmt.proxy_url || fmt.direct_url;

      const card = document.createElement('div');
      card.className = 'glass-card rounded-xl p-3.5 flex items-center justify-between gap-3 transition-all';

      const iconType = isAudio ? 'music' : (isImage ? 'image' : 'video');
      const iconColor = isAudio ? 'bg-amber-500/10 text-amber-400' : (isImage ? 'bg-purple-500/10 text-purple-400' : (isNoWm ? 'bg-emerald-500/10 text-emerald-400' : 'bg-blue-500/10 text-blue-400'));
      const badgeHtml = isImage 
        ? '<span class="px-1.5 py-0.2 text-[9px] font-extrabold bg-purple-500/20 text-purple-300 rounded border border-purple-500/30">ẢNH GỐC</span>'
        : (isNoWm ? '<span class="px-1.5 py-0.2 text-[9px] font-extrabold bg-emerald-500/20 text-emerald-300 rounded border border-emerald-500/30">NO-LOGO</span>' : '');

      card.innerHTML = `
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-10 h-10 rounded-lg ${iconColor} flex items-center justify-center shrink-0">
            <i data-lucide="${iconType}" class="w-5 h-5"></i>
          </div>
          <div class="min-w-0">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="text-sm font-bold text-white truncate">${fmt.quality}</span>
              ${badgeHtml}
            </div>
            <div class="flex items-center gap-2 text-[11px] text-slate-400 mt-0.5">
              <span>Định dạng: <strong class="uppercase text-slate-300">${fmt.ext}</strong></span>
              ${fmt.filesize_str ? `<span>• ${fmt.filesize_str}</span>` : ''}
            </div>
          </div>
        </div>

        <div class="flex items-center gap-1.5 shrink-0">
          <button 
            type="button" 
            data-url="${targetDownloadUrl}" 
            class="btn-copy-format p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors" 
            title="Sao chép link tải"
          >
            <i data-lucide="copy" class="w-4 h-4"></i>
          </button>

          <button 
            type="button" 
            data-url="${targetDownloadUrl}" 
            data-title="${encodeURIComponent(currentMediaData.title || 'media')}"
            data-ext="${fmt.ext}"
            data-quality="${encodeURIComponent(fmt.quality)}"
            data-size="${fmt.filesize_str || ''}"
            class="btn-trigger-download px-3 py-1.5 text-xs font-bold rounded-lg ${isImage ? 'bg-purple-600 hover:bg-purple-500' : (isAudio ? 'bg-amber-600 hover:bg-amber-500' : 'bg-blue-600 hover:bg-blue-500')} text-white flex items-center gap-1.5 shadow-md transition-transform active:scale-95"
          >
            <i data-lucide="download" class="w-3.5 h-3.5"></i>
            <span>Tải về</span>
          </button>
        </div>
      `;

      formatsGrid.appendChild(card);
    });

    if (window.lucide) {
      window.lucide.createIcons();
    }

    document.querySelectorAll('.btn-copy-format').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const urlToCopy = btn.getAttribute('data-url');
        if (urlToCopy) {
          await navigator.clipboard.writeText(urlToCopy);
          showNotification('Đã sao chép link tải trực tiếp vào bộ nhớ tạm');
        }
      });
    });

    // Mở hộp thoại sửa tên trước khi tải về
    document.querySelectorAll('.btn-trigger-download').forEach((btn) => {
      btn.addEventListener('click', () => {
        const url = btn.getAttribute('data-url');
        const rawTitle = decodeURIComponent(btn.getAttribute('data-title') || 'video');
        const ext = btn.getAttribute('data-ext') || 'mp4';
        const quality = decodeURIComponent(btn.getAttribute('data-quality') || 'Video');
        const size = btn.getAttribute('data-size') || '';

        openRenameDialog({
          url: url,
          rawTitle: rawTitle,
          ext: ext,
          quality: quality,
          filesize_str: size,
          isTrim: false
        });
      });
    });
  }

  // --- VIETNAMESE ACCENT REMOVAL & FILE/FOLDER SUGGESTION UTILS ---
  function removeVietnameseAccents(str) {
    if (!str) return '';
    return str
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd').replace(/Đ/g, 'D')
      .replace(/[^a-zA-Z0-9\s]/g, ' ')
      .trim();
  }

  // Gợi ý tên file: Tiếng Việt không dấu không cách
  function generateNoSpaceNoAccentTitle(rawTitle) {
    if (!rawTitle) return 'Video';
    let clean = rawTitle.replace(/#\S+/g, ' ').replace(/https?:\/\/\S+/g, ' ');
    let noAccents = removeVietnameseAccents(clean);
    let words = noAccents.split(/\s+/).filter(w => w.length > 0);
    if (words.length === 0) return 'Video';
    let pascal = words.map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join('');
    return pascal.substring(0, 80) || 'Video';
  }

  // Đề xuất cấp độ lưu vào thư mục dạng: Lớp\Môn\Chủ đề\Vấn đề\Chuyên đề
  function generateSuggestedHierarchy(rawTitle) {
    if (!rawTitle) {
      return { 
        lop: 'LopChung', 
        mon: 'KienThuc', 
        chuDe: 'TongQuan', 
        vanDe: 'LyThuyet', 
        chuyenDe: 'ChuyenDe1', 
        fullPath: 'LopChung\\KienThuc\\TongQuan\\LyThuyet\\ChuyenDe1' 
      };
    }
    
    const tClean = removeVietnameseAccents(rawTitle.toLowerCase());

    // 1. {Lop}
    let lop = 'LopChung';
    if (tClean.includes('lop 12') || tClean.includes('lop12') || tClean.includes('khoi 12') || tClean.includes('grade 12') || tClean.includes('thpt') || tClean.includes('thi tot nghiep') || tClean.includes('dai hoc quoc gia')) {
      lop = 'Lop12';
    } else if (tClean.includes('lop 11') || tClean.includes('lop11') || tClean.includes('khoi 11') || tClean.includes('grade 11')) {
      lop = 'Lop11';
    } else if (tClean.includes('lop 10') || tClean.includes('lop10') || tClean.includes('khoi 10') || tClean.includes('grade 10') || tClean.includes('vao 10')) {
      lop = 'Lop10';
    } else if (tClean.includes('lop 9') || tClean.includes('lop9') || tClean.includes('khoi 9') || tClean.includes('thcs')) {
      lop = 'Lop9';
    } else if (tClean.includes('lop 8') || tClean.includes('lop8')) {
      lop = 'Lop8';
    } else if (tClean.includes('lop 7') || tClean.includes('lop7')) {
      lop = 'Lop7';
    } else if (tClean.includes('lop 6') || tClean.includes('lop6')) {
      lop = 'Lop6';
    } else if (tClean.includes('lop 5') || tClean.includes('lop5') || tClean.includes('tieu hoc') || tClean.includes('primary')) {
      lop = 'Lop5';
    } else if (tClean.includes('lop 4') || tClean.includes('lop4')) {
      lop = 'Lop4';
    } else if (tClean.includes('lop 3') || tClean.includes('lop3')) {
      lop = 'Lop3';
    } else if (tClean.includes('lop 2') || tClean.includes('lop2')) {
      lop = 'Lop2';
    } else if (tClean.includes('lop 1') || tClean.includes('lop1')) {
      lop = 'Lop1';
    } else if (tClean.includes('dai hoc') || tClean.includes('sinh vien')) {
      lop = 'DaiHoc';
    }

    // 2. {Mon}
    let mon = 'KienThuc';
    const subjects = [
      { name: 'Toan', kws: ['toan', 'toanhoc', 'hinh hoc', 'giai tich', 'dai so', 'xac suat', 'dao ham', 'tich phan', 'luong giac', 'ham so', 'bat dang thuc'] },
      { name: 'TiengAnh', kws: ['tieng anh', 'english', 'ielts', 'toeic', 'grammar', 'vocabulary', 'speaking', 'listening', 'tuhoctienganh', 'hoctienganh', 'tienganhgiaotiep'] },
      { name: 'VatLy', kws: ['vat ly', 'vat li', 'co hoc', 'quang hoc', 'dien xoay chieu', 'nhiet hoc', 'song co', 'dao dong', 'song anh sang'] },
      { name: 'HoaHoc', kws: ['hoa hoc', 'hoa vo co', 'hoa huu co', 'este', 'axit', 'kim loai', 'phi kim', 'phan ung'] },
      { name: 'SinhHoc', kws: ['sinh hoc', 'di truyen', 'te bao', 'adn', 'sinh thai', 'tien hoa'] },
      { name: 'TinHoc', kws: ['tin hoc', 'lap trinh', 'python', 'javascript', 'excel', 'word', 'powerpoint', 'cntt', 'code', 'vlookup', 'html', 'css'] },
      { name: 'NguVan', kws: ['ngu van', 'van hoc', 'tap lam van', 'nghi luan', 'tac pham', 'tho', 'truyen'] },
      { name: 'LichSu', kws: ['lich su', 'su viet nam', 'the chien', 'khang chien'] },
      { name: 'DiaLy', kws: ['dia ly', 'dia li', 'khi hau', 'dia hinh', 'dan cu'] },
      { name: 'KyNang', kws: ['ky nang', 'tu duy', 'phat trien', 'thu thuat', 'meo vat', 'tu hoc'] },
      { name: 'AmNhac', kws: ['am nhac', 'guitar', 'piano', 'cover', 'ca khuc', 'hat', 'remix'] }
    ];
    for (const sub of subjects) {
      if (sub.kws.some(kw => tClean.includes(kw))) {
        mon = sub.name;
        break;
      }
    }

    // 3. {ChuDe}
    let chuDe = 'TongQuan';
    if (mon === 'TiengAnh') {
      if (tClean.includes('tu vung') || tClean.includes('vocabulary') || tClean.includes('topic') || tClean.includes('word')) chuDe = 'TuVung';
      else if (tClean.includes('ngu phap') || tClean.includes('grammar') || tClean.includes('thi ')) chuDe = 'NguPhap';
      else if (tClean.includes('phat am') || tClean.includes('speaking') || tClean.includes('giao tiep') || tClean.includes('hoi thoai')) chuDe = 'GiaoTiep';
      else if (tClean.includes('doc hieu') || tClean.includes('reading') || tClean.includes('bai doc')) chuDe = 'DocHieu';
      else if (tClean.includes('listening') || tClean.includes('nghe')) chuDe = 'LuyenNghe';
      else chuDe = 'TiengAnhGiaoTiep';
    } else if (mon === 'Toan') {
      if (tClean.includes('ham so') || tClean.includes('cuc tri') || tClean.includes('dong bien')) chuDe = 'HamSo';
      else if (tClean.includes('hinh hoc') || tClean.includes('khong gian') || tClean.includes('khoang cach')) chuDe = 'HinhHoc';
      else if (tClean.includes('tich phan') || tClean.includes('nguyen ham')) chuDe = 'TichPhan';
      else if (tClean.includes('xac suat') || tClean.includes('to hop')) chuDe = 'XacSuat';
      else if (tClean.includes('luong giac')) chuDe = 'LuongGiac';
      else chuDe = 'DaiSo';
    } else if (mon === 'VatLy') {
      if (tClean.includes('dao dong') || tClean.includes('con lac')) chuDe = 'DaoDongCo';
      else if (tClean.includes('dien') || tClean.includes('mach')) chuDe = 'DienXoayChieu';
      else if (tClean.includes('song')) chuDe = 'SongCo';
      else if (tClean.includes('quang')) chuDe = 'QuangHoc';
      else chuDe = 'CoHoc';
    } else if (mon === 'TinHoc') {
      if (tClean.includes('excel') || tClean.includes('vlookup')) chuDe = 'Excel';
      else if (tClean.includes('python')) chuDe = 'Python';
      else if (tClean.includes('word')) chuDe = 'Word';
      else chuDe = 'LapTrinh';
    } else {
      chuDe = 'KienThucChung';
    }

    // 4. {VanDe}
    let vanDe = 'LyThuyet';
    const issues = [
      { name: 'LyThuyet', kws: ['ly thuyet', 'kien thuc', 'dinh ly', 'khai niem', 'cong thuc'] },
      { name: 'BaiTap', kws: ['bai tap', 'giai de', 'chua de', 'luyen thi', 'vi du', 'luyen tap'] },
      { name: 'OnThi', kws: ['on thi', 'on tap', 'tong on', 'cap toc', 'thpt quoc gia', 'tot nghiep'] },
      { name: 'CucTri', kws: ['cuc tri', 'gia tri lon nhat', 'gia tri nho nhat', 'max min'] },
      { name: 'DocHieu', kws: ['doc hieu', 'bai doc', 'reading'] },
      { name: 'GiaoTiep', kws: ['giao tiep', 'speaking', 'listening', 'phat am', 'hoi thoai'] },
      { name: 'MeoNhanh', kws: ['meo', 'tips', 'thu thuat', 'tinh nhanh', 'cach lam', 'huong dan'] }
    ];
    for (const iss of issues) {
      if (iss.kws.some(kw => tClean.includes(kw))) {
        vanDe = iss.name;
        break;
      }
    }

    // 5. {ChuyenDe}
    let chuyenDe = 'ChuyenDe1';
    const mPart = tClean.match(/\b(?:part|bai|phan|chuong|tap|so|dang)\s*(\d+)\b/);
    if (mPart) {
      chuyenDe = `Part${mPart[1]}`;
    } else {
      const words = tClean.split(/\s+/).filter(w => w.length > 3 && !['xuhuong', 'tiktok', 'video', 'nhung', 'cua', 'trong', 'theo'].includes(w));
      if (words.length > 0) {
        chuyenDe = words[0].charAt(0).toUpperCase() + words[0].slice(1);
      }
    }

    const fullPath = `${lop}\\${mon}\\${chuDe}\\${vanDe}\\${chuyenDe}`;
    return { lop, mon, chuDe, vanDe, chuyenDe, fullPath };
  }

  // --- GOOGLE DRIVE INTEGRATION MODULE ---
  const GDRIVE_ROOT_FOLDER_NAME = 'App';
  const GDRIVE_SUB_FOLDER_NAME = 'TaiFile';
  const GDRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.profile https://www.googleapis.com/auth/userinfo.email';

  let gDriveToken = localStorage.getItem('TAIMP4MP3_GDRIVE_TOKEN') || null;
  let gDriveTokenExpiresAt = parseInt(localStorage.getItem('TAIMP4MP3_GDRIVE_EXPIRES') || '0', 10);
  let gDriveUser = null;
  try {
    gDriveUser = JSON.parse(localStorage.getItem('TAIMP4MP3_GDRIVE_USER') || 'null');
  } catch {
    gDriveUser = null;
  }
  let gDriveClientId = '895470500244-jgkj4lp49cc81dp1k885uebn3khguchq.apps.googleusercontent.com';
  let googleTokenClient = null;

  function openGdriveAccountModal() {
    if (!modalGdriveAccount) return;
    updateGoogleDriveUI();
    modalGdriveAccount.classList.remove('hidden');
    if (window.lucide) window.lucide.createIcons();
  }

  function closeGdriveAccountModal() {
    if (!modalGdriveAccount) return;
    modalGdriveAccount.classList.add('hidden');
  }

  function updateGoogleDriveUI() {
    const isAuthed = !!gDriveToken && Date.now() < gDriveTokenExpiresAt;

    if (isAuthed && gDriveUser) {
      // Header Button (Logged In State)
      if (headerGdriveLabel) {
        const shortName = gDriveUser.given_name || gDriveUser.name || (gDriveUser.email ? gDriveUser.email.split('@')[0] : 'Đã đăng nhập');
        headerGdriveLabel.textContent = shortName;
        headerGdriveLabel.className = 'text-xs font-bold text-emerald-400 group-hover:text-emerald-300';
      }
      if (btnHeaderGdrive) {
        btnHeaderGdrive.classList.add('bg-emerald-600/20', 'border-emerald-500/50');
        btnHeaderGdrive.classList.remove('bg-slate-800/90', 'hover:bg-slate-700/80', 'border-slate-700/80');
        btnHeaderGdrive.title = `Đã đăng nhập: ${gDriveUser.email || gDriveUser.name} (Bấm để quản lý tài khoản)`;
      }
      if (headerAuthIconContainer) headerAuthIconContainer.classList.add('hidden');
      if (headerUserAvatar) {
        headerUserAvatar.src = gDriveUser.picture || 'https://www.gravatar.com/avatar/?d=mp';
        headerUserAvatar.classList.remove('hidden');
      }
      if (headerAuthStatusDot) headerAuthStatusDot.classList.remove('hidden');

      // Modal Account Views
      if (modalGdriveConnectedView) modalGdriveConnectedView.classList.remove('hidden');
      if (modalGdriveLoginView) modalGdriveLoginView.classList.add('hidden');
      if (modalGdriveUserAvatar) modalGdriveUserAvatar.src = gDriveUser.picture || 'https://www.gravatar.com/avatar/?d=mp';
      if (modalGdriveUserName) modalGdriveUserName.textContent = gDriveUser.name || 'Tài khoản Google';
      if (modalGdriveUserEmail) modalGdriveUserEmail.textContent = gDriveUser.email || '';

      // Settings Modal Badge
      if (gdriveBadgeStatus) {
        gdriveBadgeStatus.textContent = 'Đã đăng nhập';
        gdriveBadgeStatus.className = 'px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30';
      }
      if (gdriveUserCard) {
        gdriveUserCard.classList.remove('hidden');
        if (gdriveUserAvatar) gdriveUserAvatar.src = gDriveUser.picture || 'https://www.gravatar.com/avatar/?d=mp';
        if (gdriveUserName) gdriveUserName.textContent = gDriveUser.name || 'Tài khoản Google';
        if (gdriveUserEmail) gdriveUserEmail.textContent = gDriveUser.email || '';
      }
      if (gdriveAuthForm) gdriveAuthForm.classList.add('hidden');

    } else {
      // Header Button (Logged Out State: "Đăng nhập")
      if (headerGdriveLabel) {
        headerGdriveLabel.textContent = 'Đăng nhập';
        headerGdriveLabel.className = 'text-xs font-semibold text-slate-200 group-hover:text-white';
      }
      if (btnHeaderGdrive) {
        btnHeaderGdrive.classList.remove('bg-emerald-600/20', 'border-emerald-500/50');
        btnHeaderGdrive.classList.add('bg-slate-800/90', 'hover:bg-slate-700/80', 'border-slate-700/80');
        btnHeaderGdrive.title = 'Đăng nhập tài khoản Google để lưu file vào Google Drive (App\\TaiFile)';
      }
      if (headerAuthIconContainer) headerAuthIconContainer.classList.remove('hidden');
      if (headerUserAvatar) headerUserAvatar.classList.add('hidden');
      if (headerAuthStatusDot) headerAuthStatusDot.classList.add('hidden');

      // Modal Account Views
      if (modalGdriveConnectedView) modalGdriveConnectedView.classList.add('hidden');
      if (modalGdriveLoginView) modalGdriveLoginView.classList.remove('hidden');

      // Settings Modal Badge
      if (gdriveBadgeStatus) {
        gdriveBadgeStatus.textContent = 'Chưa đăng nhập';
        gdriveBadgeStatus.className = 'px-2 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-400 border border-slate-700';
      }
      if (gdriveUserCard) gdriveUserCard.classList.add('hidden');
      if (gdriveAuthForm) gdriveAuthForm.classList.remove('hidden');
    }

    if (inputGdriveClientId) {
      inputGdriveClientId.value = gDriveClientId;
    }
    if (inputModalClientId) {
      inputModalClientId.value = gDriveClientId;
    }
  }

  // Lấy thông tin người dùng từ Google
  async function fetchGoogleUserInfo(token) {
    try {
      const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const user = await res.json();
        gDriveUser = user;
        localStorage.setItem('TAIMP4MP3_GDRIVE_USER', JSON.stringify(user));
        return user;
      }
    } catch (e) {
      console.warn('Không thể lấy thông tin người dùng Google:', e);
    }
    return null;
  }

  // Khởi tạo hoặc yêu cầu quyền truy cập Google Drive Token
  function requestGoogleDriveAuth(callback) {
    const clientId = gDriveClientId;

    if (typeof google === 'undefined' || !google.accounts || !google.accounts.oauth2) {
      showNotification('Đang nạp thư viện Google Identity Services, vui lòng thử lại sau 2 giây...', 'info');
      return;
    }

    googleTokenClient = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: GDRIVE_SCOPE,
      callback: async (tokenResponse) => {
        if (tokenResponse.error) {
          showNotification('Lỗi đăng nhập Google: ' + (tokenResponse.error_description || tokenResponse.error), 'error');
          return;
        }

        gDriveToken = tokenResponse.access_token;
        const expiresIn = parseInt(tokenResponse.expires_in || '3500', 10);
        gDriveTokenExpiresAt = Date.now() + (expiresIn - 60) * 1000;

        localStorage.setItem('TAIMP4MP3_GDRIVE_TOKEN', gDriveToken);
        localStorage.setItem('TAIMP4MP3_GDRIVE_EXPIRES', gDriveTokenExpiresAt.toString());

        await fetchGoogleUserInfo(gDriveToken);
        updateGoogleDriveUI();
        closeGdriveAccountModal();
        showNotification(`🎉 Đã đăng nhập Gmail thành công! App đã có quyền lưu file vào Google Drive (App\\TaiFile)`, 'success');

        if (typeof callback === 'function') {
          callback(gDriveToken);
        }
      }
    });

    googleTokenClient.requestAccessToken({ prompt: '' });
  }

  function logoutGoogleDrive() {
    if (gDriveToken && typeof google !== 'undefined' && google.accounts && google.accounts.oauth2) {
      try {
        google.accounts.oauth2.revoke(gDriveToken, () => {});
      } catch {}
    }
    gDriveToken = null;
    gDriveTokenExpiresAt = 0;
    gDriveUser = null;
    localStorage.removeItem('TAIMP4MP3_GDRIVE_TOKEN');
    localStorage.removeItem('TAIMP4MP3_GDRIVE_EXPIRES');
    localStorage.removeItem('TAIMP4MP3_GDRIVE_USER');
    updateGoogleDriveUI();
    showNotification('Đã ngắt kết nối với Google Drive');
  }

  // Tìm hoặc tạo một thư mục đơn lẻ trên Google Drive
  async function findOrCreateDriveFolder(token, parentId, folderName) {
    const safeName = folderName.replace(/['\\]/g, '');
    const query = `'${parentId}' in parents and name = '${safeName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
    const searchUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}&fields=files(id,name)&spaces=drive`;

    const searchRes = await fetch(searchUrl, {
      headers: { Authorization: `Bearer ${token}` }
    });

    if (searchRes.ok) {
      const data = await searchRes.json();
      if (data.files && data.files.length > 0) {
        return data.files[0].id;
      }
    }

    // Không tìm thấy -> Tạo mới
    const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        name: safeName,
        mimeType: 'application/vnd.google-apps.folder',
        parents: [parentId]
      })
    });

    if (!createRes.ok) {
      const errTxt = await createRes.text();
      throw new Error(`Không thể tạo thư mục '${safeName}': ${errTxt}`);
    }

    const created = await createRes.json();
    return created.id;
  }

  // Tự động kiểm tra và tạo chuỗi phân cấp thư mục App\TaiFile\{Lop n}\{ChuDe}\{VanDe}\ChuyenDe
  async function ensureDriveHierarchy(token, customPath, onStepProgress) {
    // 1. Gốc: App
    onStepProgress('Kiểm tra thư mục gốc App...');
    const appId = await findOrCreateDriveFolder(token, 'root', GDRIVE_ROOT_FOLDER_NAME);

    // 2. Thư mục con: TaiFile
    onStepProgress('Kiểm tra thư mục con TaiFile...');
    const taiFileId = await findOrCreateDriveFolder(token, appId, GDRIVE_SUB_FOLDER_NAME);

    // 3. Phân cấp người dùng nhập: e.g. Lop12\TiengAnh\TuVung\Part1
    let currentParentId = taiFileId;
    const segments = customPath
      .split(/[\\/]+/)
      .map(s => s.trim())
      .filter(Boolean);

    for (const seg of segments) {
      onStepProgress(`Kiểm tra / tạo thư mục: ${seg}...`);
      currentParentId = await findOrCreateDriveFolder(token, currentParentId, seg);
    }

    return currentParentId;
  }

  // Upload file media lên Google Drive với Resumable Upload và thanh tiến trình thời gian thực
  async function uploadMediaBlobToDrive(token, folderId, filename, mediaUrl, mimeType, onProgress) {
    onProgress(15, 'Đang tải dữ liệu tệp từ máy chủ...');
    const fetchRes = await fetch(mediaUrl);
    if (!fetchRes.ok) {
      throw new Error(`Không thể tải dữ liệu video/audio (HTTP ${fetchRes.status})`);
    }
    const blob = await fetchRes.blob();
    const totalBytes = blob.size;

    onProgress(30, 'Khởi tạo luồng lưu trữ trên Google Drive...');

    const initRes = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': mimeType,
        'X-Upload-Content-Length': totalBytes.toString()
      },
      body: JSON.stringify({
        name: filename,
        parents: [folderId]
      })
    });

    if (!initRes.ok) {
      const errTxt = await initRes.text();
      throw new Error(`Khởi tạo tải lên Drive thất bại: ${errTxt}`);
    }

    const uploadUrl = initRes.headers.get('Location');
    if (!uploadUrl) {
      throw new Error('Google Drive không trả về URL tải lên resumable');
    }

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', uploadUrl, true);
      xhr.setRequestHeader('Content-Type', mimeType);

      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) {
          const rawPercent = Math.round((e.loaded / e.total) * 65);
          const displayPercent = 30 + rawPercent;
          const mbUploaded = (e.loaded / (1024 * 1024)).toFixed(1);
          const mbTotal = (e.total / (1024 * 1024)).toFixed(1);
          onProgress(displayPercent, `Đang tải lên Drive: ${mbUploaded}MB / ${mbTotal}MB (${Math.round((e.loaded / e.total) * 100)}%)...`);
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const data = JSON.parse(xhr.responseText);
            resolve(data);
          } catch {
            resolve({ id: 'uploaded' });
          }
        } else {
          reject(new Error(`Tải lên Drive thất bại với mã HTTP ${xhr.status}: ${xhr.responseText}`));
        }
      };

      xhr.onerror = () => reject(new Error('Mất kết nối mạng khi tải lên Google Drive'));
      xhr.send(blob);
    });
  }

  // --- Hộp Thoại Sửa Tên & Tải Xuống / Lưu Google Drive (Rename Download Modal) ---
  function sanitizeFilename(name) {
    if (!name) return 'video';
    return name
      .replace(/[\n\r]+/g, ' ')
      .replace(/[\\/*?:"<>|]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .substring(0, 100) || 'video';
  }

  let currentTitleModeIsUnaccent = true;
  let unaccentSuggestedTitle = '';
  let rawSanitizedTitle = '';

  // --- Đọc & Phân Tích Nội Dung Thực Tế Bên Trong Video ---
  const videoContentAnalysisCache = {}; // { [url]: { status: 'loading'|'done'|'error', promise, result } }
  let userEditedFilenameInModal = false;
  let userEditedPathInModal = false;

  const contentAnalysisBox = document.getElementById('video-content-analysis-box');
  const contentAnalysisSpinner = document.getElementById('content-analysis-spinner');
  const contentAnalysisStatus = document.getElementById('content-analysis-status');
  const contentAnalysisPreview = document.getElementById('content-analysis-preview');
  const btnReanalyzeContent = document.getElementById('btn-reanalyze-content');
  const inputGeminiApiKey = document.getElementById('input-gemini-api-key');

  if (inputRenameFilename) {
    inputRenameFilename.addEventListener('input', () => {
      userEditedFilenameInModal = true;
    });
  }
  if (inputGdrivePath) {
    inputGdrivePath.addEventListener('input', () => {
      userEditedPathInModal = true;
    });
  }

  function getMediaSourcesForAnalysis(mediaData, options) {
    const firstVideo = mediaData?.formats?.find((f) => f.type === 'video' && (f.direct_url || f.proxy_url));
    const firstAudio = mediaData?.formats?.find((f) => f.type === 'audio' && (f.direct_url || f.proxy_url));
    const mediaUrl =
      (options && options.directUrl) ||
      (firstVideo && (firstVideo.direct_url || firstVideo.proxy_url)) ||
      (firstAudio && (firstAudio.direct_url || firstAudio.proxy_url)) ||
      '';
    const audioUrl =
      (options && options.audioUrl) ||
      (firstVideo && firstVideo.audio_url) ||
      (firstAudio && (firstAudio.direct_url || firstAudio.proxy_url)) ||
      '';
    return {
      url: mediaData?.url || '',
      media_url: mediaUrl,
      audio_url: audioUrl,
      duration_seconds: mediaData?.duration_seconds || null,
    };
  }

  function prefetchVideoContentAnalysis(mediaData, force = false, options = null) {
    if (!mediaData || !mediaData.url) return null;
    const key = mediaData.url;
    if (!force && videoContentAnalysisCache[key]) {
      return videoContentAnalysisCache[key].promise;
    }

    const sources = getMediaSourcesForAnalysis(mediaData, options);
    const geminiKey = localStorage.getItem('TAIMP4MP3_GEMINI_API_KEY') || '';
    const apiUrl = `${currentApiBase.replace(/\/$/, '')}/api/analyze-content`;

    const promise = fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({
        url: sources.url,
        media_url: sources.media_url,
        audio_url: sources.audio_url,
        duration_seconds: sources.duration_seconds,
        gemini_api_key: geminiKey || null,
      }),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return await res.json();
      })
      .then((result) => {
        videoContentAnalysisCache[key] = { status: 'done', promise, result };
        return result;
      })
      .catch((err) => {
        console.warn('[ContentAnalyze] Error:', err);
        const failRes = {
          success: false,
          source: 'error',
          source_label: 'Không thể đọc nội dung video lúc này',
          transcript_preview: '',
          suggested_filename: '',
          hierarchy: null,
        };
        videoContentAnalysisCache[key] = { status: 'error', promise, result: failRes };
        return failRes;
      });

    videoContentAnalysisCache[key] = { status: 'loading', promise, result: null };
    return promise;
  }

  function renderContentAnalysisState(state, result) {
    if (!contentAnalysisBox) return;
    if (state === 'loading') {
      contentAnalysisSpinner?.classList.remove('hidden');
      btnReanalyzeContent?.classList.add('hidden');
      contentAnalysisPreview?.classList.add('hidden');
      if (contentAnalysisStatus) {
        contentAnalysisStatus.textContent = 'Đang nghe giọng nói & đọc nội dung bên trong video...';
        contentAnalysisStatus.className = 'text-[11px] font-bold text-indigo-300 truncate';
      }
      return;
    }

    contentAnalysisSpinner?.classList.add('hidden');
    btnReanalyzeContent?.classList.remove('hidden');

    if (result && result.success) {
      const icon = result.source === 'gemini_multimodal' ? '🤖' : (result.source === 'subtitles' ? '📝' : '🎤');
      if (contentAnalysisStatus) {
        contentAnalysisStatus.textContent = `${icon} ${result.source_label || 'Đã phân tích nội dung video'}`;
        contentAnalysisStatus.className = 'text-[11px] font-bold text-emerald-400 truncate';
      }
      if (contentAnalysisPreview && result.transcript_preview) {
        contentAnalysisPreview.textContent = `"${result.transcript_preview}"`;
        contentAnalysisPreview.classList.remove('hidden');
      }
    } else {
      if (contentAnalysisStatus) {
        contentAnalysisStatus.textContent = `ℹ️ ${(result && result.source_label) || 'Video không có lời thoại rõ ràng'}`;
        contentAnalysisStatus.className = 'text-[11px] font-bold text-amber-300 truncate';
      }
      if (contentAnalysisPreview) {
        contentAnalysisPreview.textContent = 'Mẹo: Thêm Gemini API Key trong Cài đặt để AI xem trực tiếp hình ảnh/chữ trên bảng trong video không lời.';
        contentAnalysisPreview.classList.remove('hidden');
      }
    }
  }

  function applyContentAnalysisToModal(result) {
    if (!result || !result.success) return;
    if (result.suggested_filename) {
      unaccentSuggestedTitle = result.suggested_filename;
      if (!userEditedFilenameInModal && currentTitleModeIsUnaccent && inputRenameFilename) {
        inputRenameFilename.value = result.suggested_filename;
      }
    }
    if (result.hierarchy && result.hierarchy.fullPath) {
      if (!userEditedPathInModal && inputGdrivePath) {
        inputGdrivePath.value = result.hierarchy.fullPath;
      }
    }
  }

  if (btnReanalyzeContent) {
    btnReanalyzeContent.addEventListener('click', () => {
      if (!currentMediaData) return;
      userEditedFilenameInModal = false;
      userEditedPathInModal = false;
      renderContentAnalysisState('loading');
      const p = prefetchVideoContentAnalysis(currentMediaData, true, currentPendingDownload);
      if (p) {
        p.then((res) => {
          renderContentAnalysisState('done', res);
          applyContentAnalysisToModal(res);
        });
      }
    });
  }

  function openRenameDialog(options) {
    currentPendingDownload = options;
    userEditedFilenameInModal = false;
    userEditedPathInModal = false;

    rawSanitizedTitle = sanitizeFilename(options.rawTitle);
    unaccentSuggestedTitle = 'NoiDungVideo';

    // Mặc định chờ nội dung video (chỉ dùng fallback nếu video không có lời thoại)
    currentTitleModeIsUnaccent = true;
    inputRenameFilename.value = '';
    inputRenameFilename.placeholder = 'Đang đọc nội dung video...';
    if (labelToggleTitleMode) labelToggleTitleMode.textContent = 'Dùng tiêu đề gốc';

    if (inputGdrivePath) {
      inputGdrivePath.value = 'LopChung\\KienThuc\\TongQuan\\LyThuyet\\ChuyenDe1';
    }

    // Kích hoạt hoặc lấy kết quả phân tích nội dung thực tế bên trong video
    if (currentMediaData && currentMediaData.url) {
      const cached = videoContentAnalysisCache[currentMediaData.url];
      if (cached && cached.status === 'done' && cached.result) {
        renderContentAnalysisState('done', cached.result);
        if (cached.result.success) {
          applyContentAnalysisToModal(cached.result);
        } else {
          unaccentSuggestedTitle = generateNoSpaceNoAccentTitle(options.rawTitle);
          inputRenameFilename.value = unaccentSuggestedTitle;
          const hier = generateSuggestedHierarchy(options.rawTitle);
          if (inputGdrivePath) inputGdrivePath.value = hier.fullPath;
        }
      } else {
        renderContentAnalysisState('loading');
        const p = prefetchVideoContentAnalysis(currentMediaData, false, options);
        if (p) {
          p.then((res) => {
            if (!currentPendingDownload) return;
            renderContentAnalysisState('done', res);
            if (res && res.success) {
              applyContentAnalysisToModal(res);
            } else {
              unaccentSuggestedTitle = generateNoSpaceNoAccentTitle(options.rawTitle);
              if (!userEditedFilenameInModal) inputRenameFilename.value = unaccentSuggestedTitle;
              const hier = generateSuggestedHierarchy(options.rawTitle);
              if (!userEditedPathInModal && inputGdrivePath) inputGdrivePath.value = hier.fullPath;
            }
          });
        }
      }
    } else {
      unaccentSuggestedTitle = generateNoSpaceNoAccentTitle(options.rawTitle);
      inputRenameFilename.value = unaccentSuggestedTitle;
      const hier = generateSuggestedHierarchy(options.rawTitle);
      if (inputGdrivePath) inputGdrivePath.value = hier.fullPath;
    }

    labelRenameExt.textContent = `.${options.ext}`;
    renameBadgeExt.textContent = options.ext;
    renameBadgeQuality.textContent = options.quality || 'Chất lượng cao';
    renameBadgeSize.textContent = options.filesize_str ? `• ${options.filesize_str}` : '• Tốc độ cao';

    if (options.ext === 'mp3') {
      renameBadgeIcon.innerHTML = '<i data-lucide="music" class="w-5 h-5 text-amber-400"></i>';
      renameBadgeIcon.className = 'w-10 h-10 rounded-lg bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0';
    } else if (options.ext === 'jpg' || options.ext === 'jpeg') {
      renameBadgeIcon.innerHTML = '<i data-lucide="image" class="w-5 h-5 text-purple-400"></i>';
      renameBadgeIcon.className = 'w-10 h-10 rounded-lg bg-purple-500/15 text-purple-400 flex items-center justify-center shrink-0';
    } else {
      renameBadgeIcon.innerHTML = '<i data-lucide="video" class="w-5 h-5 text-blue-400"></i>';
      renameBadgeIcon.className = 'w-10 h-10 rounded-lg bg-blue-500/15 text-blue-400 flex items-center justify-center shrink-0';
    }

    // Reset progress card
    if (gdriveUploadStatusCard) gdriveUploadStatusCard.classList.add('hidden');
    if (gdriveResultLinkContainer) gdriveResultLinkContainer.classList.add('hidden');
    if (gdriveSuccessIcon) gdriveSuccessIcon.classList.add('hidden');
    if (gdriveProgressSpinner) gdriveProgressSpinner.classList.remove('hidden');
    if (btnSaveToGdrive) btnSaveToGdrive.disabled = false;
    if (btnConfirmDownload) btnConfirmDownload.disabled = false;

    if (window.lucide) {
      window.lucide.createIcons();
    }

    modalRename.classList.remove('hidden');

    setTimeout(() => {
      inputRenameFilename.focus();
      inputRenameFilename.select();
    }, 60);
  }

  function closeRenameDialog() {
    modalRename.classList.add('hidden');
    currentPendingDownload = null;
  }

  btnCloseRename.addEventListener('click', closeRenameDialog);
  btnCancelRename.addEventListener('click', closeRenameDialog);
  modalRename.addEventListener('click', (e) => {
    if (e.target === modalRename) closeRenameDialog();
  });

  // Nút chuyển đổi nhanh tên không dấu / tên gốc
  if (btnToggleUnaccentTitle) {
    btnToggleUnaccentTitle.addEventListener('click', () => {
      currentTitleModeIsUnaccent = !currentTitleModeIsUnaccent;
      if (currentTitleModeIsUnaccent) {
        inputRenameFilename.value = unaccentSuggestedTitle;
        labelToggleTitleMode.textContent = 'Dùng tên gốc';
      } else {
        inputRenameFilename.value = rawSanitizedTitle;
        labelToggleTitleMode.textContent = 'Không dấu không cách';
      }
      inputRenameFilename.focus();
    });
  }

  // Bấm chọn nhanh các tag cấp độ thư mục
  document.querySelectorAll('.tag-hier').forEach((tag) => {
    tag.addEventListener('click', () => {
      if (!inputGdrivePath) return;
      const pos = parseInt(tag.getAttribute('data-segment-pos') || '0', 10);
      const val = tag.getAttribute('data-val') || '';
      let currentSegments = inputGdrivePath.value.trim().split(/[\\/]+/).filter(Boolean);

      const defaultSegs = ['LopChung', 'KienThuc', 'TongQuan', 'LyThuyet', 'ChuyenDe1'];
      while (currentSegments.length < 5) {
        currentSegments.push(defaultSegs[currentSegments.length]);
      }

      currentSegments[pos] = val;
      inputGdrivePath.value = currentSegments.join('\\');
      inputGdrivePath.focus();
    });
  });

  inputRenameFilename.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      btnConfirmDownload.click();
    } else if (e.key === 'Escape') {
      closeRenameDialog();
    }
  });

  // Tải về máy cục bộ
  btnConfirmDownload.addEventListener('click', () => {
    if (!currentPendingDownload) return;

    const customName = sanitizeFilename(inputRenameFilename.value.trim());
    const ext = currentPendingDownload.ext;
    const fullFilename = `${customName}.${ext}`;

    if (currentPendingDownload.isTrim) {
      closeRenameDialog();
      triggerTrimDownload(currentPendingDownload.mediaType, customName);
      return;
    }

    let finalDownloadUrl = currentPendingDownload.url;
    try {
      if (finalDownloadUrl.includes('/api/download')) {
        const u = new URL(finalDownloadUrl, window.location.origin);
        u.searchParams.set('title', customName);
        finalDownloadUrl = u.toString();
      } else {
        finalDownloadUrl = `${currentApiBase.replace(/\/$/, '')}/api/download?url=${encodeURIComponent(finalDownloadUrl)}&title=${encodeURIComponent(customName)}&ext=${ext}`;
      }
    } catch {
      // Giữ nguyên URL
    }

    closeRenameDialog();
    showNotification(`Đang bắt đầu tải về máy: ${fullFilename}`);

    const a = document.createElement('a');
    a.href = finalDownloadUrl;
    a.download = fullFilename;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => a.remove(), 120);
  });

  // Lưu trực tiếp sang Google Drive với kiểm tra & tạo thư mục tự động
  if (btnSaveToGdrive) {
    btnSaveToGdrive.addEventListener('click', async () => {
      if (!currentPendingDownload) return;

      const customName = sanitizeFilename(inputRenameFilename.value.trim());
      const ext = currentPendingDownload.ext;
      const fullFilename = `${customName}.${ext}`;
      const folderPath = (inputGdrivePath && inputGdrivePath.value.trim()) || 'LopChung\\KienThuc\\TongQuan\\LyThuyet\\ChuyenDe1';

      // Kiểm tra đăng nhập Google Drive
      const isAuthed = !!gDriveToken && Date.now() < gDriveTokenExpiresAt;
      if (!isAuthed) {
        requestGoogleDriveAuth((newToken) => {
          // Khi đăng nhập xong, tiếp tục lưu ngay
          executeSaveFileToDrive(newToken, folderPath, fullFilename, ext);
        });
        return;
      }

      await executeSaveFileToDrive(gDriveToken, folderPath, fullFilename, ext);
    });
  }

  async function executeSaveFileToDrive(token, folderPath, fullFilename, ext) {
    if (!currentPendingDownload) return;

    // Hiển thị thanh tiến trình
    gdriveUploadStatusCard.classList.remove('hidden');
    gdriveResultLinkContainer.classList.add('hidden');
    gdriveSuccessIcon.classList.add('hidden');
    gdriveProgressSpinner.classList.remove('hidden');
    btnSaveToGdrive.disabled = true;
    btnConfirmDownload.disabled = true;

    function setProgress(percent, text) {
      gdriveProgressPercent.textContent = `${percent}%`;
      gdriveProgressBar.style.width = `${percent}%`;
      gdriveProgressText.textContent = text;
    }

    try {
      setProgress(5, 'Đang kiểm tra & chuẩn bị thư mục App\\TaiFile...');

      // 1. Kiểm tra và tạo cấu trúc thư mục
      const targetFolderId = await ensureDriveHierarchy(token, folderPath, (stepText) => {
        setProgress(10, stepText);
      });

      // 2. Xác định download URL
      let finalDownloadUrl = currentPendingDownload.url;
      try {
        if (finalDownloadUrl.includes('/api/download')) {
          const u = new URL(finalDownloadUrl, window.location.origin);
          u.searchParams.set('title', fullFilename.replace(/\.[^.]+$/, ''));
          finalDownloadUrl = u.toString();
        } else {
          finalDownloadUrl = `${currentApiBase.replace(/\/$/, '')}/api/download?url=${encodeURIComponent(finalDownloadUrl)}&title=${encodeURIComponent(fullFilename.replace(/\.[^.]+$/, ''))}&ext=${ext}`;
        }
      } catch {}

      const mimeType = ext === 'mp4' ? 'video/mp4' : (ext === 'mp3' ? 'audio/mpeg' : 'application/octet-stream');

      // 3. Tải file và upload lên Drive
      const uploadedFile = await uploadMediaBlobToDrive(token, targetFolderId, fullFilename, finalDownloadUrl, mimeType, (percent, msg) => {
        setProgress(percent, msg);
      });

      // 4. Thành công
      setProgress(100, 'Đã lưu thành công vào Google Drive!');
      gdriveProgressSpinner.classList.add('hidden');
      gdriveSuccessIcon.classList.remove('hidden');
      linkOpenGdriveFile.href = `https://drive.google.com/file/d/${uploadedFile.id}/view`;
      gdriveResultLinkContainer.classList.remove('hidden');

      showNotification(`Đã lưu tệp vào Google Drive: App\\TaiFile\\${folderPath}\\${fullFilename}`, 'success');

      if (window.lucide) {
        window.lucide.createIcons();
      }

    } catch (err) {
      console.error('Lỗi khi lưu lên Drive:', err);
      setProgress(0, `Lỗi: ${err.message || 'Không thể lưu lên Google Drive'}`);
      gdriveProgressSpinner.classList.add('hidden');
      showNotification(`Lỗi lưu Drive: ${err.message}`, 'error');
    } finally {
      btnSaveToGdrive.disabled = false;
      btnConfirmDownload.disabled = false;
    }
  }

  // --- Preview Player Modal (Secondary) ---
  btnPreviewMedia.addEventListener('click', () => {
    if (!currentMediaData) return;
    const firstVideo = currentMediaData.formats.find((f) => f.type === 'video' && (f.direct_url || f.proxy_url));
    if (firstVideo) {
      previewTitle.textContent = currentMediaData.title;
      const targetUrl = firstVideo.direct_url || firstVideo.proxy_url;
      let streamUrl = `${currentApiBase.replace(/\/$/, '')}/api/stream?url=${encodeURIComponent(targetUrl)}`;
      if (firstVideo.audio_url) {
        streamUrl += `&audio_url=${encodeURIComponent(firstVideo.audio_url)}`;
      }
      previewPlayer.src = streamUrl;
      modalPreview.classList.remove('hidden');
      previewPlayer.play().catch(() => {});
    } else {
      showNotification('Không có nguồn video để xem trước');
    }
  });

  btnClosePreview.addEventListener('click', () => {
    previewPlayer.pause();
    previewPlayer.src = '';
    modalPreview.classList.add('hidden');
  });

  modalPreview.addEventListener('click', (e) => {
    if (e.target === modalPreview) {
      btnClosePreview.click();
    }
  });

  // --- Error Helper ---
  function showError(msg) {
    if (msg && (msg.toLowerCase().includes('bot') || msg.toLowerCase().includes('sign in'))) {
      errorMessage.innerHTML = `
        <div class="space-y-1">
          <p class="font-bold text-amber-300">YouTube đang yêu cầu xác minh máy chủ Vercel (Bot Check).</p>
          <p class="text-[11px] text-slate-300 leading-relaxed">
            Do địa chỉ IP Datacenter của máy chủ Vercel bị YouTube siết chặt, bạn hãy dùng <strong>ứng dụng Android (.APK)</strong> trên điện thoại hoặc chạy <strong>Backend Localhost</strong> để tải trực tiếp mọi video YouTube mà không bị chặn!
          </p>
        </div>
      `;
    } else {
      errorMessage.textContent = msg;
    }
    errorBox.classList.remove('hidden');
    if (window.lucide) window.lucide.createIcons();
  }

  function hideError() {
    errorBox.classList.add('hidden');
  }

  btnCloseError.addEventListener('click', hideError);

  // --- History Management (localStorage) ---
  const HISTORY_KEY = 'taimp4mp3_history';

  function getHistory() {
    try {
      return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    } catch {
      return [];
    }
  }

  function saveToHistory(media) {
    let history = getHistory();
    history = history.filter((item) => item.url !== media.url);
    history.unshift({
      title: media.title,
      url: media.url,
      thumbnail: media.thumbnail,
      author: media.author,
      duration: media.duration_str,
      time: new Date().toLocaleDateString('vi-VN')
    });
    if (history.length > 30) history = history.slice(0, 30);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  }

  function renderHistory() {
    const list = getHistory();
    historyList.innerHTML = '';

    if (list.length === 0) {
      historyList.innerHTML = `
        <div class="py-8 text-center text-slate-400 text-xs">
          Bạn chưa tải video nào gần đây.
        </div>
      `;
      return;
    }

    list.forEach((item) => {
      const el = document.createElement('div');
      el.className = 'glass-card p-2.5 rounded-xl flex items-center justify-between gap-3 hover:border-slate-600 transition-colors';
      el.innerHTML = `
        <div class="flex items-center gap-2.5 min-w-0">
          <img src="${item.thumbnail || ''}" class="w-12 h-8 rounded object-cover bg-slate-800 shrink-0">
          <div class="min-w-0">
            <h5 class="text-xs font-semibold text-white truncate">${item.title}</h5>
            <span class="text-[10px] text-slate-400">${item.author || ''} • ${item.time}</span>
          </div>
        </div>
        <button 
          data-url="${item.url}" 
          class="btn-reanalyze px-2.5 py-1 rounded bg-blue-600/20 text-blue-400 border border-blue-500/30 text-[11px] font-semibold hover:bg-blue-600/30 shrink-0"
        >
          Tải lại
        </button>
      `;
      historyList.appendChild(el);
    });

    document.querySelectorAll('.btn-reanalyze').forEach((btn) => {
      btn.addEventListener('click', () => {
        const u = btn.getAttribute('data-url');
        inputUrl.value = u;
        inputUrl.dispatchEvent(new Event('input'));
        modalHistory.classList.add('hidden');
        startAnalysis(u);
      });
    });
  }

  btnOpenHistory.addEventListener('click', () => {
    renderHistory();
    modalHistory.classList.remove('hidden');
    if (window.lucide) window.lucide.createIcons();
  });

  btnCloseHistory.addEventListener('click', () => {
    modalHistory.classList.add('hidden');
  });

  btnClearHistory.addEventListener('click', () => {
    if (confirm('Bạn có chắc muốn xóa toàn bộ lịch sử đã tải?')) {
      localStorage.removeItem(HISTORY_KEY);
      renderHistory();
    }
  });

  // --- Settings Modal ---
  btnOpenSettings.addEventListener('click', () => {
    inputApiUrl.value = currentApiBase;
    if (inputGeminiApiKey) {
      inputGeminiApiKey.value = localStorage.getItem('TAIMP4MP3_GEMINI_API_KEY') || '';
    }
    modalSettings.classList.remove('hidden');
  });

  btnCloseSettings.addEventListener('click', () => {
    modalSettings.classList.add('hidden');
  });

  btnSaveSettings.addEventListener('click', () => {
    const val = inputApiUrl.value.trim().replace(/\/$/, '');
    if (val) {
      currentApiBase = val;
      localStorage.setItem('TAIMP4MP3_API', val);
    }
    if (inputGeminiApiKey) {
      const gKey = inputGeminiApiKey.value.trim();
      if (gKey) {
        localStorage.setItem('TAIMP4MP3_GEMINI_API_KEY', gKey);
      } else {
        localStorage.removeItem('TAIMP4MP3_GEMINI_API_KEY');
      }
    }
    showNotification('Đã lưu cấu hình thành công!');
    modalSettings.classList.add('hidden');
  });

  btnTestApi.addEventListener('click', async () => {
    apiStatusDot.className = 'w-2 h-2 rounded-full bg-amber-400 animate-ping';
    const testUrl = `${inputApiUrl.value.trim().replace(/\/$/, '')}/api/health`;
    try {
      const res = await fetch(testUrl, { method: 'GET', signal: AbortSignal.timeout(5000) });
      if (res.ok) {
        apiStatusDot.className = 'w-2 h-2 rounded-full bg-emerald-400';
        showNotification('Kết nối API thành công!');
      } else {
        throw new Error();
      }
    } catch {
      apiStatusDot.className = 'w-2 h-2 rounded-full bg-rose-500';
      showNotification('Không thể kết nối tới API!');
    }
  });

  // --- Toast Notification Helper ---
  function showNotification(text) {
    const toast = document.createElement('div');
    toast.className = 'fixed bottom-5 right-5 z-50 bg-slate-800 border border-slate-700 text-white text-xs px-4 py-2.5 rounded-xl shadow-2xl flex items-center gap-2 transform transition-all translate-y-5 opacity-0';
    toast.innerHTML = `<span class="w-2 h-2 rounded-full bg-blue-400"></span><span>${text}</span>`;
    document.body.appendChild(toast);

    setTimeout(() => {
      toast.classList.remove('translate-y-5', 'opacity-0');
    }, 10);

    setTimeout(() => {
      toast.classList.add('translate-y-5', 'opacity-0');
      setTimeout(() => toast.remove(), 300);
    }, 3000);
  }

  // --- Installation & PWA Management ---
  const mainHeader = document.getElementById('main-header');
  const headerBrandGroup = document.getElementById('header-brand-group');
  const headerToolsGroup = document.getElementById('header-tools-group');
  const headerCountdownNum = document.getElementById('header-countdown-num');
  const headerCountdownMobile = document.getElementById('header-countdown-mobile');

  const btnOpenInstall = document.getElementById('btn-open-install');
  const modalInstallGuide = document.getElementById('modal-install-guide');
  const btnCloseInstallModal = document.getElementById('btn-close-install-modal');
  const headerInstallText = document.getElementById('header-install-text');

  const tabBtnPc = document.getElementById('tab-btn-pc');
  const tabBtnAndroid = document.getElementById('tab-btn-android');
  const tabBtnIos = document.getElementById('tab-btn-ios');
  const tabContentPc = document.getElementById('tab-content-pc');
  const tabContentAndroid = document.getElementById('tab-content-android');
  const tabContentIos = document.getElementById('tab-content-ios');
  const btnModalTriggerInstall = document.getElementById('btn-modal-trigger-install');

  const btnMenuInstall = document.getElementById('btn-menu-install');
  const btnMenuHistory = document.getElementById('btn-menu-history');
  const btnMenuRestoreHeader = document.getElementById('btn-menu-restore-header');

  // Detect Device
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
  const isAndroid = /Android/.test(navigator.userAgent);
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

  if (isStandalone) {
    if (headerInstallText) {
      headerInstallText.textContent = 'Đã Cài Đặt';
      btnOpenInstall?.classList.replace('text-emerald-400', 'text-blue-400');
      btnOpenInstall?.classList.replace('bg-emerald-600/20', 'bg-blue-600/20');
      btnOpenInstall?.classList.replace('border-emerald-500/30', 'border-blue-500/30');
    }
  }

  function switchInstallTab(tab) {
    [tabBtnPc, tabBtnAndroid, tabBtnIos].forEach(b => {
      b?.classList.remove('bg-blue-600', 'text-white');
      b?.classList.add('text-slate-400');
    });
    [tabContentPc, tabContentAndroid, tabContentIos].forEach(c => c?.classList.add('hidden'));

    if (tab === 'android') {
      tabBtnAndroid?.classList.add('bg-blue-600', 'text-white');
      tabBtnAndroid?.classList.remove('text-slate-400');
      tabContentAndroid?.classList.remove('hidden');
    } else if (tab === 'ios') {
      tabBtnIos?.classList.add('bg-blue-600', 'text-white');
      tabBtnIos?.classList.remove('text-slate-400');
      tabContentIos?.classList.remove('hidden');
    } else {
      tabBtnPc?.classList.add('bg-blue-600', 'text-white');
      tabBtnPc?.classList.remove('text-slate-400');
      tabContentPc?.classList.remove('hidden');
    }
    if (window.lucide) window.lucide.createIcons();
  }

  function openInstallModal(preferredTab) {
    let target = preferredTab;
    if (!target) {
      if (isIOS) target = 'ios';
      else if (isAndroid) target = 'android';
      else target = 'pc';
    }
    switchInstallTab(target);
    modalInstallGuide?.classList.remove('hidden');
    if (window.lucide) window.lucide.createIcons();
  }

  if (tabBtnPc) tabBtnPc.addEventListener('click', () => switchInstallTab('pc'));
  if (tabBtnAndroid) tabBtnAndroid.addEventListener('click', () => switchInstallTab('android'));
  if (tabBtnIos) tabBtnIos.addEventListener('click', () => switchInstallTab('ios'));

  if (btnOpenInstall) {
    btnOpenInstall.addEventListener('click', () => {
      if (deferredInstallPrompt) {
        triggerBrowserInstall();
      } else {
        openInstallModal();
      }
    });
  }

  if (btnMenuInstall) {
    btnMenuInstall.addEventListener('click', () => {
      modalSettings?.classList.add('hidden');
      if (deferredInstallPrompt) {
        triggerBrowserInstall();
      } else {
        openInstallModal();
      }
    });
  }

  if (btnMenuHistory) {
    btnMenuHistory.addEventListener('click', () => {
      modalSettings?.classList.add('hidden');
      renderHistoryModal();
      modalHistory?.classList.remove('hidden');
    });
  }

  if (btnMenuRestoreHeader) {
    btnMenuRestoreHeader.addEventListener('click', () => {
      modalSettings?.classList.add('hidden');
      restoreFullHeader();
      showToast('Đã hiển thị lại thanh công cụ đầy đủ');
    });
  }

  if (btnCloseInstallModal) {
    btnCloseInstallModal.addEventListener('click', () => {
      modalInstallGuide?.classList.add('hidden');
    });
  }

  modalInstallGuide?.addEventListener('click', (e) => {
    if (e.target === modalInstallGuide) {
      modalInstallGuide.classList.add('hidden');
    }
  });

  async function triggerBrowserInstall() {
    if (!deferredInstallPrompt) {
      showToast('Trình duyệt chưa sẵn sàng hoặc đã cài đặt. Vui lòng xem hướng dẫn!');
      openInstallModal('pc');
      return;
    }
    deferredInstallPrompt.prompt();
    const { outcome } = await deferredInstallPrompt.userChoice;
    if (outcome === 'accepted') {
      showToast('🎉 Đã cài đặt TaiMP4MP3 thành công!');
      modalInstallGuide?.classList.add('hidden');
      if (headerInstallText) headerInstallText.textContent = 'Đã Cài Đặt';
    }
    deferredInstallPrompt = null;
  }

  if (btnModalTriggerInstall) {
    btnModalTriggerInstall.addEventListener('click', triggerBrowserInstall);
  }

  // --- 15-Second Top Navigation Strip Collapse ---
  let headerCountdownSeconds = 15;
  let headerTimerInterval = null;

  function collapseTopHeader() {
    if (headerTimerInterval) {
      clearInterval(headerTimerInterval);
      headerTimerInterval = null;
    }
    if (headerBrandGroup) {
      headerBrandGroup.classList.add('opacity-0', '-translate-y-4', 'pointer-events-none');
    }
    if (headerToolsGroup) {
      headerToolsGroup.classList.add('opacity-0', '-translate-y-4', 'pointer-events-none');
    }

    setTimeout(() => {
      headerBrandGroup?.classList.add('hidden');
      headerToolsGroup?.classList.add('hidden');
      mainHeader?.classList.add('border-b-transparent', 'bg-transparent', 'shadow-none');
      mainHeader?.classList.remove('border-b', 'border-slate-800/80', 'glass-panel');
    }, 700);
  }

  function restoreFullHeader() {
    if (headerTimerInterval) {
      clearInterval(headerTimerInterval);
      headerTimerInterval = null;
    }
    headerBrandGroup?.classList.remove('hidden');
    headerToolsGroup?.classList.remove('hidden');
    void mainHeader?.offsetWidth;

    headerBrandGroup?.classList.remove('opacity-0', '-translate-y-4', 'pointer-events-none');
    headerToolsGroup?.classList.remove('opacity-0', '-translate-y-4', 'pointer-events-none');
    mainHeader?.classList.remove('border-b-transparent', 'bg-transparent', 'shadow-none');
    mainHeader?.classList.add('border-b', 'border-slate-800/80', 'glass-panel');
    if (window.lucide) window.lucide.createIcons();
  }

  function startHeader15sTimer() {
    headerCountdownSeconds = 15;
    if (headerCountdownNum) headerCountdownNum.textContent = '15s';
    if (headerCountdownMobile) headerCountdownMobile.textContent = '15s';

    headerTimerInterval = setInterval(() => {
      headerCountdownSeconds -= 1;
      if (headerCountdownNum) headerCountdownNum.textContent = `${headerCountdownSeconds}s`;
      if (headerCountdownMobile) headerCountdownMobile.textContent = `${headerCountdownSeconds}s`;

      if (headerCountdownSeconds <= 0) {
        collapseTopHeader();
      }
    }, 1000);
  }

  // Run the 15-second timer on page visit
  startHeader15sTimer();

  // PWA beforeinstallprompt event
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (btnModalTriggerInstall) {
      btnModalTriggerInstall.classList.remove('opacity-75');
    }
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    showToast('🎉 TaiMP4MP3 đã được cài đặt vào thiết bị của bạn!');
    if (headerInstallText) headerInstallText.textContent = 'Đã Cài Đặt';
  });

  // --- GOOGLE DRIVE AUTH & MODAL ACCOUNT EVENT LISTENERS ---
  if (btnHeaderGdrive) {
    btnHeaderGdrive.addEventListener('click', () => {
      openGdriveAccountModal();
    });
  }

  if (btnCloseGdriveModal) {
    btnCloseGdriveModal.addEventListener('click', closeGdriveAccountModal);
  }

  if (modalGdriveAccount) {
    modalGdriveAccount.addEventListener('click', (e) => {
      if (e.target === modalGdriveAccount) closeGdriveAccountModal();
    });
  }

  if (btnModalGdriveLoginDirect) {
    btnModalGdriveLoginDirect.addEventListener('click', () => {
      requestGoogleDriveAuth(() => {
        closeGdriveAccountModal();
      });
    });
  }

  if (btnModalGdriveSwitch) {
    btnModalGdriveSwitch.addEventListener('click', () => {
      logoutGoogleDrive();
      requestGoogleDriveAuth(() => {
        closeGdriveAccountModal();
      });
    });
  }

  if (btnModalGdriveLogout) {
    btnModalGdriveLogout.addEventListener('click', () => {
      logoutGoogleDrive();
      closeGdriveAccountModal();
    });
  }

  if (btnGdriveLogin) {
    btnGdriveLogin.addEventListener('click', () => {
      requestGoogleDriveAuth();
    });
  }

  if (btnGdriveLogout) {
    btnGdriveLogout.addEventListener('click', () => {
      logoutGoogleDrive();
    });
  }

  // Khởi tạo trạng thái Google Drive từ localStorage
  updateGoogleDriveUI();
  if (gDriveToken && Date.now() < gDriveTokenExpiresAt) {
    fetchGoogleUserInfo(gDriveToken).then(() => updateGoogleDriveUI());
  }

  // ==================== AUTO-UPDATE SYSTEM ====================
  const APP_CURRENT_VERSION = '4.1.0';
  const APP_CURRENT_VERSION_CODE = 5;
  let swRegistrationRef = null;

  const appVersionBadge = document.getElementById('app-version-badge');
  if (appVersionBadge) {
    appVersionBadge.textContent = 'v' + APP_CURRENT_VERSION;
  }

  function showUpdateBanner(newVersion, releaseNotes) {
    const banner = document.getElementById('update-banner');
    if (!banner) return;
    const noteEl = document.getElementById('update-notes');
    const verEl = document.getElementById('update-version');
    if (verEl) verEl.textContent = 'v' + newVersion;
    if (noteEl) noteEl.textContent = releaseNotes || '';
    banner.classList.remove('hidden');
    banner.classList.add('flex');
  }

  function hideUpdateBanner() {
    const banner = document.getElementById('update-banner');
    if (banner) {
      banner.classList.add('hidden');
      banner.classList.remove('flex');
    }
  }

  // Check version.json for new version
  async function checkForUpdate(isManual = false) {
    try {
      const resp = await fetch('/version.json?t=' + Date.now(), { cache: 'no-store' });
      if (!resp.ok) {
        if (isManual) showNotification('Không thể kiểm tra phiên bản từ máy chủ');
        return null;
      }
      const data = await resp.json();
      const remoteCode = parseInt(data.versionCode || '0', 10);
      const isNewer =
        (remoteCode > APP_CURRENT_VERSION_CODE) ||
        (data.version && data.version !== APP_CURRENT_VERSION && remoteCode >= APP_CURRENT_VERSION_CODE);

      if (isNewer) {
        console.log('[AutoUpdate] New version available:', data.version, '(current:', APP_CURRENT_VERSION + ')');
        showUpdateBanner(data.version, data.releaseNotes);
        // Kích hoạt Service Worker kiểm tra & tải bản mới ngay
        if (swRegistrationRef) {
          swRegistrationRef.update().catch(() => {});
          if (swRegistrationRef.waiting) {
            swRegistrationRef.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
        }
        if (isManual) {
          showNotification(`Đã phát hiện phiên bản mới v${data.version}!`);
        }
        return data;
      } else {
        console.log('[AutoUpdate] App is up to date:', APP_CURRENT_VERSION);
        localStorage.setItem('TAIMP4MP3_APP_VERSION', APP_CURRENT_VERSION);
        if (isManual) {
          showNotification(`Bạn đang dùng phiên bản mới nhất (v${APP_CURRENT_VERSION})`);
        }
      }
    } catch (e) {
      console.warn('[AutoUpdate] Version check failed:', e);
      if (isManual) showNotification('Lỗi khi kiểm tra cập nhật');
    }
    return null;
  }

  const btnCheckUpdateManual = document.getElementById('btn-check-update-manual');
  if (btnCheckUpdateManual) {
    btnCheckUpdateManual.addEventListener('click', () => {
      checkForUpdate(true);
    });
  }

  // Android APK update check
  function checkAndroidAppUpdate(versionData) {
    if (!versionData) return;
    // Detect Android WebView
    const isAndroidWebView = /wv.*Android/i.test(navigator.userAgent) || window.AndroidBridge;
    if (!isAndroidWebView) return;
    if (versionData.versionCode > APP_CURRENT_VERSION_CODE && versionData.apkUrl) {
      if (confirm('Có bản cập nhật mới v' + versionData.version + '!\n' + (versionData.releaseNotes || '') + '\n\nTải về ngay?')) {
        window.open(versionData.apkUrl, '_blank');
      }
    }
  }

  // Service Worker registration with auto-update
  if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('/sw.js').then((registration) => {
      swRegistrationRef = registration;
      console.log('[SW] Registered successfully');

      // Kiểm tra cập nhật SW ngay khi khởi động
      registration.update().catch(() => {});

      if (registration.waiting) {
        registration.waiting.postMessage({ type: 'SKIP_WAITING' });
      }

      // Listen for new service worker
      registration.addEventListener('updatefound', () => {
        const newWorker = registration.installing;
        if (!newWorker) return;
        newWorker.addEventListener('statechange', () => {
          if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
            console.log('[SW] New version installed, activating...');
            newWorker.postMessage({ type: 'SKIP_WAITING' });
          }
        });
      });

      // Check for SW updates periodically (every 15 min)
      setInterval(() => {
        registration.update().catch(() => {});
        checkForUpdate(false);
      }, 15 * 60 * 1000);
    }).catch((err) => {
      console.warn('[SW] Registration failed:', err);
    });

    // Reload page when new SW takes control
    let isRefreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (isRefreshing) return;
      isRefreshing = true;
      console.log('[SW] New controller active, reloading...');
      window.location.reload();
    });
  }

  // Run update check on startup
  checkForUpdate(false).then((versionData) => {
    if (versionData) {
      checkAndroidAppUpdate(versionData);
    }
  });

  // Update banner button handlers
  const btnUpdateNow = document.getElementById('btn-update-now');
  if (btnUpdateNow) {
    btnUpdateNow.addEventListener('click', async () => {
      localStorage.setItem('TAIMP4MP3_APP_VERSION', (document.getElementById('update-version')?.textContent || APP_CURRENT_VERSION).replace(/^v/, ''));
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if (swRegistrationRef && swRegistrationRef.waiting) {
        swRegistrationRef.waiting.postMessage({ type: 'SKIP_WAITING' });
      } else if (navigator.serviceWorker && navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({ type: 'SKIP_WAITING' });
      }
      window.location.reload();
    });
  }
  const btnUpdateDismiss = document.getElementById('btn-update-dismiss');
  if (btnUpdateDismiss) {
    btnUpdateDismiss.addEventListener('click', hideUpdateBanner);
  }

  // Auto-fill from URL Query Parameter
  const urlParams = new URLSearchParams(window.location.search);
  const sharedUrl = urlParams.get('url') || urlParams.get('text');
  if (sharedUrl) {
    const match = sharedUrl.match(/(https?:\/\/[^\s]+)/g);
    const finalUrl = match ? match[0] : sharedUrl;
    inputUrl.value = finalUrl;
    inputUrl.dispatchEvent(new Event('input'));
    startAnalysis(finalUrl);
  }
});
