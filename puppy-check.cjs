const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
(async()=>{
const browser=await chromium.launch({channel:'chrome'});
try{
const page=await browser.newPage();
for(const name of ['gallop','front','idle','cat','puppy-motion','puppy'])await page.addScriptTag({path:'web/'+name+'.js'});
// Poison every cat-specific pose builder. Both dog breeds must render
// independently, even for legacy clip names such as knead and purr.
await page.evaluate(()=>{
  const fail=()=>{throw Error('Unexpected cat animation in dog rig')};
  catPose=seatedGesture=brakePose=driftPose=gallopPose=shapePaw=fail;
});
for(const golden of [false,true]){
const summary=await page.evaluate(golden=>{
  const paint=golden?renderGolden:renderPuppy;
  const sample=(action,t)=>puppyPose(action,0,t,golden);
  const check=(test,msg)=>{if(!test)throw Error(msg)};
  const bow=sample('stretch',.5);
  check(bow.chest[1]-bow.rear[1]>17,'play bow lost hip lift');
  check(sample('groom',.42).gesture.splash>.95,'no droplets');
  check(sample('knead',.51).gesture.dig>.9,'no digging');
  check(sample('watch',.55).gesture.ball[2]>.9,'missing ball');
  if(golden)check(sample('watch',.55).gesture.catchBall>.95,'retriever missed catch');
  check(sample('scrollUp',.5).legs.filter(l=>l.fore&&l.lifted>21).length===2,'beg pose');
  check(sample('scrollDown',.5).head[1]-sample('idle',0).head[1]>20,'nose not down');
  const diagonal=sample('walk',.25).legs.filter(l=>l.lifted>5);
  check(diagonal.length===2&&diagonal[0].sign!==diagonal[1].sign&&diagonal[0].fore!==diagonal[1].fore,'trot');
  check(sample('run',0).legs.every(l=>l.lifted>3),'airborne bound');
  for(const m of ['brake','drift']){
    const hip=(a)=>puppyPose(a,2,.38,golden).rear[0];
    check(Math.abs(hip(m==='brake'?m:m+'Left')-hip(m+'Right'))>42,'no lateral slide '+m);
  }
  const pad=18,s=160+pad*2;
  const c=document.createElement('canvas');c.width=c.height=s;
  const ctx=c.getContext('2d',{willReadFrequently:true});ctx.translate(pad,pad);
  let frames=0,clicks=0,errors=[],bounds={},margin=99;
  for(const [motion,[,n]] of Object.entries(motions)){
    let minX=160,maxX=0,minY=160,maxY=0,ex=[];
    for(const cream of [false,true])for(let d=0;d<8;d++)for(let i=0;i<n;i++){
      const t=i/n;ctx.clearRect(-pad,-pad,s,s);
      const pose=puppyPose(motion,d,t,golden);
      if(![pose.head,pose.chest,pose.rear,...pose.tail,...pose.legs.flatMap(l=>[l.start,l.knee,l.foot,l.toe])].every(xy=>xy.every(Number.isFinite)))throw Error('invalid joints '+motion);
      paint(ctx,motion,d,t,cream);
      const data=ctx.getImageData(0,0,s,s).data;let count=0,cut=false;
      for(let y=-pad,k=3;y<s-pad;y++)for(let x=-pad;x<s-pad;x++,k+=4){
        if(data[k]<32)continue;
        count++;
        minX=min(minX,x);maxX=max(maxX,x);minY=min(minY,y);maxY=max(maxY,y);
        if(x<=0||x>=159||y<=0||y>=159)cut=true;
      }
      if(count<1100)throw Error('empty frame: '+motion);
      if(cut)ex.push([d,i]);
      if(['left','right','both'].includes(motion)&&i===(motion==='both'?6:5)){
        const [x,y]=pose.target;
        const paws=pose.legs.filter(l=>l.raise>.98);
        check(paws.length===(motion==='both'?2:1)&&paws.every(l=>hypot(l.toe[0]-x,l.toe[1]-y)<5),'missed pointer');
        if(data[((y+pad)*s+x+pad)*4+3]<128)throw Error('paw missed '+motion+' '+d);
        clicks++;
      }
      frames++;
    }
    margin=min(margin,minX,159-maxX,minY,159-maxY);
    if(ex.length)bounds[motion]={minX,maxX,minY,maxY,clipped:ex.length,examples:ex.slice(0,4)};
  }
  return {golden,frames,clicks,margin,bounds};
},golden);
console.log(JSON.stringify(summary));
assert.equal(summary.frames,9280);assert.equal(summary.clicks,48);assert.ok(summary.margin>0);
}
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
