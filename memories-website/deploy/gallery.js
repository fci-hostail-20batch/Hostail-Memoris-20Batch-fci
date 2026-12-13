/**
 * Hostel Memories - Gallery Logic
 * Handles rendering, filtering, modal, keyboard nav, etc.
 */

// ============ STATE ============
let filteredMedia = [];
let currentView = 'grid';
let currentIndex = 0;
let isModalOpen = false;
let isInfoOpen = false;
let mediaLoaded = false;

// ============ DOM ELEMENTS ============
const grid = document.getElementById('galleryGrid');
const emptyState = document.getElementById('emptyState');
const searchInput = document.getElementById('searchInput');
const typeFilter = document.getElementById('typeFilter');
const albumFilter = document.getElementById('albumFilter');
const viewButtons = document.querySelectorAll('.view-toggle button');
const modalOverlay = document.getElementById('modalOverlay');
const modalImg = document.getElementById('modalImg');
const modalVideo = document.getElementById('modalVideo');
const modalAudio = document.getElementById('modalAudio');
const modalInfo = document.getElementById('modalInfo');
const modalCounter = document.getElementById('modalCounter');
const modalClose = document.getElementById('modalClose');
const modalPrev = document.getElementById('modalPrev');
const modalNext = document.getElementById('modalNext');
const infoPanel = document.getElementById('infoPanel');
const infoContent = document.getElementById('infoContent');
const infoClose = document.getElementById('infoClose');
const themeToggle = document.getElementById('themeToggle');
const downloadAllBtn = document.getElementById('downloadAllBtn');
const toast = document.getElementById('toast');
const toastText = document.getElementById('toastText');
const totalPhotos = document.getElementById('totalPhotos');
const totalVideos = document.getElementById('totalVideos');
const totalAudio = document.getElementById('totalAudio');
const totalAlbums = document.getElementById('totalAlbums');
const totalSize = document.getElementById('totalSize');

// ============ UTILITIES ============
function showToast(message, success = false) {
  toastText.textContent = message;
  toast.classList.toggle('success', success);
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 3000);
}

