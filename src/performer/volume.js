// Contours are in millimetres relative to the bone. Every section specifies
// [height, half width, rear, front, lateral offset]. Interpolate the two
// silhouettes independently, preserving local maxima at the bony landmarks.
import { add, clamp, times } from './rig.js';

export function profile(rows) {
  const table=rows.map(([y,x,a,b,c=0])=>[y,x,a,b,c]);
  const slope=table.map((p,i)=>p.map((v,k)=>{
    const a=table[i-1],b=table[i+1];
    const left=a?(v-a[k])/(p[0]-a[0]):0, right=b?(b[k]-v)/(b[0]-p[0]):0;
    if(!a)return right;
    if(!b)return left;
    return left*right>0?2*left*right/(left+right):0;
  }));
  return y=>{
    let i=0;
    while(i<table.length-2&&y>table[i+1][0])i++;
    const a=table[i],b=table[i+1],d=b[0]-a[0],t=clamp((y-a[0])/d);
    const u=t*t*(3-2*t);
    return a.map((v,k)=>v+(b[k]-v)*u+d*t*(1-t)*((1-t)*slope[i][k]-t*slope[i+1][k]));
  };
}

export const bell=(v,width)=>Math.exp(-((v/width)**2));
export const round=(v,power)=>Math.sign(v)*Math.abs(v)**power;

// Each surface can also place a seam on its own skin. This avoids separate
// floating rings and lets a material border follow the contour in a bent pose.
export function sculpt(mesh,rig,bone,rows,material,options={}) {
  const {segments:n=32,steps=3,form,weight,depth,relief,tint}=options;
  const evaluate=profile(rows),base=rig.bind[bone];
  function section(y,a,color,expand=0) {
    const s=Math.sin(a),c=Math.cos(a);
    const [,w,back,front,offset]=evaluate(y);
    const u=[offset+(w+expand)*s,y,(front+back)*.5+((front-back)*.5+expand)*c];
    if(form)form(u,s,c,y,a);
    if(depth)u[1]+=depth(s,c,y,a);
    return {point:add(base,times(u,.001)),color:color??tint?.(u,s,c,y)??material,
      skin:weight?.(u,s,c,y)??bone,targets:relief?.(u,s,c,y)};
  }
  function strip(bands,caps) {
    const idx=[],count=bands.length;
    for(let r=1;r<count;r++)for(let j=0;j<n;j++) {
      const a=(r-1)*n+j,b=(r-1)*n+(j+1)%n;
      idx.push(a,b,a+n,b,b+n,a+n);
    }
    if(caps) {
      const top=(count-1)*n;
      for(let j=1;j<n-1;j++)idx.push(0,j+1,j,top,top+j,top+j+1);
    }
    mesh.patch(count*n,idx,i=>{
      const [y,color,expand]=bands[Math.floor(i/n)];
      const a=2*Math.PI*(i%n)/n;
      return section(typeof y==='function'?y(Math.sin(a),Math.cos(a),a):y,a,color,expand);
    });
  }
  const rings=[[rows[0][0]]];
  for(let i=1;i<rows.length;i++) {
    const k=Math.min(steps,Math.max(1,Math.round((rows[i][0]-rows[i-1][0])/5)));
    for(let j=1;j<=k;j++)rings.push([rows[i-1][0]+(rows[i][0]-rows[i-1][0])*j/k]);
  }
  strip(rings,true);
  return {
    section,
    // Follow two nearby parametric paths over the same volume, rather than
    // drawing a decal in screen space. Order across × along faces outward.
    stripCurve(steps,path,color,expand=.62) {
      const tri=[];
      for(let i=0;i<2*steps;i+=2)tri.push(i,i+1,i+2,i+1,i+3,i+2);
      mesh.patch(2*steps+2,tri,i=>{
        const [y,a]=path(Math.floor(i/2)/steps,i%2-.5);
        return section(y,a,color,expand);
      });
    },
    seam(at,width,color,expand=.44) {
      const line=d=>typeof at==='function'?(s,c,a)=>at(s,c,a)+d:at+d;
      strip([[line(-width/2),color,expand],[line(width/2),color,expand]],false);
    },
  };
}
