// Check each gait column against every tail row, including the loop seam.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
for(const name of ['cat','slim']){
  const scope=vm.createContext({});
  for(const file of ['gallop','front','idle',name]){
    vm.runInContext(fs.readFileSync(__dirname+'/web/'+file+'.js','utf8'),scope);
  }
  const {catPose,motions,frontSweep}=vm.runInContext('({catPose,motions,frontSweep})',scope);
  const slim=name==='slim';
  assert.equal(frontSweep.rows,32);
  assert.equal(frontSweep.seconds,2.6);
  let checked=0;
  for(const action of frontSweep.clips){
    const columns=action==='idle'?1:motions[action][1];
    for(let i=0;i<columns;i++){
      const offsets=[],heights=[],skeletons=new Set();
      let raisedFrames=0;
      for(let row=0;row<=frontSweep.rows;row++){
        const phase=row/frontSweep.rows;
        const p=catPose(action,2,columns===1?phase:i/columns,phase);
        const [hx,hy]=p.head,[rx,ry]=p.rear;
        const label=name+' '+action+' '+i+'@'+row;
        assert(p.frontal&&p.raisedTail,'expected upright front tail '+label);
        assert(Math.hypot(p.tail[0][0]-rx,p.tail[0][1]-ry)<.01,'root moved '+label);
        const sidePose=row%(frontSweep.rows/2)===0;
        for(const [index,[x,y]] of p.tail.entries()){
          assert(Number.isFinite(x+y)&&x>8&&x<152&&y>8&&y<152,'outside tile '+label);
          const distance=Math.abs(x-hx);
          // The base always clears the jaw. Only the upper section passes
          // behind the head, staying below the crown during the crossing.
          if(index<=11&&distance>(slim?16:19)&&distance<(slim?27:32)){
            assert(y-hy>(slim?18:22),'base meets cheek '+label);
          }
          if(distance<16)assert(y>hy-13,'tail protrudes above crown '+label);
          if(sidePose&&index>11&&y-hy<=(slim?18:22))assert(distance>(slim?34:39),'tail touches face '+label);
        }
        skeletons.add(JSON.stringify([p.head,p.legs]));
        const [tx,ty]=p.tail.at(-1);
        offsets.push(tx-rx);heights.push(hy-ty);
        const browHeight=slim?17:21;
        const crest=hy-Math.min(...p.tail.map(([,y])=>y));
        const target=browHeight-(action==='run'?5:0);
        assert(crest<=target+3,'tail too long for head '+label);
        if(sidePose){
          const sign=row===frontSweep.rows/2?-1:1;
          assert(sign*(tx-hx)>45&&crest>=target-2,'tail must rise on both sides '+label);
        }
        if(row<frontSweep.rows&&crest>=browHeight-4)raisedFrames++;
        if(row<frontSweep.rows)checked++;
      }
      if(action!=='run')assert(raisedFrames>=frontSweep.rows/2,'tail spends too long down');
      const range=action==='run'?30:43;
      assert(Math.min(...offsets)<-range&&Math.max(...offsets)>range,'must clear both hips');
      assert(Math.abs(offsets[0]-offsets.at(-1))<.01,'loop seam');
      assert(Math.abs(heights[0]-heights.at(-1))<.01,'vertical loop seam');
      let crossings=0;
      for(let j=1;j<offsets.length;j++){
        assert(Math.abs(offsets[j]-offsets[j-1])<14,'tail jumps between sides');
        assert(Math.abs(heights[j]-heights[j-1])<18,'tail jumps up or down');
        if((offsets[j]<0)!==(offsets[j-1]<0))crossings++;
      }
      assert.equal(crossings,2,'one full sweep per cycle');
      if(columns>1)assert.equal(skeletons.size,1,'tail clock must not advance gait');
    }
  }
  for(const action of ['left','right','both','meow','stretch','scrollDown','scrollUp']){
    for(let i=0;i<64;i++){
      const p=catPose(action,2,i/64),[hx,hy]=p.head;
      for(const [x,y] of p.tail){
        if(Math.abs(x-hx)>(slim?16:19))assert(y>hy+10,'tail emerges at eye height '+action);
      }
    }
  }
  for(const action of ['brake','brakeRight','driftLeft','driftRight']){
    const n=motions[action][1];
    let prev;
    for(let i=0;i<n;i++){
      const point=catPose(action,2,i/n).tail.at(-1);
      if(prev)assert(Math.abs(point[0]-prev[0])<35,'lateral jump '+name+' '+action);
      prev=point;
    }
  }
  console.log('PASS',name,checked,'front poses, independent gait and continuous sweep');
}