function formatFileSize(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function formatDateBN(dateStr) {
  try {
    const date = new Date(dateStr);
    return date.toLocaleDateString('bn-BD', {
      year: 'numeric', month: 'long', day: 'numeric',
      hour: '2-digit', minute: '2-digit'
    });
  } catch { return dateStr; }
}

function formatRelativeTime(dateStr) {
  try {
    const date = new Date(dateStr);
    const now = new Date();
    const diff = now - date;
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    if (days === 0) return 'Today';
    if (days === 1) return 'Yesterday';
    if (days < 7) return `${days} days ago`;
    if (days < 30) return `${Math.floor(days / 7)} weeks ago`;
    const months = Math.floor(days / 30);
    if (months < 12) return `${months} months ago`;
    return `${Math.floor(days / 365)} years ago`;
  } catch { return ''; }
}

function getUniqueAlbums(data) {
  const albums = new Set(data.map(m => m.album).filter(Boolean));
  return ['all', ...Array.from(albums).sort()];
}

function updateStats(data) {
  const photos = data.filter(m => m.type === 'photo').length;
  const videos = data.filter(m => m.type === 'video').length;
  const audio = data.filter(m => m.type === 'audio').length;
  const albums = getUniqueAlbums(data).length - 1;
  const totalBytes = data.reduce((sum, m) => sum + m.size, 0);

  totalPhotos.textContent = photos.toLocaleString('bn-BD');
  totalVideos.textContent = videos.toLocaleString('bn-BD');
  if (totalAudio) totalAudio.textContent = audio.toLocaleString('bn-BD');
  totalAlbums.textContent = albums.toLocaleString('bn-BD');
  totalSize.textContent = formatFileSize(totalBytes).replace('GB', 'GB').replace('MB', 'MB');
}

function populateAlbumFilter(data) {
  const albums = getUniqueAlbums(data);
  albumFilter.innerHTML = albums.map(a => 
    `<option value="${a}">${a === 'all' ? 'All Albums' : a}</option>`
  ).join('');
}

// ============ RENDERING ============
function renderGrid() {
  if (filteredMedia.length === 0) {
    grid.innerHTML = '';
    emptyState.hidden = false;
    return;
  }
  emptyState.hidden = true;

  grid.innerHTML = filteredMedia.map((media, index) => {
    const isPhoto = media.type === 'photo';
    const isVideo = media.type === 'video';
    const isAudio = media.type === 'audio';

    let mediaHtml = '';
    let badgeText = '';
    let badgeClass = '';

    if (isPhoto) {
      mediaHtml = `<img src="${media.thumbnailUrl}" alt="${media.caption || media.filename}" loading="lazy" onerror="this.src='${media.url}'">`;
      badgeText = 'Photo';
      badgeClass = 'badge-photo';
    } else if (isVideo) {
      mediaHtml = `<img src="${media.thumbnailUrl}" alt="${media.caption || media.filename}" loading="lazy" style="width:100%;height:100%;object-fit:cover" onerror="this.remove(); this.nextElementSibling.style.display='flex'">
             <div style="display:none;width:100%;height:100%;flex-direction:column;align-items:center;justify-content:center;gap:6px;background:linear-gradient(135deg,#667eea,#764ba2);color:#fff;font-weight:bold">🎬 Video</div>`;
      badgeText = 'Video';
      badgeClass = 'badge-video';
    } else if (isAudio) {
      mediaHtml = `<div class="audio-placeholder" style="display:flex;align-items:center;justify-content:center;height:100%;background:linear-gradient(135deg,#667eea,#764ba2);color:white;font-weight:bold;">🎵</div>`;
      badgeText = 'Audio';
      badgeClass = 'badge-audio';
    }

    return `
    <article class="memory-card"
             data-index="${index}"
             data-id="${media.id}"
             tabindex="0"
             role="listitem"
             aria-label="${isPhoto ? 'Photo' : isVideo ? 'Video' : 'Audio'}: ${media.caption || media.filename}">
      <div class="card-media">
        ${mediaHtml}
        <span class="card-badge ${badgeClass}">${badgeText}</span>
        ${isVideo ? `
          <div class="card-play">
            <button class="play-btn" aria-label="Play">
              <svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
            </button>
          </div>
        ` : ''}
        <button class="card-favorite ${media.isFavorite ? 'active' : ''}"
                aria-label="${media.isFavorite ? 'Remove from favorites' : 'Add to favorites'}"
                data-action="favorite">
          <svg viewBox="0 0 24 24" fill="${media.isFavorite ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2">
            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
          </svg>
        </button>
      </div>
      <div class="card-info">
        <h3 class="card-title">${media.caption || media.filename}</h3>
        <div class="card-meta">
          ${media.album ? `<span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>${media.album}</span>` : ''}
          <span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>${formatRelativeTime(media.takenAt || media.uploadedAt)}</span>
          <span>${formatFileSize(media.size)}</span>
        </div>
      </div>
    </article>
  `;
  }).join('');
  
  // Add click listeners
  grid.querySelectorAll('.memory-card').forEach(card => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('[data-action]')) return;
      const index = parseInt(card.dataset.index, 10);
      openModal(index);
    });
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const index = parseInt(card.dataset.index, 10);
        openModal(index);
      }
    });
    card.querySelector('[data-action="favorite"]').addEventListener('click', (e) => {
      e.stopPropagation();
      const index = parseInt(card.dataset.index, 10);
      toggleFavorite(index, card);
    });
  });
  
  grid.classList.toggle('list-view', currentView === 'list');
}

