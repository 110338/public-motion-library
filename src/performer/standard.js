import { SIDES, signOf, clamp, mix } from './rig.js';
import { portraitParts, handParts } from './standard-head.js';

const TAU=2*Math.PI;
const {abs,cos,sin,max,min}=Math;
const curve=(v,width)=>Math.exp(-((v/width)**2));
const blue='#3268c9',light='#477fe0', panel='#204786', shade='#173967';
const tape='#c8e0ee',white='#f5f4ee',accent='#42cfbb',ink='#172234',slate='#2b3b53';
const trouser='#29364b', seam='#1c283c', sock='#d0d5d8';

// Shared vertices through the armholes and inseams. Each seam is an ordered
// loop and belongs to both pieces, even with the elbows above the shoulders.
function fabric(mesh) {
  const vertices=[],indices=[];
  const vertex=(point,color,skin,targets)=>vertices.push({point,color,skin,targets})-1;
  const ring=(n,fn)=>Array.from({length:n},(_,i)=>fn(TAU*i/n,i));
  function stitch(lower,upper,sign=1,skip=null) {
    for(let i=0;i<lower.length;i++) {
      if(skip?.(i)) continue;
      const j=(i+1)%lower.length;
      const a=lower[i],b=lower[j],c=upper[i],d=upper[j];
      if(sign>0) indices.push(a,b,c,b,d,c);
      else indices.push(a,c,b,b,c,d);
    }
  }
  function finish() {
    const active=[...new Set(indices)];
    const remap=new Map(active.map((n,i)=>[n,i]));
    mesh.patch(active.length,indices.map(n=>remap.get(n)),i=>vertices[active[i]]);
  }
  return {vertex,ring,stitch,finish};
}

