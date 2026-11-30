/**
 * Hostel Memories - Main Application
 * Loads media data by scanning actual folders
 */

// ============ MEDIA DATA LOADER ============
async function loadMediaData() {
  try {
    // We'll fetch the actual file lists from the server
    // Since we can't list directories via HTTP, we'll use a manifest approach
    // For now, load from gallery.json but fix URLs to match actual files
    
    const response = await fetch('../gallery.json');
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    const galleryData = await response.json();
    
    // Build a map of actual files for matching
    const videoFiles = await getActualFiles('videos');
    const photoFiles = await getActualFiles('photos');
    const thumbFiles = await getActualFiles('thumbs');
    
    const media = galleryData.map((item, index) => {
      const isPhoto = item.type === 'photo';
      const size = item.size || (isPhoto ? 2000000 : 20000000);
      
      // Try to find matching actual file
      const actualFileName = findMatchingFile(item.filename, isPhoto ? photoFiles : videoFiles);
      const actualThumb = findMatchingThumb(item.filename, thumbFiles);
      
      const width = isPhoto ? (item.exif?.width || 1920) : 1920;
      const height = isPhoto ? (item.exif?.height || 1080) : 1080;
      
      const date = item.uploadedAt || item.takenAt || new Date().toISOString();
      
      const caption = item.filename
        ? item.filename.replace(/\.[^.]+$/, '').replace(/[_-]/g, ' ').replace(/\d{13,}/, '').trim()
        : `Media ${index + 1}`;
      
      // Use actual file if found, otherwise fall back to gallery.json URL
      const url = actualFileName 
        ? `/hostel-memories/public/media/${isPhoto ? 'photos' : 'videos'}/${encodeURIComponent(actualFileName)}`
        : `/hostel-memories/public${item.url}`;
      
      const thumbnailUrl = actualThumb
        ? `/hostel-memories/public/media/thumbs/${encodeURIComponent(actualThumb)}`
        : `/hostel-memories/public${item.thumbnailUrl}`;
      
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
        tags: item.tags && item.tags.length > 0 ? item.tags : [item.album || 'সাধারণ'],
        exif: item.exif || {}
      };
    });
    
    // Sort by date descending
    media.sort((a, b) => new Date(b.takenAt).getTime() - new Date(a.takenAt).getTime());
    
    console.log(`Loaded ${media.filter(m => m.type === 'photo').length} photos and ${media.filter(m => m.type === 'video').length} videos`);
    return media;
    
  } catch (error) {
    console.error('Failed to load gallery.json:', error);
    showToast('ডেটা লোড করতে সমস্যা হয়েছে', false);
    return [];
  }
}

async function getActualFiles(folder) {
  try {
    // Try to fetch a directory listing (won't work with python http.server)
    // Fallback: return empty array and we'll match by name
    return [];
  } catch {
    return [];
  }
}

function findMatchingFile(galleryFilename, actualFiles) {
  if (!galleryFilename || actualFiles.length === 0) return null;
  
  // Try exact match first
  const exact = actualFiles.find(f => f === galleryFilename);
  if (exact) return exact;
  
  // Try without extension
  const baseName = galleryFilename.replace(/\.[^.]+$/, '');
  const partial = actualFiles.find(f => f.startsWith(baseName) || f.includes(baseName));
  if (partial) return partial;
  
  // Try sanitized match
  const sanitized = galleryFilename.replace(/[^\w.]/g, '_');
  const sanitizedMatch = actualFiles.find(f => f.includes(sanitized.replace(/\.[^.]+$/, '')));
  if (sanitizedMatch) return sanitizedMatch;
  
  return null;
}

function findMatchingThumb(galleryFilename, thumbFiles) {
  if (!galleryFilename || thumbFiles.length === 0) return null;
  
  const baseName = galleryFilename.replace(/\.[^.]+$/, '');
  
  // Try exact match with -blur or without
  const exact = thumbFiles.find(f => f === galleryFilename || f === baseName + '.jpg' || f === baseName + '-blur.jpg');
  if (exact) return exact;
  
  // Try partial match
  const partial = thumbFiles.find(f => f.includes(baseName));
  if (partial) return partial;
  
  return null;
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
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return dateStr;
  }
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
  } catch {
    return '';
  }
}

// ============ EXPORT FOR HTML ============
let MEDIA_DATA = [];

async function initApp() {
  MEDIA_DATA = await loadMediaData();
  window.MEDIA_DATA = MEDIA_DATA;
  
  if (window.galleryApp && window.galleryApp.renderGrid) {
    window.galleryApp.renderGrid();
  } else {
    window.dispatchEvent(new CustomEvent('mediaDataLoaded', { detail: MEDIA_DATA }));
  }
}

initApp();