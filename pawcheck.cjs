// Check the source poses and the same 160 px frames used by export.cjs, without writing assets.
const {chromium}=require('playwright-core');
const path=require('node:path');

async function checkShape(page,shape){
  await page.goto('about:blank');
  for(const name of ['gallop','front','idle',shape]){
    await page.addScriptTag({path:path.join(__dirname,'web',name+'.js')});
  }
  return page.evaluate(shape=>{
    const size=160,pad=24,width=size+2*pad;
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=width;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.translate(pad,pad);
    const render=(m,d,t,orange)=>{
      ctx.clearRect(-pad,-pad,width,width);
      renderCat(ctx,m,d,t,orange);
      return ctx.getImageData(0,0,width,width).data;
    };
    let label;
    const check=(ok,why)=>{if(!ok)throw Error(shape+' '+label+' — '+why)};
    const legId=l=>(l.fore?'fore':'hind')+l.sign;
    function joints(p){
      check(p.legs.length===4&&new Set(p.legs.map(legId)).size===4,'incomplete skeleton');
      check(p.tail.length>=2&&[p.look,p.headTilt,p.zoom].every(Number.isFinite),'invalid pose');
      const points={head:p.head,chest:p.chest,rear:p.rear};
      p.tail.forEach((v,i)=>points['tail'+i]=v);
      for(const l of p.legs)for(const key of ['start','knee','foot','toe'])points[legId(l)+key]=l[key];
      for(const [name,xy] of Object.entries(points)){
        check(xy?.length===2&&xy.every(v=>Number.isFinite(v)&&v>=0&&v<size),'invalid '+name+' at '+xy);
      }
      return points;
    }
    let frames=0,contacts=0,minMargin=size,maxDrift=0,minOverlap=1;
    for(const orange of [false,true])for(let dir=0;dir<8;dir++){
      const prefix=(orange?'orange':'black')+' dir='+dir;
      label=prefix+' seated';
      const seat=joints(catPose('sit',dir,1)),reference=render('sit',dir,1,orange);
      for(const action of ['groom','scratch','watch','knead']){
        const count=motions[action][1],moved=new Set();
        check(Number.isInteger(count)&&count>1,'missing animation '+action);
        for(let i=0;i<count;i++){
          const t=i/count;
          label=prefix+' '+action+' frame='+(i+1)+'/'+count;
          const pose=catPose(action,dir,t),points=joints(pose);
          for(const l of pose.legs){
            if(l.fore===(action==='scratch'))continue;
            if(seat[legId(l)+'toe'][1]-l.toe[1]>(action==='knead'?1:8))moved.add(legId(l));
          }
          const data=render(action,dir,t,orange);
          const endpoint=i===0||i===count-1;
          let area=0,intersection=0,union=0,margin=size;
          // Draw beyond the tile so that even a detached toe or butterfly outside it is detected.
          for(let y=-pad,k=3;y<size+pad;y++)for(let x=-pad;x<size+pad;x++,k+=4){
            if(data[k]>1)margin=Math.min(margin,x,y,size-1-x,size-1-y);
            const filled=data[k]>=128;
            if(filled)area++;
            if(endpoint){
              const ref=reference[k]>=128;
              if(filled&&ref)intersection++;
              if(filled||ref)union++;
            }
          }
          check(area>1000,'empty or incomplete silhouette, area='+area);
          check(margin>=0,'tile clipped by '+(-margin)+' px');
          minMargin=Math.min(minMargin,margin);
          if(endpoint){
            // Compare the last *exported* pose, one sample before t=1, including breathing and tail motion.
            for(const [name,[x,y]] of Object.entries(seat)){
              const drift=Math.hypot(points[name][0]-x,points[name][1]-y);
              check(drift<=4,name+' differs from seated pose by '+drift.toFixed(2)+' px');
              maxDrift=Math.max(maxDrift,drift);
            }
            check(intersection/union>.90,'seated silhouette mismatch');
            minOverlap=Math.min(minOverlap,intersection/union);
          }
          frames++;
        }
        check(moved.size>=(action==='knead'?2:1),'expected paw lift missing');
      }
      // The idle limb changes must not shift any left, right or two-paw contact.
      for(const action of ['left','right','both']){
        label=prefix+' '+action+' contact';
        const both=action==='both',t=(both?6:5)/motions[action][1];
        const pose=catPose(action,dir,t),paws=pose.legs.filter(l=>l.raise>0);
        check(paws.length===(both?2:1),'missing contact paw');
        const [x,y]=pose.target;
        const center=i=>paws.reduce((sum,l)=>sum+l.toe[i],0)/paws.length;
        check(Math.hypot(x-center(0),y-center(1))<.02,'off target');
        check(render(action,dir,t,orange)[((y+pad)*width+x+pad)*4+3]>=128,'transparent contact');
        contacts++;
      }
    }
    return {shape,frames,contacts,minMargin,maxDrift:+maxDrift.toFixed(2),minOverlap:+minOverlap.toFixed(3)};
  },shape);
}

(async()=>{
  const browser=await chromium.launch({channel:'chrome'});
  try{
    const page=await browser.newPage();
    for(const shape of ['cat','slim'])console.log('PASS',await checkShape(page,shape));
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
