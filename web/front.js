// Only the head-on clips use the second clock. In the atlas the gait is
// the column, the sweep is the row, so footsteps can speed up independently.
const frontSweep={rows:32,seconds:2.6,clips:['idle','walk','run']};
// The base leaves the hip, the shaft straightens and the last few vertebrae
// flick over. The shaft turns in depth before the tip changes sides.
function raisedFrontTail(p,slim,phase){
  p.raisedTail=true;
  const [rx,ry]=p.rear,[hx,hy]=p.head;
  const a=TAU*phase,run=p.action==='run';
  const width=slim?39:43,hip=hy+(slim?27:31);
  const lift=smooth(.15,.83,abs(cos(a)));
  // Keep the crest just below the ears. The tail still
  // straightens when alert and trails back a little during a sprint.
  const browHeight=slim?17:21;
  const top=hy-mix(9,browHeight-(run?5:0),lift)+1.5*sin(2*a-.6);
  const bow=3.5*sin(2*a)*lift;
  const flick=3.2*sin(2*a-1.2)+1.4*cos(3*a+.7);
  const cubic=(a,b,c,d,t)=>a*(1-t)**3+3*b*t*(1-t)**2+3*c*t*t*(1-t)+d*t**3;
  for(let i=0;i<p.tail.length;i++){
    const u=i/(p.tail.length-1);
    const yaw=sin(1.04*cos(a+.22*(1-smooth(.12,.84,u))))/sin(1.04);
    let x,y;
    if(u<.36){
      const t=u/.36;
      x=cubic(0,13,width-8,width,t);
      y=cubic(ry,hip+3,hip+7,hip-6,t);
    }else if(u<.82){
      const t=(u-.36)/.46;
      x=cubic(width,width+9,width-6+bow,width+bow,t);
      y=cubic(hip-6,hip-22,top+18,top+6,t);
    }else{
      const t=(u-.82)/.18;
      x=cubic(width,width+4,width+9,width+11,t)+bow;
      y=cubic(top+6,top-.5,top-1,top+3+flick*.64,t);
    }
    p.tail[i][0]=mix(rx,hx,smooth(0,.45,u))+x*yaw;
    p.tail[i][1]=y;
  }
  return p;
}
function frontCatPose(p,slim,phase=p.t){
  const facing=sin(p.angle);
  if(facing<=.74)return p;
  const {action,q,legs,head:H,rear:R,chest:C}=p;
  const skid=p.skidPhase!==undefined,turning=action==='purr';
  const walk=action==='walk',run=action==='run',idle=action==='idle';
  p.frontal=facing>.99;
  p.frontStep=p.frontal&&(walk||idle);
  // The feet land on two tracks. Let the supporting shoulder take the
  // weight before the next paw leaves the ground. The head follows late.
  if(p.frontal&&!skid){
    const stand=(1-p.seat)*(1-p.rest)*(1-p.paw)*(1-p.tucked)*(1-p.stretch);
    const shift=walk?sin(q-.15)*2.1:idle?sin(q-.5)*1.55:0;
    H[0]+=shift*.73;H[1]-=stand*(run?3:slim?4.2:4.5)*(1-p.rise*.85);
    C[0]+=shift;C[1]-=stand*1.65;
    R[0]-=shift*.42;
    if(idle){
      p.look=p.angle+.12*sin(q-.8);
      p.headTilt=.105*sin(q-.65)+.085*(cos(2*q+.4)-.2);
      H[1]+=.86*cos(2*q+.4);
    }
    if(walk)p.headTilt=.055*sin(q-.42);
    if(p.frontStep)for(const l of legs){
      const {fore,sign}=l;
      const air=fore&&walk?max(0,cos(q+(sign>0?PI:0))):0;
      const base=fore?C:R;
      const spread=fore?(slim?8.25:9.15):(slim?10.2:12.6);
      l.start[0]=base[0]+sign*(fore?8:9);
      l.knee[0]=base[0]+sign*(spread+1.6-.65*air);
      l.foot[0]=80+sign*(spread-1.85*air);
      l.toe[0]=l.foot[0]+sign*.42;
      if(fore){
        // A listening kitten lifts one wrist briefly; the other paw stays planted.
        const peek=idle&&sign<0?windowed(p.t,.16,.36,.49,.69):0;
        const step=idle?sign*1.15-10*peek:0;
        l.toe[1]+=step;l.foot[1]+=step;
        l.toe[0]-=2.9*peek;l.knee[0]+=3.5*peek;
        l.retract=air+peek;
      }else{
        l.toe[1]-=3.4;l.foot[1]-=3.4;
      }
    }
  }
  if(p.frontal&&!skid&&frontSweep.clips.includes(action))return raisedFrontTail(p,slim,phase);
  // Keep the lateral momentum of a skid and the authored curl when asleep.
  const [rx,ry]=R,[hx,hy]=H;
  const weight=smooth(.74,.985,facing)*(1-p.rest)*(1-p.tucked)
    *(skid?1-smooth(6,29,abs(rx-hx)):1)
    *(skid&&!p.drift?1-smooth(.76,.96,p.skidPhase):1);
  if(!weight)return p;
  const stride=skid?(p.drift?1:1-smooth(.6,.95,p.skidPhase)):0;
  const tuck=max(p.paw,p.dip,p.stretch);
  const span=(slim?61:64)*(1-.27*stride)*(1-.8*tuck);
  const seated=action==='sit'||action==='load';
  const swing=seated?q-.54*sin(q):q*motions[action][2]/frontSweep.seconds;
  const floor=mix(min(115,max(ry+11,hy+(slim?26:30))),112,p.seat);
  let x=rx;
  for(let i=0;i<p.tail.length;i++){
    const u=i/(p.tail.length-1);
    // Project a chain swinging in depth. The tip follows the hip with
    // increasing delay and settles a little later on each reversal.
    const a=swing+1.78-1.42*u*u;
    const yaw=1.12*sin(a)+.065*sin(2*a-.61)+.08*sin(PI*u+.4);
    const bend=turning?-sin(1.5*PI*cos(p.angle)):sin(yaw);
    if(i)x+=span*bend/(p.tail.length-1);
    const wide=smooth(19,41,abs(x-hx));
    const base=mix(ry,floor+1,smooth(0,.48,u));
    const tip=wide*smooth(.51,.94,u)*((9-5*stride)*(1-p.seat)+4*cos(2*a-1.8));
    const y=base+3.8*sin(PI*u)-tip+wide*2.7*smooth(.86,1,u);
    const point=p.tail[i];
    if(!skid)point[0]=mix(point[0],x,weight);
    point[1]=mix(point[1],y,weight);
  }
  return p;
}

