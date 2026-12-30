const {chromium}=require('playwright-core'),assert=require('node:assert/strict');
(async()=>{
let b=await chromium.launch({channel:'chrome'});
for(const skin of ['cat','slim']){
const p=await b.newPage({viewport:{width:1280,height:960}});
await p.addScriptTag({path:'web/gallop.js'});
await p.addScriptTag({path:'web/front.js'});
await p.addScriptTag({path:'web/'+skin+'.js'});
await p.evaluate(()=>{
 const c=document.createElement('canvas');document.body.style='margin:0;background:#ededec';document.body.append(c);
 c.width=1280;c.height=960;const ctx=c.getContext('2d');
 for(let y=0;y<6;y++)for(let x=0;x<8;x++){
  const action=['left','right','both'][y%3],dir=x,at=y<3?(action==='both'?6:5):2,t=at/motions[action][1];
  ctx.save();ctx.translate(x*160,y*160);
  renderCat(ctx,action,dir,t,y%3===1);
  const pose=catPose(action,dir,t),[tx,ty]=pose.target;
  if(y<3){
    const paws=pose.legs.filter(l=>l.raise>0),n=paws.length;
    if(n!==(action==='both'?2:1))throw Error('missing paw');
    const err=hypot(...[tx,ty].map((a,i)=>a-paws.reduce((v,l)=>v+l.toe[i],0)/n));
    if(err>.02)throw Error('off target '+err);
    if(ctx.getImageData(x*160+tx,y*160+ty,1,1).data[3]<128)throw Error('no contact '+x+' '+y);
  }
  ctx.strokeStyle='#e54246';ctx.lineWidth=1;ctx.beginPath();ctx.arc(tx,ty,5,0,TAU);ctx.stroke();
  ctx.restore();
 }
});await p.screenshot({path:skin+'-hit.png'});
}
await b.close();console.log('PASS · all 48 contact points')})().catch(e=>{console.error(e);process.exit(1)})
