// Run node build.cjs first. Advance the actual playground clock without waiting for a full nap.
const {chromium}=require('playwright-core'),{pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({channel:'chrome',args:['--mute-audio']});
  const page=await browser.newPage({viewport:{width:1280,height:900},reducedMotion:'no-preference'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(__dirname+'/Playground.html').href);
  const result=await page.evaluate(()=>{
    const check=(ok,reason)=>{if(!ok)throw Error(reason)};
    const random=Math.random;
    Math.random=()=>.18;
    const motor=new KittenChase();
    let cat={x:550,y:300},walked=0;
    for(let i=1;i<=210;i++){
      const t=i/60;
      cat=motor.chase(cat,{x:620,y:300},126,22,1/60,t,t<3,3-t);
      if(cat.m){check(t<3&&cat.m==='walk','wander interrupted rest');walked++}
    }
    check(walked>20&&!motor.stroll,'missing or unfinished short walk');
    const routine=new IdleRoutine(),rounds=[];
    let base=0,previous;
    for(let count=1;count<=5;count++){
      const side=count%2?1:3;
      Math.random=()=>(count-.5)/5;
      const next=()=>routine.sample(routine.until,0,4-side);
      check(!routine.sample(base+2.99,0,side),'sat too early');
      check(routine.sample(base+3,0,side)?.m==='sit','did not sit at three seconds');
      check(abs(routine.until-base-4.8)<1e-6,'first activity delay');
      const round=[];
      for(let i=0;i<count;i++){
        const {m,d}=next();
        check(restClips.includes(m)&&previous!==m&&!round.includes(m)&&d===side,'repeat or wrong direction');
        previous=m;round.push(m);
        check(abs(routine.until-routine.start-motions[m][2])<1e-6,'activity length');
        check(next().m==='sit','stood between activities');
        const pause=routine.until-routine.start;
        check(i===count-1?abs(pause-1.2)<1e-6:pause>=1.8&&pause<=3.6,'wrong pause');
        const half=routine.sample(routine.start+pause*.5,0,4-side);
        check(half.m==='sit'&&half.t>.5&&half.d===side,'lost seated pose');
      }
      rounds.push(round);
      check(next().m==='lie'&&next().m==='sleep','missing nap');
      check(routine.until-routine.start>=12&&routine.until-routine.start<=20,'nap length');
      check(next().m==='wake','failed to wake up');
      base=routine.until;
      check(!next(),'did not return to idle');
    }
    const sequence=rounds.flat();
    for(let i=0;i<sequence.length;i+=5){
      check(new Set(sequence.slice(i,i+5)).size===5,'discarded the partially used bag across a nap');
    }
    let time=10;
    performance.now=()=>time*1000;
    Math.random=()=>.1;
    lastAction=time;tracking=true;focusMode=false;point={x:650,y:300};catPosition={x:600,y:300,size:126};
    draw(time=13);check(lastKey.startsWith('sit|0|1|'),'seated direction');
    draw(time=14.81);
    const first=resting.phase;
    check(resting.roundLength===1&&restClips.includes(first)&&lastKey.startsWith(first+'|0|1|'),'first activity not rendered');
    const move=x=>arena.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,isPrimary:true,pointerType:'mouse',clientX:x,clientY:300}));
    move(550);draw(time+=.01);
    check(lastKey.startsWith('idle|')&&resting.bag.length===4,'movement did not interrupt or lost progress');
    Math.random=()=>.9;
    draw(time+=4.8);check(restClips.includes(resting.phase)&&resting.phase!==first&&lastKey.split('|')[2]==='3','resume or left direction');
    check(resting.roundLength===5&&resting.bag.length===3,'interruption should reroll length and retain bag');
    for(let i=0;i<12&&!resting.asleep;i++)draw(time=resting.until);
    draw(time=resting.until+.1);check(lastKey.startsWith('sleep|'),'sleep not rendered');
    move(1000);draw(time+=.03);check(lastKey.startsWith('run|'),'input during nap delayed chase');
    demo('sleep');draw(time+=1.6);check(lastKey.startsWith('sleep|'),'explicit sleep demo');
    Math.random=random;
    showPage('sheet');
    check($$('#all button').length===27&&$$('#clips button').length===27,'missing actions');
    for(const m of [...restClips,'brake','brakeRight','driftLeft','driftRight']){
      showPage('sheet');$('#all [data-m="'+m+'"]').click();
      const cells=$$('#poses button'),n=motions[m][1];
      check(cells.length===n,'incomplete sheet');
      cells[n-1].click();
      check(page==='studio'&&clip===m&&tick===n-1&&!playing,'frame selection');
      $('#clips [data-m="'+m+'"]').click();
      check(clip===m&&playing&&+$('#timeline').max===n-1,'studio playback');
    }
    return {rounds,walked,actions:keys.length};
  });
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForFunction(()=>noMotion);
  const reduced=await page.evaluate(()=>{
    tracking=false;showPage('play');
    return [0,4.9,12,30,70].map(t=>{draw(lastAction+t);return lastKey});
  });
  assert.ok(reduced[0].startsWith('idle|0|')&&reduced[1].startsWith('sit|')&&new Set(reduced.slice(1)).size===1);
  for(const [width,height] of [[320,568],[390,844],[768,1024],[1366,834]]){
    await page.setViewportSize({width,height});
    assert.equal(await page.evaluate(()=>{
      for(const [panel,selector] of [['sheet','#all'],['studio','#clips']]){
        showPage(panel);
        const area=$('#'+panel);
        if(area.scrollWidth>area.clientWidth+1)return panel;
        for(const b of $$(selector+' button'))if(b.scrollWidth>b.clientWidth+3||b.scrollHeight>b.clientHeight+3)return b.dataset.m;
      }
      return null;
    }),null,'overflow at '+width);
  }
  assert.deepEqual(errors,[]);
  await browser.close();
  console.log('PASS',result);
})().catch(e=>{console.error(e);process.exit(1)});
