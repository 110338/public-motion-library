// Drawing figures. +Z is the front. Section coordinates are millimetres,
// measured from the actual pivots of the same skeleton used by playback.
import { add, clamp, mix, SIDES, signOf, smooth } from './rig.js';
import { handParts, part, faceTargets } from './standard-head.js';
import { sculpt, bell, round } from './volume.js';

const pearl='#f3f4f4',light='#e5ebf1',core='#ccd6e0',lining='#9aadbf';
const seam='#57718b',ink='#38516c',brass='#c29c62',guide='#5e7c9b';
const ease=(x,a,b)=>smooth((x-a)/(b-a));
const fade=(one,two,v)=>v<=0?one:v>=1?two:[one,two,v];
const pos=x=>Math.max(0,x);
const abs=Math.abs;

// An optional study head carries the expression layer. Match the same
// crown, jaw line and pivot as the blank face. Reuse the sculpted neck.
function portrait(mesh,rig,male) {
  for (const key of ['face','eyes','brows']) {
    const {count,faces,points}=part((male?'':'xian_')+key);
    mesh.patch(count,faces,i=>{
      const {v,n,color:sample}=points[i], [x,y,z]=v;
      const scale=male?.894:.909;
      const point=[x*(male?.88:.896),y*scale-(male?.029:.039),z*(male?.824:.845)+.016];
      const neck=key==='face'?Math.max(ease(y,.086,.004)*ease(z,.065,.025),ease(y,-.018,-.036)):0;
      if(neck) {
        const r=Math.hypot(point[0],point[2]-.014);
        const k=1-neck*Math.max(0,1-(male?.036:.030)/r);
        point[0]*=k;
        point[2]=.014+(point[2]-.014)*k;
        point[1]=mix(point[1],Math.max(-.042,point[1]),neck);
      }
      const tint=parseInt(sample.slice(1,3),16);
      const color=key==='eyes'?(tint>118?'#e9edf1':tint<45?'#2b435b':'#5b7996'):
        key==='brows'?'#738598':tint<80?'#8396a9':pearl;
      const p=male?v:[x,y-.008,z+.011];
      const targets=faceTargets(key,p);
      return {point:add(rig.bind.head,point),color,normal:n,skin:'head',targets};
    });
  }
}

function head(mesh,rig,male) {
  if (rig.layers.face) return portrait(mesh,rig,male);
  const rows=[
    [-52,3,79,86],[-49,12,61,92],[-44,23,40,96],[-34,36,15,99],
    [-21,49,-7,104],[-4,60,-35,108],[14,66,-54,109],
    [40,70,-68,106],[67,73,-74,105],[88,72,-73,102],[108,68,-68,97],
    [126,60,-56,87],[142,47,-39,71],[152,30,-18,51],[157,13,1,32],[158,3,13,20],
  ];
  const face=sculpt(mesh,rig,'head',rows,pearl,{
    segments:56,steps:4,
    form(p,s,c,y) {
      const scalar=male?1.069:1;
      p[0]*=scalar*(1+(male?.088:0)*bell(y+17,22));
      p[2]+=(male?2:0)+3*pos(c)**7*bell(y-3,16)-4*bell(y-3,65);
      p[1]+=male?1.7:0;
    },
  });
  // A true surface meridian and latitude. The back never shows a false face.
  face.stripCurve(90,(f,t)=>[-49+204*f,t*.029],guide);
  face.stripCurve(96,(f,t)=>{
    const a=(.5-f)*Math.PI*1.19;
    return [35+2.8*Math.cos(a)+t*1.9,a];
  },guide);
  for(const side of SIDES) {
    const s=signOf(side),x=s*(male?.074:.069);
    mesh.oval('head',light,[x,.016,.008],[.010,.023,.014],{n:20,rows:16,shape:p=>{p[2]-=.27*(p[1]-.016);}});
    mesh.oval('head',lining,[x+s*.008,.018,.008],[.0033,.014,.007],{n:18,rows:10,shape:p=>{p[2]-=.26*(p[1]-.016);}});
  }
}

