import { buildPackFromBvh } from '../core/pack.js';
import { splitMotion, fingerprints,compareTracks } from './tracks.js';

export function readSource(filename,text) {
  if (/\.bvh$/i.test(filename)) {
    const {motion,warnings}=buildPackFromBvh({filename,text});
    return {motion,warnings};
  }
  const motion=JSON.parse(text);
  splitMotion(motion);
  return {motion,warnings:[]};
}

// Check all versions: a later version might already contain this exact enhancement.
export async function classify(motion,catalog) {
  const keys=await fingerprints(motion);
  const found=catalog.filter(entry=>entry.keys.body===keys.body);
  const duplicate=found.find(entry=>compareTracks(keys,entry.keys)==='duplicate');
  if(duplicate) return {kind:'duplicate',match:duplicate.id,keys};
  if(found.length) {
    const match=found[0];
    return {kind:'extension',match:match.id,keys,changes:Object.keys(keys).filter(k=>keys[k]!==match.keys[k])};
  }
  return {kind:'new',keys};
}
