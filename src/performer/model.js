import { drawingFigure } from './figure.js';
import { studioModel } from './standard.js';
import { SOLE } from './feet.js';
import { DIGITS, SIDES, clamp } from './rig.js';
import { surface } from './surface.js';
import { portrait } from './portrait.js';

const INK='#213240', BOOT='#322e34', OUTSOLE='#171f27', BELT='#673e31', IVORY='#ffe5b7';
const palettes={
  heng:{cloth:'#18716f', hem:'#104c51', light:'#318d80', accent:'#ee9147', metal:'#f5bc60',
    skin:'#eeb085',shadow:'#bc7151', hair:'#292635',lock:'#383141'},
  xiu:{cloth:'#ac4733', hem:'#6e2d30', light:'#c4623a', accent:'#ffc865', metal:'#f7cc76',
    skin:'#f2bb95',shadow:'#c2765c', hair:'#242337',lock:'#34314a'},
};

function jacket(mesh,rig,p) {
  const {loft,oval}=mesh;
  const h=rig.bind.upperChest[1];
  const row=(y,x,z,w,offset=0)=>[y,x,z,offset,0,w];
  const jacketShape=(v,a)=>({inhale:[.003*Math.sin(a),.003,.007*Math.cos(a)].map(t=>t*clamp((v[1]-.14)/.14))});
  loft('hips',p.cloth,[
    row(.056,.146,.098,'hips'),row(.077,.138,.094,['hips','spine',.3]),
    row(.122,.141,.095,'spine'),row(.19,.147,.104,['spine','chest',.65]),
    row(.26,.168,.118,'chest',.003),row(h-.056,.18,.123,['chest','upperChest',.65],.001),
    row(h,.201,.103,'upperChest'),row(h+.034,.188,.091,'upperChest'),
    row(h+.053,.152,.082,'upperChest'),row(h+.072,.095,.072,'upperChest'),row(h+.078,.063,.064,'upperChest'),
  ],{n:32,shape:jacketShape});
  // Wrap belt, secondary edge and a contrast buckle.
  loft('hips',INK,[[-.126,.065,.078],[-.10,.148,.101],[-.07,.171,.107],
    [-.026,.178,.111],[.021,.165,.111],[.062,.15,.105]],{n:32});
  loft('hips',BELT,[[.035,.167,.114],[.095,.153,.106]],{n:32,skin:['hips','spine',.28]});
  loft('hips',p.accent,[[.047,.165,.114],[.052,.164,.114]],{n:32,skin:['hips','spine',.28]});
  oval('hips',p.metal,[0,.065,.116],[.028,.025,.007],{skin:['hips','spine',.28]});
  oval('hips',p.hem,[0,.065,.121],[.015,.013,.004],{skin:['hips','spine',.28]});
  loft('neck',p.skin,[[-.048,.058,.053],[.016,.048,.05],[.068,.045,.046,0,0,['neck','upperNeck',.6]],[.134,.05,.045,0,0,'head']]);
  loft('upperChest',p.hem,[[.028,.094,.091],[.082,.074,.075],[.114,.067,.07]],{n:28});
  loft('upperChest',IVORY,[[.106,.071,.074],[.112,.071,.074]],{n:28});
  loft('upperChest',p.accent,[[.077,.111,.099],[.084,.115,.105],[.101,.102,.094],[.106,.085,.081]],{n:28,shape:(v,a)=>{
    v[1]+=.005*Math.sin(a)-.017*Math.cos(a);
  }});
  // Frog closures on the chest, weighted to the same segments as the cloth.
  for (const [y,z,w] of [[.166,.105,['spine','chest',.5]],[.242,.119,'chest'],[.317,.124,['chest','upperChest',.5]]]) {
    oval('hips',p.hem,[.012,y,z],[.036,.006,.006],{n:12,rows:6,skin:w,shape:jacketShape});
    oval('hips',p.metal,[.031,y,z+.004],[.007,.007,.006],{n:12,rows:6,skin:w,shape:jacketShape});
  }

}

