const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
(async()=>{
const browser=await chromium.launch({channel:'chrome'});
try{
const page=await browser.newPage();
for(const name of ['gallop','idle','cat','puppy'])await page.addScriptTag({path:'web/'+name+'.js'});
const summary=await page.evaluate(()=>{
  const pad=18,s=160+pad*2;
  const c=document.createElement('canvas');c.width=c.height=s;
  const ctx=c.getContext('2d',{willReadFrequently:true});ctx.translate(pad,pad);
  let frames=0,clicks=0,errors=[],bounds={},margin=99;
  for(const [motion,[,n]] of Object.entries(motions)){
    let minX=160,maxX=0,minY=160,maxY=0,ex=[];
    for(const cream of [false,true])for(let d=0;d<8;d++)for(let i=0;i<n;i++){
      const t=i/n;ctx.clearRect(-pad,-pad,s,s);
      const pose=puppyPose(motion,d,t);
      if(![pose.head,pose.chest,pose.rear,...pose.tail,...pose.legs.flatMap(l=>[l.start,l.knee,l.foot,l.toe])].every(xy=>xy.every(Number.isFinite)))throw Error('invalid joints '+motion);
      renderPuppy(ctx,motion,d,t,cream);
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
        if(data[((y+pad)*s+x+pad)*4+3]<128)throw Error('paw missed '+motion+' '+d);
        clicks++;
      }
      frames++;
    }
    margin=min(margin,minX,159-maxX,minY,159-maxY);
    if(ex.length)bounds[motion]={minX,maxX,minY,maxY,clipped:ex.length,examples:ex.slice(0,4)};
  }
  return {frames,clicks,margin,bounds};
});
console.log(JSON.stringify(summary));
assert.equal(summary.frames,9280);assert.equal(summary.clicks,48);assert.ok(summary.margin>0);
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
