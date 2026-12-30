const {chromium}=require('playwright-core'),fs=require('node:fs');
(async()=>{
const b=await chromium.launch({channel:'chrome'}),p=await b.newPage();
for (const fit of (process.argv.includes('--slim') ? ['slim'] : process.argv.includes('--puppy') ? ['puppy'] : ['round','slim','puppy'])) {
await p.goto('about:blank');
await p.addScriptTag({path:'web/gallop.js'});
await p.addScriptTag({path:'web/idle.js'});
await p.addScriptTag({path:fit==='slim'?'web/slim.js':'web/cat.js'});
if(fit==='puppy')await p.addScriptTag({path:'web/puppy.js'});
const acts=await p.evaluate(()=>Object.keys(motions));
for(const orange of [false,true])for(const action of acts){
 if(process.argv.includes('--idle')&&!['groom','scratch','watch','knead','yawn'].includes(action))continue;
 if(process.argv.includes('--drift')&&!['driftLeft','driftRight'].includes(action))continue;
 if(process.argv.includes('--brake')&&!['brake','brakeRight'].includes(action))continue;
 if(process.argv.includes('--run')&&action!=='run')continue;
 if(process.argv.includes('--dizzy')&&action!=='fall')continue;
 if(process.argv.includes('--wheel')&&!['scrollUp','scrollDown'].includes(action))continue;
 if(process.argv.includes('--clicks')&&!['left','right','both'].includes(action))continue;
 const {url,cuts}=await p.evaluate(({orange,action,fit})=>{
  const paint=fit==='puppy'?renderPuppy:renderCat;
  const total=motions[action][1],s=160;
  const c=document.createElement('canvas'); c.width=total*s;c.height=8*s;
  const ctx=c.getContext('2d',{willReadFrequently:true});
  const tile=document.createElement('canvas');tile.width=tile.height=s;const d=tile.getContext('2d',{willReadFrequently:true});
  const cuts=[];
  for(let dir=0;dir<8;dir++)for(let i=0;i<total;i++){
    d.clearRect(0,0,s,s);paint(d,action,dir,i/total,orange);
    ctx.drawImage(tile,i*s,dir*s);
    const {data}=d.getImageData(0,0,s,s);
    let cut=['top','bottom','left','right'].filter((_,edge)=>{
      for(let n=0;n<s;n++){
        const idx=[n,s*(s-1)+n,n*s,n*s+s-1][edge]*4+3;
        if(data[idx]>100)return true;
      }
    });
    if(cut.length)cuts.push([dir,i,cut]);
  }
  return {url:c.toDataURL('image/png').split(',')[1],cuts};
 },{orange,action,fit});
 console.log(fit,orange,action,cuts.length,cuts.slice(0,3));
 if(cuts.length)throw Error('Animation clipped: '+action);
 fs.writeFileSync('native-assets/'+(fit==='round'?'':fit+'-')+(orange?'orange':'black')+'-'+action+'.png',Buffer.from(url,'base64'));
}
}
await b.close()})().catch(e=>{console.error(e);process.exit(1)})
