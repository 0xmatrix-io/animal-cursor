const {chromium}=require('playwright-core'),fs=require('node:fs');
// Chromium encodes PNGs for speed. Repack only the compressed stream so
// the old updater can accept both new coats. No quantization or resampling.
const {crc32,deflateSync,inflateSync}=require('node:zlib');
function packSheet(png){
 const chunks=[],before=[png.subarray(0,8)],after=[];
 for(let i=8;i<png.length;){
   const len=png.readUInt32BE(i),end=i+len+12;
   if(png.toString('ascii',i+4,i+8)==='IDAT')chunks.push(png.subarray(i+8,end-4));
   else (chunks.length?after:before).push(png.subarray(i,end));
   i=end;
 }
 const scanlines=inflateSync(Buffer.concat(chunks));
 const packed=deflateSync(scanlines,{level:7});
 if(!inflateSync(packed).equals(scanlines))throw Error('PNG roundtrip mismatch');
 const block=Buffer.alloc(packed.length+12);
 block.writeUInt32BE(packed.length);block.write('IDAT',4);packed.copy(block,8);
 block.writeUInt32BE(crc32(block.subarray(4,-4)),block.length-4);
 return Buffer.concat([...before,block,...after]);
}
(async()=>{
const b=await chromium.launch({channel:'chrome'}),p=await b.newPage();
const fits=['round','slim','puppy','golden'];
const selected=fits.filter(fit=>process.argv.includes('--'+fit));
for (const fit of selected.length?selected:fits) {
const dog=fit==='puppy'||fit==='golden';
await p.goto('about:blank');
await p.addScriptTag({path:'web/gallop.js'});
await p.addScriptTag({path:'web/front.js'});
await p.addScriptTag({path:'web/idle.js'});
await p.addScriptTag({path:fit==='slim'?'web/slim.js':'web/cat.js'});
if(dog)await p.addScriptTag({path:'web/puppy-motion.js'});
if(dog)await p.addScriptTag({path:'web/puppy.js'});
const [acts,sweep]=await p.evaluate(()=>[Object.keys(motions),frontSweep.clips]);
for(const orange of [false,true])for(const action of acts){
 if(process.argv.includes('--idle')&&!['groom','scratch','watch','knead','yawn'].includes(action))continue;
 if(process.argv.includes('--drift')&&!['driftLeft','driftRight'].includes(action))continue;
 if(process.argv.includes('--brake')&&!['brake','brakeRight'].includes(action))continue;
 if(process.argv.includes('--run')&&action!=='run')continue;
 if(process.argv.includes('--dizzy')&&action!=='fall')continue;
 if(process.argv.includes('--wheel')&&!['scrollUp','scrollDown'].includes(action))continue;
 if(process.argv.includes('--clicks')&&!['left','right','both'].includes(action))continue;
 // A compact set of extra rows decouples the front tail from the gait
 // clock. Other directions and species still use the ordinary atlas.
 for(const extra of !dog&&sweep.includes(action)?[false,true]:[false]){
  const {url,cuts}=await p.evaluate(({orange,action,fit,extra})=>{
   const paint=fit==='golden'?renderGolden:fit==='puppy'?renderPuppy:renderCat;
   const total=extra&&action==='idle'?1:motions[action][1],s=160;
   const rows=extra?frontSweep.rows:8;
   const c=document.createElement('canvas'); c.width=total*s;c.height=rows*s;
   const ctx=c.getContext('2d',{willReadFrequently:true});
   const tile=document.createElement('canvas');tile.width=tile.height=s;const d=tile.getContext('2d',{willReadFrequently:true});
   const cuts=[];
   for(let dir=0;dir<rows;dir++)for(let i=0;i<total;i++){
     d.clearRect(0,0,s,s);
     if(extra){
       const tailPhase=dir/rows;
       paint(d,action,2,action==='idle'?tailPhase:i/total,orange,false,{tailPhase});
     }else paint(d,action,dir,i/total,orange);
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
  },{orange,action,fit,extra});
  console.log(fit,orange,action+(extra?'-front':''),cuts.length,cuts.slice(0,3));
  if(cuts.length)throw Error('Animation clipped: '+action);
  const png=Buffer.from(url,'base64');
  fs.writeFileSync('native-assets/'+(fit==='round'?'':fit+'-')+(orange?'orange':'black')+'-'+action+(extra?'-front':'')+'.png',packSheet(png));
 }
}
}
await b.close()})().catch(e=>{console.error(e);process.exit(1)})
