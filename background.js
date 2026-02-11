/* Background script – handles all API requests to Radarr/Sonarr.
   Features: API version auto-detection (v3 → v1 fallback), improved error handling,
   connection test with version reporting. */

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  let promise;
  switch (msg.type) {
    case ARR.MSG.GET_QUALITY_PROFILES:
      promise = handleGetProfiles(msg.service); break;
    case ARR.MSG.GET_ROOT_FOLDERS:
      promise = handleGetRootFolders(msg.service); break;
    case ARR.MSG.GET_METADATA_PROFILES:
      promise = handleGetMetadataProfiles(msg.service); break;
    case ARR.MSG.LOOKUP_MEDIA:
      promise = handleLookup(msg.service, msg.term, msg.imdbId); break;
    case ARR.MSG.ADD_MEDIA:
      promise = handleAdd(msg.service, msg.payload); break;
    case ARR.MSG.TEST_CONNECTION:
      promise = handleTestConnection(msg.service); break;
    case ARR.MSG.MONOCHROME_SEARCH:
      promise = handleMonochromeSearch(msg.query, msg.searchType); break;
    case ARR.MSG.MONOCHROME_DOWNLOAD:
      promise = handleMonochromeDownload(msg.trackId, msg.quality); break;
    case ARR.MSG.MONOCHROME_ARTIST:
      promise = handleMonochromeArtist(msg.artistId); break;
    case ARR.MSG.MONOCHROME_ALBUM:
      promise = handleMonochromeAlbum(msg.albumId); break;
    case ARR.MSG.OPEN_OPTIONS:
      chrome.runtime.openOptionsPage();
      sendResponse({ success: true });
      return false;
    case 'TRIGGER_DOWNLOAD':
      chrome.downloads.download({
        url: msg.url,
        filename: msg.filename || 'download.flac',
      });
      sendResponse({ success: true });
      return false;
  }
  if (promise) {
    promise.then(function (result) {
      try { sendResponse(result); } catch (_e) { /* port closed */ }
    });
    return true; // keep message channel open for async response
  }
});

// ---------------------------------------------------------------------------
// Config & API version cache
// ---------------------------------------------------------------------------

const versionCache = {};   // { radarr: 'v3', sonarr: 'v3' }

async function getConfig(service) {
  let urlKey, keyKey;
  if (service === ARR.SERVICE.RADARR) {
    urlKey = ARR.STORAGE.RADARR_URL;
    keyKey = ARR.STORAGE.RADARR_API_KEY;
  } else if (service === ARR.SERVICE.LIDARR) {
    urlKey = ARR.STORAGE.LIDARR_URL;
    keyKey = ARR.STORAGE.LIDARR_API_KEY;
  } else {
    urlKey = ARR.STORAGE.SONARR_URL;
    keyKey = ARR.STORAGE.SONARR_API_KEY;
  }

  const data = await chrome.storage.local.get([urlKey, keyKey]);
  const url = data[urlKey];
  const apiKey = data[keyKey];

  if (!url || !apiKey) {
    throw new Error(`${service} is not configured. Please open extension settings.`);
  }
  return { url: url.replace(/\/+$/, ''), apiKey };
}

// ---------------------------------------------------------------------------
// API request with version fallback (v3 → v1)
// Lidarr always uses v1; Radarr/Sonarr try v3 first then v1
// ---------------------------------------------------------------------------

async function apiRequest(service, method, path, body) {
  const { url, apiKey } = await getConfig(service);

  // Lidarr uses v1 only
  const versions = service === ARR.SERVICE.LIDARR
    ? ['v1']
    : versionCache[service] === 'v1'
      ? ['v1', 'v3']
      : ['v3', 'v1'];

  let lastError;
  for (const ver of versions) {
    const fullUrl = `${url}/api/${ver}${path}`;
    try {
      const result = await doFetch(fullUrl, method, apiKey, body);
      versionCache[service] = ver;  // remember working version
      return result;
    } catch (err) {
      lastError = err;
      // Only retry on 404 (wrong API version), not on auth/network errors
      if (!err.message.includes('HTTP 404')) throw err;
    }
  }
  throw lastError;
}

