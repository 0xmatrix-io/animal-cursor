// node gallery.cjs builds the offline gallery and 24-style contact sheet from existing PNGs.
const fs=require('node:fs'),path=require('node:path');
const local=file=>path.join(__dirname,file);
const read=file=>fs.readFileSync(local(file),'utf8');
const png=file=>'data:image/png;base64,'+fs.readFileSync(local(file)).toString('base64');
const groups=['像素','玩具','简约','经典'];
const presets=[
  ['system','系统',0],['laser','激光点',16],['paw','猫爪',4],['yarn','毛线球',4],['feather','逗猫羽',4]
].map(([id,name,h])=>({id,name,hotX:h,hotY:h}));
const arrow='<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M6 3 6 26 12 20 16 29 21 27 17 18 26 18Z" fill="#151419" stroke="#fff" stroke-width="1.9" stroke-linejoin="round"/></svg>';
const mode='<button id="tone" aria-label="切换深色背景" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.6 14.9A9 9 0 0 1 9 3.4a9.1 9.1 0 1 0 11.6 11.5Z"/><g><circle cx="12" cy="12" r="4.4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5"/></g></svg></button>';
function artwork(id){
  if(id==='system')return arrow;
  const pixel=/^theme-(neko|veyra|pixel)/.test(id);
  return `<img class="${pixel?'pixel':''}" alt="" draggable="false" src="${png(id+'.png')}">`;
}
module.exports=function gallery(){
  const themes=JSON.parse(read('themes.json'));
  if(themes.length!==24||new Set(themes.map(t=>t.id)).size!==24)throw Error('Expected 24 cursor themes');
  const pages=[themes.slice(0,8),themes.slice(8,16),themes.slice(16),presets];
  const tabs=groups.map((name,i)=>`<button role="tab" id="tab${i}" aria-controls="styles${i}" data-group="${i}">${name}</button>`).join('');
  const panels=pages.map((items,i)=>`<div role="tabpanel" aria-labelledby="tab${i}" id="styles${i}" hidden>${items.map(({id,name})=>
    `<button data-cursor="${id}">${artwork(id)}<span>${name}</span></button>`
  ).join('')}</div>`).join('');
  const dock=`<div id="gallery"><div role="tablist" aria-label="光标分类">${tabs}</div>${panels}</div><img id="finger" hidden alt="">`;
  const cursors=Object.fromEntries(pages.flat().map(({id,hotX,hotY})=>[id,{
    hotX,hotY,url:id==='system'?null:png(id.startsWith('theme-')?'small/'+id+'.png':id+'-32.png')
  }]));
  const css=read('gallery.css');
  const code='('+setup.toString()+')('+JSON.stringify(cursors)+');';
  const src=read('../Playground.html');
  const html=src.replace(/<title>[^<]+<\/title>/,'<title>Animal Cursor · 光标画廊</title>')
    .replace('data-companion-cat="off"','data-companion-cat="orange" data-native="true"')
    .replace('</style>',()=>css+'</style>')
    .replace('<nav aria-label="主视图">',()=>mode+'<nav aria-label="主视图">')
    .replace('<div id="actions" aria-label="试试这些动作"></div>',v=>v+dock)
    .replace('</script>',()=>code+'</script>');
  if(!html.includes('<div id="gallery"')||!html.includes('<button id="tone"'))throw Error('Playground markup has changed');
  const notices=read('THIRD-PARTY-NOTICES.txt').trim();
  fs.writeFileSync(local('gallery.html'),html.includes(notices)?html:html+'\n<!--\n'+notices+'\n-->\n');
  return {pages,cursors,notices,logo:src.match(/<div id="brand">(<svg[\s\S]*?<\/svg>)/)[1]};
};
function setup(cursors){
  const tabs=$$('#gallery [role=tab]'),panels=$$('#gallery [role=tabpanel]'),buttons=$$('#gallery [data-cursor]');
  const tone=$('#tone'),touch=$('#finger'),query=new URLSearchParams(location.search);
  const remembered=panels.map(p=>p.firstElementChild);
  let selected,group,hideTouch;
  function apply(btn){
    group=panels.indexOf(btn.parentNode);remembered[group]=btn;
    selected=cursors[btn.dataset.cursor];
    const {url,hotX,hotY}=selected;
    prefs.cursorStyle=btn.dataset.cursor;
    document.body.style.setProperty('--pointer',url?'url("'+url+'") '+hotX+' '+hotY+', auto':'auto');
    tabs.forEach((tab,i)=>{
      tab.setAttribute('aria-selected',String(i===group));tab.tabIndex=i===group?0:-1;panels[i].hidden=i!==group;
    });
    setActive(buttons,btn);touch.hidden=true;
    chooseShape(false);preview=anim=null;focusMode=true;lastAction=now();
  }
  function night(enabled){
    document.body.classList.toggle('night',enabled);
    tone.setAttribute('aria-pressed',String(enabled));
    tone.title=tone.ariaLabel=enabled?'切换浅色背景':'切换深色背景';
  }
  for(const node of [tone,$('#gallery')]){
    for(const event of ['pointerdown','pointermove','pointerup'])node.addEventListener(event,e=>e.stopPropagation());
  }
  tone.onclick=()=>night(!document.body.classList.contains('night'));
  night(query.get('theme')==='dark');
  for(const btn of buttons)btn.onclick=()=>apply(btn);
  for(const [i,tab] of tabs.entries())tab.onclick=()=>apply(remembered[i]);
  $('#gallery').onkeydown=e=>{
    const onTab=tabs.includes(e.target);
    const list=onTab?tabs:Array.from(panels[group].children);
    const index=list.indexOf(e.target),n=list.length;
    const keys={ArrowLeft:(index+n-1)%n,ArrowRight:(index+1)%n,Home:0,End:n-1};
    if(!onTab&&n===8&&matchMedia('(max-width: 690px)').matches)keys.ArrowUp=keys.ArrowDown=(index+4)%n;
    const next=keys[e.key];
    if(!Number.isInteger(next))return;
    e.preventDefault();e.stopPropagation();list[next].focus({preventScroll:true});list[next].click();
  };
  apply(buttons.find(b=>b.dataset.cursor===query.get('cursor'))||buttons[0]);
  function showTouch(e){
    if(e.pointerType!=='touch'||!selected.url)return;
    clearTimeout(hideTouch);
    if(touch.src!==selected.url)touch.src=selected.url;
    touch.hidden=false;
    touch.style.transform='translate3d('+(e.clientX-selected.hotX)+'px,'+(e.clientY-selected.hotY)+'px,0)';
  }
  for(const type of ['pointermove','pointerdown'])arena.addEventListener(type,showTouch);
  for(const type of ['pointerup','pointercancel'])listen(type,()=>{hideTouch=setTimeout(()=>{touch.hidden=true},550)});
}
async function renderSheet(page,{pages,logo,notices}){
  // Keep the source notices attached to the standalone PNG as UTF-8 iTXt metadata.
  const rows=pages.slice(0,3).map((items,i)=>`<section><h2>${groups[i]}</h2>${items.map(({id,name})=>
    `<figure>${artwork(id)}<figcaption>${name}</figcaption></figure>`
  ).join('')}</section>`).join('');
  await page.setViewportSize({width:1320,height:784});
  await page.setContent(`<!DOCTYPE html><html lang="zh-CN"><meta charset="utf-8"><style>
    *{box-sizing:border-box;margin:0}
    body{font:600 20px/1.4 "PingFang SC","Microsoft YaHei",sans-serif;background:#f4f3ef;color:#201f1d;padding:0 48px}
    header{display:flex;align-items:center;height:130px;gap:16px;padding:0 12px}
    header svg{width:61px;height:61px}h1{font:800 36px/1 "Arial Rounded MT Bold","Avenir Next",sans-serif;letter-spacing:-1.4px}
    header strong{margin-left:auto;font-size:28px;letter-spacing:.045em}
    section{height:188px;background:#fffefc;display:grid;grid-template-columns:108px repeat(8,1fr);border-radius:30px;align-items:center;justify-items:center;box-shadow:0 2px 4px #32282304,0 7px 16px #32282305;margin-bottom:20px;padding:0 26px 0 20px}
    h2{font-size:22px;background:#ffe29c;border-radius:18px;line-height:1.35;padding:8px 18px}
    section:nth-of-type(2) h2{background:#ffdcd7}section:nth-of-type(3) h2{background:#d9e9ff}
    figure{text-align:center;display:grid;justify-items:center;gap:14px;align-items:center}
    img{width:82px;height:82px;filter:drop-shadow(0 3px 3px #2915001c)}
    .pixel{image-rendering:pixelated}
    figure:nth-of-type(n+2):nth-of-type(-n+5) .pixel{transform:translateX(10px) scale(.9)}
    figure:nth-of-type(n+6):nth-of-type(-n+7) .pixel{transform:translate(7px,5px) scale(1.08)}
    section:last-child figure:first-of-type img{transform:translate(10px,6px) scale(1.16)}
  </style><header>${logo}<h1>Animal Cursor</h1><strong>24 款新光标</strong></header>${rows}</html>`);
  await page.evaluate(()=>Promise.all([document.fonts.ready,...Array.from(document.images,img=>img.decode())]));
  const png=await page.screenshot({type:'png'});
  const data=Buffer.from('Copyright\0\0\0\0\0'+notices,'utf8');
  const chunk=Buffer.alloc(data.length+12);
  chunk.writeUInt32BE(data.length);chunk.write('iTXt',4);data.copy(chunk,8);
  chunk.writeUInt32BE(require('node:zlib').crc32(chunk.subarray(4,-4)),chunk.length-4);
  fs.writeFileSync(local('themes-24.png'),Buffer.concat([png.subarray(0,-12),chunk,png.subarray(-12)]));
}
if(require.main===module)(async()=>{
  const output=module.exports();
  const browser=await require('playwright-core').chromium.launch({channel:'chrome',args:['--mute-audio']});
  try{
    const page=await browser.newPage();
    await renderSheet(page,output);
    console.log('Rendered gallery.html and themes-24.png');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
