import { clamp, smooth } from './rig.js';

export const FACE = [
  'blinkLeft','blinkRight','browRaise','browKnit','smile','frown','jawOpen',
  'lookLeft','lookRight','lookUp','lookDown',
];

export function expression(c) {
  const face={
    blinkLeft: c.blink, blinkRight:c.blinkR??c.blink,
    browRaise:c.brow, browKnit:c.knit, smile:c.smile, frown:c.frown, jawOpen:c.jaw,
    lookLeft:c.look, lookRight:-c.look, lookUp:c.lift, lookDown:-c.lift,
  };
  return Object.fromEntries(FACE.map(k=>[k, clamp(face[k]??0)]));
}

// Quick closure, slower reopening. Use explicit times for deterministic scrubbing.
export function blink(t,at) {
  return smooth((t-at)/.064)*(1-smooth((t-at-.074)/.115));
}
