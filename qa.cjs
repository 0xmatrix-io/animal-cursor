const {chromium}=require('playwright-core'),{pathToFileURL}=require('node:url'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
const b=await chromium.launch({channel:'chrome',args:['--mute-audio']}),p=await b.newPage({viewport:{width:1280,height:780}});
const failures=[],ext=[];
function attach(p){p.on('pageerror',e=>failures.push(e.message));p.on('request',req=>{if(/^https?:/.test(req.url()))ext.push(req.url())})}
attach(p);
const url=pathToFileURL(process.cwd()+'/Playground.html').href;
await p.goto(url);
p.setDefaultTimeout(3200);
const click=sel=>p.locator(sel).first().click(),sleep=ms=>p.waitForTimeout(ms);
const ev=arg=>p.evaluate(arg),expect=async(expr,v)=>assert.deepEqual(await ev(expr),v,expr);
const choose=async fit=>{
 await click('#styleButton');await click('[data-fit="'+fit+'"]');
 await expect('[shape,prefs.shape,$("#shapeMenu [data-fit][aria-pressed=true]").dataset.fit]',[fit,fit,fit]);
};
await expect('[actions.length,shape,$("h1").textContent]',[12,'round','Animal Cursor']);
await expect('$$("[data-fit]").map(b=>b.textContent)',['圆润幼猫','轻巧小猫','垂耳小狗','金毛']);
await expect('new Set($$("[data-fit] canvas").map(c=>c.toDataURL())).size',4);
await choose('slim');await choose('puppy');
await expect('[$("#styleButton span").textContent,$("#mute").title,loud.ariaLabel,$(".fs-name").textContent]',['垂耳小狗','关闭狗叫','狗叫音量','bark.txt']);
await expect('[$("[data-act=meow] span").textContent,$("[data-act=coat] span").textContent]',['汪一声','换奶油色']);
await expect('[$("[data-act=stretch] span").textContent,$("[data-act=purr] span").textContent,$("[data-act=wheel]").title]',['邀玩','追尾巴','上滚坐立，下滚嗅地']);
assert.ok(await p.evaluate(expected=>[...meows,...barks].every((s,i)=>s.src===expected[i]),
 ['meow','meow2','bark','bark2'].map(n=>'data:audio/wav;base64,'+fs.readFileSync('sound/'+n+'.wav').toString('base64'))),'embedded pet audio');
await p.keyboard.press('Minus');
await p.waitForFunction(()=>activeSound===barks[0]&&activeSound.currentTime>0);
await choose('round');
await expect('[barks.every(a=>a.paused),activeSound,$(".fs-name").textContent]',[true,null,'meow.txt']);
await p.keyboard.press('Equal');await p.waitForFunction(()=>activeSound===meows[1]&&activeSound.currentTime>0);
await choose('puppy');await expect('[meows.every(a=>a.paused),activeSound]',[true,null]);
await click('[data-act=meow]');await p.waitForFunction(()=>activeSound===barks[1]&&activeSound.currentTime>0);
await expect('$("#plus").textContent.includes("狗叫")',true);
await choose('round');await choose('golden');
await expect('[$("#styleButton span").textContent,$("#mute").title,loud.ariaLabel,$(".fs-name").textContent]',['金毛','关闭狗叫','狗叫音量','bark.txt']);
await expect('[prefs.coat,$("[data-act=coat] span").textContent,$("[data-act=coat]").title]',['black','换浅金','当前毛色为蜜金']);
await click('[data-act=coat]');
await expect('[prefs.coat,$("[data-act=coat] span").textContent,$("[data-act=coat]").title]',['orange','换蜜金','当前毛色为浅金']);
await click('[data-act=coat]');
await p.keyboard.press('Minus');await p.waitForFunction(()=>activeSound===barks[0]&&activeSound.currentTime>0);
await choose('round');
await expect('[barks.every(a=>a.paused),activeSound,prefs.coat]',[true,null,'black']);
console.log('OK · four shapes, matching audio and species changes');
await p.mouse.move(500,270);await p.mouse.move(623,270,{steps:6});
for(const [button,m] of [['left','left'],['right','right'],['middle','both']]){
  await p.mouse.click(623,270,{button});await sleep(55);await expect('anim?.m',m);
}
await p.mouse.wheel(0,-120);await sleep(90);await expect('anim?.m','scrollUp');await p.mouse.wheel(0,120);await sleep(75);await expect('anim?.m','scrollDown');
console.log('OK · 3 mouse buttons + wheel');
await sleep(200);
for(let j=0;j<8;j++){await p.mouse.move(j%2?590:398,230);await sleep(39)}
await expect('anim?.m','fall');
await p.keyboard.press('Equal');await sleep(95);await expect('anim?.m','meow');
assert.ok((await ev('activeSound.currentTime'))>0,'meow plays in muted headless browser');
await expect("vol.classList.contains('show')",true);await click('#mute');await expect('sound',false);await click('#mute');
console.log('OK · shake, local audio, volume keys, mute');
let r=await p.locator('#yarn').boundingBox();
await p.mouse.move(r.x+25,r.y+25);await p.mouse.down();await p.mouse.move(230,268,{steps:10});await sleep(75);
await expect('!!drag',true);await expect('highlight','stretch');await p.mouse.up();
assert((await p.locator('#yarn').boundingBox()).x<250);
console.log('OK · drag and drop');
await p.locator('.fs-item').dblclick();await p.locator('#files textarea').waitFor({state:'visible'});
await p.locator('#files textarea').fill('喵');let v=await ev('volume');await p.keyboard.press('Minus');await expect('volume',v);
await click('.fs-lights button');await p.locator('.fs-item').click({button:'right'});
await p.locator('.fs-menu').waitFor({state:'visible'});
const duplicate=p.locator('.fs-command').filter({hasText:/副本|复制一份/}).first();await duplicate.click();await expect("document.querySelectorAll('.fs-item').length",2);
console.log('OK · mock text file, editor and duplicate');
for(const id of await ev('presets.map(p=>p[0])')){
 await click('[data-act="'+id+'"]');await sleep(55);await expect('highlight',id==='coat'?'move':id);
}
await expect('orange',true);
console.log('OK · all 12 action buttons');
await click('[data-page=sheet]');await expect("document.querySelectorAll('.strip').length",27);
for (const m of await ev("keys")){
 await click('.strip[data-m="'+m+'"]');await expect("document.querySelectorAll('#poses button').length",await ev("motions[detail][1]"));
 await click('#back');
}
await click('.strip[data-m=wake]');await click('#poses button:nth-child(7)');
await expect('[page,clip,playing,tick]',['studio','wake',false,6]);await click('#previous');await expect('tick',5);await click('#next');
await expect("document.querySelectorAll('#clips button').length",27);
for(const m of ['brake','brakeRight','driftLeft','driftRight']){
 await click('#clips [data-m="'+m+'"]');await expect('[clip,playing,+$("#timeline").max]',[m,true,m.startsWith('brake')?31:15]);
}
await click('#bones');await expect('bones',true);
for(let j=0;j<8;j++){await click('[data-dir="'+j+'"]');await expect('facing',j)}
await click('[data-m="purr"]:not(.strip)');await expect('clip','purr');await click('#toggle');await expect('playing',false);
await click('[data-rate=".25"]');await expect('rate',.25);
await p.locator('#timeline').press('End');await expect('tick',39);
await p.screenshot({path:'bones.png'});await choose('slim');await expect('[orange,bones]',[true,true]);
await click('[data-page=sheet]');await click('.strip[data-m=roll]');await choose('round');
await expect('[orange,detail]',[true,'roll']);
console.log('OK · 27 full sheets, frame preview, 8 directions, bones, playback');
await click('#back');await click('.strip[data-m=groom]');await choose('puppy');
await expect('[orange,prefs.coat,detail,$("#detail h2").textContent,$$(".fs-name")[0].textContent]',[true,'orange','groom','甩甩水','meow.txt']);
await click('#back');
const dogActions={
 groom:'甩甩水',scratch:'挠耳朵',watch:'玩网球',knead:'挖土',yawn:'打哈欠',
 stretch:'邀玩',purr:'追尾巴',meow:'汪一声',scrollUp:'坐立',scrollDown:'嗅地'
};
for(const fit of ['puppy','golden']){
 if(fit==='golden')await choose(fit);
 const missing=await p.evaluate(()=>keys.filter(m=>{
  const cells=$$('#all [data-m="'+m+'"] canvas');
  return cells.length!==4||cells.some(c=>{
   const pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
   return !pixels.some((v,i)=>i%4===3&&v>128);
  });
 }));
 assert.deepEqual(missing,[],'missing '+fit+' sheet previews');
 for(const [m,word] of Object.entries(dogActions)){
  assert.equal(await p.locator('.strip[data-m="'+m+'"] b').textContent(),word);
  assert.equal(await p.locator('#clips [data-m="'+m+'"]').textContent(),word);
 }
}
await click('.strip[data-m=knead]');await click('#poses button:nth-child(9)');
await expect('[shape,clip,tick,playing,bones,$("#big").ariaLabel]',['golden','knead',8,false,true,'金毛动作预览']);
const goldenFrame=await p.evaluateHandle(()=>$('#big').toDataURL());
await choose('puppy');
await p.waitForFunction(frame=>$('#big').toDataURL()!==frame,goldenFrame);
await goldenFrame.dispose();
await expect('[shape,clip,tick,playing,bones,$("#big").ariaLabel]',['puppy','knead',8,false,true,'小狗动作预览']);
const dogFrame=await p.evaluateHandle(()=>$('#big').toDataURL());
await choose('slim');
await p.waitForFunction(frame=>$('#big').toDataURL()!==frame,dogFrame);
await dogFrame.dispose();
await expect('[clip,tick,playing,bones,$("#clips [data-m=knead]").textContent]',['knead',8,false,true,'踩奶']);
await expect('$$("#clips button").every(btn=>btn.textContent===motions[btn.dataset.m][0])',true);
await expect('[$("[data-act=stretch] span").textContent,$("[data-act=purr] span").textContent,$("[data-act=wheel]").title]',['拖毛线球','轻轻摇','']);
const catFrame=await p.evaluateHandle(()=>$('#big').toDataURL());
await choose('puppy');
await p.waitForFunction(frame=>$('#big').toDataURL()!==frame,catFrame);
await catFrame.dispose();
await expect('[clip,tick,playing,bones,$("#clips [data-m=knead]").textContent]',['knead',8,false,true,'挖土']);
await click('#clips [data-m=meow]');await p.waitForFunction(()=>activeSound===barks[1]&&activeSound.currentTime>0);
await click('[data-page=play]');await expect('$("[data-act=coat] span").textContent','换黑棕色');
await click('[data-act=coat]');await expect('[shape,orange,prefs.coat]',['puppy',false,'black']);
await choose('slim');await expect('[$("#clips [data-m=meow]").textContent,$("#mute").title]',['喵一声','关闭猫叫']);
console.log('OK · both dogs, coats, clip labels, skeleton and preserved edits');
const mobile=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});attach(mobile);
await mobile.goto(url);
for(const fit of ['slim','puppy','golden']){
 await mobile.locator('#styleButton').tap();await mobile.locator('[data-fit="'+fit+'"]').tap();assert.equal(await mobile.evaluate(()=>shape),fit);
}
await mobile.locator('[data-act=coat]').tap();assert(await mobile.evaluate(()=>orange));
await mobile.locator('[data-page=sheet]').tap();await mobile.locator('.strip[data-m=roll]').tap();
await mobile.locator('#poses button').last().tap();assert.equal(await mobile.evaluate(()=>clip),'roll');
await mobile.locator('#bones').tap();
for(const [w,h] of [[320,568],[390,844],[621,1024],[768,1024],[1024,650],[1440,900]]){
 await mobile.setViewportSize({width:w,height:h});
 assert.ok(await mobile.evaluate(()=>{
   chooseShape(true);
   const menu=$('#shapeMenu'),r=menu.getBoundingClientRect();
   const fits=$$('[data-fit]');
   const contained=fits.length===4&&fits.every(btn=>{
     const rect=btn.getBoundingClientRect();
     return rect.left>=r.left&&rect.right<=r.right&&rect.bottom<=r.bottom&&btn.scrollWidth<=btn.clientWidth+1;
   });
   const title=$('h1');
   chooseShape(false);
   return contained&&r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&title.offsetHeight<=parseFloat(getComputedStyle(title).lineHeight)+1;
 }), 'shape menu / title at '+w);
 for(const name of ['play','studio','sheet']){
   await mobile.evaluate(n=>showPage(n),name);
   const errors=await mobile.evaluate(n=>{
    const boxes=Array.from(document.querySelectorAll(n==='play'?'header button,#actions button':n==='studio'?'#console button':'.strip'));
    return boxes.filter(e=>e.getBoundingClientRect().left<0||e.getBoundingClientRect().right>innerWidth+1||e.scrollWidth-e.clientWidth>6&&e.closest('#console')).map(n=>n.textContent);
   },name);
   assert.deepEqual(errors,[],[w,h,name].join(',')+' '+errors);
 }
}
console.log('OK · touch and responsive views');
const html=fs.readFileSync('Playground.html','utf8').replace('data-coat="black"','data-coat="orange"').replace('data-sound="on"','data-sound="off"').replace('data-distance="22"','data-distance="40"');
for(const fit of ['slim','puppy','golden']){
 const inherited=await b.newPage();attach(inherited);
 await inherited.setContent(html.replace('data-shape="round"','data-shape="'+fit+'"'));
 const dog=fit==='puppy'||fit==='golden';
 assert.deepEqual(await inherited.evaluate(()=>[orange,shape,sound,distance,$('#mute').title,$('.fs-name').textContent]),
  [true,fit,false,40,dog?'开启狗叫':'开启猫叫',dog?'bark.txt':'meow.txt']);
 if(fit==='golden')assert.equal(await inherited.locator('[data-act=coat] span').textContent(),'换蜜金');
 await inherited.locator('[data-act=meow]').click();
 assert.ok(await inherited.evaluate(()=>!activeSound));
 await inherited.locator('#mute').click();
 await inherited.waitForFunction(dog=>activeSound===(dog?barks:meows)[1]&&activeSound.currentTime>0,dog);
 await inherited.close();
}
console.log('OK · inherited desktop appearance + sound');
assert.deepEqual(failures,[]);assert.deepEqual(ext,[]);
console.log('PASS · offline, no uncaught errors');
await b.close()})().catch(e=>{console.error(e);process.exit(1)})