function torso(mesh,rig,male) {
  // Single neck-to-ribcage surface, including the slope of the trapezius,
  // clavicular notch and the changing forward offset of the neck.
  const rows=male?[
    [-88,12,-42,14],[-83,39,-61,37],[-70,77,-68,57],[-42,118,-86,75],
    [-10,140,-95,85],[19,144,-95,90],[65,134,-84,92],[105,122,-72,96],
    [147,119,-70,100],[190,127,-85,104],[231,141,-99,109],[287,155,-109,115],
    [321,161,-111,120],[356,164,-109,115],[389,169,-99,101],
    [411,166,-89,87],[425,139,-81,74],[437,102,-69,62],[452,67,-59,53],
    [467,52,-53,50],[490,46,-46,53],[516,44,-43,60],[542,41,-39,57],[565,38,-18,51],[578,30,-10,45],
  ]:[
    [-85,12,-39,15],[-80,37,-60,36],[-67,78,-71,53],[-42,117,-89,69],
    [-10,138,-95,78],[21,142,-95,82],[54,138,-83,88],[91,116,-65,88],
    [124,102,-60,86],[151,98,-63,87],[184,105,-75,90],[222,117,-91,94],
    [263,127,-94,98],[299,135,-98,103],[332,139,-94,99],[374,141,-86,89],
    [398,144,-82,80],[416,143,-76,69],[428,107,-68,62],[441,82,-60,51],
    [452,58,-53,45],[469,42,-46,43],[491,36,-39,50],[518,35,-36,56],[540,34,-31,53],
    [563,30,-13,49],[575,27,-9,44],
  ];
  const body=sculpt(mesh,rig,'hips',rows,pearl,{
    segments:72,steps:4,
    form(p,s,c,y) {
      const x=abs(p[0]),front=pos(c),back=pos(-c);
      // Rounded sternum, broad anterior plane, and two scapular planes.
      p[2]+=front*(
        (male?9:27)*bell(y-(male?319:296),y<296?(male?31:44):(male?46:62))*(.51+.84*bell(x-59,48))
        -2*bell(y-243,12)*bell(x-58,59)
        +5*bell(y-143,80)*bell(x-33,28)-2.7*bell(x,8)*bell(y-150,85)
        +5*bell(y-397-.14*x,7.6)*bell(x-68,54)
        -3.5*bell(x,15)*bell(y-405,14));
      p[2]+=back*(7*bell(x,12)*bell(y-244,185)-6*bell(x-69,47)*bell(y-343,58)
        -6*bell(x-55,46)*bell(y+9,59));
      // The raised shoulder travels into the neck. Keep the collar low at
      // the pit of the throat, not a horizontal flange cut into the torso.
      p[1]+=bell(y-425,34)*(8*s*s-5*front**4+6*bell(x-73,53));
      p[1]+=bell(y-456,34)*bell(x-45,41)*5;
      p[0]+=Math.sign(s)*bell(y-95,28)*bell(x-93,28)*3.2;
      p[0]+=Math.sign(s)*14*bell(y-409,27)*pos(abs(s)-.68);
      p[2]-=back*2*bell(y+12,49)*bell(x-61,42);
      p[2]-=front*bell(y-494,46)*bell(x-(24-(y-488)*.24),6)*1.8;
    },
    weight(p,s,c,y) {
      if (y<141) return fade('hips','spine',ease(y,17,141));
      if (y<279) return fade('spine','chest',ease(y,141,279));
      if (y<390) return fade('chest','upperChest',ease(y,279,390));
      if (y<485) return fade('upperChest','neck',ease(y,431,485));
      if (y<527) return fade('neck','upperNeck',ease(y,485,527));
      return fade('upperNeck','head',ease(y,527,570));
    },
    relief(p,s,c,y) {
      const r=bell(y-289,104);
      return {inhale:[.0027*s*r,.0024*r,.0056*r*c]};
    },
    tint(p,s,c,y) {
      return y<67+29*s*s-18*c?core:y<226-41*s*s-13*c?light:pearl;
    },
  });
  // Delineate the mobile abdomen with opposing costal and iliac arches.
  body.seam((s,c)=>223-43*s*s-9*c+8*pos(-c),3,seam,.69);
  body.seam((s,c)=>218-43*s*s-9*c+8*pos(-c),1.4,lining,.52);
  body.seam((s,c)=>66+27*s*s-20*c,2.85,seam,.71);
  body.seam((s,c)=>61+27*s*s-20*c,1.5,lining,.64);
  body.stripCurve(42,(f,t)=>[49+160*f,t*.012],lining,.61);
  body.stripCurve(54,(f,t)=>[221+169*f,t*.009],core,.68);
  body.stripCurve(63,(f,t)=>[92+289*f,Math.PI+t*.012],lining,.76);
  // Small recessed accents at the shoulder and the clavicle.
  for (const s of [-1,1]) {
    body.stripCurve(38,(f,t)=>{
      const g=s===1?1-f:f;
      return [391+20*g+6*Math.sin(g*Math.PI)+t*1.57,s*(.08+.93*g)];
    },lining,.61);
    const arm=(s===1?'left':'right')+'UpperArm';
    mesh.oval(arm,light,[-s*.029,-.007,-.018],[.055,.041,.033],{
      n:24,rows:13,skin:['upperChest',arm,.35]});
  }
}

