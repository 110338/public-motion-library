import { createRig, clamp, SIDES, sub } from '../performer/rig.js';
import { distance3, DEG2RAD, roundNumber } from '../core/fk.js';
import { splitMotion,joinMotion,bakeMotion,openMotion } from './tracks.js';
import { selectLayers } from './layers.js';

function flex(a,b,c) {
  const u=sub(b,a),v=sub(c,b);
  const norm=distance3(b,a)*distance3(c,b);
  if (norm<1e-8) return 0;
  return Math.acos(clamp(u.reduce((n,x,i)=>n+x*v[i],0)/norm,-1,1))/DEG2RAD;
}

// Fit one detail clip to the input span without changing its body clock or any
// existing track. This is a local-space overlay. A different wrist bind axis
// still needs a rig-specific correction in the destination tool.
export function enrichMotion(data,id,options='full',overrides={}) {
  const flags=selectLayers(options);
  const parts=splitMotion(data);
  const {body}=parts;
  const template=splitMotion(bakeMotion(createRig('heng',flags),id,60,overrides));
  const source=openMotion(body);
  for (const key of ['face','hands','muscles']) {
    if (!flags[key]||parts[key]) continue;
    const track=template[key];
    const rows=track.samples;
    const samples=Array.from({length:body.frameCount},(_,i)=>{
      const at=i/(body.frameCount-1)*(rows.length-1);
      const a=Math.floor(at),b=Math.min(a+1,rows.length-1);
      const row=rows[a].map((x,n)=>roundNumber(x+(rows[b][n]-x)*(at-a)));
      if (key==='muscles') {
        const {positions}=source.frame(i);
        const point=name=>positions[source.rig.nameToIndex.get(name)];
        for (const side of SIDES) {
          const angle=segment=>flex(...segment.map(n=>point(side+n)));
          const elbow=angle(['UpperArm','LowerArm','Hand']);
          const knee=angle(['UpperLeg','LowerLeg','Foot']);
          row[track.names.indexOf(side+'Biceps')]=roundNumber(clamp((elbow-12)/110));
          row[track.names.indexOf(side+'Quad')]=roundNumber(clamp((knee-18)/80));
        }
      }
      return row;
    });
    parts[key]={...track,samples};
  }
  return joinMotion(parts);
}
