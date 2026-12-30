const {chromium}=require('playwright-core'),{pathToFileURL}=require('node:url'),assert=require('node:assert/strict');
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
await expect('actions.length',12);await expect('slim',false);
await click('#styleButton');await click('[data-fit=slim]');await expect('slim',true);
await click('#styleButton');await click('[data-fit=round]');await expect('slim',false);
console.log('OK · both shapes');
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
await p.screenshot({path:'bones.png'});await click('#styleButton');await click('[data-fit=slim]');await expect('[slim,orange,bones]',[true,true,true]);
await click('[data-page=sheet]');await click('.strip[data-m=roll]');await click('#styleButton');await click('[data-fit=round]');
await expect('[slim,orange,detail]',[false,true,'roll']);
console.log('OK · 27 full sheets, frame preview, 8 directions, bones, playback');
const mobile=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});attach(mobile);
await mobile.goto(url);
await mobile.locator('#styleButton').tap();await mobile.locator('[data-fit=slim]').tap();assert(await mobile.evaluate(()=>slim));
await mobile.locator('[data-act=coat]').tap();assert(await mobile.evaluate(()=>orange));
await mobile.locator('[data-page=sheet]').tap();await mobile.locator('.strip[data-m=roll]').tap();
await mobile.locator('#poses button').last().tap();assert.equal(await mobile.evaluate(()=>clip),'roll');
await mobile.locator('#bones').tap();
for(const [w,h] of [[320,568],[390,844],[768,1024],[1024,650],[1440,900]]){
 await mobile.setViewportSize({width:w,height:h});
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
const inherited=await b.newPage();attach(inherited);
const html=require('node:fs').readFileSync('Playground.html','utf8').replace('data-coat="black"','data-coat="orange"').replace('data-shape="round"','data-shape="slim"').replace('data-sound="on"','data-sound="off"');
await inherited.setContent(html);
assert.deepEqual(await inherited.evaluate(()=>[orange,slim,sound]),[true,true,false]);
console.log('OK · inherited desktop appearance + sound');
assert.deepEqual(failures,[]);assert.deepEqual(ext,[]);
console.log('PASS · offline, no uncaught errors');
await b.close()})().catch(e=>{console.error(e);process.exit(1)})