function arm(mesh,rig,side,male) {
  const s=signOf(side),upper=side+'UpperArm',fore=side+'LowerArm',hand=side+'Hand';
  const size=male?1.19:1;
  // Deltoid is high on the lateral side, triceps sit behind the humerus.
  const shoulder=sculpt(mesh,rig,upper,[
    [-296,12,-16,10],[-279,30,-34,28],[-260,32,-39,28],[-236,32,-42,31],
    [-202,35,-47,36],[-163,40,-49,43],[-134,42,-49,46],[-100,42,-48,43],
    [-80,44,-49,44],[-51,48,-53,47],[-20,52,-55,50],[5,51,-51,48],
    [25,45,-42,40],[38,33,-31,31],[42,20,-19,19],[44,7,-8,8],
  ],pearl,{
    form(p,k,c,y) {
      p[0]=p[0]*size+s*(4*bell(y+65,42)-4*bell(y+180,64)-3);
      p[2]=(p[2]-2*bell(y+210,37))*size*(1-.21*ease(y,-70,18)*pos(-s*k));
      p[0]-=s*8*bell(y-37,25);
      p[0]-=s*pos(-k*s)*10*bell(y,38);
      p[1]-=5.5*s*k*bell(y-18,27);
    },
    relief(p,k,c,y){
      const g=bell(y+159,49);
      return {[side+'Biceps']:[.002*k*g,0,.0055*g*pos(c)]};
    },
  });
  shoulder.seam((k,c)=>-59-20*s*k+9*c,2.8,seam);
  shoulder.seam((k,c)=>-64-20*s*k+9*c,1.4,lining);
  shoulder.seam((k,c)=>-260-8*c,2.1,seam);
  mesh.oval(fore,lining,[0,0,-.003],[.0325*size,.033,.032*size],{n:24,rows:14});
  const lower=sculpt(mesh,rig,fore,[
    [-254,21,-18,17],[-234,24,-19,18],[-201,25,-22,21],[-154,29,-28,26],
    [-112,34,-34,32],[-75,38,-41,37],[-47,38,-42,38],[-23,34,-36,34],[-15,29,-29,27],[-8,14,-17,15],
  ],light,{
    form(p,k,c,y) {
      p[0]=p[0]*size+s*(4*bell(y+72,46)-2*bell(y+177,39));
      p[2]=p[2]*size+.9*bell(y+187,45);
    },
    tint:(p,k,c,y)=>y<-230?lining:pearl,
  });
  lower.seam((k,c)=>-24-4*c,2,seam);
  lower.seam((k,c)=>-222+7*c,2,seam);
  lower.seam((k,c)=>-228+7*c,2.4,brass);
  mesh.oval(hand,lining,[0,0,-.002],[.024*size,.024,.019*size],{n:20,rows:14});
}