function toggleFavorite(index, cardEl) {
  const media = filteredMedia[index];
  media.isFavorite = !media.isFavorite;
  
  // Update original data
  const original = window.MEDIA_DATA.find(m => m.id === media.id);
  if (original) original.isFavorite = media.isFavorite;
  
  // Update UI
  const favBtn = cardEl.querySelector('[data-action="favorite"]');
  favBtn.classList.toggle('active', media.isFavorite);
  favBtn.setAttribute('aria-label', media.isFavorite ? 'Remove from favorites' : 'Add to favorites');
  favBtn.querySelector('svg').setAttribute('fill', media.isFavorite ? 'currentColor' : 'none');
  
  showToast(media.isFavorite ? 'Added to favorites' : 'Removed from favorites', true);
}

// ============ FILTERING ============
function applyFilters() {
  if (!window.MEDIA_DATA || window.MEDIA_DATA.length === 0) return;
  
  const search = searchInput.value.toLowerCase().trim();
  const type = typeFilter.value;
  const album = albumFilter.value;
  
  filteredMedia = window.MEDIA_DATA.filter(media => {
    if (type !== 'all' && media.type !== type) return false;
    if (album !== 'all' && media.album !== album) return false;
    if (search) {
      const haystack = `${media.filename} ${media.caption || ''} ${media.album || ''} ${media.tags.join(' ')}`.toLowerCase();
      if (!haystack.includes(search)) return false;
    }
    return true;
  });
  
  renderGrid();
}

function debounce(fn, delay) {
  let timeoutId;
  return (...args) => {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => fn(...args), delay);
  };
}

// ============ MODAL ============
function clearYouTubeModal() {
  const existing = document.getElementById('modalYouTube');
  if (existing) existing.remove();
}

function openModal(index) {
  currentIndex = index;
  isModalOpen = true;
  updateModal();
  modalOverlay.classList.add('open');
  document.body.style.overflow = 'hidden';
}

function closeModal() {
  isModalOpen = false;
  modalOverlay.classList.remove('open');
  document.body.style.overflow = '';
  modalVideo.pause();
  modalVideo.src = '';
  modalImg.src = '';
  clearYouTubeModal();
  if (modalAudio) {
    modalAudio.pause();
    modalAudio.src = '';
  }
}

function updateModal() {
  const media = filteredMedia[currentIndex];
  if (!media) return;

  // Update counter
  modalCounter.textContent = `${currentIndex + 1} / ${filteredMedia.length}`;

  // Update info
  modalInfo.textContent = `${media.caption || media.filename} ${media.album ? '· ' + media.album : ''} ${media.takenAt ? '· ' + formatDateBN(media.takenAt) : ''}`;

  // Load media
  clearYouTubeModal();
  if (modalAudio) modalAudio.style.display = 'none';
  if (media.isYouTube) {
    modalImg.style.display = 'none';
    modalVideo.style.display = 'none';
    const id = String(media.id).replace('youtube_', '');
    const iframe = document.createElement('iframe');
    iframe.id = 'modalYouTube';
    iframe.className = 'modal-media';
    iframe.src = `https://www.youtube.com/embed/${id}?autoplay=0`;
    iframe.title = 'YouTube video player';
    iframe.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture');
    iframe.setAttribute('allowfullscreen', '');
    iframe.style.display = 'block';
    modalImg.parentElement.appendChild(iframe);
  } else if (media.type === 'photo') {
    modalVideo.style.display = 'none';
    modalImg.style.display = 'block';
    modalImg.src = media.url;
    modalImg.alt = media.caption || media.filename;
  } else if (media.type === 'video') {
    modalImg.style.display = 'none';
    modalVideo.style.display = 'block';
    modalVideo.src = media.url;
    modalVideo.poster = media.thumbnailUrl;
    modalVideo.load();
  } else if (media.type === 'audio') {
    modalImg.style.display = 'none';
    modalVideo.style.display = 'none';
    if (modalAudio) {
      modalAudio.style.display = 'block';
      modalAudio.src = media.url;
      modalAudio.load();
    }
  }
}

function navigateModal(dir) {
  currentIndex = (currentIndex + dir + filteredMedia.length) % filteredMedia.length;
  updateModal();
}

