// Test the two rigs at atlas resolution and between frames in the playground.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
for(const name of ['cat','slim']){
  const scope=vm.createContext({});
  for(const file of ['gallop','idle',name]){
    vm.runInContext(fs.readFileSync(__dirname+'/web/'+file+'.js','utf8'),scope);
  }
  const {catPose,motions}=vm.runInContext('({catPose,motions})',scope);
  const slim=name==='slim';
  let checked=0;
  for(const action of ['idle','walk','run','meow','scrollUp','scrollDown','stretch','left','right','both']){
    const frames=motions[action][1]*4;
    for(let i=0;i<frames;i++){
      const p=catPose(action,2,i/frames);
      const [hx,hy]=p.head,[rx,ry]=p.rear;
      const label=name+' '+action+' '+i+'/'+frames;
      assert(Math.hypot(p.tail[0][0]-rx,p.tail[0][1]-ry)<.01,'tail root left pelvis '+label);
      // Measure the first exposed section just past the rump, before the tip turns up.
      const bend=p.tail.find(([x])=>x-rx>(slim?15:18));
      if(bend)assert(bend[1]-hy>(slim?19:24),'tail meets cheek '+label);
      if(['idle','walk','run'].includes(action)){
        const [tx,ty]=p.tail.at(-1);
        assert(tx-hx>36&&ty<bend[1],'missing curl '+label);
        for(const [x,y] of p.tail){
          if(x-rx>15&&y-hy<10)assert(x-hx>(slim?29:33),'tail overlaps ear '+label);
        }
      }
      checked++;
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
  console.log('PASS',name,checked,'front poses, both brake and drift directions');
}