async function doFetch(fullUrl, method, apiKey, body) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ARR.TIMEOUT_MS);

  const opts = {
    method,
    headers: {
      'X-Api-Key': apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    signal: controller.signal,
  };
  if (body) opts.body = JSON.stringify(body);

  try {
    const res = await fetch(fullUrl, opts);
    clearTimeout(timer);

    if (!res.ok) {
      const text = await res.text();
      let detail;
      try {
        const json = JSON.parse(text);
        detail = json.message || (json[0] && json[0].errorMessage) || `HTTP ${res.status}`;
      } catch {
        detail = `HTTP ${res.status}: ${res.statusText}`;
      }
      throw new Error(detail);
    }
    return res.json();
  } catch (err) {
    clearTimeout(timer);
    if (err.name === 'AbortError') {
      throw new Error(`Request timed out connecting to ${service}. Is the server running?`);
    }
    // Network errors: provide helpful message
    if (err instanceof TypeError && err.message.includes('fetch')) {
      throw new Error(`Cannot reach server. Check the URL and ensure the server is running.`);
    }
    throw err;
  }
}

function wrap(fn) {
  return fn()
    .then(data => ({ success: true, data }))
    .catch(err => ({ success: false, error: err.message || String(err) }));
}

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------

function handleGetProfiles(service) {
  return wrap(() => apiRequest(service, 'GET', ARR.API.QUALITY_PROFILES));
}

function handleGetRootFolders(service) {
  return wrap(() => apiRequest(service, 'GET', ARR.API.ROOT_FOLDERS));
}

function handleGetMetadataProfiles(service) {
  return wrap(() => apiRequest(service, 'GET', ARR.API.METADATA_PROFILES));
}

function handleLookup(service, term, imdbId) {
  return wrap(async () => {
    if (service === ARR.SERVICE.RADARR) {
      const encoded = encodeURIComponent(term);
      const results = await apiRequest(service, 'GET', `${ARR.API.MOVIE_LOOKUP}?term=${encoded}`);
      if (!results || results.length === 0) {
        throw new Error('Movie not found. It may not yet exist in the TMDB/IMDb database.');
      }
      return results[0];
    }

    if (service === ARR.SERVICE.LIDARR) {
      const encoded = encodeURIComponent(term);
      const results = await apiRequest(service, 'GET', `${ARR.API.ARTIST_LOOKUP}?term=${encoded}`);
      if (!results || results.length === 0) {
        throw new Error('Artist not found. Try checking the name spelling or search manually in Lidarr.');
      }
      return results[0];
    }

    // Sonarr – search by title, then verify by imdbId if available
    const encoded = encodeURIComponent(term);
    const results = await apiRequest(service, 'GET', `${ARR.API.SERIES_LOOKUP}?term=${encoded}`);
    if (!results || results.length === 0) {
      throw new Error('Series not found. Try checking the title spelling or search manually in Sonarr.');
    }

    // Match by imdbId for precision (Sonarr doesn't support imdb: prefix lookup)
    if (imdbId) {
      const exact = results.find(s => s.imdbId === imdbId);
      if (exact) return exact;
    }
    return results[0];
  });
}

function handleAdd(service, payload) {
  return wrap(async () => {
    let path;
    if (service === ARR.SERVICE.RADARR) path = ARR.API.MOVIE_ADD;
    else if (service === ARR.SERVICE.LIDARR) path = ARR.API.ARTIST_ADD;
    else path = ARR.API.SERIES_ADD;
    return apiRequest(service, 'POST', path, payload);
  });
}

function handleTestConnection(service) {
  return wrap(async () => {
    const status = await apiRequest(service, 'GET', ARR.API.SYSTEM_STATUS);
    return {
      version: status.version || '?',
      appName: status.appName || service,
      apiVersion: versionCache[service] || 'v3',
    };
  });
}

// ---------------------------------------------------------------------------
// Monochrome (TIDAL) API – music search & download
// ---------------------------------------------------------------------------

