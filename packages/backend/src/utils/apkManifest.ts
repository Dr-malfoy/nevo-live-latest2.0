import fs from 'fs';
import zlib from 'zlib';

export interface ApkManifestInfo {
  packageName: string;
  versionCode: number;
  versionName: string;
}

const EOCD_SIGNATURE = 0x06054b50;
const CD_SIGNATURE = 0x02014b50;
const LFH_SIGNATURE = 0x04034b50;

const RES_STRING_POOL_TYPE = 0x0001;
const RES_XML_TYPE = 0x0003;
const RES_XML_RESOURCE_MAP_TYPE = 0x0180;
const RES_XML_START_ELEMENT_TYPE = 0x0102;
const UTF8_FLAG = 1 << 8;

const ATTR_RES_VERSION_CODE = 0x0101021b;
const ATTR_RES_VERSION_NAME = 0x0101021c;
const ATTR_RES_VERSION_CODE_MAJOR = 0x01010576;

function extractAndroidManifestBytes(filePath: string): Buffer {
  const fd = fs.openSync(filePath, 'r');
  try {
    const stat = fs.fstatSync(fd);
    const fileSize = stat.size;
    if (fileSize < 22) {
      throw new Error('File is too small to be a valid APK');
    }

    // Read tail (max 65557 bytes) to locate ZIP End of Central Directory (EOCD)
    const tailLen = Math.min(fileSize, 65557);
    const tailBuf = Buffer.alloc(tailLen);
    fs.readSync(fd, tailBuf, 0, tailLen, fileSize - tailLen);

    let eocdOffset = -1;
    for (let i = tailLen - 22; i >= 0; i--) {
      if (tailBuf.readUInt32LE(i) === EOCD_SIGNATURE) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset === -1) {
      throw new Error('ZIP End of Central Directory not found');
    }

    const cdSize = tailBuf.readUInt32LE(eocdOffset + 12);
    const cdOffset = tailBuf.readUInt32LE(eocdOffset + 16);
    if (cdOffset + cdSize > fileSize) {
      throw new Error('Corrupt ZIP Central Directory offsets');
    }

    const cdBuf = Buffer.alloc(cdSize);
    fs.readSync(fd, cdBuf, 0, cdSize, cdOffset);

    let pos = 0;
    while (pos + 46 <= cdSize) {
      if (cdBuf.readUInt32LE(pos) !== CD_SIGNATURE) break;

      const compressionMethod = cdBuf.readUInt16LE(pos + 10);
      const compressedSize = cdBuf.readUInt32LE(pos + 20);
      const nameLen = cdBuf.readUInt16LE(pos + 28);
      const extraLen = cdBuf.readUInt16LE(pos + 30);
      const commentLen = cdBuf.readUInt16LE(pos + 32);
      const localHeaderOffset = cdBuf.readUInt32LE(pos + 42);

      const name = cdBuf.toString('utf8', pos + 46, pos + 46 + nameLen);
      if (name === 'AndroidManifest.xml') {
        const lfhBuf = Buffer.alloc(30);
        fs.readSync(fd, lfhBuf, 0, 30, localHeaderOffset);
        if (lfhBuf.readUInt32LE(0) !== LFH_SIGNATURE) {
          throw new Error('Invalid local file header for AndroidManifest.xml');
        }
        const lfhNameLen = lfhBuf.readUInt16LE(26);
        const lfhExtraLen = lfhBuf.readUInt16LE(28);
        const dataOffset = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;

        const rawData = Buffer.alloc(compressedSize);
        fs.readSync(fd, rawData, 0, compressedSize, dataOffset);

        if (compressionMethod === 0) return rawData;
        if (compressionMethod === 8) return zlib.inflateRawSync(rawData);
        throw new Error(`Unsupported ZIP compression method: ${compressionMethod}`);
      }

      pos += 46 + nameLen + extraLen + commentLen;
    }

    throw new Error('AndroidManifest.xml not found inside APK');
  } finally {
    fs.closeSync(fd);
  }
}

function readUtf8Length(buf: Buffer, offset: number): { length: number; next: number } {
  const first = buf[offset];
  if ((first & 0x80) !== 0) {
    return { length: ((first & 0x7f) << 8) | buf[offset + 1], next: offset + 2 };
  }
  return { length: first, next: offset + 1 };
}

function readUtf16Length(buf: Buffer, offset: number): { length: number; next: number } {
  const first = buf.readUInt16LE(offset);
  if ((first & 0x8000) !== 0) {
    return {
      length: ((first & 0x7fff) << 16) | buf.readUInt16LE(offset + 2),
      next: offset + 4,
    };
  }
  return { length: first, next: offset + 2 };
}