function jacket(mesh,rig) {
  const {vertex,ring,stitch,finish}=fabric(mesh);
  const spine='spine', hip='hips', chest='chest', top='upperChest';
  // height, half width, half depth, centre, skin
  const rows=[
    [.015,.157,.106,-.001,hip],[.023,.166,.112,0,hip],[.045,.165,.111,0,hip],
    [.05,.164,.111,0,hip],[.061,.17,.118,0,[hip,spine,.2]],
    [.077,.176,.119,.002,[hip,spine,.36]],[.085,.17,.113,.002,[hip,spine,.53]],
    [.106,.169,.116,.003,[hip,spine,.7]],[.127,.165,.111,.002,spine],
    [.148,.162,.106,.004,spine],[.18,.164,.11,.004,[spine,chest,.21]],
    [.21,.169,.114,.004,[spine,chest,.45]],[.24,.176,.119,.003,[spine,chest,.84]],
    [.275,.187,.126,.002,chest],[.298,.191,.129,.003,[chest,top,.3]],
    [.314,.188,.128,.004,[chest,top,.46]],
    [.336,.192,.13,.002,[chest,top,.61]],[.36,.196,.129,0,[chest,top,.8]],
    [.38,.198,.119,0,top],[.399,.191,.109,0,top],[.415,.181,.101,0,top],
    [.429,.173,.09,0,top],[.442,.153,.083,0,top],[.452,.115,.077,0,top],
    [.461,.081,.065,.002,top],[.464,.07,.061,.005,top],
  ];
  const cut=15;
  const rings=rows.map(([y,rx,rz,z,skin],k)=>ring(48,(a,i)=>{
    const f=max(0,cos(a)),s=sin(a);
    const fold=(.011*sin(4*a+y*109)+.004*cos(a*6-y*93))*
      curve(y-.091,.057)*abs(s)**1.8;
    const x=(rx+fold)*s;
    const height=y+.008*abs(s)**4*curve(y-.035,.06)
      +.01*sin(a*2+y*32)*curve(y-.115,.059)
      -.012*abs(s)**2*clamp((y-.377)/.073)-.028*f**3*clamp((y-.4)/.06);
    const depth=z+(rz+fold*.67)*cos(a)+f*(.007*curve(y-.32,.059)*curve(abs(x)-.08,.06)
      -.003*curve(x,.018)*curve(y-.33,.1));
    const air=clamp((y-.18)/.086);
    const tint=k===0?ink:k<4?shade:k<=cut&&abs(s)>.9?panel:
      k>=cut+6?light:k===6&&abs(s)>.59?panel:blue;
    return vertex([x,height,depth],tint,skin,{inhale:[.003*s*air,.002*air,.008*cos(a)*air]});
  }));
  for(let i=1;i<rings.length;i++) {
    stitch(rings[i-1],rings[i],1,j=>i>cut&&i<=cut+6&&((j>=7&&j<17)||(j>=31&&j<41)));
  }
  for(const side of SIDES) {
    const s=signOf(side),upper=side+'UpperArm',fore=side+'LowerArm';
    const edge=(k,j)=>rings[cut+k][(48+j*s)%48];
    const shoulder=[edge(3,7),edge(4,7),edge(5,7)];
    for(let i=7;i<=17;i++)shoulder.push(edge(6,i));
    for(let i=5;i>=1;i--)shoulder.push(edge(i,17));
    for(let i=17;i>=7;i--)shoulder.push(edge(0,i));
    shoulder.push(edge(1,7),edge(2,7));
    const [cx,cy]=rig.bind[upper];
    const elbow=rig.offsets[fore][1],wrist=elbow+rig.offsets[side+'Hand'][1];
    const rows=[
      [-.009,.034,.078,.029,[top,upper,.28]],[-.024,.055,.081,.029,[top,upper,.62]],
      [-.048,.069,.079,.021,[top,upper,.9]],[-.079,.072,.077,.01,upper],
      [-.102,.074,.074,.004,upper],[-.136,.071,.072,.002,upper],[-.177,.066,.069,0,upper],
      [-.209,.061,.065,0,upper],[-.227,.059,.061,0,upper],
      [elbow+.035,.061,.059,0,[upper,fore,.10]],
      [elbow+.019,.058,.055,0,[upper,fore,.22]],
      [elbow+.005,.057,.059,0,[upper,fore,.39]],
      [elbow-.011,.057,.057,0,[upper,fore,.65]],
      [elbow-.026,.056,.059,0,[upper,fore,.86]],
      [elbow-.041,.057,.058,0,fore],[elbow-.064,.058,.056,0,fore],
      [elbow-.102,.055,.052,0,fore],[elbow-.134,.049,.049,0,fore],
      [elbow-.159,.047,.045,0,fore],[elbow-.18,.048,.048,0,fore],
      [wrist+.056,.046,.041,0,fore],[wrist+.046,.043,.039,0,fore],
      [wrist+.043,.039,.035,0,fore],[wrist+.039,.038,.034,0,fore],
      [wrist+.01,.036,.032,0,fore],[wrist+.006,.034,.031,0,[fore,side+'Hand',.15]],
      [wrist+.003,.025,.022,0,[fore,side+'Hand',.2]],
    ];
    let prev=shoulder;
    rows.forEach(([y,rx,rz,tilt,skin],row)=>{
      const next=ring(32,(angle,j)=>{
        const wave=sin(angle),f=cos(angle);
        const bend=curve(y-elbow,.047),cuff=curve(y-wrist-.071,.019);
        const fold=bend*(.0038*sin(4*angle+y*190)+.003*cos(2*angle-y*137))+
          cuff*(.004*sin(5*angle+y*110)+.003*cos(3*angle-y*80));
        const x=cx+s*((rx+fold)*wave+.004*curve(y+.056,.098)+.005*curve(y+.363,.075));
        const z=(rz+fold)*f-.007*bend+.002*curve(y+.156,.071);
        const h=cy+y+tilt*wave+.009*bend*sin(2*angle+y*20)+.004*cuff*sin(3*angle+y*47);
        const bulk=max(0,f)*curve(y+.161,.06);
        const tint=row>21?(row===23?accent:shade):
          j===7||j===8?row<19?tape:shade:row<=4?light:wave>-.3?blue:panel;
        return vertex([x,h,z],tint,skin,{[side+'Biceps']:[s*.005*wave*bulk,.003*bulk,.013*bulk]});
      });
      stitch(next,prev,s);prev=next;
    });
  }
  // finish drops the unused vertices inside the two armholes.
  finish();
  // Stand collar. The dark lining continues beneath the neckline.
  mesh.loft(top,shade,[[.032,.097,.075,.005],[.049,.09,.069,.008],[.081,.082,.071,.008],
    [.102,.078,.066,.009],[.107,.077,.065,.009],[.11,.07,.06,.009],[.101,.064,.053,.009]],{
    n:40,shape:(p,a)=>{p[1]-=.025*max(0,cos(a))**3;},
    tint:(_,a,j)=>j===0?panel:j===3?blue:j<4?shade:j===4?accent:ink});
  const zip=[],pull=[];
  for(const [i,[y,rx,rz,z,skin]] of rows.entries()) {
    const d=.006+z+rz-.003*curve(y-.33,.1);
    const h=y-.028*clamp((y-.4)/.06);
    zip.push([h,.004,.0036,d,0,skin]);
    if(i>=16)pull.push([h,.0009,.0009,d+.003,0,skin]);
  }
  zip.push([.443,.004,.0037,.083,0,top],[.46,.004,.0036,.081,0,top],[.471,.004,.0036,.076,0,top]);
  const zipper=(p,a)=>({inhale:[0,.002,.008].map(v=>v*clamp((p[1]-.18)/.086))});
  mesh.loft(hip,ink,zip,{n:10,shape:zipper});
  mesh.loft(hip,slate,pull,{n:8,shape:zipper});
  mesh.loft(top,'#b7c9d7',[[.046,.004,.002,.086],[.05,.006,.002,.086],[.078,.005,.003,.083],[.08,.004,.002,.083]],{n:8});
  for(let i=0;i<2;i++) {
    mesh.loft(top,i?white:accent,[[-.05,.003,.001],[-.048,.004,.0018],[-.032,.004,.0018],[-.031,.003,.001]],{
      n:8,shape:p=>{
        p[0]+=.084+i*.011+(p[1]+.04)*.36;
        p[2]+=.124-(p[0]-.08)*.29-(p[1]+.05)*.2;
        return {inhale:[.001,.002,.008]};
      }});
  }
}