// ============ INFO PANEL ============
function openInfoPanel(index) {
  const media = filteredMedia[index];
  if (!media) return;
  
  isInfoOpen = true;
  infoContent.innerHTML = `
    <div class="info-section">
      <h4>Basic Info</h4>
      <div class="info-grid">
        <div class="info-item">
          <div class="info-label">Filename</div>
          <div class="info-value">${media.filename}</div>
        </div>
        <div class="info-item">
          <div class="info-label">Type</div>
          <div class="info-value">${media.type === 'photo' ? 'Photo' : 'Video'}</div>
        </div>
        <div class="info-item">
          <div class="info-label">Size</div>
          <div class="info-value">${formatFileSize(media.size)}</div>
        </div>
        <div class="info-item">
          <div class="info-label">Uploaded</div>
          <div class="info-value">${formatDateBN(media.uploadedAt)}</div>
        </div>
        ${media.takenAt ? `
        <div class="info-item">
          <div class="info-label">Taken</div>
          <div class="info-value">${formatDateBN(media.takenAt)}</div>
        </div>
        ` : ''}
        ${media.album ? `
        <div class="info-item">
          <div class="info-label">Album</div>
          <div class="info-value">${media.album}</div>
        </div>
        ` : ''}
        ${media.width && media.height ? `
        <div class="info-item">
          <div class="info-label">Resolution</div>
          <div class="info-value">${media.width} × ${media.height}</div>
        </div>
        ` : ''}
        ${media.duration ? `
        <div class="info-item">
          <div class="info-label">Duration</div>
          <div class="info-value">${Math.floor(media.duration / 60)}:${String(media.duration % 60).padStart(2, '0')}</div>
        </div>
        ` : ''}
      </div>
    </div>
    ${media.tags.length > 0 ? `
    <div class="info-section">
      <h4>Tags</h4>
      <div class="tags">
        ${media.tags.map(t => `<span class="tag">#${t}</span>`).join('')}
      </div>
    </div>
    ` : ''}
    <div class="info-section">
      <h4>Actions</h4>
      <div style="display:flex; gap:0.5rem; flex-wrap:wrap;">
        <button class="btn btn-primary" style="flex:1" onclick="downloadMedia('${media.id}')">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          Download
        </button>
        <button class="btn btn-secondary" style="flex:1" onclick="shareMedia('${media.id}')">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
          Share
        </button>
      </div>
    </div>
  `;
  
  infoPanel.classList.add('open');
  document.body.style.overflow = 'hidden';
}

function closeInfoPanel() {
  isInfoOpen = false;
  infoPanel.classList.remove('open');
  document.body.style.overflow = '';
}

// ============ DOWNLOAD / SHARE ============
window.downloadMedia = function(mediaId) {
  const media = (window.MEDIA_DATA || []).find(m => m.id === mediaId);
  if (!media) return;

  // Use downloadUrl for Drive photos, fallback to url
  const downloadHref = media.downloadUrl || media.url;
  const a = document.createElement('a');
  a.href = downloadHref;
  a.download = media.filename;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  showToast(`${media.filename} download started`, true);
};

window.shareMedia = function(mediaId) {
  const media = (window.MEDIA_DATA || []).find(m => m.id === mediaId);
  if (!media) return;
  
  if (navigator.share) {
    navigator.share({
      title: media.caption || media.filename,
      text: `From Hostel Memories: ${media.caption || media.filename}`,
      url: media.url
    }).catch(() => {});
  } else {
    navigator.clipboard.writeText(media.url).then(() => {
      showToast('Link copied', true);
    });
  }
};

// ============ THEME ============
function initTheme() {
  const saved = localStorage.getItem('theme');
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = saved ? saved === 'dark' : prefersDark;
  
  document.documentElement.classList.toggle('light', !isDark);
  updateThemeIcons(isDark);
}