function leg(mesh,rig,p,side) {
  const {loft}=mesh;
  const thigh=side+'UpperLeg', shin=side+'LowerLeg', ankle=side+'Foot';
  const knee=rig.offsets[shin][1], heel=rig.offsets[ankle][1];
  loft(thigh,INK,[
    [knee+heel+.115,.053,.056,0,0,shin],[knee+heel+.208,.064,.07,-.01,0,shin],
    [knee-.137,.073,.077,-.007,0,shin],[knee-.062,.062,.065,0,0,shin],
    [knee,.067,.071,0,0,[thigh,shin,.5]],[knee+.066,.068,.077],
    [-.231,.083,.089],[-.151,.09,.097],[-.054,.088,.102],[.012,.081,.081],[.046,.048,.049],
  ],{shape:(v,a)=>({[side+'Quad']:[.005*Math.sin(a),0,.013*Math.max(0,Math.cos(a))].map(t=>t*clamp(1-Math.abs(v[1]+.215)/.163))})});
  loft(shin,BOOT,[[heel-.015,.057,.062],[heel+.101,.059,.057],[heel+.204,.07,.074]]);
  loft(shin,p.hem,[[heel+.146,.068,.071],[heel+.205,.073,.078]]);
  loft(shin,p.metal,[[heel+.182,.073,.078],[heel+.189,.073,.078]]);
  loft(ankle,BOOT,[[-.065,.063,.13,.059],[-.04,.065,.132,.058],[-.015,.062,.122,.052],
    [.006,.057,.099,.03],[.041,.052,.06],[.064,.048,.054]],{n:24});
  loft(ankle,OUTSOLE,[[-SOLE.height,SOLE.width,SOLE.radius,SOLE.center],[-.075,.067,.135,.059],[-.058,.067,.135,.059]],{n:24});
  loft(ankle,BELT,[[-.061,.068,.135,.059],[-.055,.067,.135,.059]],{n:24});
}

function arm(mesh,rig,p,side) {
  const {loft}=mesh;
  const upper=side+'UpperArm', fore=side+'LowerArm', hand=side+'Hand';
  const elbow=rig.offsets[fore][1], wrist=rig.offsets[hand][1];
  const muscle=(v,a)=>({[side+'Biceps']:[.009*Math.sin(a),0,.016*Math.max(0,Math.cos(a))].map(t=>t*clamp(1-Math.abs(v[1]+.163)/.103))});
  loft(upper,p.cloth,[
    [elbow+.046,.056,.058],
    [-.173,.065,.065],[-.091,.063,.066],[-.019,.069,.074],[.008,.067,.067],[.032,.05,.051],[.044,.018,.022],
  ],{shape:muscle});
  loft(upper,p.hem,[[elbow+.047,.057,.059],[elbow+.073,.062,.062]],{shape:muscle});
  loft(upper,p.accent,[[elbow+.069,.063,.063],[elbow+.077,.064,.064]],{shape:muscle});
  loft(upper,p.skin,[[elbow-.01,.040,.04],[elbow+.01,.046,.046],[elbow+.04,.048,.047],[elbow+.078,.049,.05]]);
  mesh.oval(fore,p.skin,[0,0,0],[.047,.048,.047]);
  loft(fore,p.skin,[
    [wrist-.012,.027,.022,0,0,[fore,hand,.67]],[wrist+.018,.029,.025],[wrist+.05,.033,.029],
    [-.135,.041,.037],[-.082,.046,.043],[-.022,.044,.043],[.008,.04,.04],
  ]);
  loft(fore,BELT,[[wrist+.018,.033,.029],[wrist+.081,.041,.037]]);
  for (const y of [.023,.066]) loft(fore,p.metal,[[wrist+y,.031+y*.15,.027+y*.15],[wrist+y+.007,.032+y*.15,.028+y*.15]]);
  loft(hand,p.skin,[[-.095,.03,.012],[-.083,.04,.014],[-.056,.043,.019],
    [-.031,.039,.023],[-.015,.031,.023],[.014,.026,.021,0,0,[fore,hand,.49]]]);
  if (!rig.layers.hands) {
    // A single silhouette bound solely to the v1 wrist. No hidden finger bones.
    loft(hand,p.skin,[[-.178,.016,.009,-.016],[-.16,.032,.013,-.008],
      [-.123,.038,.014,-.004],[-.086,.039,.014],[-.06,.038,.014]],{n:12});
    mesh.oval(hand,p.skin,[side==='left'?-.037:.037,-.067,-.011],[.016,.043,.015]);
    return;
  }
  DIGITS.forEach((digit,i)=>{
    const base=side+digit, radius=[.0125,.0097,.01,.0096,.0083][i];
    for(let n=1;n<=3;n++){
      const name=base+n;
      const length=-(n===3?rig.ends[name]:rig.offsets[base+(n+1)])[1];
      const r=radius*(1-(n-1)*.085);
      loft(name,p.skin,[[-length-r*.44,r*.43,r*.43],[-length+r*.08,r*.86,r*.86],
        [-length*.48,r*.94,r*.94],[0,r,r],[r*.59,r*.77,r*.77],[r*.84,r*.43,r*.43]],{n:10});
      if (n===3) mesh.oval(name,'#ffcfb0',[0,-length*.58,r*.86],[r*.64,length*.33,r*.15],{n:8,rows:5});
    }
  });
}

export function buildModel(rig) {
  const mesh=surface(rig), palette=palettes[rig.id];
  if (rig.id==='xian'||rig.id==='che') return drawingFigure(mesh,rig);
  if (rig.id==='studio') return studioModel(mesh,rig);
  jacket(mesh,rig,palette);
  for (const side of SIDES) {
    leg(mesh,rig,palette,side);
    arm(mesh,rig,palette,side);
  }
  portrait(mesh,rig,palette);
  return mesh.finish();
}
