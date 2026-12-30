// A full gallop has an extended flight, forefoot support, gathered flight
// and hindfoot push-off. Heights are measured from the stationary floor.
const gallopKeys={
  lift:  [11,8,3,0,0,3,6,3,0,0,4,9],
  reach: [1,.93,.64,.29,.04,-.54,-1,-.9,-.66,-.31,.22,.76],
  rear:  [38,39,39,37,36,37,38,34,28,25,29,34],
  chest: [38,34,30,26,25,29,34,35,34,35,38,40],
  head:  [52,49,45,42,42,46,52,54,53,52,54,55],
  foreX: [57,54,44,30,15,3,-2,3,11,20,32,48],
  foreZ: [18,12,6,5,5,8,13,16,16,17,20,21],
  hindX: [-54,-51,-40,-28,-16,-2,9,12,4,-12,-29,-46],
  hindZ: [22,24,22,18,15,13,14,9,5,5,6,13]
};
function gallopSample(key,t){
  const values=gallopKeys[key],pos=(t+1)*12,i=Math.floor(pos),w=pos-i;
  const a=values[(i-1)%12],b=values[i%12],c=values[(i+1)%12],d=values[(i+2)%12];
  return b+.5*w*(c-a+w*(2*a-5*b+4*c-d+w*(3*(b-c)+d-a)));
}
function gallopPose(t,slim){
  const height=gallopSample('lift',t),reach=gallopSample('reach',t);
  const chestF=15+reach*6+(slim?2:0),rearF=-16-reach*6-(slim?2:0);
  const chestH=gallopSample('chest',t)-height,rearH=gallopSample('rear',t)-height;
  return {height,reach,chestF,rearF,chestH,rearH,
    headF:chestF+18+4*reach,headH:gallopSample('head',t)-height,
    tail(u,side,front){
      // Delay the tip relative to the hips and conserve the tail's arc length.
      const q=2*Math.PI*t;
      const sway=Math.sin(q-3*u+1.45),flow=front**3*(side<=.001?1:-1);
      const f=rearF-6-38*u+1.0*u**3*(1-sway);
      const l=(46*u+9*Math.sin(Math.PI*u))*flow+4*u*Math.sin(q-3*u);
      const h=rearH+7+3.5*Math.sin(1.8*Math.PI*u)+u*(7.2*sway+6*u+1)
                 +front**2*(front>0?-25:3)*u;
      return [f,l,h];
    },
    leg(fore,sign,side,front,project){
      const near=-side*sign>.01||Math.abs(side)<.01&&front>0&&fore;
      const phase=t+sign*(fore?.052:-.047);
      const x=gallopSample(fore?'foreX':'hindX',phase)*(slim?1.04:1)
                +(near?1:-1)*(fore?5:-4)*Math.max(0,reach);
      const z=Math.max(slim?4.5:5,gallopSample(fore?'foreZ':'hindZ',phase))-height+(near?-1:1)*(fore?2.4:2)*Math.max(0,reach);
      const y=sign*((fore?10:11)+Math.abs(front)*(fore?5:4));
      const ax=fore?chestF:rearF,az=(fore?chestH:rearH)-1;
      const fold=Math.max(0,1-Math.abs(x-ax)/37);
      const jointX=ax+(x-ax)*.49+fold*(fore?-8:13);
      const jointH=az+(z-az)*.43+fold*(fore?-2:5);
      const ankleX=ax+(x-ax)*.79+fold*(fore?1:-8);
      const ankleH=z+(az-z)*.24+fold*(fore?1:2.5);
      const start=project(ax,y*.64,az),knee=project(jointX,y*.93,jointH);
      const foot=project(ankleX,y,ankleH),toe=project(x,y,z);
      return {start,knee,foot,toe,fore,near,raise:0,sign,depth:x*front-y*side,fold};
    }};
}

