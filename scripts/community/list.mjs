// Bilingual lookup sheet for GLB clip names. Optional CSV for editors.
import fs from 'node:fs';
import {MOTIONS} from '../../src/library/compose.js';
import {readCommunity} from './read.mjs';

const bank=readCommunity();
const header=['类别','中文名','动作 ID','单段秒数','播放','位移 X / Z（米）','来源','原片名','使用提示'];
const authors={quaternius:'Quaternius',kinemiq:'KinemIQ','kaykit-medium':'KayKit M','kaykit-large':'KayKit L'};
const notes={seat:'需座椅',prop:'另配道具',ledge:'1 米平台',water:'水中',air:'空中片段',plant:'手掌支撑',brace:'手掌撑地'};
const rows=Object.entries({...MOTIONS,...bank}).map(([id,s])=>{
  const d=s.stride||s.flight?.distance;
  const advance=s.path?.at(-1)??(d?[0,d]:null);
  const xz=advance?advance.map(x=>x.toFixed(2)).join(' / '):'—';
  const tip=(s.tags??[]).map(k=>notes[k]).filter(Boolean).join('、');
  return [s.group,s.title,id,s.duration.toFixed(2),s.loop?'循环':'单次',xz,authors[s.rig]??'内置',s.original??'—',tip];
});
if(process.argv[2]) {
  const csv=[header,...rows].map(row=>row.map(t=>'"'+t.replaceAll('"','""')+'"').join(',')).join('\r\n');
  fs.writeFileSync(process.argv[2],'\uFEFF'+csv+'\r\n',{flag:'wx'});
} else {
  const lines=['# 动作速查表','',
    '中文名与工作台一致。动作 ID 可直接在 GLB、Blender 时间轴或代码里查找。横向位移以人物自身为准，左为 +X，前为 +Z。短横线表示没有单独提供水平路径。转身角度见[移动说明](usage.md)。',
    '','[使用工作台](../README.md)　·　[社区来源和适配说明](../community/README.md)','','## 内置动作',''];
  const table=group=>{
    lines.push('| '+header.slice(1).join(' | ')+' |','| --- | --- | ---: | --- | --- | --- | --- | --- |');
    for(const [cat,title,id,...rest] of rows.filter(row=>row[0]===group)){
      lines.push('| '+[title,'`'+id+'`',...rest].join(' | ')+' |');
    }
    lines.push('');
  };
  for(const names of [MOTIONS,bank]) {
    if(names===bank)lines.push('## 社区适配动作','');
    for(const group of new Set(Object.values(names).map(s=>s.group))) {
      lines.push('### '+group,'');table(group);
    }
  }
  fs.writeFileSync(new URL('../../docs/actions.md',import.meta.url),lines.join('\n'));
}
