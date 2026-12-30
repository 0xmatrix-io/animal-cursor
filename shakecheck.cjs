const {chromium}=require('playwright-core'),{pathToFileURL}=require('node:url'),assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({channel:'chrome',args:['--mute-audio']});
 const p=await b.newPage({viewport:{width:1280,height:900}});
 await p.goto(pathToFileURL(process.cwd()+'/Playground.html').href);
 const result=await p.evaluate(()=>{
    let time=now()+2;
    performance.now=()=>time*1000;
    let gestures=0;
    for(const rate of [30,60,120])for(const axis of [0,PI/4,PI/2,PI*5/6])for(const amplitude of [3,16,83]){
       anim=preview=null;time+=3;
       point={x:640,y:360};focusMode=false;tracking=true;lastAction=time;
       const seen=new Set();
       for(let i=1;i<=.70*rate;i++){
         time+=1/rate;
         const u=TAU*i*3.5/rate;
         const dx=amplitude*sin(u),dy=2.6*sin(u*2+.2);
         measure({clientX:640+dx*cos(axis)-dy*sin(axis),clientY:360+dy*cos(axis)+dx*sin(axis),target:arena,isPrimary:true,pointerType:'mouse',buttons:0});
         draw(time);
         if(anim)seen.add(anim.m);
       }
       if(seen.has('fall')!==(amplitude===83)||seen.has('purr')!==(amplitude>3))throw Error([rate,axis,amplitude,...seen].join(' '));
       gestures++;
    }
    return gestures;
 });
 assert.equal(result,36);
 console.log('PASS',result,'natural shake traces');
 await b.close()
})().catch(e=>{console.error(e);process.exit(1)});