// +l is the kitten's left, independently of the camera. The chase moves
// the center sideways too. Counter-steer the wrists so the hips swing
// around the paws instead of translating the whole silhouette together.
function brakePose(t,slim,p,action){
  const {angle,side,front}=p,turn=action==='brake'?1:-1;
  const u=clamp(t*32/31),q=TAU*u;
  const pulse=(a,b,c,d)=>windowed(u,a,b,c,d);
  const plant=pulse(.005,.11,.14,.26);
  const load=pulse(.035,.235,.565,.78),grip=pulse(.47,.64,.67,.82);
  const bank=pulse(.065,.413,.44,.787),recoil=pulse(.70,.80,.83,.97);
  // In profile keep enough foreshortened back visible to read the swing.
  const quarterTurn=max(0,2*side*front*turn);
  const angleLimit=1.46-.49*side*side+.38*quarterTurn;
  const yaw=turn*(angleLimit*bank-.17*recoil);
  const c=cos(yaw),s=sin(yaw),length=(slim?37:34)+4*plant+3*bank;
  const recover=smooth(.68,.935,u),settle=smooth(.77,.959,u);
  const blend=(a,b,w=recover)=>[mix(a[0],b[0],w),mix(a[1],b[1],w)];
  // Keep the ground plane shallow during the run. As the cat banks, the
  // spread of the feet becomes legible even in the two side views.
  const pitch=.246+(.13+.17*side*side)*bank;
  const pos=(f,l,h)=>[80+side*f+front*l,119+pitch*(front*f-side*l)-.95*h];
  const scramble=TAU*(3.45*u-.59),kick=pulse(.105,.215,.55,.695);
  const wobble=kick*sin(scramble),bob=kick*cos(2*scramble);
  const cf=17+4*plant-8*load-3*grip+(slim?2:0);
  const cl=-turn*13.5*bank+1.2*wobble;
  const ch=30-10*plant-10*load-4*grip+4*recoil+bob;
  const rf=cf-length*c,rl=cl+length*s,rh=34+5*plant-9*load+2*bob;
  p.action=action;p.q=q;p.t=t;p.flex=1.5*load;p.skid=load;p.skidPhase=u;
  p.side=cos(angle+yaw);p.front=sin(angle+yaw);
  p.slideAxis=[turn*front,-turn*side];
  p.chest=blend(pos(cf,cl,ch),p.chest);
  p.rear=blend(pos(rf,rl,rh),p.rear);
  const rock=pulse(.09,.28,.51,.73);
  const hf=cf+18-3*rock-4*grip;
  const hl=cl-turn*(5*bank+1.5*grip);
  p.head=blend(pos(hf,hl,ch+21+5*rock+4*recoil),p.head,settle);
  p.headTilt+=side*(.13+.18*plant-.35*rock+.11*grip)*(1-settle)+turn*(.24*bank-.17*recoil);
  p.earSweep=1-smooth(.55,.86,u);
  // The eyes stay on the pointer while the shoulders spin underneath.
  const glance=abs(front)<.1&&turn*side<0?.09:.51;
  const gaze=angle+turn*glance*bank;
  const look=gaze+cos(gaze)*max(0,sin(gaze))*(slim?.54:.66);
  p.look=mix(look,p.look,settle);

  for(const l of p.legs){
    const {fore,sign}=l,outside=sign===turn;
    const plantSide=outside?1:-1;
    const f=fore?cf:rf,h=(fore?ch:rh)-1.5,lat=fore?cl:rl;
    const offset=sign*(fore?6:8);
    // The downhill paw stays braced. The other catches, skips, then plants.
    const step=fore?smooth(.61+.06*plantSide,.866+.035*plantSide,u):
                      smooth(.64-.045*plantSide,.91-.045*plantSide,u);
    const phase=scramble+(outside?0:PI)+(fore?0:PI*.78);
    const beat=kick*sin(phase),up=kick*max(0,cos(phase))**1.4;
    const reach=fore?46-8*plant-17*load-6*grip+plantSide*4+beat*5:
                      rf-23*(1-smooth(.02,.22,u))+sign*10*s+beat*10+4*load;
    const spread=fore?sign*(11+4*abs(front)+4*load)-turn*(24*bank+3*grip):
                       rl+sign*12*c+turn*(14*bank+4*beat);
    const lift=fore?(outside?6:1)*(1-smooth(.005,.105,u))+(outside?10:4)*up:
                   13*(1-smooth(.02,.2,u))+9*up;
    const z=(slim?4.5:5.1)+lift;
    const kf=mix(f,reach,.5)+(fore?-6:10*c);
    const kl=mix(lat,spread,.45)+sign*4+(fore?turn*5*bank:-9*s);
    const kh=mix(h,z,.48)+(fore?-3:6);
    const raise=sin(PI*step)*(fore?6:5);
    l.start=blend(pos(f+s*offset,lat+c*offset,h),l.start);
    l.knee=blend(pos(kf,kl,kh+raise),l.knee,step);
    l.foot=blend(pos(mix(kf,reach,.72)-(fore?1:5*c),mix(kl,spread,.72)+(fore?0:5*s),z+4),l.foot,step);
    l.toe=blend(pos(reach,spread,z),l.toe,step);
    l.foot[1]-=raise;l.toe[1]-=raise;
    l.depth=mix(front*reach-side*spread,l.depth,step);
    if(step<.8)l.near=fore?front*reach-side*spread>=front*cf-side*cl-1:
                            front*reach-side*spread>front*rf-side*rl;
    l.skating=load*(1-up);l.up=up;
  }
  p.legs.sort((a,b)=>a.depth-b.depth);
  // The base follows the pelvis. A wave of bending travels down the tail,
  // so that the tip flings out after the feet and curls back last.
  let f=rf-3*c,l=rl+3*s,z=rh+5;
  const fan=front**3*(side<=.001?1:-1);
  for(let i=0;i<p.tail.length;i++){
    const v=i/(p.tail.length-1),age=u-.185*v;
    const swing=windowed(age,.055,.39,.43,.75);
    const whip=turn*((1.81-1.25*side*side+.68*quarterTurn)*swing-.23*windowed(age,.66,.755,.77,.88));
    const curl=windowed(age,.02,.22,.49,.79);
    const lift=.13+curl*(.46+.68*sin(1.54*PI*v+.2))+.11*sin(PI*v-q);
    if(i){
      const len=40/(p.tail.length-1);
      f-=len*cos(whip)*cos(lift);l+=len*sin(whip)*cos(lift);
      z+=len*sin(lift);
    }
    const fanOut=fan*(1-smooth(.02,.31,u));
    const tail=pos(f,l+fanOut*42*v,z-16*v*max(0,front)**3*(1-curl));
    p.tail[i]=blend(tail,p.tail[i],smooth(.615+.10*v,.84+.15*v,u));
  }
  return frontCatTail(p,slim);
}