function updateThemeIcons(isDark) {
  document.querySelector('.icon-sun').style.display = isDark ? 'block' : 'none';
  document.querySelector('.icon-moon').style.display = isDark ? 'none' : 'block';
}

function toggleTheme() {
  const isDark = !document.documentElement.classList.contains('light');
  document.documentElement.classList.toggle('light', isDark);
  localStorage.setItem('theme', isDark ? 'light' : 'dark');
  updateThemeIcons(!isDark);
}

// ============ EVENT LISTENERS ============
function initEventListeners() {
  // Search
  searchInput.addEventListener('input', debounce(applyFilters, 150));
  
  // Filters
  typeFilter.addEventListener('change', applyFilters);
  albumFilter.addEventListener('change', applyFilters);

  // Stat card click-to-filter
  const statTargets = {
    totalPhotos: 'photo',
    totalVideos: 'video',
    totalAudio: 'audio',
  };
  Object.entries(statTargets).forEach(([id, type]) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.style.cursor = 'pointer';
    el.parentElement.style.cursor = 'pointer';
    el.parentElement.addEventListener('click', () => {
      typeFilter.value = type;
      applyFilters();
      // Scroll to grid
      document.getElementById('galleryGrid').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  // View toggle
  viewButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      viewButtons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentView = btn.dataset.view;
      grid.classList.toggle('list-view', currentView === 'list');
    });
  });
  
  // Modal
  modalClose.addEventListener('click', closeModal);
  modalPrev.addEventListener('click', () => navigateModal(-1));
  modalNext.addEventListener('click', () => navigateModal(1));
  modalOverlay.addEventListener('click', (e) => {
    if (e.target === modalOverlay) closeModal();
  });
  
  // Info panel
  infoClose.addEventListener('click', closeInfoPanel);
  
  // Theme
  themeToggle.addEventListener('click', toggleTheme);
  
  // Download all
  downloadAllBtn.addEventListener('click', () => {
    showToast('Download all feature coming soon', false);
  });
  
  // Keyboard
  document.addEventListener('keydown', (e) => {
    if (isModalOpen) {
      if (e.key === 'Escape') closeModal();
      else if (e.key === 'ArrowLeft') navigateModal(-1);
      else if (e.key === 'ArrowRight') navigateModal(1);
      else if (e.key === 'i') { closeModal(); openInfoPanel(currentIndex); }
    } else if (isInfoOpen) {
      if (e.key === 'Escape') closeInfoPanel();
    } else {
      if (e.key === '/' && document.activeElement !== searchInput) {
        e.preventDefault();
        searchInput.focus();
      }
    }
  });
  
  // Close info panel on outside click
  infoPanel.addEventListener('click', (e) => {
    if (e.target === infoPanel) closeInfoPanel();
  });
}

// ============ INIT ============
function init() {
  initTheme();
  initEventListeners();
  
  // Handle media data loaded event
  window.addEventListener('mediaDataLoaded', (e) => {
    mediaLoaded = true;
    const data = e.detail;
    filteredMedia = [...data];
    populateAlbumFilter(data);
    updateStats(data);
    applyFilters();
    
    // Handle direct linking with hash
    if (window.location.hash) {
      const id = window.location.hash.slice(1);
      const index = filteredMedia.findIndex(m => m.id === id);
      if (index !== -1) {
        setTimeout(() => openModal(index), 100);
      }
    }
  });
  
  // Also check if MEDIA_DATA is already available
  if (window.MEDIA_DATA && window.MEDIA_DATA.length > 0) {
    mediaLoaded = true;
    const data = window.MEDIA_DATA;
    filteredMedia = [...data];
    populateAlbumFilter(data);
    updateStats(data);
    applyFilters();
  }
}

// Start when DOM ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}

// Export for debugging
window.galleryApp = {
  openModal,
  closeModal,
  openInfoPanel,
  closeInfoPanel,
  filteredMedia: () => filteredMedia,
  allMedia: () => window.MEDIA_DATA
};