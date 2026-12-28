// Bind-space samples for the fixed-length leg solve in retarget.py.
// Only the nearest support surfaces enter the limb solver. The
// final ground pass (support.mjs) still checks the entire deformed mesh.
import {createRig} from '../../src/performer/rig.js';
import {buildModel} from '../../src/performer/model.js';

const rig=createRig(process.argv[2],'basic'),mesh=buildModel(rig);
const samples={hips:[],chest:[],head:[],leftUpperLeg:[],rightUpperLeg:[],
  leftLowerLeg:[],rightLowerLeg:[],leftFoot:[],rightFoot:[],leftUpperArm:[]};
for(let i=0;i<mesh.vertices.length/3;i++){
  const j=i*4+(mesh.weights[i*4+1]>.5?1:0);
  const name=rig.joints[mesh.joints[j]].name;
  if(!Object.hasOwn(samples,name))continue;
  const p=rig.bind[name].map((x,k)=>Math.round((mesh.vertices[3*i+k]-x)*1e5));
  if(p[1]<-19500||p[1]>15500)continue;
  samples[name].push(p);
}
console.log(JSON.stringify({joints:createRig(rig.id,'full').joints,samples}));