// Short ground streaks and two staggered dust puffs show the slip even
// at 58 px. They start at paw level, drift behind and disperse.
function skidMarks(ctx,p){
  const t=p.skidPhase,side=cos(p.angle),front=sin(p.angle);
  if(t<.06||t>.77)return;
  ctx.save();
  const mark=(path,w)=>{
    ctx.strokeStyle='#fffdf7';ctx.lineWidth=w+2.4;ctx.stroke(path);
    ctx.strokeStyle='#9f8465';ctx.lineWidth=w;ctx.stroke(path);
  };
  for(const l of p.legs){
    if(!l.fore||l.skating<.13)continue;
    const x=l.toe[0],y=l.toe[1]+6;
    ctx.globalAlpha=l.skating*.95;
    const a=new Path2D();a.moveTo(x-side*2,y-front*2+1.5);
    a.lineTo(x-side*(12+14*l.skating),y-front*(7+8*l.skating)+1.5);mark(a,2);
  }
  // Skid tracks curve away from the original running line at the back.
  const [dx,dy]=p.slideAxis;
  for(const leg of p.legs){
    if(leg.fore||leg.skating<.14||t>.58)continue;
    ctx.globalAlpha=leg.skating*windowed(t,.1,.22,.42,.58);
    const [x,y]=leg.toe,trace=new Path2D();
    trace.moveTo(x,y+6);
    trace.quadraticCurveTo(x-14*dx-6*side,y+6-12*dy-6*front,x-19*dx-18*side,y+6-15*dy-14*front);
    mark(trace,1.9);
  }
  for(let i=0;i<4;i++){
    const phase=(t-[.07,.165,.32,.43][i])/.31;
    if(phase<=0||phase>=1)continue;
    const s=i%2?1:-1;
    const f=17+31*phase;
    const x=80-side*f+front*s*(21+6*phase);
    const y=121-front*(.29*f)-s*side*3-5*phase;
    ctx.save();
    ctx.globalAlpha=.92*sin(PI*phase)**.66;
    ctx.translate(x,y);
    const scale=(.32+.51*phase)*(i%2?.78:1);
    ctx.scale(scale,scale);
    const puff=new Path2D('M-10 3 C-14 2 -13 -5 -7 -5 C-6 -13 6 -13 7 -5 C15 -4 14 4 9 4 Q-1 7 -10 3');
    ctx.lineWidth=1.38;ctx.strokeStyle='#a89378';ctx.stroke(puff);
    ctx.fillStyle='#fffdf7';ctx.fill(puff);
    ctx.restore();
  }
  ctx.restore();
}

