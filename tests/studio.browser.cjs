// Optional Playwright acceptance run against the real offline workbench.
// CHROME_PATH selects a local browser. All non-file network requests fail.
const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const fs=require('node:fs');
const assert=require('node:assert/strict');
(async()=>{
  const html=pathToFileURL(path.resolve(process.argv[2]||'studio.html')).href;
  const out=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'motion-studio-'));
  console.log('Captures',out);
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--enable-unsafe-swiftshader']});
  try {
    const page=await browser.newPage({viewport:{width:1440,height:900}});
    const errors=[];
    page.setDefaultTimeout(6500);
    page.on('pageerror',e=>{errors.push(e.message);console.error(e)});
    await page.route('**/*',route=>{
      if(route.request().url()===html)return route.continue();
      errors.push(route.request().url());
      return route.abort();
    });
    await page.goto(html);
    const $=sel=>page.locator(sel);
    const read=sel=>$(sel).innerText();
    const click=sel=>$(sel).click();
    const select=(group,id)=>click('#'+group+' [data-id="'+id+'"]');
    const seek=n=>$('#seek').evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('input'))},n);
    const snap=name=>page.screenshot({path:path.join(out,name+'.png')});
    const glb=b=>JSON.parse(b.slice(20,20+b.readUInt32LE(12)));
    const save=async id=>{
      const when=page.waitForEvent('download');
      await click('#'+id);
      const dl=await when,file=path.join(out,dl.suggestedFilename());
      await dl.saveAs(file);
      return {file,bytes:fs.readFileSync(file)};
    };
    const overlay=()=>$('#bones').evaluate(el=>{
      const v=el.getContext('2d').getImageData(0,0,el.width,el.height).data;
      let count=0,low=Infinity,high=-1;
      for(let i=3;i<v.length;i+=4)if(v[i]>100) {
        const x=(i-3)/4%el.width;
        low=Math.min(low,x);high=Math.max(high,x);count++;
      }
      return {count,inFrame:low>0&&high<el.width-1};
    });
    const reimport=async file=>{
      await click('#checkFile');
      await page.setInputFiles('#file',file);
      await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('已有相同数据'));
      console.log((await read('#status')).split('\n')[0]);
      await click('#dialogClose');
    };
    assert.equal(await read('#total'),'26 段');
    assert.equal(await $('#people .active').getAttribute('data-id'),'studio');
    assert.equal(await read('#count'),'53 骨');
    await seek(409);await snap('start');
    const at=await read('#time');
    assert.equal((await overlay()).count,0);
    const plain=await save('save');
    await click('#dots');await snap('joints');
    const dots=await overlay();
    assert.ok(dots.count>240);
    await click('#skeleton');await snap('both');
    const both=await overlay();
    assert.ok(both.count>dots.count);
    assert.deepEqual((await save('save')).bytes,plain.bytes);
    await click('#dots');await snap('lines');
    assert.ok((await overlay()).count<both.count);
    await click('#dots');await click('#reference');await snap('reference');
    assert.equal(await read('#title'),'绑定姿势');
    assert.equal(await $('#save').isDisabled(),true);
    assert.ok((await overlay()).inFrame);
    const model=glb((await save('model')).bytes);
    assert.equal(model.animations,undefined);
    assert.equal(model.skins[0].joints.length,53);
    assert.equal(model.extras.referencePose,'T');
    const bounds=await $('#bones').boundingBox();
    const hip=await $('#bones').evaluate(el=>{
      const {width:w,height:h}=el,p=el.getContext('2d').getImageData(0,0,w,h).data;
      for(let di=0;di<h*.12;di++)for(const s of [-1,1]) {
        const y=Math.round(.5*h)+di*s,x=Math.round(.5*w),i=(x+y*w)*4;
        if(p[i]>205&&p[i+1]>215&&p[i+2]>230&&p[i+3]>190)return [x/w,y/h];
      }
    });
    assert.ok(hip);
    await page.mouse.click(bounds.x+bounds.width*hip[0],bounds.y+bounds.height*hip[1]);
    assert.match(await read('#jointCoord'),/X .+Y .+Z .+ m/);
    console.log('Selected',await read('#jointName'),await read('#jointCoord'));
    await snap('selected');
    for(const [width,height] of [[1280,800],[1024,768],[891,720],[820,1080],[390,844],[320,640]]) {
      await page.setViewportSize({width,height});await seek(409);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      assert.ok((await overlay()).inFrame);
      const rect=await $('.bar').boundingBox(),layout=await $('.layout').boundingBox();
      assert.ok(rect.y+rect.height<=layout.y+layout.height+1);
      await snap('reference-'+width);
    }
    await page.setViewportSize({width:1440,height:900});
    await click('#reference');assert.equal(await read('#time'),at);
    await select('bank','community');
    assert.equal(await read('#total'),'171 段');
    await $('#search').fill('sitting talking');
    assert.equal(await read('#total'),'1 段');
    await $('#search').press('Enter');await seek(423);await snap('community');
    assert.equal(await read('#title'),'坐着交谈');
    assert.equal(await $('#mode').isDisabled(),true);
    assert.equal(await read('#nativeName'),'Sitting_Talking_Loop');
    assert.equal(glb((await save('all')).bytes).animations.length,16);
    await reimport((await save('json')).file);
    await $('#search').fill('KinemIQ');assert.equal(await read('#total'),'10 段');
    await $('#search').fill('');await $('#category').selectOption('休息与训练');
    assert.equal(await read('#total'),'12 段');
    await select('list','m-push-ups');await seek(370);await click('#profile');await snap('pushup');
    await select('levels','basic');assert.equal(await read('#count'),'23 骨');
    await reimport((await save('json')).file);
    await select('people','xiu');await select('levels','full');
    await $('#category').selectOption('跑动与闪避');
    await select('list','m-dodge-left');await $('#mode').selectOption('travel');
    await seek(900);await snap('dodge');
    const signed=await save('json');
    assert.ok(JSON.parse(signed.bytes).body.movement.pathXZ.at(-1)[0]>.6);
    await reimport(signed.file);
    await select('people','studio');
    await $('#search').fill('冲刺');await $('#search').press('Enter');
    await $('#mode').selectOption('travel');await seek(970);await snap('sprint');
    await $('#faceSource').selectOption('smile');await $('#handSource').selectOption('fist');
    const anim=glb((await save('save')).bytes).animations[0];
    assert.equal(anim.extras.source.fingers.right,'fist');
    assert.equal(anim.extras.source.face,'smile');
    assert.equal(anim.extras.movement.mode,'travel');
    await select('camera','right');await snap('right');
    await select('camera','face');await snap('portrait');
    await click('#tryEvents');await select('trial','run');await snap('trial');await click('#tryEvents');
    await select('bank','community');
    for(const width of [390,320,760,960,1366]) {
      await page.setViewportSize({width,height:width===390?844:800});
      await seek(216);await snap('main-'+width);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    }
    assert.deepEqual(errors,[]);
    console.log('Browser acceptance passed.');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
