import { DIGITS, signOf, mix, clamp } from './rig.js';

// Curl per digit, thumb opposition, fan. Values are controls in [0,1].
// A relaxed hand has a cascade from index to little finger.
export const HANDS = {
  relax:  [.20,.17,.24,.32,.40,.22,.13],
  open:   [.10,.02,.04,.07,.11,.08,.85],
  point:  [.44,.01,.83,.91,.94,.58,.15],
  cup:    [.42,.34,.42,.47,.53,.47,.36],
  grip:   [.74,.65,.73,.79,.82,.77,.22],
  fist:   [.88,.94,.97,.98,.98,.89,.05],
  pinch:  [.55,.48,.30,.32,.42,.95,.25],
};

export function articulateHand(side, hand, turn) {
  const s=signOf(side);
  const opposition=clamp(hand[5]), fan=clamp(hand[6]);
  for (let i=0;i<5;i++) {
    const f=clamp(hand[i]), prefix=side+DIGITS[i];
    if (i===0) {
      // CMC abduction and opposition bring the thumb around the palm.
      turn(prefix+1, 23+35*opposition, -s*(18+52*opposition), s*(-37+44*opposition));
      turn(prefix+2, 6+30*f, 0, s*(12+18*f));
      turn(prefix+3, 8+48*f);
    } else {
      const spread=[0,-13,-3,6,19][i]*fan*(1-f);
      turn(prefix+1, 73*f, 0, s*spread);
      turn(prefix+2, 99*f);
      turn(prefix+3, mix(0,64,f));
    }
  }
}
