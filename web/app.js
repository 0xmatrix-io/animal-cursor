const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const now=()=>performance.now()/1000, listen=(type,fn,opt)=>window.addEventListener(type,fn,opt);
const icon=(node,id)=>node.querySelector('use').setAttribute('href','#'+id);
const el=(name,parent,label,cls)=>{
  let child=document.createElement(name);
  if(label)child.textContent=label;if(cls)child.className=cls;parent.append(child);
  return child;
};
function canvas(parent,sz=240){const c=el('canvas',parent);c.width=c.height=sz;return c}
const setActive=(list,active)=>list.forEach(b=>b.setAttribute('aria-pressed',String(b===active)));
const keys=Object.keys(motions);
const arena=$('#arena'),cat=$('#cat'),dot=$('#dot'),yarn=$('#yarn'),vol=$('#volume'),loud=$('#loud');
const prefs=document.documentElement.dataset;
const renderers={round:renderCat,slim:renderSlim,puppy:renderPuppy,golden:renderGolden};
let shape=Object.hasOwn(renderers,prefs.shape)?prefs.shape:'round';
let orange=prefs.coat==='orange', page='play', sound=prefs.sound!=='off', volume=.55, preview=null, anim=null, hintTimer,volTimer;
const isDog=(fit=shape)=>fit==='puppy'||fit==='golden';
const companion=$('#companion');
function initialCompanion(){
  const valid=c=>['off','black','orange'].includes(c);
  const requested=new URLSearchParams(location.search).get('companionCat');
  if(valid(requested))return requested;
  // A desktop selection (including an explicit "off") takes precedence over browser storage.
  if(prefs.native==='true'||prefs.companionCat!=='off')return valid(prefs.companionCat)?prefs.companionCat:'off';
  try{const stored=localStorage.getItem('companionCat');if(valid(stored))return stored}catch{}
  return 'off';
}
let companionCat=initialCompanion();
const paired=()=>!isDog()&&companionCat!=='off';
const dogLabels={
  groom:'甩甩水',scratch:'挠耳朵',watch:'玩网球',knead:'挖土',yawn:'打哈欠',
  stretch:'邀玩',purr:'追尾巴',meow:'汪一声',scrollUp:'坐立',scrollDown:'嗅地'
};
const dogTips={stretch:'拖动毛线球，和我一起玩',purr:'轻轻摇动鼠标，我会追着尾巴转圈',wheel:'上滚坐立，下滚嗅地'};
const motionLabel=m=>isDog()&&dogLabels[m]||motions[m][0];
const voiceLabel=()=>isDog()?'狗叫':'猫叫';
let tracking=false,point={x:0,y:0},lastMove=-30,lastTime=now(),lastAction=now(),drag=null,focusMode=true;
let strokeOrigin=null,strokeEnd=null,strokeAxis=null,reversals=[],shakeAt=-10,catPosition=null;
let lastKey='',lastSkin='',highlight='',clip='walk',facing=3,rate=1,tick=0,playing=true,bones=false,detail=null;
let studioLast=now(),repeatSound=-5;
const motionPreference=matchMedia('(prefers-reduced-motion: reduce)');
let noMotion=motionPreference.matches;
const meows=[new Audio('data:audio/wav;base64,{{meow}}'),new Audio('data:audio/wav;base64,{{meow2}}')];
const barks=[new Audio('data:audio/wav;base64,{{bark}}'),new Audio('data:audio/wav;base64,{{bark2}}')];
let activeSound;
function say(high=false,force=false){
  if(!sound||volume===0||(!force&&now()-repeatSound<.75)||(activeSound&&!activeSound.paused&&!activeSound.ended))return;
  repeatSound=now();
  activeSound=(isDog()?barks:meows)[Number(high)];
  activeSound.volume=volume;activeSound.currentTime=0;
  activeSound.play().catch(()=>{});
}
function flash(label){
  clearTimeout(hintTimer);$('#plus').textContent=label;
  $('#plus').classList.add('show');
  hintTimer=setTimeout(()=>$('#plus').classList.remove('show'),1500);
}
function displaySound(){
  prefs.sound=sound&&volume?'on':'off';
  icon($('#mute'),sound&&volume?'speaker':'silent');
  $('#mute').title=$('#mute').ariaLabel=(sound&&volume?'关闭':'开启')+voiceLabel();
  loud.ariaLabel=voiceLabel()+'音量';
  icon(vol,sound&&volume?'speaker':'silent');
}
function changeVolume(n){
  const higher=n>=volume;volume=clamp(n);
  if(activeSound)activeSound.volume=volume;
  if(!sound||!volume)activeSound?.pause();
  displaySound();loud.value=String(Math.round(volume*100));
  $('#fill').style.height=loud.value+'%';
  clearTimeout(volTimer);vol.classList.add('show');vol.setAttribute('aria-hidden','false');loud.tabIndex=0;
  volTimer=setTimeout(()=>{vol.classList.remove('show');vol.setAttribute('aria-hidden','true');loud.tabIndex=-1},2100);
  if(anim?.m!=='meow'||now()-anim.start>=.75)react('meow',1.2);
  say(higher);
}
loud.tabIndex=-1;loud.oninput=()=>changeVolume(+loud.value/100);
$('#mute').onclick=()=>{
  if(!volume){volume=.55;sound=true;loud.value='55';$('#fill').style.height='55%'}else sound=!sound;
  displaySound();
  if(sound){say(true,true);if(page==='play')react('meow',1.2)}
  else activeSound?.pause();
};
const presets=[
 ['move','追鼠标','run',0,.06],['left','左键','left',3,.42],['right','右键','right',1,.42],
 ['both','中键','both',2,.36],['stretch','拖毛线球','stretch',3,.5],['load','加载','load',3,.15],
 ['wheel','滚轮','scrollUp',3,.44],['meow','调音量','meow',3,.47],['purr','轻轻摇','purr',2,.17],
 ['fall','用力摇','fall',2,.59],['sleep','休息','sleep',3,.35],['coat','换橘猫','idle',3,.54]
];
const actions=presets.map(([id,label,m,d,t])=>{
  const btn=el('button',$('#actions'));btn.dataset.act=id;
  const c=canvas(btn);const caption=el('span',btn,label);
  btn.onclick=()=>demo(id);
  return {btn,c,id,label,m,d,t,caption};
});
function picture(c,m,d,t,skin=orange,rig=false,quantize=false,fit=shape,tailPhase){
  const n=motions[m][1];
  if(quantize)t=clamp(Math.floor(t*n),0,n-1)/n;
  const ctx=c.getContext('2d');
  ctx.setTransform(c.width/160,0,0,c.width/160,0,0);ctx.clearRect(0,0,160,160);
  renderers[fit](ctx,m,d,t,skin,rig,{tailPhase});
}
let distance=[7,22,40].includes(+prefs.distance)?+prefs.distance:22;
setActive($$('[data-space]'),$('[data-space="'+distance+'"]'));
for(const btn of $$('[data-space]')){
  btn.onclick=()=>{
    prefs.distance=btn.dataset.space;distance=Number(prefs.distance);setActive($$('[data-space]'),btn);chooseShape(false);
    preview=anim=null;focusMode=false;
  }
}
const contactPixels=[[140,118],[138,132],[80,137],[22,132],[20,118],[22,28],[47,22],[138,28]];
const pursuit=new KittenChase();
const restClips=['groom','scratch','watch','knead','yawn'];
// Keep unplayed activities across interruptions. Only refill after drawing the last one.
class IdleRoutine{
  constructor(){
    this.bag=[];this.previous=null;this.direction=1;this.interrupt();
  }
  interrupt(){this.input=null;this.phase='idle';this.until=0}
  get asleep(){return this.phase==='sleep'||this.phase==='lie'}
  pick(){
    if(!this.bag.length){
      this.bag=restClips.slice();
      for(let i=this.bag.length-1;i>0;i--){
        const j=Math.floor(Math.random()*(i+1));
        [this.bag[i],this.bag[j]]=[this.bag[j],this.bag[i]];
      }
    }
    // A round can straddle two bags. Keep this round unique even after a refill.
    let i=this.bag.length-1;
    while(i>0&&(this.bag[i]===this.previous||this.played.includes(this.bag[i])))i--;
    const [m]=this.bag.splice(i,1);
    this.played.push(m);
    return this.previous=m;
  }
  get hasNext(){return this.played.length<this.roundLength}
  begin(phase,start,duration=motions[phase][2]){
    this.phase=phase;this.start=start;this.until=start+duration;
  }
  sample(time,input,side){
    if(input!==this.input){
      this.input=input;this.begin('idle',input,3);
    }
    if(noMotion)return time-input<3?null:{m:'sit',d:side,t:.94};
    // A suspended tab should not run through hours of unseen gestures.
    if(time-this.until>90)this.begin('idle',time,3);
    while(time>=this.until){
      const at=this.until;
      switch(this.phase){
        case 'idle':
          this.direction=side;
          this.played=[];this.roundLength=1+Math.floor(Math.random()*restClips.length);
          this.begin('sit',at,1.8);break;
        case 'sit':this.begin(this.pick(),at);break;
        case 'pause':this.begin(this.hasNext?this.pick():'lie',at);break;
        case 'lie':this.begin('sleep',at,12+Math.random()*8);break;
        case 'sleep':this.begin('wake',at);break;
        case 'wake':this.begin('idle',at,3);break;
        default:this.begin('pause',at,this.hasNext?1.8+Math.random()*1.8:1.2);
      }
    }
    if(this.phase==='idle')return null;
    const age=max(0,time-this.start);
    // Only the latter, fully seated part of the sit clip belongs between activities.
    if(this.phase==='pause'){
      const u=age/(this.until-this.start);
      return {m:'sit',d:this.direction,t:.76+.21*cos(TAU*u)};
    }
    const m=this.phase,progress=age/motions[m][2];
    return {m,d:this.direction,t:m==='sleep'?progress%1:min(.999,progress)};
  }
}
const resting=new IdleRoutine();
const pair={
  motor:new KittenChase(),rest:new IdleRoutine(),pos:null,key:'',input:null,meeting:null,
  settled:null,bag:[],previous:null,next:0,arrived:0
};
pair.motor.phase=.43;
function resetPair(){
  pair.motor.stop();pair.rest.interrupt();
  pair.input=pair.meeting=pair.settled=pair.pos=null;
  pair.arrived=0;pair.key='';companion.style.visibility='hidden';
}
for(const btn of $$('[data-companion]')){
  btn.onclick=()=>{
    companionCat=btn.dataset.companion;
    try{localStorage.setItem('companionCat',companionCat)}catch{}
    chooseShape(false);resetPair();repaint();
    if(page==='play'){focusMode=true;preview=anim=null;lastAction=now();catPosition=null}
    $('#styleButton').focus({preventScroll:true});
  }
}
motionPreference.addEventListener('change',e=>{
  noMotion=e.matches;pursuit.cancelBrake();resting.interrupt();resetPair();lastAction=now();
});
function startPosition(size){
  const r=arena.getBoundingClientRect();
  return page==='play'?{x:r.left+r.width*.448,y:r.top+r.height*.54,size}:{x:innerWidth/2,y:innerHeight/2,size};
}
function chooseShape(open){
  $('#shapeMenu').hidden=!open;$('#styleButton').setAttribute('aria-expanded',open);
}
$('#styleButton').onclick=()=>chooseShape($('#shapeMenu').hidden);
for(const btn of $$('[data-fit]')){
  btn.onclick=()=>{
    if(isDog()!==isDog(btn.dataset.fit)){
      activeSound?.pause();activeSound=null;repeatSound=-5;
      clearTimeout(hintTimer);$('#plus').textContent='';$('#plus').classList.remove('show');
    }
    shape=btn.dataset.fit;chooseShape(false);resetPair();repaint();
    updateExample(isDog());
    if(page==='play'){focusMode=true;preview=anim=null;lastAction=now();catPosition=null}
    $('#styleButton').focus({preventScroll:true});
  }
}
listen('pointerdown',e=>{if(!e.target.closest('#shapes'))chooseShape(false)});
$('#shapes').onfocusout=e=>{if(!$('#shapes').contains(e.relatedTarget))chooseShape(false)};
function repaint(){
  const dog=isDog(),golden=shape==='golden';
  const coats=golden?['蜜金','浅金']:dog?['黑棕色','奶油色']:['黑猫','橘猫'];
  prefs.shape=shape;prefs.coat=orange?'orange':'black';
  prefs.companionCat=companionCat;$('#companions').hidden=dog;
  setActive($$('[data-companion]'),$('[data-companion="'+companionCat+'"]'));
  displaySound();
  const selected=$('[data-fit="'+shape+'"]');
  $('#styleButton span').textContent=selected.textContent;
  setActive($$('[data-fit]'),selected);
  for(const btn of $$('[data-fit]'))picture(btn.querySelector('canvas'),'idle',3,.51,orange,false,false,btn.dataset.fit);
  $('#big').ariaLabel=(golden?'金毛':dog?'小狗':'猫咪')+'动作预览';
  for(const btn of $$('#clips button'))btn.textContent=motionLabel(btn.dataset.m);
  const openDetail=detail;
  for(const {btn,c,id,label,m,d,t,caption} of actions){
    if(id==='coat')caption.textContent='换'+coats[Number(!orange)];
    if(dogLabels[id])caption.textContent=dog?dogLabels[id]:label;
    if(dog&&dogTips[id])btn.title=dogTips[id];
    else if(id==='coat'&&golden)btn.title='当前毛色为'+coats[Number(orange)];
    else btn.removeAttribute('title');
    picture(c,m,d,t,id==='coat'?!orange:orange);
  }
  lastKey='';lastSkin='';$('#all').replaceChildren();detail=null;
  if(page==='sheet'){initSheet();if(openDetail)showFrames(openDetail)}
  $('#brand svg path').setAttribute('fill',golden?(orange?'#dfb676':'#bd711b'):(orange?'#e98c26':'#101012'));
  $('#brand svg g').setAttribute('fill',orange||golden?'#fff8de':'#ffca42');
}
function mark(id){
  if(highlight===id)return;highlight=id;
  actions.forEach(a=>a.btn.classList.toggle('now',a.id===id));
}
function react(m,duration=motions[m][2],d=2){
  pursuit.cancelBrake();resting.interrupt();lastAction=now();anim={m,start:lastAction,duration,d};
}
function demo(id){
  const time=now();anim=null;focusMode=true;lastAction=time;drag=null;pursuit.stop();resting.interrupt();
  if(id==='coat'){orange=!orange;repaint();id='move'}
  const durations={move:3.15,left:1.4,right:1.4,both:1.4,stretch:2.1,load:2.7,wheel:1.2,meow:1.4,purr:1.65,fall:1.95,sleep:6};
  preview={id,start:time,duration:durations[id]};
  if(id==='meow'){changeVolume(volume>=.96?.2:Math.min(volume+.1,1));flash(sound?'按 ＋ / － 调整'+voiceLabel()+'音量':voiceLabel()+'已关闭，点右上角扬声器开启')}
  if(isDog()&&dogTips[id])flash(dogTips[id]);
  else if(id==='stretch')flash('拖动毛线球，带我跑一圈');
}
function initSheet(){
  if($('#all').children.length)return;
  for(const m of keys){
    const btn=el('button',$('#all'),null,'strip');
    btn.dataset.m=m;
    el('b',btn,motionLabel(m));const strip=el('div',btn);
    for(let i=0;i<4;i++){
      const item=el('i',strip);
      picture(canvas(item,210),m,3,[.06,.31,.58,.84][i],orange,false,true);
    }
    btn.onclick=()=>showFrames(m);
  }
}
function showFrames(m){
  detail=m;$('#all').hidden=true;$('#detail').hidden=false;$('#detail h2').textContent=motionLabel(m);
  const area=$('#poses');area.replaceChildren();
  const n=motions[m][1],cols=n<=16?4:n<=25?5:n<=32?6:8;
  area.style.setProperty('--columns',cols);area.style.setProperty('--rows',Math.ceil(n/cols));
  for(let i=0;i<n;i++){
    let item=el('button',area);item.ariaLabel='在动作拆解中查看第 '+(i+1)+' 帧';
    picture(canvas(item,330),m,3,i/n);
    item.onclick=()=>{selectClip(m,i,false);setFacing(3);showPage('studio')};
  }
  $('#sheet').scrollTop=0;
}
function allFrames(){
  detail=null;$('#detail').hidden=true;$('#all').hidden=false;$('#sheet').scrollTop=0;
}
$('#back').onclick=allFrames;
function animateSheet(time){
  if(detail){
    let n=motions[detail][1],i=Math.floor(time*n/motions[detail][2])%n;
    const area=$('#poses');
    if(!area.children[i].classList.contains('now')){
      area.querySelector('.now')?.classList.remove('now');area.children[i].classList.add('now')
    }
  }else for(const btn of $('#all').children){
    let i=Math.floor(time*4/motions[btn.dataset.m][2])%4;
    let cell=btn.lastChild.children[i];
    if(!cell.classList.contains('now')){btn.querySelector('.now')?.classList.remove('now');cell.classList.add('now')}
  }
}
function showPage(next){
  page=next;preview=anim=null;pursuit.cancelBrake();resting.interrupt();resetPair();
  for(const s of ['play','sheet','studio'])$('#'+s).hidden=s!==next;
  setActive($$('nav button'),$('nav [data-page="'+next+'"]'));
  if(page==='sheet'){initSheet();allFrames()}
  if(page==='studio'){studioLast=now();lastSkin='';studioFrame(now())}
  if(page==='play'){focusMode=true;lastAction=now();catPosition=null}
}
for(const b of $$('nav button'))b.onclick=()=>showPage(b.dataset.page);
function setFacing(dir){
  facing=dir;setActive($$('#pad button'),$('#pad [data-dir="'+dir+'"]'));
  Array.from($('#floor').children).forEach((i,n)=>i.classList.toggle('on',n===dir));
}
function playback(b){
  playing=b;icon($('#toggle'),playing?'pause':'resume');$('#toggle').ariaLabel=playing?'暂停':'播放';
}
function selectClip(m,i=0,play=true){
  clip=m;tick=i;playback(play);lastSkin='';studioLast=now();
  $('#timeline').max=motions[m][1]-1;
  setActive($$('#clips button'),$('#clips [data-m="'+clip+'"]'));
  if(m==='meow'&&play)say(orange,true);
}
for(let index=0,group=0;index<keys.length;group++){
  const count=group===2?6:7;
  const row=el('div',$('#clips'),null,'row');
  for(const m of keys.slice(index,index+count)){
    const b=el('button',row,motionLabel(m));b.dataset.m=m;b.onclick=()=>selectClip(m);
  }
  index+=count;
}
for(let i=0;i<8;i++){
  const f=el('i',$('#floor'));f.style.left=(50+44*cos(i*PI/4))+'%';f.style.top=(50+44*sin(i*PI/4))+'%';
}
for(const d of [5,6,7,4,null,0,3,2,1]){
  if(d===null){el('i',$('#pad'));continue}
  const b=el('button',$('#pad'));b.dataset.dir=d;b.ariaLabel='朝'+['右','右下','下','左下','左','左上','上','右上'][d];
  b.innerHTML='<svg style="transform:rotate('+(90+d*45)+'deg)"><use href="#up"/></svg>';b.onclick=()=>setFacing(d);
}
function step(by){const n=motions[clip][1];tick=(Math.floor(tick)+by+n)%n;playback(false)}
$('#previous').onclick=()=>step(-1);$('#next').onclick=()=>step(1);
$('#toggle').onclick=()=>playback(!playing);
$('#timeline').oninput=e=>{playback(false);tick=Number(e.target.value)};
$('#bones').onclick=e=>{bones=!bones;e.currentTarget.setAttribute('aria-pressed',bones);e.currentTarget.textContent=bones?'隐藏骨骼':'显示骨骼'};
for(const b of $$('[data-rate]'))b.onclick=()=>{rate=Number(b.dataset.rate);setActive($$('[data-rate]'),b)};
function studioFrame(time){
  const [,n,duration]=motions[clip];
  if(playing)tick=(tick+min(.08,time-studioLast)*n/duration*rate)%n;
  studioLast=time;
  const i=Math.floor(tick),key=[i,clip,facing,bones,orange].join('|');
  if(key===lastSkin)return;lastSkin=key;
  picture($('#big'),clip,facing,i/n,orange,bones);
  $('#timeline').value=i;$('#counter').textContent='第 '+(i+1)+' / '+n+' 帧';
}
selectClip('walk');setFacing(3);repaint();mark('move');
const updateExample=window.setupFiles($('#files'),isDog());
let ballSpin=0;
function moveBall(x,y){
  const r=arena.getBoundingClientRect(),bw=yarn.offsetWidth,radius=bw/2;
  const bx=clamp(x-r.left,radius+1,r.width-radius-1),by=clamp(y-r.top,radius,r.height-radius);
  ballSpin+=(bx-yarn.offsetLeft)*2.2;
  yarn.style.left=100*bx/r.width+'%';yarn.style.top=100*by/r.height+'%';
  $('#ball').style.transform='rotate('+ballSpin+'deg)';
  yarn.querySelector('svg').style.transform=bx>r.width-bw*1.6?'scaleX(-1)':'';
  yarn.querySelector('svg').style.transformOrigin='23.8% center';
}
yarn.onpointerdown=e=>{
  if(e.button!==0)return;
  const r=yarn.getBoundingClientRect();
  drag={id:e.pointerId,x:r.left+r.width/2-e.clientX,y:r.top+r.height/2-e.clientY};
  yarn.setPointerCapture(e.pointerId);yarn.classList.add('drag');focusMode=false;preview=anim=null;
};
yarn.onlostpointercapture=()=>{if(drag){drag=null;yarn.classList.remove('drag');react('both',.66)}};
yarn.onkeydown=e=>{
  if(!e.key.startsWith('Arrow'))return;e.preventDefault();
  const r=yarn.getBoundingClientRect();
  let x=r.left+r.width/2+({'ArrowLeft':-22,'ArrowRight':22}[e.key]||0),y=r.top+r.height/2+({'ArrowUp':-22,'ArrowDown':22}[e.key]||0);
  moveBall(x,y);point={x,y};tracking=true;focusMode=false;preview=null;react('stretch',1.25,3);
};
function setPoint(e){
  point={x:e.clientX,y:e.clientY};
  tracking=true;
  const mouse=e.pointerType!=='touch';
  document.body.classList.toggle('live',mouse);
  dot.style.visibility=mouse&&!e.target.closest('input:not([type=range]),textarea')?'visible':'hidden';
  dot.style.transform='translate3d('+(point.x-3)+'px,'+(point.y-3)+'px,0)';
}
function restartStroke(p){
  strokeOrigin=strokeEnd=p;
  strokeAxis=null;
  reversals=[];
}
function detectShake(p,time){
  const dx=p.x-strokeOrigin.x,dy=p.y-strokeOrigin.y;
  if(!strokeAxis){
    const len=hypot(dx,dy);
    if(len<16)return;
    strokeAxis={x:dx/len,y:dy/len};
  }
  const {x,y}=strokeAxis;
  const travel=dx*x+dy*y;
  const reach=(strokeEnd.x-strokeOrigin.x)*x+(strokeEnd.y-strokeOrigin.y)*y;
  // A circle exits the initial stroke's corridor before reversing.
  if(abs(dx*y-dy*x)>max(12,max(travel,reach)*.46))return restartStroke(p);
  if(travel>reach){strokeEnd=p;return}
  if(reach<16||reach-travel<5)return;
  if(abs((p.x-strokeEnd.x)*y-(p.y-strokeEnd.y)*x)>max(10,(reach-travel)*.75))return restartStroke(p);
  const len=hypot(strokeEnd.x-strokeOrigin.x,strokeEnd.y-strokeOrigin.y);
  strokeAxis={x:(strokeOrigin.x-strokeEnd.x)/len,y:(strokeOrigin.y-strokeEnd.y)/len};
  strokeOrigin=strokeEnd;strokeEnd=p;
  reversals=reversals.filter(v=>time-v.time<.85);
  reversals.push({time,len});
  if(reversals.length>=3&&reversals.reduce((s,v)=>s+v.len,0)>160){
    react('fall',motions.fall[2],2);restartStroke(p);shakeAt=time;
  }else if(reversals.length===2&&anim?.m!=='purr')react('purr',1.6,3);
}
function measure(e){
  if(!e.isPrimary)return;
  const time=now(),old=point,dt=time-lastMove;
  setPoint(e);
  const dx=point.x-old.x,dy=point.y-old.y,ds=hypot(dx,dy);
  if(ds>0){pursuit.cancelBrake();if(pair.meeting||pair.settled!==null)lastAction=time}
  if(ds<.45)return;
  if((anim?.m==='scrollUp'||anim?.m==='scrollDown')&&ds>5)anim=null;
  if(anim?.anchor&&hypot(point.x-anim.anchor.x,point.y-anim.anchor.y)>5)anim=null;
  if(dt>.19||!strokeOrigin)restartStroke(old);
  if(e.buttons||ds>460||page!=='play'||time-shakeAt<motions.fall[2]||
    e.target.closest('#actions,header')||(anim&&!['wake','purr'].includes(anim.m))){
    restartStroke(point);
  }else detectShake(point,time);
  if(!drag&&page==='play'&&resting.asleep&&!anim&&!preview)react('wake',motions.wake[2],resting.direction);
  resting.interrupt();
  lastMove=lastAction=time;
  if(drag){moveBall(point.x+drag.x,point.y+drag.y);return}
  if(page==='play'&&e.target.closest('#arena')&&!e.target.closest('#volume')){
    focusMode=false;preview=null;
  }else if (!preview)focusMode=false;
}
listen('pointermove',measure);
listen('pointerdown',e=>{
  if(!e.isPrimary&&e.pointerType!=='mouse')return;
  setPoint(e);pursuit.cancelBrake();resting.interrupt();lastAction=now();dot.classList.add('hit');
  if(!drag&&!e.target.closest('nav,#shapes,#actions,#mute,#volume,#console,#poses,#all,input,textarea')){
    preview=null;focusMode=false;
    const size=page==='play'&&point.y<arena.getBoundingClientRect().bottom?clamp(innerHeight*.14,90,152):76;
    const anchor={...point};
    const start=catPosition?{...catPosition}:startPosition(size);
    const end=restingSpot(anchor,start,size,distance);
    let d=directionOf(anchor.x-end.x,anchor.y-end.y),contact;
    for(const turn of [0,1,-1,2,-2,3,-3,4]){
      const i=(d+turn+8)%8,[cx,cy]=contactPixels[i];
      const x=anchor.x+(80-cx)*size/160,y=anchor.y+(80-cy)*size/160;
      if(!turn)contact={x,y};
      if(insideScreen(x,y,size*.27)){d=i;contact={x,y};break}
    }
    pursuit.stop();
    react(['left','both','right'][e.button]||'left',undefined,d);
    const duration=anim.duration,span=hypot(start.x-contact.x,start.y-contact.y);
    const distant=span>=max(100,size*.9);
    const approach=max(.33*duration+(distant?.26:0),1.5*span/1150);
    const runUp=distant?approach-.33*duration:0;
    const hold=.15*duration,retreat=.52*duration;
    Object.assign(anim,{anchor,size,from:start,end,contact,approach,runUp,hold,retreat,duration:approach+hold+retreat});
  }
});
function release(){if(dot.classList.contains('hit'))lastAction=now();dot.classList.remove('hit');if(drag){drag=null;yarn.classList.remove('drag');react('both',.66,2)}}
listen('pointerup',release);listen('pointercancel',release);
function leave(){tracking=false;pursuit.stop();if(paired())lastAction=now();dot.style.visibility='hidden';document.body.classList.remove('live');release()}
document.documentElement.onpointerleave=e=>{if(e.pointerType!=='touch'&&!drag)leave()};
listen('blur',leave);
listen('contextmenu',e=>{if(e.target.closest('#app')&&!e.target.closest('input,textarea'))e.preventDefault()});
listen('wheel',e=>{
  if(paired())lastAction=now();
  if(page!=='play'||e.ctrlKey||e.target.closest('#shapeMenu,.fs-menu,textarea,.fs-info'))return;
  if(e.target.closest('#volume')){changeVolume(volume-Math.sign(e.deltaY)*.06);return}
  if(Math.abs(e.deltaY)<.01)return;
  const m=e.deltaY<0?'scrollUp':'scrollDown';
  if(anim?.m!==m||now()-anim.start>=.58){
    preview=null;
    react(m,.58,catPosition?.x<point.x?1:3);
  }
},{passive:true});
listen('keydown',e=>{
  if(page==='play'){pursuit.cancelBrake();resting.interrupt();lastAction=now()}
  if(e.metaKey||e.ctrlKey||e.altKey||e.target.matches('textarea,input:not([type=range]),[contenteditable]'))return;
  if(e.key==='Escape'){
    if(!$('#shapeMenu').hidden){chooseShape(false);$('#styleButton').focus();return}
    if(page==='sheet'&&detail)allFrames();
    else if(page!=='play')showPage('play');
    else {preview=anim=null;vol.classList.remove('show');focusMode=true;lastAction=now()}
    return;
  }
  if(page==='play'&&['+','=','-','_','AudioVolumeUp','AudioVolumeDown'].includes(e.key)){
    e.preventDefault();preview=null;changeVolume(volume+(['-','_','AudioVolumeDown'].includes(e.key)?-.08:.08));return;
  }
  if(page==='studio'&&!e.target.matches('input,button')){
    if(e.key===' '){e.preventDefault();playback(!playing)}
    if(e.key==='ArrowLeft'||e.key==='ArrowRight')step(e.key==='ArrowLeft'?-1:1);
  }
});
function drawPet(node,pos,m,d,t,skin,time,key){
  const S=pos.size;
  node.style.transform='translate3d('+(pos.x-S*.5)+'px,'+(pos.y-S*.5)+'px,0) scale('+S/160+')';
  node.style.visibility='visible';
  const frame=noMotion&&m==='idle'?0:Math.floor(t*motions[m][1]);
  const sweep=!isDog()&&d===2&&frontSweep.clips.includes(m);
  const row=sweep&&!noMotion?Math.floor(time*frontSweep.rows/frontSweep.seconds)%frontSweep.rows:0;
  const tailPhase=sweep?row/frontSweep.rows:undefined;
  const sample=sweep&&m==='idle'?tailPhase:frame/motions[m][1];
  const next=m+'|'+sample+'|'+d+'|'+skin+'|'+row;
  if(key!==next)picture(node,m,d,sample,skin,false,false,shape,tailPhase);
  return next;
}
function drawCompanion(m,d,t,time){
  pair.key=drawPet(companion,pair.pos,m,d,t,companionCat==='orange',time+.43*frontSweep.seconds,pair.key);
}
// Find the nearest open spot around the pointer. In corners, move the second cat
// onto a wider arc instead of squeezing both of them into the same spot.
function companionSpot(target,S){
  const from=pair.pos||catPosition,margin=.43*S;
  const angle=Math.atan2(from.y-target.y,from.x-target.x);
  const radius=max(.64*S,standOff(S,distance));
  let best=Infinity,spot;
  for(const extra of [0,.42*S,.88*S]){
    for(let i=0;i<24;i++){
      const a=angle+i*TAU/24;
      const x=clamp(target.x+(radius+extra)*cos(a),margin,innerWidth-margin);
      const y=clamp(target.y+(radius+extra)*sin(a),margin,innerHeight-margin);
      const sep=hypot(x-catPosition.x,y-catPosition.y),dist=hypot(x-target.x,y-target.y);
      const score=hypot(x-from.x,y-from.y)+extra*1.45+max(0,.91*S-sep)*6+max(0,radius-dist)*3;
      if(score<best){best=score;spot={x,y}}
    }
  }
  return spot;
}
function separate(x,y,size){
  const c=catPosition,r=.83*size,margin=.42*size;
  if(hypot(x-c.x,y-c.y)>=r)return {x,y};
  const a=Math.atan2(y-c.y,x-c.x);
  for(let i=0;i<=12;i++)for(const sign of [1,-1]){
    const angle=a+i*sign*PI/12,px=c.x+r*cos(angle),py=c.y+r*sin(angle);
    if(insideScreen(px,py,margin))return {x:px,y:py};
  }
  return {x,y};
}
function followCompanion(time,dt,stageSpot,target){
  const S=catPosition.size,motor=pair.motor;
  const goal=pair.settled!==null?pair.pos:stageSpot||companionSpot(target,S);
  const from=pair.pos||goal,dx=goal.x-from.x,dy=goal.y-from.y,gap=hypot(dx,dy);
  motor.speed=min(940,8*gap,motor.speed+4100*dt);
  const u=gap<1?1:min(1,motor.speed*dt/gap);
  const pos=separate(from.x+dx*u,from.y+dy*u,S);
  // A pointer event can interrupt a nuzzle when the two cats are very close.
  // Ease back into the running lane instead of snapping to its minimum spacing.
  const stepLength=hypot(pos.x-from.x,pos.y-from.y);
  if(stepLength>1200*dt){
    pos.x=mix(from.x,pos.x,1200*dt/stepLength);pos.y=mix(from.y,pos.y,1200*dt/stepLength);
  }
  const step=motor.gait(from,pos.x,pos.y,S,dt,gap);
  pair.pos={...pos,size:S};
  motor.pursuing=gap>=1;
  if(step.m){
    pair.arrived=time;pair.rest.interrupt();
    drawCompanion(step.m,step.d,step.t,time);return;
  }
  const look=stageSpot||pair.settled!==null?catPosition:target;
  const side=look.x>=pos.x?1:3;
  const rest=page==='play'&&!preview&&!anim&&!drag&&!dot.classList.contains('hit')&&
    pair.rest.sample(time,max(lastAction,pair.arrived)+.57,side);
  if(rest)drawCompanion(rest.m,rest.d,rest.t,time);
  else drawCompanion('idle',stageSpot&&pair.settled===null?side:directionOf(look.x-pos.x,look.y-pos.y),(time/2+.43)%1,time);
}
const meetings={
  nose:{hold:1},tap:{gap:.79,hold:motions.left[2]+.067},swap:{gap:.86,hold:1.4},
  roll:{gap:.91,hold:motions.roll[2]+.30},talk:{gap:1,hold:motions.meow[2]+.95}
};
function beginMeeting(time,stageCenter){
  // Draw at the start, so interrupting a greeting still advances to the next one.
  if(!pair.bag.length)pair.bag=Object.keys(meetings);
  const choices=pair.bag.filter(k=>k!==pair.previous);
  const kind=pair.previous===null?'nose':choices[Math.floor(Math.random()*choices.length)];
  const swap=kind==='swap';
  const S=catPosition.size,firstLeft=catPosition.x<=pair.pos.x;
  const x=stageCenter?.x??clamp(point.x,.97*S,innerWidth-.97*S);
  let y=stageCenter?.y;
  if(!stageCenter){
    const clearance=(swap?1.04:.61)*S,margin=(swap?.88:.45)*S;
    const above=point.y-clearance,below=point.y+clearance;
    const high=above>=margin,low=below<=innerHeight-margin;
    if(!high&&!low)return;
    // Near an edge, let the cat with room on the outside take the longer route.
    const left=firstLeft?catPosition:pair.pos,right=firstLeft?pair.pos:catPosition;
    const nearY=point.x<.9*S?left.y:point.x>innerWidth-.9*S?right.y:(left.y+right.y)/2;
    y=high&&(!low||nearY<=point.y)?above:below;
  }else if(swap){
    y=clamp(y,.88*S,innerHeight-.88*S);
  }
  pair.previous=kind;pair.bag.splice(pair.bag.indexOf(kind),1);
  pair.meeting={start:time,a:catPosition,b:pair.pos,firstLeft,x,y,S,kind,
    gap:shape==='slim'?.63:.68,...meetings[kind]};
  pursuit.stop();pair.motor.stop();
}
function meet(time,stageCenter){
  if(pair.input!==lastAction){
    pair.input=lastAction;pair.next=lastAction+2;
    pair.meeting=pair.settled=null;
  }
  if(noMotion||preview||anim||drag||page!=='play'||dot.classList.contains('hit')||!$('#shapeMenu').hidden){
    pair.meeting=pair.settled=null;return false;
  }
  if(!pair.meeting&&time>=pair.next&&catPosition&&pair.pos&&
    ![resting,pair.rest].some(r=>r.asleep||r.phase==='wake'))beginMeeting(time,stageCenter);
  if(!pair.meeting)return false;
  const {start,a,b,firstLeft,x,y,S,kind,gap,hold}=pair.meeting;
  const age=time-start,contact=age-.7,retreat=contact-hold;
  const approach=ease(age/.7),back=ease(retreat/.47);
  const nuzzle=kind==='nose'?.009*windowed(contact,0,.36,.58,1):0;
  const span=(mix(gap,.92,back)-nuzzle)*S;
  function pose(from,left,offset){
    const end=x+(left?-1:1)*span/2;
    const pos={x:mix(from.x,end,approach),y:mix(from.y,y,approach),size:S};
    let d=left?0:4,m='idle',t=(time/2+offset)%1;
    const strike=contact-(left?0:.067);
    if(contact<0&&hypot(end-from.x,y-from.y)>S*.05){
      d=directionOf(end-from.x,y-from.y);m='walk';t=(approach+offset)%1;
      // Cats on opposite sides of the pointer must go around it to meet.
      const dx=end-from.x,dy=y-from.y,rx=from.x-point.x,ry=from.y-point.y;
      const near=clamp(-(rx*dx+ry*dy)/(dx*dx+dy*dy));
      if(!stageCenter&&hypot(rx+near*dx,ry+near*dy)<.49*S){
        const a=Math.atan2(ry,rx),turn=Math.atan2(y-point.y,end-point.x)-a;
        let arc=Math.atan2(sin(turn),cos(turn));
        if(ry*(y-point.y)<0&&abs(arc)>PI*.75&&(left?ry*arc<0:ry*arc>0))arc-=Math.sign(arc)*TAU;
        const angle=a+approach*arc;
        const radius=mix(hypot(rx,ry),hypot(end-point.x,y-point.y),approach);
        pos.x=clamp(point.x+radius*cos(angle),.39*S,innerWidth-.39*S);
        pos.y=clamp(point.y+radius*sin(angle),.39*S,innerHeight-.39*S);
      }
    }else if(kind==='swap'&&contact>=0){
      // Opposite halves of an ellipse. The tangent, not the other cat, sets the running direction.
      const u=clamp(contact/.96),angle=PI*ease(u),side=left?-1:1;
      pos.x=x+side*span*.5*cos(angle);pos.y=y+side*.43*S*sin(angle);
      if(u<1){
        d=directionOf(-side*sin(angle),side*cos(angle));m=u<.13||u>.87?'walk':'run';
        t=(2.6*ease(u)+offset)%1;
      }else d=left?4:0;
    }else if(kind==='roll'||kind==='talk'){
      const action=kind==='roll'?'roll':'meow',elapsed=contact-(left?0:hold-motions[action][2]);
      if(elapsed>=0&&elapsed<motions[action][2]){m=action;t=elapsed/motions[action][2]}
    }else if(kind==='tap'&&strike>=0&&strike<motions.left[2]){
      m=left?'left':'right';t=strike/motions[m][2];
      // Hold the leading paw until the other cat makes contact.
      if(left&&t>.48)t=.48+max(0,t-.60)*1.3;
    }else if(retreat>0&&back<1){
      m='walk';t=(1-back+offset)%1;
    }
    return {pos,m,d,t};
  }
  const one=pose(a,firstLeft,0),two=pose(b,!firstLeft,.43);
  catPosition=one.pos;pair.pos=two.pos;
  lastKey=drawPet(cat,catPosition,one.m,one.d,one.t,orange,time,lastKey);
  drawCompanion(two.m,two.d,two.t,time);mark('move');
  if(back===1){
    // Pause both idle clocks during play. Restarting them here would prevent real naps.
    for(const routine of [resting,pair.rest]){
      if(routine.input===null)continue;
      routine.start+=age;routine.until+=age;
      routine.direction=(routine===resting)===(catPosition.x<pair.pos.x)?1:3;
    }
    pair.meeting=null;pair.settled=time;pair.next=time+4+3*Math.random();
  }
  return true;
}
listen('resize',()=>{if(paired())lastAction=now()});
function draw(time){
  const dt=clamp(time-lastTime,.001,.08);lastTime=time;
  if(page==='studio')studioFrame(time);
  if(page==='sheet')animateSheet(time);
  if(page!=='play'&&!tracking){cat.style.visibility=companion.style.visibility='hidden';return}
  if(preview&&time-preview.start>preview.duration){preview=null;lastAction=time}
  if(anim&&time-anim.start>anim.duration){
    if(anim.anchor)catPosition={...anim.end,size:anim.size};
    anim=null;
  }
  const since=time-lastMove;
  const stage=page==='play'&&(focusMode||!tracking||preview);
  const r=stage?arena.getBoundingClientRect():null,small=innerWidth<=620;
  let size=stage?min(small?148:235,r.height*.65,r.width*.39):page==='play'&&point.y<arena.getBoundingClientRect().bottom?clamp(innerHeight*.14,90,152):76;
  let x=stage?r.left+r.width*(small?.386:.448):point.x;
  let y=stage?r.top+r.height*.54:point.y;
  let m='idle',d=stage?1:pursuit.facing,t=time/2%1,which='move';
  const demoChase=preview?.id==='move';
  $('#lure').hidden=!demoChase;
  let stageSpot,companionTarget=point;
  if(paired()){
    const center=stage?{x:r.left+r.width*.46,y:r.top+r.height*.41}:null;
    if(meet(time,center))return;
    if(stage&&!demoChase&&preview?.id!=='stretch'){
      const left=!pair.pos||!catPosition||catPosition.x<=pair.pos.x;
      x=center.x+(left?-.46:.46)*size;y=center.y;d=left?1:3;
      stageSpot={x:center.x+(left?.46:-.46)*size,y};
      if(pair.settled!==null){x=catPosition.x;y=catPosition.y;stageSpot=pair.pos;d=left?0:4}
    }
  }
  if(preview){
    const {id,start}=preview,secs=time-start;
    which=id;m=id==='move'?'walk':id==='wheel'?(secs<.58?'scrollUp':'scrollDown'):id;d=id==='right'?1:id==='both'?2:id==='fall'?2:3;
    t=secs/motions[m][2]%1;
    if(id==='move'){
      const radius=min(235,r.width*.375);
      const u=ease((secs-.16)/.32)-ease((secs-1.55)/.38);
      const target={x:r.left+r.width*.5+radius*(2*u-1),y:r.top+r.height*.5+sin(secs*3)*min(r.height*.12,24)};
      companionTarget=target;
      const lure=$('#lure');
      lure.style.transform='translate3d('+target.x+'px,'+target.y+'px,0)';
      size=min(size,154,max(90,r.width*.29));
      const p=pursuit.chase(catPosition||startPosition(size),target,size,distance,dt,time,false,0,false);
      x=p.x;y=p.y;d=p.d;m=p.m||'idle';t=p.t??time/2%1;
    }else if(id==='stretch'){
      const b=yarn.getBoundingClientRect();x=b.left+b.width*.48-size*.32;y=b.top+b.height*.5-size*.2;d=1;
      companionTarget={x:b.left+b.width*.5,y:b.top+b.height*.5};
    }else if(id==='sleep'){
      m=secs<.6?'sit':secs<1.35?'lie':'sleep';t=m==='sit'?secs/.95:m==='lie'?(secs-.6)/.75:secs/2.5%1;
    }else if(['left','right','both'].includes(id)&&t>.89)t=.89;
    else if(id==='meow'||id==='fall'||id==='purr')t=clamp(secs/motions[m][2],0,.999);
  }else if(drag){
    d=point.x>innerWidth*.53?1:3;m=which='stretch';t=.5+.11*sin(time*7);
    size=clamp(innerHeight*.17,97,168);x+=drag.x+(d===1?-1:1)*size*.268;y+=drag.y+size*.08;
  }else if(anim){
    ({m,d}=anim);which=m==='wake'?'move':m;t=clamp((time-anim.start)/anim.duration,0,.999);
    if(m==='scrollUp'||m==='scrollDown')which='wheel';
  }else if(page==='play'&&!dot.classList.contains('hit')){
    const lookX=stageSpot?.x??(pair.settled!==null?pair.pos.x:tracking?point.x:Infinity);
    const side=lookX>=(catPosition?.x??x)?1:3;
    const rest=resting.sample(time,lastAction,side);
    if(rest){({m,t,d}=rest);which=m==='wake'?'move':'sleep'}
  }
  if(!stage&&!drag){
    if(anim?.anchor){
      const {from,end,contact,approach,runUp,hold,retreat}=anim;
      size=anim.size;
      const age=max(0,time-anim.start),reach=clamp(age/approach),back=clamp((age-approach-hold)/retreat);
      x=mix(mix(from.x,contact.x,ease(reach)),end.x,ease(back));
      y=mix(mix(from.y,contact.y,ease(reach)),end.y,ease(back));
      // A single smooth trajectory changes from running to the actual paw strike near the target.
      if(age<runUp){
        const step=pursuit.gait(catPosition||from,x,y,size,dt,hypot(contact.x-x,contact.y-y));
        m=step.m||'idle';t=step.t??0;d=step.m?step.d:d;
      }else{
        pursuit.stop();
        t=min(.999,.33*clamp((age-runUp)/(approach-runUp))+.15*clamp((age-approach)/hold)+.52*back);
      }
    }else{
      const from=catPosition||startPosition(size);
      if(pair.settled!==null){
        x=from.x;y=from.y;if(m==='idle')d=pair.pos.x>x?0:4;
      }else if(anim&&anim.m!=='wake'){
        pursuit.stop();x=from.x;y=from.y;
      }else{
        const free=page==='play'&&!noMotion&&!anim&&m==='idle'&&!dot.classList.contains('hit');
        const p=pursuit.chase(from,point,size,distance,dt,time,free&&since>.12,resting.until-time,free&&since>.045,free);
        x=p.x;y=p.y;
        if(p.m){if(anim?.m==='wake')anim=null;m=p.m;t=p.t;d=p.d;which='move'}
        else if(m==='idle')d=p.d;
      }
    }
  }else if(!demoChase)pursuit.stop();
  if(stage&&preview&&preview.id!=='stretch'&&!demoChase)x+=r.width*(small?.02:.01);
  if(!catPosition)catPosition={x,y,size};
  const k=(stage&&!demoChase||drag)&&!noMotion?1-Math.exp(-dt*(stage?13:20)):1;
  catPosition.x+=k*(x-catPosition.x);catPosition.y+=k*(y-catPosition.y);
  catPosition.size=mix(catPosition.size,size,anim?.anchor||noMotion?1:1-Math.exp(-dt*20));
  if(page==='play')mark(which);
  lastKey=drawPet(cat,catPosition,m,d,t,orange,time,lastKey);
  if(paired())followCompanion(time,dt,stageSpot,companionTarget);
}
function loop(stamp){
  const time=stamp/1000;
  if(time-lastTime>(time-lastMove<.28||anim||preview||drag||pursuit.pursuing||pursuit.stroll||pair.meeting||pair.motor.pursuing?0:page==='play'?.025:.015))draw(time);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