// Atlas heading follows the new target. The old velocity points toward
// +l on a right turn and -l on a left turn in the local (forward, left) plane.
function driftPose(action,t,slim,p){
  const turn=action==='driftRight'?1:-1;
  const u=clamp(t*16/15),{front,side,angle}=p;
  const pulse=(a,b,c,d)=>windowed(u,a,b,c,d);
  const entry=1-smooth(0,.32,u),slide=pulse(.05,.34,.56,.92),push=smooth(.6,1,u);
  const plant=pulse(0,.21,.43,.69),kick=pulse(.55,.78,.79,.95);
  const yaw=turn*(-1.29*entry+1.28*pulse(.11,.46,.57,.97));
  const heading=angle+yaw;
  const c=cos(yaw),s=sin(yaw);
  // A slightly steeper ground plane keeps the inside and outside feet apart.
  const pitch=.25+.16*slide;
  const project=(f,l,h)=>[80+side*f+front*l,119+pitch*(front*f-side*l)-.95*h];
  const xy=(forward,left)=>[c*forward+s*left,-s*forward+c*left];
  const length=(slim?35:32)-3*plant+4*slide+6*kick;
  const [df,dl]=xy(length,0);
  const cx=df*.46+5*slide,cy=dl*.46+turn*4*slide;
  const rx=cx-df,ry=cy-dl;
  const cz=30-10*plant+4*push,rz=34-12*slide+4*kick;
  p.drift=turn;p.action=action;p.t=t;p.q=t*TAU;p.earSweep=1-.75*push;
  p.skidPhase=u;p.flex=1.75*plant;
  p.chest=project(cx,cy,cz);p.rear=project(rx,ry,rz);
  // The eyes find the exit first, before the shoulders or the hind feet.
  // On a side profile the eye should stay visible as the head leads the turn.
  const gaze=angle-turn*((abs(front)<.1?.09:.48)*entry-.08*slide);
  p.look=gaze+cos(gaze)*max(0,sin(gaze))*(slim?.54:.66);
  p.head=project(cx+16-2*plant,cy+4*turn*entry-6*turn*slide,cz+22.5-1.5*plant);
  p.headTilt+=turn*(.31*slide+.07*entry-.12*kick)+side*.15*plant;
  p.side=cos(heading);p.front=sin(heading);
  p.slideAxis=[turn*front,-turn*side];

  for(const l of p.legs){
    const {fore,sign}=l;
    const outside=turn*sign>0;
    const f=fore?cx:rx,h=fore?cz:rz,y=fore?cy:ry;
    const [sf,sl]=xy(0,sign*(fore?6:7));
    const tuck=smooth(.53+(outside?.07:0),.97,u);
    const extend=sin(PI*tuck);
    const lift=fore?(outside?6*entry:10*pulse(.23,.38,.42,.59)):12*entry;
    const plantX=fore?(outside?18:29):-20;
    const reach=fore?mix(plantX,15,slide):mix(plantX,-2,slide);
    const off=fore?sign*(11+3*plant)-turn*6*slide:sign*11+turn*15*slide;
    // Inner forefoot hooks into the turn. The haunches pass sideways and
    // the hind feet carve the longest arcs before a staggered push-off.
    const [xf,xl]=xy(reach,sign*10);
    const toeF=f+mix(xf,fore?reach:reach-9*slide,smooth(0,.36,u))+
               (fore?-10:14)*extend+(outside?4:-4)*(1-plant);
    const toeL=y+mix(xl,off,smooth(0,.24,u));
    const z=(slim?4.5:5.1)+lift+extend*(outside?7:11);
    const jointF=mix(f,toeF,.49)+(fore?-6:10)*c;
    const jointL=mix(y,toeL,.46)+sign*5;
    const jointZ=mix(h,z,.48)+(fore?-3:5);
    l.start=project(f+sf,y+sl,h-1.4);
    l.knee=project(jointF,jointL,jointZ);
    l.foot=project(mix(jointF,toeF,.72)-(fore?2:6),mix(jointL,toeL,.78),z+4);
    l.toe=project(toeF,toeL,z);
    l.near=-sign*p.side>.05||abs(p.side)<.06&&p.front>0&&fore;
    l.depth=front*toeF-side*toeL;
    l.up=clamp((z-5)/9);
  }
  p.legs.sort((a,b)=>a.depth-b.depth);
  // The tail bends progressively. Its tip continues the incoming sweep
  // even after the hips have started to realign with the new direction.
  let f=rx-3*c,l=ry+3*s,z=rz+5;
  for(let i=0;i<p.tail.length;i++){
    const v=i/(p.tail.length-1),age=u-.24*v;
    const whip=turn*(-1.03*(1-smooth(-.06,.31,age))+1.54*windowed(age,.06,.41,.57,.92));
    const lift=.16+(.5-.58*v)*slide+.26*sin(5*v-6*u);
    if(i){
      f-=1.36*cos(whip)*cos(lift);l+=1.36*sin(whip)*cos(lift);
      z+=1.36*sin(lift);
    }
    const fan=front**3*(side<=.001?1:-1);
    const trailing=smooth(.72,1,u);
    p.tail[i]=project(f,l+trailing*fan*40*v,z-18*v*max(0,front)**3*trailing);
  }
  return frontCatTail(p,slim);
}

