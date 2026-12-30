// node companioncheck.cjs [path/to/Playground.html]
const {chromium}=require('playwright-core'),{pathToFileURL}=require('node:url');
const fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({channel:'chrome',args:['--mute-audio']});
  try{
    const html=process.argv[2]||__dirname+'/Playground.html',url=pathToFileURL(html).href;
    const page=await browser.newPage({viewport:{width:1280,height:780},reducedMotion:'no-preference'});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{
      window.requestAnimationFrame=()=>0;
      window.clock=10;performance.now=()=>clock*1000;
    });
    await page.goto(url);
    const state=()=>page.evaluate(()=>{
      draw(clock+=.02);
      return [shape,prefs.coat,prefs.companionCat,$('#companions').hidden,
        $('#companions [aria-pressed=true]').dataset.companion,companion.style.visibility==='visible'];
    });
    const choose=(key,value)=>page.evaluate(([key,value])=>{
      $('#styleButton').click();$('[data-'+key+'="'+value+'"]').click();
    },[key,value]);
    assert.deepEqual(await state(),['round','black','off',false,'off',false]);
    await choose('companion','black');
    assert.deepEqual(await state(),['round','black','black',false,'black',true]);
    await page.reload();
    assert.deepEqual(await state(),['round','black','black',false,'black',true]);
    await page.evaluate(()=>demo('coat'));
    for(const fit of ['puppy','golden','slim']){
      await choose('fit',fit);
      assert.deepEqual(await state(),[fit,'orange','black',fit!=='slim','black',fit==='slim']);
    }
    await choose('companion','orange');
    assert.deepEqual(await state(),['slim','orange','orange',false,'orange',true]);
    await choose('companion','off');assert.equal((await state()).at(-1),false);
    await page.goto(url+'?companionCat=orange');
    assert.deepEqual(await state(),['round','black','orange',false,'orange',true]);
    await page.evaluate(()=>localStorage.setItem('companionCat','black'));
    await page.goto(url);assert.equal((await state())[2],'black');
    assert.equal(await page.evaluate(()=>{
      prefs.native='true';prefs.companionCat='off';return initialCompanion();
    }),'off');
    for(const coat of ['black','orange']){
      const embedded=await browser.newPage();
      await embedded.setContent(fs.readFileSync(html,'utf8').replace('data-companion-cat="off"','data-companion-cat="'+coat+'" data-native="true"'));
      assert.deepEqual(await embedded.evaluate(()=>{draw(now());return [companionCat,pair.key.split('|')[3]]}),[coat,String(coat==='orange')]);
      await embedded.close();
    }
    for(const [w,h] of [[320,568],[390,844],[768,1024],[1280,780]]){
      await page.setViewportSize({width:w,height:h});
      assert.ok(await page.evaluate(()=>{
        chooseShape(true);const menu=$('#shapeMenu').getBoundingClientRect();
        const ok=menu.left>=0&&menu.right<=innerWidth&&menu.bottom<=innerHeight&&
          $$('[data-companion],[data-space]').every(btn=>{
            const box=btn.getBoundingClientRect(),range=document.createRange();
            range.selectNodeContents(btn);const text=range.getBoundingClientRect();
            return box.bottom<=menu.bottom&&btn.scrollWidth<=btn.clientWidth+1&&
              (!btn.hasAttribute('data-space')||Math.abs(box.left+box.right-text.left-text.right)<2);
          });
        chooseShape(false);return ok;
      }),'menu at '+w);
    }
    for(const fit of ['round','slim']){
      await page.goto(url+'?companionCat='+(fit==='round'?'black':'orange'));
      await choose('fit',fit);
      await page.evaluate(()=>{
        const check=(ok,why)=>{if(!ok)throw Error(shape+' '+why)};
        const at=t=>draw(clock=t);
        const distanceBetween=()=>hypot(catPosition.x-pair.pos.x,catPosition.y-pair.pos.y)/catPosition.size;
        const move=(x,y)=>arena.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,isPrimary:true,pointerType:'mouse',clientX:x,clientY:y}));
        Math.random=()=>.8;
        at(10.01);check(lastKey!==pair.key&&distanceBetween()>.9,'staggered starting pose');
        at(11.95);check(!pair.meeting,'early greeting');
        at(12.05);check(pair.meeting?.kind==='nose','first greeting');
        at(13.14);
        check(lastKey.startsWith('idle|')&&pair.key.startsWith('idle|')&&lastKey.split('|')[2]==='0'&&pair.key.split('|')[2]==='4','nose directions');
        check(abs(distanceBetween()-(shape==='slim'?.63:.68))<.012,'nose distance');
        at(14.25);check(!pair.meeting&&abs(distanceBetween()-.92)<.001,'step back');
        at(15.30);check(lastKey.startsWith('sit|')&&pair.key.startsWith('idle|'),'paused, staggered rests');
        const played=['nose'];
        for(let i=0;i<4;i++){
          const next=pair.next;
          check(next-pair.settled>=4&&next-pair.settled<=7,'greeting interval');
          at(next-.02);const remaining=resting.until-next;
          at(next);check(pair.meeting,'no activity while seated');
          const {kind,firstLeft,hold}=pair.meeting;
          check(!played.includes(kind),'repeated greeting');played.push(kind);
          const keys=()=>firstLeft?[lastKey,pair.key]:[pair.key,lastKey];
          const contact=next+.7;
          if(kind==='tap'){
            for(const t of [.24,.27]){
              at(contact+t);
              check(keys()[0].startsWith('left|')&&keys()[1].startsWith('right|')&&abs(distanceBetween()-.79)<.001,'high five');
              for(const key of keys())check([4,5].includes(+key.split('|')[1]*12),'simultaneous contact');
            }
          }else if(kind==='swap'){
            for(let j=0;j<=48;j++){
              at(contact+j*.02);
              check(distanceBetween()>.84,'colliding on swap');
              if(j===24)check(keys()[0].startsWith('run|')&&keys()[1].startsWith('run|')&&
                keys()[0].split('|')[2]==='0'&&keys()[1].split('|')[2]==='4','wrong crossing direction');
            }
            at(contact+1.12);
            check(keys()[0].split('|')[2]==='4'&&keys()[1].split('|')[2]==='0','missing glance back');
          }else{
            const action=kind==='roll'?'roll':'meow',delay=kind==='roll'?.30:.95;
            at(contact+delay-.04);check(keys()[0].startsWith(action+'|')&&keys()[1].startsWith('idle|'),'first turn');
            at(contact+delay+.02);check(keys().every(key=>key.startsWith(action+'|')),'delayed reply');
            check(abs(distanceBetween()-(kind==='roll'?.91:1))<.001,'wrong gesture spacing');
            at(contact+hold-.08);check(keys()[0].startsWith('idle|')&&keys()[1].startsWith(action+'|'),'last turn');
          }
          check(!anim&&!activeSound&&!dot.classList.contains('hit'),'no synthetic input or sound');
          Math.random=()=>.4;at(contact+hold+.50);
          check(!pair.meeting&&abs(resting.until-clock-remaining)<.001,'idle clock restarted');
          at(clock+.04);
          check((catPosition.x<pair.pos.x)===(kind==='swap'?!firstLeft:firstLeft),'incorrect final order');
          check(pair.key.split('|')[3]===String(shape==='slim')&&lastKey.split('|')[3]==='false','swapped coats');
        }
        check(new Set(played).size===5&&pair.bag.length===0,'missing interaction');
        pair.rest.begin('sleep',clock,20);at(pair.next+.01);
        check(pair.rest.asleep&&!pair.meeting,'sleep interrupted');
        move(1150,320);let running=false;
        for(let i=0;i<110;i++){
          at(clock+1/60);
          if(i>10)check(distanceBetween()>.72,'overlap while tracking');
          running||=lastKey.startsWith('run|')&&pair.key.startsWith('run|')&&pair.key.split('|')[1]!==lastKey.split('|')[1];
        }
        check(running,'independent running');
        at(lastAction+2.05);at(clock+1);check(pair.meeting,'no greeting after chasing');
        let previous=pair.meeting.kind;check(previous!==played.at(-1),'repeat at bag boundary');
        const prior=pair.pos;move(380,270);at(clock+1/60);
        check(!pair.meeting&&hypot(pair.pos.x-prior.x,pair.pos.y-prior.y)<21,'stuck or snapped on movement');
        for(const type of ['keydown','wheel','pointerdown']){
          for(let i=0;i<172;i++)at(clock+1/60);
          check(pair.meeting,'missing before '+type);
          check(pair.meeting.kind!==previous,'repeated after interrupt');previous=pair.meeting.kind;
          const opts={bubbles:true,isPrimary:true,pointerType:'mouse',clientX:380,clientY:270};
          arena.dispatchEvent(type==='keydown'?new KeyboardEvent(type,{key:'a',...opts}):type==='wheel'?new WheelEvent(type,{deltaY:40,...opts}):new PointerEvent(type,opts));
          at(clock+1/60);check(!pair.meeting,'did not interrupt on '+type);
        }
        at(anim.start+anim.approach+anim.hold/2);
        const [cx,cy]=contactPixels[anim.d];
        check(hypot(catPosition.x+(cx-80)*anim.size/160-380,catPosition.y+(cy-80)*anim.size/160-270)<.01,'main paw missed click');
        check(!['both','left','right'].includes(pair.key.split('|')[0]),'duplicate click');
        release();
        for(const [x,y] of [[2,2],[1278,2],[1278,778],[2,778]]){
          move(x,y);
          for(let i=0;i<110;i++)at(clock+1/60);
          const firstLeft=catPosition.x<pair.pos.x;
          at(lastAction+2.05);at(clock+.95);
          check(pair.meeting&&firstLeft===(catPosition.x<pair.pos.x),'swapped cats');
          for(const pos of [catPosition,pair.pos]){
            check(insideScreen(pos.x,pos.y,pos.size*.44),'offscreen greeting');
            check(hypot(pos.x-x,pos.y-y)>pos.size*.55,'covered cursor');
          }
        }
        // One of the cats needs to cross from above the pointer to below it, or vice versa.
        for(const [x,y,ax,ay,bx,by] of [[440,343,475,390,497,294],[69,154,90,206,115,94]]){
          move(x,y);catPosition={x:ax,y:ay,size:109};pair.pos={x:bx,y:by,size:109};
          at(lastAction+2.05);
          for(let i=0;i<44;i++){
            at(clock+1/60);
            check(pair.meeting&&catPosition.x<pair.pos.x,'wrong approach order');
            for(const pos of [catPosition,pair.pos])check(hypot(pos.x-x,pos.y-y)>.46*pos.size,'walked over cursor');
          }
        }
      });
    }
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.reload();
    assert.ok(await page.evaluate(()=>{draw(10);draw(13);draw(19);return paired()&&!pair.meeting&&lastKey.startsWith('sit|')&&pair.key.startsWith('sit|')}));
    assert.deepEqual(errors,[]);
    console.log('PASS · dual-cat settings, native preferences, mobile menu, following, greetings, interruptions, edge positions and click accuracy');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