function parseBinaryXmlManifest(buf: Buffer): ApkManifestInfo {
  if (buf.length < 8 || buf.readUInt16LE(0) !== RES_XML_TYPE) {
    throw new Error('AndroidManifest.xml is not valid Android Binary XML');
  }

  let strings: string[] = [];
  let resourceIds: number[] = [];

  let offset = buf.readUInt16LE(2); // skip root ResXMLTree_header (8 bytes)
  while (offset + 8 <= buf.length) {
    const chunkType = buf.readUInt16LE(offset);
    const headerSize = buf.readUInt16LE(offset + 2);
    const chunkSize = buf.readUInt32LE(offset + 4);
    if (chunkSize < 8 || offset + chunkSize > buf.length) break;

    if (chunkType === RES_STRING_POOL_TYPE) {
      const stringCount = buf.readUInt32LE(offset + 8);
      const flags = buf.readUInt32LE(offset + 16);
      const stringsStart = buf.readUInt32LE(offset + 20);
      const isUtf8 = (flags & UTF8_FLAG) !== 0;

      strings = new Array<string>(stringCount);
      const offsetsStart = offset + headerSize;
      const poolDataStart = offset + stringsStart;

      for (let i = 0; i < stringCount; i++) {
        const strOff = poolDataStart + buf.readUInt32LE(offsetsStart + i * 4);
        if (isUtf8) {
          const charLen = readUtf8Length(buf, strOff);
          const byteLen = readUtf8Length(buf, charLen.next);
          strings[i] = buf.toString('utf8', byteLen.next, byteLen.next + byteLen.length);
        } else {
          const charLen = readUtf16Length(buf, strOff);
          strings[i] = buf.toString('utf16le', charLen.next, charLen.next + charLen.length * 2);
        }
      }
    } else if (chunkType === RES_XML_RESOURCE_MAP_TYPE) {
      const count = Math.floor((chunkSize - headerSize) / 4);
      resourceIds = new Array<number>(count);
      for (let i = 0; i < count; i++) {
        resourceIds[i] = buf.readUInt32LE(offset + headerSize + i * 4);
      }
    } else if (chunkType === RES_XML_START_ELEMENT_TYPE) {
      const elemNameIdx = buf.readInt32LE(offset + 20);
      const elemName = elemNameIdx >= 0 && elemNameIdx < strings.length ? strings[elemNameIdx] : '';

      if (elemName === 'manifest') {
        const attrStart = buf.readUInt16LE(offset + 24);
        const attrSize = buf.readUInt16LE(offset + 26) || 20;
        const attrCount = buf.readUInt16LE(offset + 28);

        let packageName = '';
        let versionCode = 0;
        let versionCodeMajor = 0;
        let versionName = '';

        const attrsBase = offset + headerSize + attrStart;
        for (let i = 0; i < attrCount; i++) {
          const aOff = attrsBase + i * attrSize;
          if (aOff + 20 > offset + chunkSize) break;

          const nameIdx = buf.readInt32LE(aOff + 4);
          const rawValueIdx = buf.readInt32LE(aOff + 8);
          const valueType = buf[aOff + 15];
          const valueData = buf.readInt32LE(aOff + 16);

          const attrName = nameIdx >= 0 && nameIdx < strings.length ? strings[nameIdx] : '';
          const resId = nameIdx >= 0 && nameIdx < resourceIds.length ? resourceIds[nameIdx] : 0;

          const readStringVal = (): string => {
            if (rawValueIdx >= 0 && rawValueIdx < strings.length) return strings[rawValueIdx];
            if (valueType === 0x03 && valueData >= 0 && valueData < strings.length) return strings[valueData];
            return '';
          };

          if (attrName === 'package') {
            packageName = readStringVal();
          } else if (resId === ATTR_RES_VERSION_CODE || attrName === 'versionCode') {
            versionCode = valueData >>> 0;
          } else if (resId === ATTR_RES_VERSION_CODE_MAJOR || attrName === 'versionCodeMajor') {
            versionCodeMajor = valueData >>> 0;
          } else if (resId === ATTR_RES_VERSION_NAME || attrName === 'versionName') {
            versionName = readStringVal();
          }
        }

        const fullVersionCode =
          versionCodeMajor > 0 ? versionCodeMajor * 4294967296 + versionCode : versionCode;

        if (!packageName || fullVersionCode <= 0) {
          throw new Error('Could not extract packageName or versionCode from AndroidManifest.xml');
        }

        return {
          packageName,
          versionCode: fullVersionCode,
          versionName: versionName || String(fullVersionCode),
        };
      }
    }

    offset += chunkSize;
  }

  throw new Error('<manifest> element not found in AndroidManifest.xml');
}

export function inspectApkManifest(filePath: string): ApkManifestInfo {
  const manifestBytes = extractAndroidManifestBytes(filePath);
  return parseBinaryXmlManifest(manifestBytes);
}