function drawDriftTracks(ctx,p){
  const u=p.skidPhase;
  if(u<=.08||u>=.81)return;
  const [dx,dy]=p.slideAxis,load=windowed(u,.08,.28,.53,.81);
  ctx.save();
  // Two displaced contact traces follow the rear pads on the ground.
  for(const leg of p.legs){
    if(leg.fore||leg.up>.33)continue;
    const [x,y]=leg.toe;
    const reach=(15+11*load)*(1-.31*abs(dy));
    ctx.globalAlpha=.93*load;
    const trace=new Path2D();
    const line=(off,len)=>{
      const ax=x+off*dy,ay=y+7-off*dx;
      trace.moveTo(ax-2*dx,ay-2*dy);
      trace.quadraticCurveTo(ax-.6*len*dx+2*dy,ay-.5*len*dy-2*dx,ax-len*dx+6*dy,ay-.83*len*dy-6*dx);
    };
    line(0,reach);
    line(-5,.64*reach);
    ctx.lineWidth=4.3;ctx.strokeStyle='#fffefa';ctx.stroke(trace);
    ctx.lineWidth=2;ctx.strokeStyle='#ab8b62';ctx.stroke(trace);
  }
  ctx.restore();
}

// Foreshortening from the front hides the tail root behind the rump. Let
// the first bend clear the lower cheek before the narrow tip curls up.
// Work in the projected hip plane here: spine height varies through a stride.
function frontCatTail(p,slim){
  const face=sin(p.angle);
  if(face<=.74)return p;
  const [hx,hy]=p.head,[rx,ry]=p.rear;
  const turning=p.action==='purr',skid=p.skidPhase!==undefined;
  // Keep the lateral whip while the pelvis swings out into profile.
  const weight=smooth(.74,.985,face)*(1-p.seat)*(1-p.rest)*(1-p.tucked)
    *(skid?1-smooth(6,29,abs(rx-hx)):1)
    *(skid&&!p.drift?1-smooth(.76,.96,p.skidPhase):1);
  if(!weight)return p;
  const run=p.action==='run'?1:skid?(p.drift?1:1-smooth(.6,.95,p.skidPhase)):0;
  const tuck=max(p.paw,p.dip,p.stretch);
  // The tip already has momentum during a drift. Keep its original
  // horizontal travel and lower the bend as it passes behind the body.
  const spread=abs(p.tail.at(-1)[0]-rx);
  const reach=(1-.90*ease(tuck))*(skid?.12+.88*smooth(4,42,spread):1);
  const lane=min(119,max(ry+12,hy+(slim?26:31)))-run*4;
  const swing=sin(p.q-1.28);
  const width=(slim?34:38)+1.4*sin(p.q-.56)-run*3;
  const end=width+15+5*swing;
  const tip=lane-mix((slim?39:34)+3*cos(p.q-.5),18+5*sin(p.q-1),run);
  // Cross behind the spine continuously while turning through straight on.
  const across=turning?1-2*smooth(.03,.48,cos(p.angle)):1;
  const bez=(a,b,c,d,t)=>a*(1-t)**3+3*b*t*(1-t)**2+3*c*t*t*(1-t)+d*t**3;
  for(let i=0;i<p.tail.length;i++){
    const u=reach*i/(p.tail.length-1);
    let x,y;
    if(u<.5){
      const v=2*u;
      x=bez(0,3,width-9,width,v);
      y=bez(ry,lane+4,lane+6,lane-5,v);
    }else if(u<.84){
      const v=(u-.5)/.34;
      x=bez(width,width+6,end-14,end-8,v);
      y=bez(lane-5,lane-12,tip+8,tip+1,v);
    }else{
      const v=(u-.84)/.16;
      x=bez(end-8,end-5,end-1,end,v);
      y=bez(tip+1,tip-2,tip-2,tip+3-3*run,v);
    }
    const point=p.tail[i];
    if(!skid)point[0]=mix(point[0],rx+across*x,weight);
    point[1]=mix(point[1],y,weight);
  }
  return p;
}