function trousers(mesh,rig) {
  const {vertex,ring,stitch,finish}=fabric(mesh);
  const hip='hips';
  const waist=[
    [-.077,.176,.119,-.01],[-.044,.175,.116,-.008],[-.006,.168,.11,-.005],
    [.024,.158,.104,0],[.055,.15,.097,0],[.074,.144,.095,0],
  ];
  const rings=waist.map(([y,rx,rz,z],k)=>ring(48,(a,i)=>{
    const weight=.49*clamp(1-k*.41)*abs(sin(a))**.68;
    const leg=(i<24?'left':'right')+'UpperLeg';
    const point=[rx*sin(a),y+.041*abs(sin(a))*clamp(1-k*.28),z+rz*cos(a)];
    return vertex(point,k<2?trouser:slate,[hip,leg,weight]);
  }));
  for(let i=1;i<rings.length;i++)stitch(rings[i-1],rings[i]);
  const bridge=Array.from({length:7},(_,i)=>{
    const a=(i+1)/8;
    return vertex([0,-.079-.04*sin(a*Math.PI),mix(-.129,.109,a)],seam,hip);
  });
  for(const side of SIDES) {
    const s=signOf(side),upper=side+'UpperLeg',shin=side+'LowerLeg',foot=side+'Foot';
    let prev=[...Array.from({length:25},(_,j)=>rings[0][(48+s*j)%48]),...bridge];
    const [x,y]=rig.bind[upper];
    const knee=rig.bind[shin][1], cuff=rig.bind[foot][1]+.071;
    const rows=[
      [-.113,.088,.107,-.011,[hip,upper,.73]],[-.149,.09,.105,-.007,[hip,upper,.92]],
      [-.198,.089,.102,-.004,upper],[-.252,.084,.096,0,upper],[-.316,.077,.086,.004,upper],
      [knee+.096,.072,.08,.004,upper],[knee+.068,.068,.073,.004,upper],
      [knee+.041,.07,.076,.003,[upper,shin,.08]],[knee+.029,.065,.071,.005,[upper,shin,.19]],
      [knee+.01,.068,.074,.006,[upper,shin,.39]],[knee-.009,.068,.073,.005,[upper,shin,.6]],
      [knee-.032,.065,.069,0,[upper,shin,.83]],[knee-.051,.067,.071,-.003,shin],
      [knee-.067,.065,.071,-.005,shin],[knee-.111,.07,.079,-.009,shin],
      [knee-.152,.069,.077,-.011,shin],[knee-.196,.062,.07,-.011,shin],
      [knee-.257,.055,.062,-.006,shin],[cuff+.048,.054,.059,-.001,shin],
      [cuff+.035,.051,.055,-.002,shin],[cuff+.025,.047,.05,-.001,shin],
      [cuff+.021,.046,.049,-.001,shin],[cuff+.003,.045,.048,0,shin],[cuff,.041,.044,0,shin],
    ];
    rows.forEach(([h,rx,rz,z,skin],i)=>{
      const next=ring(32,(angle,j)=>{
        const a=angle-Math.PI/4;
        const f=cos(a),outer=sin(a);
        const flex=curve(h-knee,.078),end=curve(h-cuff-.048,.026);
        const fold=.003*(sin(4*a+h*83)+cos(2*a-h*76))*(flex*.9+end)
          +.004*sin(3*a+95*h)*curve(h+.134,.053);
        const high=clamp(1-i/3);
        const height=h+.035*outer*high+.01*sin(2*a+h*40)*flex+.005*end*sin(a*3+h*29);
        const pc=[x+s*(rx+fold)*outer,height,z+(rz+fold)*f];
        const bulk=curve(h-y+.206,.114);
        const color=i>19?seam:j===12&&i<17?slate:outer<-.6?seam:trouser;
        return vertex(pc,color,skin,{[side+'Quad']:[s*.005*outer*bulk,0,.012*max(0,f)*bulk]});
      });
      stitch(next,prev,s);prev=next;
    });
  }
  finish();
  for(const side of SIDES) {
    const foot=side+'Foot',shin=side+'LowerLeg',s=signOf(side);
    mesh.loft(foot,sock,[[.006,.039,.038,0,0,[foot,shin,.48]],
      [.044,.039,.039,0,0,shin],[.091,.04,.04,0,0,shin]],{n:24});
    trainer(mesh,foot,s);
  }
}

