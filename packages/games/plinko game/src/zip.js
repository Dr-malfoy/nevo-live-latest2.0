const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const MAX_FILES = 2000;
const MAX_TOTAL_BYTES = 100 * 1024 * 1024; // 100 MB

/**
 * Find End of Central Directory record offset in a ZIP buffer.
 */
function findEocdOffset(buf) {
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      const commentLen = buf.readUInt16LE(i + 20);
      if (i + 22 + commentLen === buf.length) {
        return i;
      }
    }
  }
  return -1;
}

/**
 * Normalize and validate an archive entry path to prevent Zip Slip.
 */
function sanitizeEntryPath(rawName) {
  const normalized = rawName.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.includes('\0') || /^[a-zA-Z]:/.test(normalized)) {
    return null;
  }
  const parts = normalized.split('/').filter(Boolean);
  if (parts.length === 0 || parts.some((p) => p === '..' || p === '.')) {
    return null;
  }
  if (parts[0] === '__MACOSX' || parts[parts.length - 1] === '.DS_Store') {
    return null;
  }
  return parts.join('/');
}

/**
 * Parse entries from a ZIP buffer without external dependencies.
 */
function parseZipEntries(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 22) {
    throw new Error('Invalid or empty ZIP archive.');
  }

  const eocdOffset = findEocdOffset(buf);
  if (eocdOffset === -1) {
    throw new Error('Invalid ZIP file: End of Central Directory not found.');
  }

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);

  if (totalEntries > MAX_FILES) {
    throw new Error(`ZIP contains too many entries (max ${MAX_FILES}).`);
  }

  const entries = [];
  let pos = cdOffset;
  let totalUncompressed = 0;

  for (let i = 0; i < totalEntries; i++) {
    if (pos + 46 > buf.length || buf.readUInt32LE(pos) !== 0x02014b50) {
      throw new Error('Corrupted ZIP Central Directory.');
    }

    const flags = buf.readUInt16LE(pos + 8);
    const method = buf.readUInt16LE(pos + 10);
    const compressedSize = buf.readUInt32LE(pos + 20);
    const uncompressedSize = buf.readUInt32LE(pos + 24);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localOffset = buf.readUInt32LE(pos + 42);

    const encoding = (flags & 0x800) !== 0 ? 'utf8' : 'latin1';
    const rawName = buf.toString(encoding, pos + 46, pos + 46 + nameLen);
    pos += 46 + nameLen + extraLen + commentLen;

    const isDir = rawName.endsWith('/');
    const cleanPath = sanitizeEntryPath(rawName);
    if (!cleanPath || isDir) {
      continue;
    }

    if (localOffset + 30 > buf.length || buf.readUInt32LE(localOffset) !== 0x04034b50) {
      throw new Error(`Corrupted local header for ${cleanPath}.`);
    }

    const localNameLen = buf.readUInt16LE(localOffset + 26);
    const localExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;

    if (dataEnd > buf.length) {
      throw new Error(`Truncated ZIP entry data for ${cleanPath}.`);
    }

    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MAX_TOTAL_BYTES) {
      throw new Error('ZIP uncompressed size exceeds 100 MB limit.');
    }

    const compressedSlice = buf.subarray(dataStart, dataEnd);
    let data;
    if (method === 0) {
      data = Buffer.from(compressedSlice);
    } else if (method === 8) {
      data = zlib.inflateRawSync(compressedSlice);
    } else {
      throw new Error(`Unsupported ZIP compression method (${method}) for ${cleanPath}. Use Store or Deflate.`);
    }

    entries.push({ path: cleanPath, data });
  }

  return entries;
}

/**
 * Extract ZIP buffer into targetDir, unwrapping a single root wrapper folder if present.
 * Returns the relative entry HTML path (e.g. "index.html").
 */
function extractZipGame(buf, targetDir) {
  const entries = parseZipEntries(buf);
  if (entries.length === 0) {
    throw new Error('ZIP archive contains no valid files.');
  }

  // Detect if every file shares a single top-level directory (common when zipping a folder)
  const topDirs = new Set(entries.map((e) => (e.path.includes('/') ? e.path.split('/')[0] : null)));
  let stripPrefix = '';
  if (topDirs.size === 1 && !topDirs.has(null)) {
    stripPrefix = `${Array.from(topDirs)[0]}/`;
  }

  fs.mkdirSync(targetDir, { recursive: true });
  const extractedFiles = [];

  for (const entry of entries) {
    const relPath = stripPrefix && entry.path.startsWith(stripPrefix)
      ? entry.path.slice(stripPrefix.length)
      : entry.path;

    if (!relPath) continue;

    const destPath = path.resolve(targetDir, relPath);
    const resolvedBase = path.resolve(targetDir);
    if (!destPath.startsWith(resolvedBase + path.sep)) {
      throw new Error(`Blocked unsafe path: ${relPath}`);
    }

    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.writeFileSync(destPath, entry.data);
    extractedFiles.push(relPath);
  }

  const htmlFiles = extractedFiles.filter((f) => /\.html?$/i.test(f));
  if (htmlFiles.length === 0) {
    throw new Error('No .html entry file found inside the ZIP archive.');
  }

  // Prefer root index.html, then shortest path index.html, then first html file
  const rootIndex = htmlFiles.find((f) => f.toLowerCase() === 'index.html');
  if (rootIndex) return rootIndex;

  const anyIndex = htmlFiles
    .filter((f) => path.basename(f).toLowerCase() === 'index.html')
    .sort((a, b) => a.length - b.length)[0];
  if (anyIndex) return anyIndex;

  return htmlFiles.sort((a, b) => a.length - b.length)[0];
}

module.exports = {
  extractZipGame
};
