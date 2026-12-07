/**
 * Hostel Memories - Main Application (Deploy Version)
 * Photos served from Google Drive via public links
 * Videos: deferred (YouTube Unlisted later)
 */

// ============ DRIVE URL HELPERS ============
function driveThumbUrl(fileId, sz = 'w1200') {
  // sz options: w200, w400, w800, w1200, w2000, w4000
  return `https://drive.google.com/thumbnail?id=${fileId}&sz=${sz}`;
}

function driveFullUrl(fileId) {
  // Direct download (works for public files)
  return `https://drive.google.com/uc?export=download&id=${fileId}`;
}

function driveEmbedUrl(fileId) {
  // Embed preview (for iframe fallback)
  return `https://drive.google.com/file/d/${fileId}/preview`;
}

// ============ MEDIA DATA LOADER ============
async function loadMediaData() {
  try {
    // Load gallery.json (same origin)
    const response = await fetch('gallery.json');
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    const galleryData = await response.json();

    // Load Drive manifest (filename -> Drive file ID)
    const manifestResp = await fetch('drive_manifest.json');
    const driveManifest = manifestResp.ok ? await manifestResp.json() : {};

    // Local (non-YouTube) videos can't be served from CF Pages — drop them, keep everything else
    let droppedLocal = 0;
    const items = galleryData.filter(item => {
      if (item.type === 'video' && !String(item.thumbnailUrl || '').includes('img.youtube.com')) {
        droppedLocal++;
        return false;
      }
      return true;
    });

    const media = items.map((item, index) => {
      const isPhoto = item.type === 'photo';
      const isYouTube = !!(item.isYouTube || String(item.filename || '').startsWith('youtube_'));
      const size = item.size || (isPhoto ? 2000000 : 20000000);

      const width = isPhoto ? (item.exif?.width || 1920) : 1920;
      const height = isPhoto ? (item.exif?.height || 1080) : 1080;

      const date = item.uploadedAt || item.takenAt || new Date().toISOString();

      const caption = item.filename
        ? item.filename.replace(/\.[^.]+$/, '').replace(/[_-]/g, ' ').replace(/\d{13,}/, '').trim()
        : `Media ${index + 1}`;

      let url, thumbnailUrl;

      if (isPhoto) {
        // PHOTO: use Google Drive
        const fileId = driveManifest[item.filename];
        if (fileId) {
          thumbnailUrl = driveThumbUrl(fileId, 'w800');    // grid thumbnail
          url = driveThumbUrl(fileId, 'w4000');            // full-size for modal
          downloadUrl = driveFullUrl(fileId);
        } else {
          thumbnailUrl = `/hostel-memories/public${item.thumbnailUrl}`;
          url = `/hostel-memories/public${item.url}`;
          downloadUrl = url;
        }
      } else if (item.type === 'audio') {
        // AUDIO: local m4a file (site root = CF Pages output dir)
        thumbnailUrl = `/media/thumbs/audio-placeholder.jpg`;
        url = `/media/audio/${encodeURIComponent(item.filename)}`;
        downloadUrl = url;
      } else {
        // VIDEO: keep local path for now (deferred to YouTube later)
        thumbnailUrl = item.thumbnailUrl;
        url = item.url;
        downloadUrl = url;
      }

      return {
        id: item.id,
        type: item.type,
        filename: item.filename,
        url: url,
        thumbnailUrl: thumbnailUrl,
        caption: caption,
        album: item.album || 'সাধারণ',
        takenAt: date,
        uploadedAt: date,
        size: size,
        width: width,
        height: height,
        duration: item.duration || (isPhoto ? 0 : Math.floor(Math.random() * 300) + 10),
        isFavorite: item.isFavorite || false,
        isYouTube: isYouTube,
        tags: item.tags && item.tags.length > 0 ? item.tags : [item.album || 'সাধারণ'],
        exif: item.exif || {},
        // Track source for potential video swap
        _source: isPhoto ? 'drive' : 'local',
        _driveId: isPhoto ? driveManifest[item.filename] : null,
        // Store direct download URL for Drive images
        downloadUrl: downloadUrl || url
      };
    });

    // Sort by date descending
    media.sort((a, b) => new Date(b.takenAt).getTime() - new Date(a.takenAt).getTime());

    console.log(`Loaded ${media.filter(m => m.type === 'photo').length} photos, ${media.filter(m => m.type === 'video').length} YouTube videos; ${droppedLocal} local videos dropped (not hostable)`);
    return media;

  } catch (error) {
    console.error('Failed to load gallery.json:', error);
    showToast('ডেটা লোড করতে সমস্যা হয়েছে', false);
    return [];
  }
}

// ============ UTILITIES (same as gallery.js) ============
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
    const months = Math.floor(days / 30);
    const years = Math.floor(days / 365);

    if (days === 0) return 'আজ';
    if (days === 1) return 'গতকাল';
    if (days < 7) return `${days} দিন আগে`;
    if (days < 30) return `${Math.floor(days / 7)} সপ্তাহ আগে`;
    if (months < 12) return `${months} মাস আগে`;
    return `${years} বছর আগে`;
  } catch { return ''; }
}

// ============ EXPORT FOR HTML ============
let MEDIA_DATA = [];

async function initApp() {
  MEDIA_DATA = await loadMediaData();
  window.MEDIA_DATA = MEDIA_DATA;

  // Ensure gallery is initialized before dispatching event
  // gallery.js adds its event listener in init() which runs on DOMContentLoaded
  const dispatchLoaded = () => {
    if (window.galleryApp && typeof window.galleryApp.allMedia === 'function') {
      // gallery.js already initialized, just trigger re-render via event
      window.dispatchEvent(new CustomEvent('mediaDataLoaded', { detail: MEDIA_DATA }));
    } else {
      // gallery.js not initialized yet, wait for it
      window.addEventListener('DOMContentLoaded', () => {
        setTimeout(() => {
          window.dispatchEvent(new CustomEvent('mediaDataLoaded', { detail: MEDIA_DATA }));
        }, 0);
      });
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', dispatchLoaded);
  } else {
    dispatchLoaded();
  }
}

initApp();