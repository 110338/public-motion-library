import { SIDES, signOf, clamp } from './rig.js';

// Local coordinates relative to head. The same deltas drive face closeups and GLB shape keys.
export function portrait(mesh,rig,palette) {
  const {skin,shadow,hair,lock,metal}=palette;
  const long=rig.id==='xiu';
  const oval=(color,...args)=>mesh.oval('head',color,...args);
  const loft=(color,...args)=>mesh.loft('head',color,...args);
  const ink='#34212a';
  loft(skin,[
    [-.001,.022,.029,.033],[.006,.041,.052,.029],[.025,.067,.074,.014],
    [.055,.087,.089,.003],[.084,.098,.099,-.004],[.117,.102,.103,-.008],
    [.148,.104,.105,-.009],[.18,.101,.102,-.011],[.217,.079,.076,-.014],[.238,.04,.042,-.014],
  ],{n:36,shape:p=>({jawOpen:[0,-.009*clamp((.075-p[1])/.065),0]})});
  for (const side of SIDES) {
    const s=signOf(side);
    oval(skin,[s*.102,.081,-.011],[.017,.027,.016]);
    oval(shadow,[s*.108,.082,.001],[.009,.016,.006]);
    if (long||s===1) oval(metal,[s*.108,.057,.002],[.005,long?.010:.006,.005]);
    const eyeX=s*.042, eyeY=.106;
    const eye=(color,x,y,z,rx,ry,rz,moving=false)=>{
      oval(color,[eyeX+x,eyeY+y,z],[rx,ry,rz],{n:20,shape:p=>{
        const dx=p[0]-eyeX, dy=p[1]-eyeY;
        p[2]-=.427*s*dx+3.1*dx*dx;
        const shut=[0,-dy*.96-.003,-.011];
        const deltas={[s>0?'blinkLeft':'blinkRight']:shut};
        if (moving) Object.assign(deltas,{
          lookLeft:[.008,0,-s*.0035],lookRight:[-.008,0,s*.0035],
          lookUp:[0,.0045,0],lookDown:[0,-.005,0],
        });
        return deltas;
      }});
    };
    eye('#fff4dd',0,0,.086,.023,.0121,.004);
    eye('#623d2c',-s*.002,0,.090,.0104,.0113,.002,true);
    eye(ink,-s*.002,.001,.092,.0075,.0093,.002,true);
    eye('#fffaf0',-s*.002-.003,.005,.094,.0028,.0027,.001,true);
    oval(ink,[eyeX,.115,.09],[.025,.00235,.0025],{n:24,shape:p=>{
      const dx=p[0]-eyeX;
      p[1]-=dx*dx*10;
      p[2]-=.427*s*dx+3.1*dx*dx;
      return {[s>0?'blinkLeft':'blinkRight']:[0,-.012+dx*dx*14,.002]};
    }});
    oval(hair,[eyeX,.137,.088],[.028,.0048,.003],{n:24,shape:p=>{
      const dx=p[0]-eyeX;
      p[2]-=.44*s*dx+4*dx*dx;
      p[1]+=s*.06*dx-6*dx*dx;
      return {browRaise:[0,.012,0],browKnit:[-s*.004,-.006+.32*dx*s,.002]};
    }});
    // Color on the cheek follows its curved surface.
    oval('#e9a17f',[s*.061,.079,.073],[.016,.004,.0014],{shape:p=>{
      const dx=p[0]-s*.061;
      p[2]-=.78*s*dx+8*dx*dx;
      return {smile:[0,.004,0]};
    }});
  }
  loft(skin,[[.066,.009,.006,.095],[.071,.014,.012,.097],[.08,.010,.011,.096],[.107,.005,.006,.091]],{n:14});
  oval('#88473d',[0,.043,.092],[.027,.003,.0028],{n:36,rows:12,shape:p=>{
    const x=p[0]/.027, edge=x*x, y=(p[1]-.043)/.003;
    p[2]-=.0045*edge;
    return {smile:[.008*x,.011*edge,.0004-.0025*edge],frown:[0,-.009*edge,-.001],
      jawOpen:[0,-.008+.008*y,.001]};
  }});

  // Directional hairline, swept fringe and overlapping locks.
  loft(hair,[
    [.060,.087,.091,-.014],[.091,.108,.111,-.014],[.13,.114,.12,-.014],
    [.166,.116,.12,-.015],[.194,.108,.112,-.017],[.222,.09,.09,-.016],
    [.244,.061,.067,-.019],[.253,.026,.031,-.019],[.254,.005,.006,-.019],
  ],{n:44,shape:(p,a,i)=>{
    const front=clamp(.22+1.1*Math.cos(a));
    p[1]+=(front*(.115+.015*Math.sin(2*a))-(1-front)*.009)*[1,.78,.51,.27,.13,.05,0,0,0][i];
    p[0]-=Math.max(0,i-3)*.003;
  }});
  for (const s of [-1,1]) {
    oval(hair,[s*.097,.125,.021],[.011,.048,.024],{shape:p=>{p[0]+=s*(p[1]-.125)*.07;}});
  }
  for (let i=0;i<4;i++) {
    const x=-.065+.036*i;
    oval(i%2===0?lock:hair,[x,.201-.006*i,.084-3.25*x*x],[.041,.037,.023],{n:24,shape:p=>{
      p[0]+=.67*(p[1]-.19);
      p[2]-=4*(p[0]**2-x*x);
      p[1]+=.15*(p[0]-x);
    }});
  }
  if (long) {
    oval(hair,[0,.17,-.107],[.084,.084,.062]);
    oval(metal,[0,.207,-.12],[.058,.038,.05]);
    oval(lock,[0,.23,-.112],[.068,.059,.061]);
    oval(metal,[0,.214,-.113],[.106,.004,.005],{shape:p=>{p[1]+=.19*p[0];}});
  }
}
