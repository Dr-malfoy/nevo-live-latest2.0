export interface BrowserApkManifestInfo {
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

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Browser does not support DecompressionStream');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  await writer.write(new Uint8Array(compressed));
  await writer.close();

  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
  }
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

async function extractManifestFromFile(file: File): Promise<Uint8Array> {
  const fileSize = file.size;
  if (fileSize < 22) throw new Error('File too small to be a valid APK');

  const tailLen = Math.min(fileSize, 65557);
  const tailBuf = await file.slice(fileSize - tailLen, fileSize).arrayBuffer();
  const tailView = new DataView(tailBuf);

  let eocdOffset = -1;
  for (let i = tailLen - 22; i >= 0; i--) {
    if (tailView.getUint32(i, true) === EOCD_SIGNATURE) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) throw new Error('ZIP End of Central Directory not found');

  const cdSize = tailView.getUint32(eocdOffset + 12, true);
  const cdOffset = tailView.getUint32(eocdOffset + 16, true);
  if (cdOffset + cdSize > fileSize) throw new Error('Corrupt ZIP Central Directory');

  const cdBuf = await file.slice(cdOffset, cdOffset + cdSize).arrayBuffer();
  const cdView = new DataView(cdBuf);
  const cdBytes = new Uint8Array(cdBuf);
  const decoder = new TextDecoder('utf-8');

  let pos = 0;
  while (pos + 46 <= cdSize) {
    if (cdView.getUint32(pos, true) !== CD_SIGNATURE) break;
    const method = cdView.getUint16(pos + 10, true);
    const compSize = cdView.getUint32(pos + 20, true);
    const nameLen = cdView.getUint16(pos + 28, true);
    const extraLen = cdView.getUint16(pos + 30, true);
    const commentLen = cdView.getUint16(pos + 32, true);
    const lfhOffset = cdView.getUint32(pos + 42, true);

    const name = decoder.decode(cdBytes.subarray(pos + 46, pos + 46 + nameLen));
    if (name === 'AndroidManifest.xml') {
      const lfhBuf = await file.slice(lfhOffset, lfhOffset + 30).arrayBuffer();
      const lfhView = new DataView(lfhBuf);
      if (lfhView.getUint32(0, true) !== LFH_SIGNATURE) {
        throw new Error('Invalid local file header');
      }
      const lfhNameLen = lfhView.getUint16(26, true);
      const lfhExtraLen = lfhView.getUint16(28, true);
      const dataStart = lfhOffset + 30 + lfhNameLen + lfhExtraLen;
      const rawBuf = await file.slice(dataStart, dataStart + compSize).arrayBuffer();
      const rawBytes = new Uint8Array(rawBuf);

      if (method === 0) return rawBytes;
      if (method === 8) return inflateRawBytes(rawBytes);
      throw new Error(`Unsupported compression method ${method}`);
    }

    pos += 46 + nameLen + extraLen + commentLen;
  }

  throw new Error('AndroidManifest.xml not found in APK');
}

function readUtf8Len(bytes: Uint8Array, offset: number): { length: number; next: number } {
  const first = bytes[offset];
  if ((first & 0x80) !== 0) {
    return { length: ((first & 0x7f) << 8) | bytes[offset + 1], next: offset + 2 };
  }
  return { length: first, next: offset + 1 };
}

function readUtf16Len(view: DataView, offset: number): { length: number; next: number } {
  const first = view.getUint16(offset, true);
  if ((first & 0x8000) !== 0) {
    return {
      length: ((first & 0x7fff) << 16) | view.getUint16(offset + 2, true),
      next: offset + 4,
    };
  }
  return { length: first, next: offset + 2 };
}