async function getMonochromeQuality() {
  const data = await chrome.storage.local.get([ARR.STORAGE_MONOCHROME.QUALITY]);
  return data[ARR.STORAGE_MONOCHROME.QUALITY] || 'HI_RES_LOSSLESS';
}

async function getMonochromeInstances() {
  const data = await chrome.storage.local.get([ARR.STORAGE_MONOCHROME.INSTANCE_URL]);
  const custom = data[ARR.STORAGE_MONOCHROME.INSTANCE_URL];
  if (custom) return [custom.replace(/\/+$/, '')];
  // Shuffle default instances for load distribution
  const list = ARR.MONOCHROME_DEFAULT_INSTANCES.slice();
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = list[i]; list[i] = list[j]; list[j] = tmp;
  }
  return list;
}

async function monochromeFetch(path) {
  const instances = await getMonochromeInstances();
  // Up to instances.length * 2 attempts (matching original Monochrome logic)
  const maxAttempts = instances.length * 2;
  let idx = 0;
  let lastError;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const baseUrl = instances[idx % instances.length].replace(/\/+$/, '');
    try {
      const res = await fetch(baseUrl + path, {
        signal: AbortSignal.timeout(ARR.TIMEOUT_MS),
      });
      if (res.ok) return res;
      if (res.status === 429 || res.status >= 500) {
        // Rate limited or server error – try next instance
        idx++;
        lastError = new Error('HTTP ' + res.status + ' from ' + baseUrl);
        continue;
      }
      if (res.status === 401) {
        // Auth error – try next instance
        idx++;
        lastError = new Error('Auth failed on ' + baseUrl);
        continue;
      }
      lastError = new Error('HTTP ' + res.status);
      break; // 4xx other than 429/401 = stop
    } catch (err) {
      idx++;
      lastError = err;
      if (err.name === 'AbortError') continue; // timeout, try next
      // Network error – try next instance
    }
  }
  throw lastError || new Error('All Monochrome instances failed');
}

function handleMonochromeSearch(query, searchType) {
  return wrap(async () => {
    const paramMap = { track: 's', artist: 'a', album: 'al' };
    const param = paramMap[searchType] || 's';
    const res = await monochromeFetch(`/search/?${param}=${encodeURIComponent(query)}`);
    const json = await res.json();

    // Normalize: find the items array in the response
    const items = extractItems(json, searchType === 'artist' ? 'artists'
                                    : searchType === 'album' ? 'albums' : 'tracks');
    return { items, query, searchType };
  });
}

function extractItems(data, key) {
  if (!data || typeof data !== 'object') return [];
  if (Array.isArray(data)) return data;

  // Unwrap { data: ... } wrapper that some instances return
  if (data.data && typeof data.data === 'object') {
    var unwrapped = extractItems(data.data, key);
    if (unwrapped.length > 0) return unwrapped;
  }

  // Direct .items at top level
  if (data.items && Array.isArray(data.items)) return data.items;

  // Keyed section: e.g. data.artists.items or data.albums.items
  if (data[key]) {
    if (Array.isArray(data[key])) return data[key];
    if (data[key].items && Array.isArray(data[key].items)) return data[key].items;
  }

  // Deep recursive search – mirrors monochrome's findSearchSection logic
  var visited = new Set();
  function findItems(obj) {
    if (!obj || typeof obj !== 'object' || visited.has(obj)) return null;
    visited.add(obj);

    if (Array.isArray(obj)) {
      for (var i = 0; i < obj.length; i++) {
        var r = findItems(obj[i]);
        if (r) return r;
      }
      return null;
    }

    // Found a section with items array
    if (obj.items && Array.isArray(obj.items)) return obj.items;

    // Prioritise the expected key
    if (obj[key]) {
      var r2 = findItems(obj[key]);
      if (r2) return r2;
    }

    // Search all other values
    for (var vals = Object.values(obj), v = 0; v < vals.length; v++) {
      var r3 = findItems(vals[v]);
      if (r3) return r3;
    }
    return null;
  }

  return findItems(data) || [];
}