// Draw broad cheeks, a short chin and ears whose bases follow the skull.
// All features are in the same head-local coordinate system as the old poses.
function kittenFrontHead(p,orange,fur,place,solid,ears){
  const outer=new Path2D('M-24 0 C-23 -12 -14 -19 0 -19 C14 -19 23 -12 24 0 Q25 3 26 5 L23 5 Q25 8 23 9 L21 9 C17 15 10 18 0 18 C-10 18 -17 15 -21 9 L-23 9 Q-25 8 -23 5 L-26 5 Q-25 3 -24 0Z');
  for(const s of [-1,1]){
    const twitch=p.action==='idle'&&s>0?windowed(p.t,.21,.28,.31,.4):0;
    const flick=(p.earSweep||0)*.9+twitch+(p.gesture?.ears||0)*.5;
    const x=s*(20.8+3*flick+1.8*p.rest),y=-29.5+4*flick+6*p.rest+3*p.stretch+2*p.mew+1.3*s*cos(p.look);
    const ear=new Path2D();
    ear.moveTo(23*s,-2);
    ear.quadraticCurveTo(24*s,-15,x+s*1.6,y+3);
    ear.quadraticCurveTo(x,y-2,x-3.7*s,y+.4);
    ear.quadraticCurveTo(10*s,y+4,3*s,-16);
    ear.lineTo(12*s,0);ear.closePath();
    solid(place(ear),fur);ears.push([x,y]);
    const inside=new Path2D();
    inside.moveTo(19.4*s,-10);
    inside.quadraticCurveTo(21*s,-16,x-s*1.5,y+4.5);
    inside.quadraticCurveTo(15*s,y+7,10*s,-15);
    inside.closePath();
    solid(place(inside),orange?'#db6741':'#43343c');
  }
  solid(place(outer),fur);
}

// The near paws are rounded at the toes, with a narrower wrist above them.
function kittenFrontLeg(l,slim,orange,fur,deep,solid,layers,ell,stroke){
  const {fore,sign,start,knee,toe}=l;
  const width=fore?(slim?5.4:6.35):(slim?5.75:6.6);
  const [x,y]=toe,s=sign*width,body=fore?fur:deep;
  const arm=new Path2D();
  arm.moveTo(start[0]-.43*s,start[1]-5);
  arm.bezierCurveTo(start[0]-s,start[1]+1,knee[0]-.93*s,knee[1],x-.79*s,y);
  arm.lineTo(x+.83*s,y);
  arm.bezierCurveTo(x+.55*s,y-6,knee[0]+1.33*s,knee[1],start[0]+.91*s,start[1]-2);
  arm.quadraticCurveTo(start[0]+s*.3,start[1]-6,start[0]-.43*s,start[1]-5);
  arm.closePath();
  solid(arm,body);
  const lift=l.retract||0;
  solid(ell(x,y,width*(fore?1.13:.95),fore?4.48:4.05,sign*(.08+.33*lift)),orange?(fore?'#ffcf91':'#d98b41'):body);
  if(fore)layers.push(()=>{
    const edge=new Path2D();
    edge.moveTo(x-sign*width*.87,y+.2);
    edge.quadraticCurveTo(x-sign*(width-1.1),y-6,knee[0]-s*.91,knee[1]-2);
    stroke(edge,orange?'#d97b2b':'#383039',1.03);
    const folds=new Path2D();
    for(const dx of [-1.55,1.55]){
      folds.moveTo(x+dx,y+3.9);folds.quadraticCurveTo(x+dx,y+2.7,x+dx*.8,y+1.85);
    }
    stroke(folds,orange?'#d69250':'#504750',1);
  });
}