function leg(mesh,rig,side,male) {
  const s=signOf(side),thigh=side+'UpperLeg',shin=side+'LowerLeg',foot=side+'Foot';
  const q=male?1.09:1;
  // Femur axis stays fixed. Shift the quadriceps, medial teardrop and calf
  // away from that axis rather than inflating round segments around a line.
  const upper=sculpt(mesh,rig,thigh,[
    [-444,20,-24,19],[-428,39,-40,36],[-403,46,-46,47],[-371,48,-49,55],
    [-339,49,-51,59],[-299,54,-58,66],[-246,62,-65,75],[-183,72,-73,83],
    [-119,79,-85,86],[-65,84,-105,84],[-27,86,-113,80],[3,83,-110,75],
    [29,79,-99,67],[51,69,-79,56],[66,54,-55,41],[74,21,-31,20],[76,8,-12,1],
  ],pearl,{
    segments:44,
    form(p,k,c,y){
      const inside=pos(-k*s),outside=pos(k*s);
      p[0]*=mix(1,male?1.03:1,ease(-y,78,207));
      p[0]+=s*(2.8*bell(y+88,106)-4.5*bell(y+369,47)-3*inside*bell(y+345,44)
        +4*outside*bell(y+214,77));
      p[0]-=s*1.6*bell(y-21,63);
      p[0]-=s*inside*9*bell(y+24,95);
      p[2]+=(male?3:0)*c+5*inside*bell(y+355,43)*pos(c)-2*bell(y+35,58)*pos(-c);
    },
    relief(p,k,c,y){
      const g=bell(y+218,93);
      return {[side+'Quad']:[.003*k*g,0,.006*g*pos(c)]};
    },
    tint(p,k,c,y){return y>-55+40*s*k-18*c?light:pearl;},
  });
  upper.seam((k,c)=>-53+39*s*k-18*c,3.05,seam,.61);
  upper.seam((k,c)=>-57+39*s*k-18*c,1.6,lining,.58);
  upper.seam((k,c)=>-388+6*c,2.4,seam,.49);
  mesh.oval(shin,core,[0,.001,.002],[.044*q,.046,.044*q],{n:32,rows:16});
  // Patellar shield follows the angle bisector, not the shin alone.
  const knee=sculpt(mesh,rig,shin,[
    [-39,7,18,33],[-30,17,18,44],[-20,25,23,49],[-6,32,23,53],
    [14,33,24,52],[28,29,24,49],[35,18,29,45],[39,7,34,40],
  ],light,{
    form(p){p[0]*=q;p[2]*=q;},
    weight:()=>[thigh,shin,.5],
    depth:(k,c,y)=>4.5*k*k,
  });
  knee.seam((k,c)=>20+8*k*k,1.9,seam);
  knee.seam((k,c)=>-12+11*k*k,1.45,lining);
  const lower=sculpt(mesh,rig,shin,[
    [-430,15,-19,19],[-412,24,-29,26],[-392,30,-32,30],[-365,29,-34,28],
    [-330,29,-40,27],[-284,33,-48,29],[-242,39,-59,31],[-199,46,-74,34],
    [-164,50,-78,36],[-136,52,-81,39],[-108,51,-77,41],[-71,46,-63,44],
    [-46,43,-52,43],[-30,42,-45,39],[-17,37,-35,31],[-10,24,-25,21],
  ],pearl,{
    segments:36,
    form(p,k,c,y) {
      p[0]=p[0]*q+s*(-3*bell(y+30,33)+3.5*bell(y+156,64)+2*bell(y+300,93));
      p[2]=p[2]*q+3*pos(c)**12*bell(y+205,112)-6*pos(-s*k)*pos(-c)*bell(y+148,53);
      p[1]+=4*s*k*bell(y+130,41);
    },
    tint:(p,k,c,y)=>y<-380?light:pearl,
  });
  lower.seam((k,c)=>-38-8*c,2,seam);
  lower.seam((k,c)=>-383-11*c,2,seam);
  lower.seam((k,c)=>-388-11*c,2.2,brass);
  mesh.oval(foot,core,[0,.004,0],[.029*q,.034,.031*q],{n:24,rows:14});
  shoe(mesh,rig,side,male);
}

function shoe(mesh,rig,side,male) {
  const s=signOf(side),bone=side+'Foot';
  const volume=sculpt(mesh,rig,bone,[
    [-80,42,-71,189],[-76,45,-71,189],[-70,46,-70,187],[-60,46,-69,182],
    [-51,45,-65,174],[-45,43,-63,158],[-39,41,-60,127],[-32,38,-57,98],
    [-23,36,-54,76],[-10,34,-49,59],[4,34,-42,47],[19,33,-35,37],
    [31,31,-31,32],[41,28,-28,27],
  ],pearl,{
    segments:44,
    form(p,k,c,y) {
      const foot=ease(-y,18,72),t=male?1.11:1;
      const shape=round(k,.7);
      p[0]=p[0]*mix(1,1.28-.55*bell(c+.28,.4),foot)*t;
      p[0]+=s*foot*(4*bell(c-.35,.31)-6*bell(c-.85,.21))*k*k;
      p[0]+=t*foot*11*(shape-k);
      p[1]+=pos(-k*s)*bell(c+.22,.27)*11*foot;
    },
    tint:(p,k,c,y)=>y<=-74?seam:y<-68?core:light,
  });
  volume.seam(-70,2,ink,.42);
  volume.seam((k,c)=>-44+12*c,1.6,lining,.55);
  volume.seam((k,c)=>21-17*c,2.3,seam,.58);
  volume.seam((k,c)=>28-17*c,1.65,lining,.52);
}

export function drawingFigure(mesh,rig) {
  const male=rig.id==='che';
  torso(mesh,rig,male);
  for(const side of SIDES) {
    arm(mesh,rig,side,male);
    leg(mesh,rig,side,male);
  }
  handParts(mesh,rig,light);
  const first=mesh.vertexCount()*3;
  head(mesh,rig,male);
  const result=mesh.finish();
  const v=result.vertices;
  let crown=-Infinity,chin=Infinity;
  for(let i=first;i<v.length;i+=3) {
    crown=Math.max(crown,v[i+1]);
    if(Math.abs(v[i])<.028&&v[i+2]>.06)chin=Math.min(chin,v[i+1]);
  }
  result.measure={height:crown+rig.bindHeight,head:crown-chin};
  return result;
}