function handleMonochromeDownload(trackId, quality) {
  return wrap(async () => {
    const q = quality || await getMonochromeQuality();
    const res = await monochromeFetch('/track/?id=' + trackId + '&quality=' + q);
    const json = await res.json();
    const root = json.data || json;

    // Collect all candidate objects (response shape varies between instances)
    const candidates = [];
    if (Array.isArray(root)) {
      candidates.push(...root);
    } else {
      candidates.push(root);
      // Also check nested keys: track, info
      if (root.track) candidates.push(root.track);
      if (root.info) candidates.push(root.info);
    }

    let trackMeta = null;
    let streamInfo = null;
    let directUrl = null;

    for (const entry of candidates) {
      if (!entry || typeof entry !== 'object') continue;
      // Track metadata: has duration or title
      if (!trackMeta && (entry.duration || entry.title)) trackMeta = entry;
      if (!streamInfo && entry.manifest) streamInfo = entry;
      // Check both casing variants: originalTrackUrl and OriginalTrackUrl
      if (!directUrl && entry.originalTrackUrl) directUrl = entry.originalTrackUrl;
      if (!directUrl && entry.OriginalTrackUrl) directUrl = entry.OriginalTrackUrl;
    }

    // Also check root level for direct URL (both casings)
    if (!directUrl && root.originalTrackUrl) directUrl = root.originalTrackUrl;
    if (!directUrl && root.OriginalTrackUrl) directUrl = root.OriginalTrackUrl;

    // Resolve stream URL
    let streamUrl = directUrl || null;

    if (!streamUrl && streamInfo) {
      try {
        const decoded = atob(streamInfo.manifest);
        if (decoded.includes('<MPD')) {
          // Try LOSSLESS fallback for DASH streams
          if (q !== 'LOSSLESS') {
            return (await handleMonochromeDownload(trackId, 'LOSSLESS')).data
              || (() => { throw new Error('DASH stream – try lower quality'); })();
          }
          throw new Error('DASH streams not supported – try lower quality in settings');
        }
        try {
          const parsed = JSON.parse(decoded);
          if (parsed.urls && parsed.urls[0]) streamUrl = parsed.urls[0];
        } catch (_e) {
          const match = decoded.match(/https?:\/\/[\w\-.~:?#[@!$&'()*+,;=%/]+/);
          if (match) streamUrl = match[0];
        }
      } catch (err) {
        if (err.message.includes('DASH') || err.message.includes('quality')) throw err;
        throw new Error('Failed to decode stream manifest');
      }
    }

    if (!streamUrl) throw new Error('Could not resolve stream URL');

    // Extract artist name – try multiple response shapes
    function getArtistName(meta) {
      if (!meta) return null;
      if (meta.artist) {
        if (typeof meta.artist === 'string') return meta.artist;
        if (meta.artist.name) return meta.artist.name;
      }
      if (meta.artists && Array.isArray(meta.artists) && meta.artists.length > 0) {
        if (typeof meta.artists[0] === 'string') return meta.artists[0];
        if (meta.artists[0].name) return meta.artists[0].name;
      }
      return null;
    }

    // Extract title – try multiple response shapes
    function getTitle(meta) {
      if (!meta) return null;
      return meta.title || meta.name || null;
    }

    // Extract album title
    function getAlbumTitle(meta) {
      if (!meta) return null;
      if (meta.album) {
        if (typeof meta.album === 'string') return meta.album;
        if (meta.album.title) return meta.album.title;
        if (meta.album.name) return meta.album.name;
      }
      return null;
    }

    // Try trackMeta first, then fall back to scanning all candidates
    var title = getTitle(trackMeta);
    var artist = getArtistName(trackMeta);
    var album = getAlbumTitle(trackMeta);

    // If trackMeta didn't have the info, scan all candidates
    if (!title || !artist) {
      for (const entry of candidates) {
        if (!entry || typeof entry !== 'object') continue;
        if (!title) title = getTitle(entry);
        if (!artist) artist = getArtistName(entry);
        if (!album) album = getAlbumTitle(entry);
        if (title && artist) break;
      }
    }

    return {
      streamUrl,
      trackId,
      title: title || 'Unknown',
      artist: artist || 'Unknown',
      album: album || '',
      quality: q,
    };
  });
}

function handleMonochromeArtist(artistId) {
  return wrap(async () => {
    // Two requests: basic info + content (albums/releases)
    const [infoRes, contentRes] = await Promise.all([
      monochromeFetch('/artist/?id=' + artistId),
      monochromeFetch('/artist/?f=' + artistId + '&skip_tracks=true'),
    ]);
    const infoJson = await infoRes.json();
    const contentJson = await contentRes.json();
    const info = infoJson.data || infoJson;
    const content = contentJson.data || contentJson;

    // Extract albums from content response – try multiple shapes
    let albums = [];
    if (content.albums && Array.isArray(content.albums)) albums = content.albums;
    else if (content.albums && content.albums.items) albums = content.albums.items;
    // Also check for singles/EPs
    let singles = [];
    if (content.singles && Array.isArray(content.singles)) singles = content.singles;
    else if (content.singles && content.singles.items) singles = content.singles.items;
    // Also check compilations
    let compilations = [];
    if (content.compilations && Array.isArray(content.compilations)) compilations = content.compilations;
    else if (content.compilations && content.compilations.items) compilations = content.compilations.items;

    const allReleases = [...albums, ...singles, ...compilations];

    // Deduplicate albums by title + numberOfTracks (mirrors monochrome logic).
    // When duplicates exist, prefer explicit versions and those with more
    // metadata tags.
    const unique = new Map();
    for (const a of allReleases) {
      const key = JSON.stringify([(a.title || a.name || ''), a.numberOfTracks || 0]);
      if (unique.has(key)) {
        const existing = unique.get(key);
        // Prefer explicit version
        if (a.explicit && !existing.explicit) { unique.set(key, a); continue; }
        if (!a.explicit && existing.explicit) continue;
        // Prefer more metadata tags
        const existingTags = existing.mediaMetadata?.tags?.length || 0;
        const newTags = a.mediaMetadata?.tags?.length || 0;
        if (newTags > existingTags) unique.set(key, a);
      } else {
        unique.set(key, a);
      }
    }
    const dedupedReleases = Array.from(unique.values());

    return {
      name: info.name || content.name || '',
      id: artistId,
      albums: dedupedReleases.map(function (a) {
        return {
          id: a.id,
          title: a.title || a.name || '',
          year: a.releaseDate ? a.releaseDate.substring(0, 4) : '',
          tracks: a.numberOfTracks || a.tracksCount || 0,
          cover: a.cover || a.image || '',
          type: a.type || '',
        };
      }),
    };
  });
}

function handleMonochromeAlbum(albumId) {
  return wrap(async () => {
    const res = await monochromeFetch('/album/?id=' + albumId);
    const json = await res.json();
    const data = json.data || json;

    // Tracks can be in different shapes:
    // 1. data.items[].item (TIDAL format: wrapped in {item, type})
    // 2. data.tracks[] or data.tracks.items[]
    // 3. data.items[] directly
    let rawTracks = [];
    if (data.items && Array.isArray(data.items)) {
      rawTracks = data.items.map(function (entry) {
        return entry.item || entry; // unwrap {item, type} if needed
      });
    } else if (data.tracks && Array.isArray(data.tracks)) {
      rawTracks = data.tracks;
    } else if (data.tracks && data.tracks.items) {
      rawTracks = data.tracks.items;
    }

    return {
      id: albumId,
      title: data.title || data.name || '',
      artist: data.artist?.name || data.artists?.[0]?.name || '',
      tracks: rawTracks.map(function (t) {
        return {
          id: t.id,
          title: t.title || t.name || '',
          artist: t.artist?.name || t.artists?.[0]?.name || '',
          duration: t.duration || 0,
          trackNumber: t.trackNumber || t.index || 0,
        };
      }),
    };
  });
}