function trainer(mesh,foot,s) {
  const {loft,oval}=mesh;
  const last=(p,a)=>{
    const t=cos(a);
    p[0]*=.9+.14*t+.12*sin(2*a)**2;
    // Taper the lateral shaping to zero at the exact IK toe and heel.
    p[0]+=s*(.007*max(0,t)-.002)*sin(a)**2;
  };
  loft(foot,ink,[[-.08,.055,.13,.059],[-.078,.061,.13,.059],[-.071,.061,.13,.059],
    [-.069,.06,.128,.059]],{n:36,shape:last});
  loft(foot,white,[[-.073,.061,.13,.059],[-.07,.063,.131,.059],[-.065,.064,.131,.059],
    [-.054,.064,.13,.059],[-.051,.061,.127,.059]],{n:36,shape:(p,a,i)=>{
      last(p,a);p[1]+=.007*max(0,-cos(a))*clamp((i-1)/3);
    },tint:(_,a,i)=>i===0?'#8994a1':i===2&&cos(a)<-.47?accent:white});
  loft(foot,white,[[-.054,.061,.127,.059],[-.047,.061,.127,.059],[-.036,.058,.124,.059],
    [-.028,.057,.108,.047],[-.011,.052,.086,.03],[.007,.047,.067,.011],
    [.024,.044,.051,-.001],[.029,.042,.047,-.002],[.03,.039,.044,-.002]],{
    n:36,shape:last,tint:(_,a,i)=>i===0||i>6?slate:cos(a)<-.54?panel:i<3?'#d6dee3':white});
  // Side gusset, instep and laces.
  for(const flank of [-1,1]) {
    loft(foot,blue,[[-.051,.002,.032],[-.047,.003,.033],[-.019,.003,.036],[-.016,.002,.035]],{
      n:12,shape:p=>{
        const offset=p[1]+.052;
        p[2]+=.051-offset*1.4;
        p[0]+=flank*(.06-.32*offset-.75*(p[2]-.04)**2);
      }});
  }
  for(let i=0;i<4;i++) oval(foot,i===3?ink:'#becbda',[0,-.021+i*.009,.137-.018*i],
    [.025,.0026,.003],{n:16,rows:5,shape:p=>{p[1]-=7*p[0]**2;}});
}

export function studioModel(mesh,rig) {
  jacket(mesh,rig);
  trousers(mesh,rig);
  portraitParts(mesh,rig);
  handParts(mesh,rig);
  return mesh.finish();
}
