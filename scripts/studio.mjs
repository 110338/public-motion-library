// The runtime has no third-party dependencies. Inline the local, named ESM
// exports so a downloaded copy also works on file:// with no server.
import fs from 'node:fs';
import path from 'node:path';
import { catalog } from './catalog.mjs';
import { files } from './community/read.mjs';

const modules=new Map();
function visit(file) {
  const key=path.normalize(file);
  if(modules.has(key)) return modules.get(key).id;
  const fileText=fs.readFileSync(key,'utf8');
  const exports=[];
  const body=fileText.replace(/^import\s*\{([^}]+)\}\s*from\s*'([^']+)';/gm,(_,names,target)=>{
    const ref=visit(path.join(path.dirname(key),target));
    return 'const {'+names+'}='+ref+';';
  }).replace(/^export\s+((?:async )?(?:function|const|class|let))\s+(\w+)/gm,(_,type,name)=>{
    exports.push(name);
    return type+' '+name;
  });
  const ref='unit'+modules.size;
  modules.set(key,{id:ref,body:'const '+ref+'=(()=>{\n'+body+'\nreturn {'+exports.join(',')+'};})();'});
  return ref;
}
visit('viewer/studio.js');
const index=JSON.stringify(await catalog()).replaceAll('<','\\u003c');
const assets=files();
const community='const communityIndex='+JSON.stringify(assets.index).replaceAll('<','\\u003c')+
  ';\nconst communityBytes=Uint8Array.from(atob("'+assets.bytes.toString('base64')+'"),v=>v.charCodeAt(0));\n';
const bundle='"use strict";\nconst libraryIndex='+index+';\n'+community+Array.from(modules.values(),m=>m.body).join('\n');
const html=fs.readFileSync('viewer/studio.html','utf8').replace('/*__STYLE__*/',()=>fs.readFileSync('viewer/studio.css','utf8')).replace('/*__BUNDLE__*/',()=>bundle);
fs.writeFileSync(process.argv[2]??'studio.html',html);
