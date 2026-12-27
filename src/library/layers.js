// All four flags describe output capabilities. Body motion is always present.
// Hands means finger articulation, not loss of the two v1 wrist slots.
export const OPTIONAL=['muscles','face','hands'];
export const BASIC=Object.freeze({muscles:false,face:false,hands:false});
export const FULL=Object.freeze({muscles:true,face:true,hands:true});
export function selectLayers(input=BASIC) {
  if (input==='basic') return BASIC;
  if (input==='full') return FULL;
  if (!input||typeof input!=='object'||Array.isArray(input)) throw new TypeError('Expected basic, full or layer flags');
  for (const [key,on] of Object.entries(input)) {
    if (!OPTIONAL.includes(key)||typeof on!=='boolean') throw new RangeError('Invalid layer '+key);
  }
  return {...BASIC,...input};
}
export const fingerSlot=name=>/^(left|right)(Thumb|Index|Middle|Ring|Little)[123]$/.test(name);
export const muscleSlot=name=>/^(inhale|(left|right)(Biceps|Quad))$/.test(name);