function parseAxml(bytes: Uint8Array): BrowserApkManifestInfo {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 8 || view.getUint16(0, true) !== RES_XML_TYPE) {
    throw new Error('Invalid Android Binary XML');
  }

  const utf8Decoder = new TextDecoder('utf-8');
  const utf16Decoder = new TextDecoder('utf-16le');
  let strings: string[] = [];
  let resourceIds: number[] = [];

  let offset = view.getUint16(2, true);
  while (offset + 8 <= bytes.byteLength) {
    const chunkType = view.getUint16(offset, true);
    const headerSize = view.getUint16(offset + 2, true);
    const chunkSize = view.getUint32(offset + 4, true);
    if (chunkSize < 8 || offset + chunkSize > bytes.byteLength) break;

    if (chunkType === RES_STRING_POOL_TYPE) {
      const stringCount = view.getUint32(offset + 8, true);
      const flags = view.getUint32(offset + 16, true);
      const stringsStart = view.getUint32(offset + 20, true);
      const isUtf8 = (flags & UTF8_FLAG) !== 0;

      strings = new Array<string>(stringCount);
      const offsetsStart = offset + headerSize;
      const poolDataStart = offset + stringsStart;

      for (let i = 0; i < stringCount; i++) {
        const strOff = poolDataStart + view.getUint32(offsetsStart + i * 4, true);
        if (isUtf8) {
          const charLen = readUtf8Len(bytes, strOff);
          const byteLen = readUtf8Len(bytes, charLen.next);
          strings[i] = utf8Decoder.decode(bytes.subarray(byteLen.next, byteLen.next + byteLen.length));
        } else {
          const charLen = readUtf16Len(view, strOff);
          strings[i] = utf16Decoder.decode(
            bytes.subarray(charLen.next, charLen.next + charLen.length * 2)
          );
        }
      }
    } else if (chunkType === RES_XML_RESOURCE_MAP_TYPE) {
      const count = Math.floor((chunkSize - headerSize) / 4);
      resourceIds = new Array<number>(count);
      for (let i = 0; i < count; i++) {
        resourceIds[i] = view.getUint32(offset + headerSize + i * 4, true);
      }
    } else if (chunkType === RES_XML_START_ELEMENT_TYPE) {
      const elemNameIdx = view.getInt32(offset + 20, true);
      const elemName = elemNameIdx >= 0 && elemNameIdx < strings.length ? strings[elemNameIdx] : '';

      if (elemName === 'manifest') {
        const attrStart = view.getUint16(offset + 24, true);
        const attrSize = view.getUint16(offset + 26, true) || 20;
        const attrCount = view.getUint16(offset + 28, true);

        let packageName = '';
        let versionCode = 0;
        let versionCodeMajor = 0;
        let versionName = '';

        const attrsBase = offset + headerSize + attrStart;
        for (let i = 0; i < attrCount; i++) {
          const aOff = attrsBase + i * attrSize;
          if (aOff + 20 > offset + chunkSize) break;

          const nameIdx = view.getInt32(aOff + 4, true);
          const rawValueIdx = view.getInt32(aOff + 8, true);
          const valueType = bytes[aOff + 15];
          const valueData = view.getInt32(aOff + 16, true);

          const attrName = nameIdx >= 0 && nameIdx < strings.length ? strings[nameIdx] : '';
          const resId = nameIdx >= 0 && nameIdx < resourceIds.length ? resourceIds[nameIdx] : 0;

          const readStr = (): string => {
            if (rawValueIdx >= 0 && rawValueIdx < strings.length) return strings[rawValueIdx];
            if (valueType === 0x03 && valueData >= 0 && valueData < strings.length) return strings[valueData];
            return '';
          };

          if (attrName === 'package') {
            packageName = readStr();
          } else if (resId === ATTR_RES_VERSION_CODE || attrName === 'versionCode') {
            versionCode = valueData >>> 0;
          } else if (resId === ATTR_RES_VERSION_CODE_MAJOR || attrName === 'versionCodeMajor') {
            versionCodeMajor = valueData >>> 0;
          } else if (resId === ATTR_RES_VERSION_NAME || attrName === 'versionName') {
            versionName = readStr();
          }
        }

        const fullVersionCode =
          versionCodeMajor > 0 ? versionCodeMajor * 4294967296 + versionCode : versionCode;

        if (!packageName || fullVersionCode <= 0) {
          throw new Error('Could not read packageName or versionCode from APK');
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

  throw new Error('<manifest> element not found in APK');
}

export async function inspectApkInBrowser(file: File): Promise<BrowserApkManifestInfo> {
  const bytes = await extractManifestFromFile(file);
  return parseAxml(bytes);
}
