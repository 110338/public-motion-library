import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { installCommunity } from '../../src/library/community.js';

export function files() {
  const root=new URL('../../community/',import.meta.url);
  const index=JSON.parse(readFileSync(new URL('index.json',root),'utf8'));
  const bytes=readFileSync(new URL('poses.bin',root));
  if (createHash('sha256').update(bytes).digest('hex')!==index.sha256) throw new Error('Community data checksum mismatch');
  return {index,bytes};
}

export function readCommunity() {
  const {index,bytes}=files();
  return installCommunity(index,bytes);
}
