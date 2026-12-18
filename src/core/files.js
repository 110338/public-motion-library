import { sha256Hex, bytesFrom, textFrom, prettyJson } from './hash.js';

export const SIGNED_FILES = ['pack.json', 'motion.json', 'compatibility.json', 'source.bvh', 'preview.png'];

export function decodeBase64(base64) {
  const clean = String(base64).replace(/^data:[^;]+;base64,/, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function encodeBase64(bytesOrString) {
  const bytes = bytesFrom(bytesOrString);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function readPngInfo(bytes) {
  const data = bytesFrom(bytes);
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (data.length < 33 || signature.some((value, index) => data[index] !== value)) {
    return { ok: false, reason: '不是有效的 PNG 文件签名' };
  }
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  if (!width || !height || data.length > 12 * 1024 * 1024) {
    return { ok: false, reason: 'PNG 尺寸或大小无效' };
  }
  return { ok: true, width, height, bytes: data.length };
}

export async function buildChecksums(files) {
  const lines = [];
  for (const name of SIGNED_FILES) {
    if (!files[name]) continue;
    lines.push(`${await sha256Hex(files[name])}  ${name}`);
  }
  return `${lines.join('\n')}\n`;
}

/**
 * 把动作包对象渲染成规范的 6 个文件。
 * 所有键固定、JSON 2 空格缩进，保证校验和可复算。
 */
export async function renderPackFiles({ manifest, motion, compatibility, sourceText, previewBytes, previewPngBytes }) {
  const preview = previewPngBytes || previewBytes;
  const files = {
    'pack.json': bytesFrom(prettyJson(manifest)),
    'motion.json': bytesFrom(prettyJson(motion)),
    'compatibility.json': bytesFrom(prettyJson(compatibility)),
    'source.bvh': bytesFrom(String(sourceText).replace(/\r\n/g, '\n').replace(/\r/g, '\n')),
  };
  if (preview) files['preview.png'] = bytesFrom(preview);
  files['CHECKSUMS.sha256'] = bytesFrom(await buildChecksums(files));
  return files;
}

export function parsePackJsonFiles(files) {
  const json = {};
  for (const name of ['pack.json', 'motion.json', 'compatibility.json']) {
    if (!files[name]) throw new Error(`缺少 ${name}`);
    json[name] = JSON.parse(textFrom(files[name]));
  }
  return {
    manifest: json['pack.json'],
    motion: json['motion.json'],
    compatibility: json['compatibility.json'],
    sourceText: files['source.bvh'] ? textFrom(files['source.bvh']) : '',
    previewBytes: files['preview.png'] || null,
    checksumsText: files['CHECKSUMS.sha256'] ? textFrom(files['CHECKSUMS.sha256']) : '',
    files,
  };
}

export function fileSize(files, name) {
  return files[name] ? bytesFrom(files[name]).length : 0;
}

/**
 * 把 ZIP 文件字节解出为 name → Uint8Array。只支持 stored（method 0）以及
 * data descriptor，用于自检本原型的“导出 ZIP → 重新读入校验”闭环。
 */
export function parseStoredZip(bytes) {
  const data = bytesFrom(bytes);
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const decoder = new TextDecoder();
  let eocd = -1;
  for (let i = data.length - 22; i >= Math.max(0, data.length - 65557); i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('不是有效的 ZIP：找不到目录结尾');
  const totalEntries = view.getUint16(eocd + 10, true);
  const centralOffset = view.getUint32(eocd + 16, true);
  const entries = new Map();
  let cursor = centralOffset;
  for (let i = 0; i < totalEntries; i += 1) {
    if (view.getUint32(cursor, true) !== 0x02014b50) throw new Error('ZIP 中央目录损坏');
    const compressMethod = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const name = decoder.decode(data.subarray(cursor + 46, cursor + 46 + nameLength));
    if (compressMethod !== 0) throw new Error(`ZIP 条目 ${name} 使用了非 stored 压缩，本读取器只支持原型导出的 stored ZIP`);
    if (view.getUint32(localOffset, true) !== 0x04034b50) throw new Error(`ZIP 条目 ${name} 本地头损坏`);
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const start = localOffset + 30 + localNameLength + localExtraLength;
    const payload = data.slice(start, start + compressedSize);
    if (payload.length !== compressedSize) throw new Error(`ZIP 条目 ${name} 数据被截断`);
    entries.set(name, payload);
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}
