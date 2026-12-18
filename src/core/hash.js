const encoder = new TextEncoder();

export function bytesFrom(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  return encoder.encode(String(input));
}

export function textFrom(input) {
  return new TextDecoder().decode(bytesFrom(input));
}

export async function sha256Hex(input) {
  const bytes = bytesFrom(input);
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('当前环境没有 Web Crypto，无法计算 SHA-256');
  const digest = await subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
}

export function prettyJson(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

export function parseChecksums(text) {
  const map = new Map();
  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = /^([a-f0-9]{64})\s{1,2}\*?(.+)$/i.exec(line);
    if (!match) throw new Error(`CHECKSUMS.sha256 行格式无效：${line.slice(0, 60)}`);
    const name = match[2].trim().replace(/^\.\//, '');
    if (map.has(name)) throw new Error(`CHECKSUMS.sha256 重复列出 ${name}`);
    map.set(name, match[1].toLowerCase());
  }
  return map;
}
