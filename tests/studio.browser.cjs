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
    // Inspect the real composited guide canvas, not just the toggle states.
    const colors=()=>$('#bones').evaluate(el=>{
      const pixels=el.getContext('2d').getImageData(0,0,el.width,el.height).data;
      let red=0,blue=0,green=0;
      for(let i=0;i<pixels.length;i+=4){
        if(pixels[i+3]<65)continue;
        const r=pixels[i],g=pixels[i+1],b=pixels[i+2];
        if(r>g+75&&r>b+75)red++;
        if(b>r+90&&b>g+40)blue++;
        if(g>r+75&&g>b+40)green++;
      }
      return {red,blue,green};
    });
    assert.equal(await read('#total'),'26 段');
    assert.equal(await $('#people .active').getAttribute('data-id'),'xian');
    assert.equal(await $('#views .active').getAttribute('data-id'),'balance');
    assert.equal(await $('#face').isChecked(),false);
    assert.equal((await overlay()).count,0);
    await snap('figure-default');
    const figure=(await save('stanceSave')).bytes;
    assert.equal(glb(figure).extras.referencePose,'balance');
    await click('#support');
    let c=await colors();
    assert.ok(!c.red&&!c.blue&&c.green>70);
    assert.equal(await $('#planBox').isVisible(),true);
    assert.equal(await read('#contact'),'双脚');
    await click('#gravity');await click('#skeleton');await snap('three-guides');
    c=await colors();
    assert.ok(c.red>130&&c.blue>300&&c.green>70);
    assert.match(await read('#massInfo'),/双踝中点/);
    assert.deepEqual((await save('stanceSave')).bytes,figure);
    await click('#support');
    assert.equal(await $('#planBox').isVisible(),false);
    c=await colors();assert.ok(c.red&&c.blue&&!c.green);
    await click('#skeleton');await click('#gravity');
    await select('views','measure');await click('#ink');await snap('figure-ink');
    assert.match(await read('#title'),/7\.95/);
    assert.equal(glb((await save('stanceSave')).bytes).extras.referencePose,'measure');
    await select('people','che');await click('#profile');await snap('figure-profile');await click('#backView');
    await click('#reference');assert.equal(glb((await save('model')).bytes).extras.referencePose,'T');
    await click('#reference');assert.equal(await $('#views .active').getAttribute('data-id'),'measure');
    await click('#ink');await click('#playStudy');
    await select('people','xian');await select('list','walk');await seek(295);
    const cleanWalk=await save('save');
    await click('#gravity');await click('#support');await click('#skeleton');
    await snap('figure-walk');
    const weight=await read('#massInfo');
    assert.match(await read('#contactInfo'),/左脚掌/);
    assert.equal(await read('#contact'),'左脚');
    await seek(795);assert.equal(await read('#contact'),'右脚');
    await seek(295);assert.equal(await read('#massInfo'),weight);
    assert.deepEqual((await save('save')).bytes,cleanWalk.bytes);
    await reimport((await save('json')).file);
    await select('list','run');await seek(400);
    c=await colors();assert.ok(c.red&&c.blue&&!c.green);
    await select('list','jump-forward');await seek(512);await snap('figure-flight');
    assert.match(await read('#contactInfo'),/腾空/);
    c=await colors();assert.ok(c.red&&c.blue&&!c.green);
    await seek(855);assert.ok((await colors()).green);
    await select('bank','community');await select('list','m-push-ups');await seek(357);
    assert.match(await read('#contactInfo'),/左手掌/);assert.match(await read('#contactInfo'),/右前掌/);
    assert.equal(await read('#contact'),'双脚');await snap('figure-push');
    await reimport((await save('json')).file);
    await select('list','m-sit-floor-idle');await seek(250);
    assert.match(await read('#contactInfo'),/骨盆/);assert.equal(await read('#contact'),'双脚');
    await snap('figure-seat');
    await select('list','m-lie-idle');await seek(480);await snap('figure-side');
    await select('list','q-swim-idle-loop');await seek(350);
    assert.match(await read('#contactInfo'),/水中/);assert.equal((await colors()).green,0);
    await select('views','balance');
    for(const width of [1090,910,768,390,320]){
      await page.setViewportSize({width,height:width<400?844:768});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      assert.ok((await overlay()).inFrame);
      await snap('guide-'+width);
    }
    await page.setViewportSize({width:1440,height:900});
    await click('#skeleton');await click('#support');await click('#gravity');
    await select('people','studio');await select('bank','local');await select('list','run');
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
      assert.equal(await $('.bar').isVisible(),false);
      const rect=await $('.layersRow').boundingBox(),layout=await $('.layout').boundingBox();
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
    await page.goto('about:blank');
    await page.goto(html+'#support');
    assert.equal(await read('#title'),'自然行走');
    await seek(295);
    c=await colors();
    assert.ok(c.red&&c.blue&&c.green);
    await snap('support-shortcut');
    assert.deepEqual(errors,[]);
    console.log('Browser acceptance passed.');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
