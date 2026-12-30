const {chromium}=require('playwright-core'),{pathToFileURL}=require('node:url'),assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({channel:'chrome',args:['--mute-audio']});
  const page=await browser.newPage({viewport:{width:2048,height:900},reducedMotion:'no-preference'});
  await page.goto(pathToFileURL(process.cwd()+'/Playground.html').href);
  const stats=await page.evaluate(()=>{
    const check=(test,why)=>{if(!test)throw Error(why)};
    const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
    const braking=p=>p.m==='brake'||p.m==='brakeRight';
    let approaches=0,contacts=0,angleSet=new Set(),sprints=0,longRuns=0;
    for(const fps of [30,60,120])for(const gap of [7,22,40])for(const size of [58,82,114]){
      const p=new KittenChase(),dt=1/fps,goal={x:1090,y:250},r=standOff(size,gap);
      let c={x:120,y:250},ran=false,brakes=0;
      for(let i=1;i<=2*fps;i++){
        const next=p.chase(c,goal,size,gap,dt,i*dt,false);
        check(dist(next,c)<=1150*dt+.001,'unbounded step');
        check(dist(next,goal)>=r-.001&&dist(next,goal)<=dist(c,goal)+.001,'overshoot');
        if(i===1)check(next.x<127,'instant attachment');
        if(i===fps/2&&Number.isInteger(i))check(next.x>320&&next.x<850&&next.d===0,'chase after mouse stopped');
        if(braking(next)&&!braking(c)){check(c.m==='run','brake must follow run');brakes++}
        check(next.m!=='walk','lost sprint on approach');
        ran=ran||next.m==='run';c=next;
      }
      check(!p.pursuing&&!c.m&&ran&&brakes===1&&Math.abs(dist(c,goal)-r)<.001,'incomplete chase');
      let near=p.chase(c,{x:c.x-10,y:c.y+3},size,gap,dt,2+dt,false);
      check(dist(near,c)<.001,'cat retreats when mouse moves closer');
      let reversed=p.chase(near,{x:120,y:250},size,gap,dt,2+dt*2,false);
      check(reversed.x<c.x&&reversed.d===4,'failed reversal');
      for(let i=0;i<2*fps;i++)reversed=p.chase(reversed,{x:0,y:0},size,gap,dt,3+i*dt,false);
      check(!p.pursuing&&reversed.x>=size*.34&&reversed.y>=size*.34,'screen edge');
      approaches++;
      const slow=new KittenChase();
      let walking={x:140,y:210},walkFrames=0;
      for(let i=1;i<=fps;i++){
        walking=slow.chase(walking,{x:140+r+90*i*dt,y:210},size,gap,dt,i*dt,false);
        check(!walking.m||walking.m==='walk','slow tracking broke into a sprint or brake');
        if(walking.m==='walk')walkFrames++;
      }
      check(walkFrames>fps*.8,'slow walk missing');
      for(let i=1;i<=fps;i++){
        walking=slow.chase(walking,{x:140+r+90,y:210},size,gap,dt,1+i*dt,false);
        check(!walking.m||walking.m==='walk','braked on a slow approach');
      }
      for(const flick of [120,160,200,400,800,1200,1600]){
        const motor=new KittenChase(),dest={x:140+r+flick,y:210};
        const long=flick>=400;
        let current={x:140,y:210},duration=0,cycles=0,slide=0,prevStep=0,span=0,entry=0,peak=0,peakTime=0;
        for(let i=1;i<=fps*3;i++){
          const phase=motor.phase,step=motor.chase(current,dest,size,gap,dt,i*dt,false);
          const travel=step.x-current.x,left=dest.x-step.x-r;
          check(left>=-.001&&travel>=-.001&&dist(current,step)<=dt*1150+.001,'overshot or jumped');
          check(dist(step,dest)<=dist(current,dest)+.001,'swing moved away from the target');
          if(i===1)check(step.m==='run','distant start missing');
          if(step.m==='run'){
            check(!slide&&travel>0,'ran in place or restarted');
            duration+=dt;cycles+=(step.t-phase+1)%1;
          }else if(braking(step)){
            if(!slide){
              span=left+travel;entry=prevStep/dt;
              check(current.m==='run'&&span>=(long?49.99:10)&&span<=60.01,'wrong slide distance: '+span);
              check(abs(motor.brake.speed-entry)<.001,'slide started at the wrong speed');
            }else check(current.m===step.m&&step.t>current.t,'braked twice');
            slide+=dt;
            const swing=(step.y-dest.y)*(step.m==='brake'?-1:1);
            check(swing>=-.001,'swing is opposite the pose');
            if(swing>peak){peak=swing;peakTime=slide}
            if(slide>=.55)check(swing<.001,'did not return to original axis');
            check(step.d===current.d&&travel<=prevStep+.001,'turned or accelerated during brake');
            if(slide>=.15&&slide<.18)check(travel/dt<entry*.65,'initial paw plant did not slow the cat');
            if(slide>=.23&&slide<.27)check(left>span*.18&&left<span*.6,'no visible glide');
            if(slide<=.46)check(travel>.001,'stopped before the paws caught');
            if(slide>=.48)check(left<.001,'moved during recovery');
          }else{
            check(!step.m&&slide>=.72-dt-.001,'walk or pause between run and brake');
          }
          prevStep=travel;
          current=step;
        }
        check(!current.m&&duration>=.259&&cycles>=.999,'sprint lost a full stride');
        check(slide>=.72-dt-.001&&slide<=.721,'incomplete slide or recovery');
        check(abs(peakTime-.29)<dt&&abs(peak-size*.18)<.3,'wrong swing amplitude or timing');
        if(long)longRuns++;else sprints++;
      }
      slow.stroll={x:walking.x,y:210,ex:walking.x+100,ey:210,began:1,duration:.28};
      for(let i=1;i<=fps*.28;i++){
        walking=slow.chase(walking,{x:walking.x+30,y:210},size,gap,dt,1+i*dt,true);
        check(!walking.m||walking.m==='walk','wander must stay at walk pace');
      }
    }
    // Force both choices. Near the top or bottom edge only the inward side is safe.
    const random=Math.random;
    for(const side of [-1,1])for(const y of [50,450,850]){
      Math.random=()=>side<0?.1:.9;
      const motor=new KittenChase(),goal={x:1300,y};
      let c={x:160,y},selected;
      for(let i=1;i<=240;i++){
        c=motor.chase(c,goal,126,22,1/120,i/120,false);
        check(insideScreen(c.x,c.y,126*.39-.001),'stop left the screen');
        if(braking(c))selected=c.m;
      }
      check(selected===((y===450?side<0:y===850)?'brake':'brakeRight'),'random or edge side selection');
    }
    Math.random=random;
    let turns=0;
    for(const fps of [30,60,120])for(const sign of [-1,1]){
      const dt=1/fps,size=82,gap=22,r=standOff(size,gap);
      const expected=sign>0?'driftRight':'driftLeft';
      for(const path of ['corner','arc','moving','edge','L','reverse','near','slow','reduce']){
        const motor=new KittenChase();
        let c={x:140,y:450},time=0;
        const step=goal=>{
          const next=motor.chase(c,goal,size,gap,dt,time+=dt,false,3,true,path!=='reduce');
          check(dist(next,c)<=1150*dt+.001&&insideScreen(next.x,next.y,size*.39-.001),'turn speed or bounds: '+path);
          check(dist(next,goal)>=r-.001&&dist(next,goal)<=dist(c,goal)+.001,'turn overshoot: '+path);
          return next;
        };
        for(let i=1;i<=fps*(path==='L'?.4:.3);i++){
          const x=path==='slow'?140+r+90*i*dt:path==='L'?140+r+2000*i*dt:1800;
          c=step({x,y:450});
        }
        if(path==='edge')c.x=innerWidth-size*.39-5;
        const start=c;
        let peak=0,drifts=0,brakes=0;
        for(let i=1;i<=fps*2;i++){
          const a=sign*PI/2*(path==='arc'?min(1,i*dt/.21):1);
          const radius=path==='near'?r+50:390;
          const goal={x:start.x+radius*cos(a),y:start.y+radius*sin(a)};
          if(path==='L'){goal.x=140+r+800;goal.y=450+sign*min(390,2000*i*dt)}
          if(path==='moving'&&i*dt>.09)goal.x-=235;
          if(path==='reverse'){goal.x=start.x-270;goal.y=start.y}
          const next=step(goal);
          if(next.m?.startsWith('drift')){
            if(next.m!==c.m)drifts++;
            check(next.m===expected&&next.d===directionOf(goal.x-c.x,goal.y-c.y),'wrong drift or stale heading: '+path);
          }
          if(braking(next)&&!braking(c)){
            brakes++;
            if(drifts&&path!=='edge')check(next.m===(sign>0?'brake':'brakeRight'),'did not swing outside the turn: '+path);
          }
          if(i===1&&path==='corner')check(next.m===expected&&next.x>c.x&&sign*(next.y-c.y)>0,'no initial lateral momentum');
          if(path==='corner'&&i===Math.round(.08*fps))check(next.x-start.x>2.8*abs(next.y-start.y),'turned too quickly');
          if(i===1&&path==='reverse')check(next.x<c.x&&next.d===4,'reversal not immediate');
          peak=max(peak,next.x-start.x);
          c=next;
          if(!c.m)break;
        }
        if(['corner','arc','moving','edge','L'].includes(path)){
          check(drifts===1&&brakes===1&&!c.m,'turn did not lead into a single stop: '+path);
          if(path==='corner')check(peak>=110&&peak<=140,'wrong lateral distance: '+peak);
          turns++;
        }else check(!drifts,'unexpected drift: '+path);
      }
    }
    let clock=3;
    performance.now=()=>clock*1000;
    demo('move');
    let previewRunning=0;
    for(let i=0;i<160;i++){
      clock+=1/60;draw(clock);
      check(highlight==='move','lost highlighted preview');
      if(lastKey.startsWith('run|'))previewRunning++;
    }
    check(previewRunning>20,'chase demo missing gallop');
    preview=null;
    const pointer=(type,x,y=300)=>arena.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerType:'mouse',isPrimary:true,clientX:x,clientY:y}));
    for(const interruption of ['none','move','click','wheel','reduce']){
      clock+=2;lastTime=clock;distance=22;anim=null;pursuit.stop();noMotion=interruption==='reduce';
      catPosition={x:300,y:300,size:126};point={x:300+standOff(126,distance),y:300};
      pointer('pointermove',point.x+160);
      const frames=new Set();
      const interruptAt={move:1,click:11,wheel:26,reduce:1}[interruption];
      for(let i=0;i<120;i++){
        draw(clock+=1/120);
        if(lastKey.startsWith('brake')){
          frames.add(lastKey.split('|')[1]);
          if(frames.size===interruptAt)break;
        }
      }
      if(interruption==='none'){check(frames.size===32,'slide frames missing at 120 Hz');continue}
      if(noMotion){check(!frames.size,'reduced motion played brake');noMotion=false;continue}
      check(pursuit.brake&&frames.size===interruptAt,'missing slide phase to interrupt');
      if(interruption==='move')pointer('pointermove',120);
      if(interruption==='click')pointer('pointerdown',point.x);
      if(interruption==='wheel')arena.dispatchEvent(new WheelEvent('wheel',{bubbles:true,deltaY:-50}));
      draw(clock+=1/120);
      const expected={move:'run',click:'left',wheel:'scrollUp'}[interruption];
      check(!pursuit.brake&&lastKey.startsWith(expected+'|'),'failed brake interruption by '+interruption);
      release();
    }
    for(const interruption of ['reverse','click','wheel','reduce']){
      clock+=2;lastTime=clock;anim=null;pursuit.stop();noMotion=interruption==='reduce';
      catPosition={x:260,y:410,size:126};point={x:260,y:410};
      pointer('pointermove',1600,410);
      for(let i=0;i<36;i++)draw(clock+=1/120);
      const origin={...catPosition};
      for(let i=0;i<10;i++){
        pointer('pointermove',origin.x-i,70);
        draw(clock+=1/120);
        if(noMotion)check(!pursuit.drift&&catPosition.x<=origin.x,'reduced motion drifted');
        else check(lastKey.startsWith('driftLeft|')&&catPosition.x>origin.x,'pointer movement cancelled the slide');
      }
      if(noMotion){noMotion=false;continue}
      if(interruption==='reverse')pointer('pointermove',catPosition.x,750);
      if(interruption==='click')pointer('pointerdown',catPosition.x+60,catPosition.y);
      if(interruption==='wheel')arena.dispatchEvent(new WheelEvent('wheel',{bubbles:true,deltaY:50}));
      const y=catPosition.y;
      draw(clock+=1/120);
      const expected={reverse:'run',click:'left',wheel:'scrollDown'}[interruption];
      check(!pursuit.drift&&lastKey.startsWith(expected+'|'),'failed drift interruption by '+interruption);
      if(interruption==='reverse')check(catPosition.y>y,'drift delayed reversal');
      release();
    }
    for(const gap of [7,22,40])for(const button of [0,1,2])for(let n=0;n<8;n++){
      clock+=2;distance=gap;focusMode=false;tracking=true;
      const target={x:640,y:360};
      catPosition={x:target.x-290*cos(n*PI/4),y:target.y-290*sin(n*PI/4),size:126};
      let prev={...catPosition};
      arena.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button,pointerType:'mouse',isPrimary:true,clientX:target.x,clientY:target.y}));
      check(anim.d===n,'misdirected leap');angleSet.add(anim.d);
      const [cx,cy]=contactPixels[n],start=clock;
      const contact=anim.approach+anim.hold*.5;
      let runningFrames=0;
      for(let i=0;i<Math.ceil(contact*60);i++){
        clock=start+i/60;draw(clock);
        check(!lastKey.startsWith('brake'),'brake during pounce');
        if(lastKey.startsWith('run|'))runningFrames++;
        check(dist(prev,catPosition)<=1150/60+.01,'teleported to click');
        prev={...catPosition};
      }
      clock=start+contact;draw(clock);
      check(runningFrames>=14&&lastKey.startsWith(anim.m+'|'),'missing run-up or paw strike');
      check(hypot(catPosition.x+(cx-80)*126/160-640,catPosition.y+(cy-80)*126/160-360)<.01,'missed contact');
      clock=start+anim.duration+.01;draw(clock);
      check(abs(dist(catPosition,target)-standOff(126,gap))<.01,'returned to old spot');
      release();contacts++;
    }
    return {approaches,sprints,longRuns,turns,contacts,headings:angleSet.size};
  });
  await browser.close();
  assert.deepEqual(stats,{approaches:27,sprints:81,longRuns:108,turns:30,contacts:72,headings:8});
  console.log('PASS',stats);
})().catch(e=>{console.error(e);process.exit(1)})
