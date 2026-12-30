// 各动作的中文名、帧数、单轮秒数，供光标、图集、动作台和桌面版共用。
const motions = {
  idle:['站立',16,2], walk:['散步',16,.68], run:['奔跑',12,.28],
  sit:['坐下',16,1.6], load:['等待',20,1.35], lie:['趴下',16,.8],
  sleep:['睡觉',16,2.5], wake:['醒来',16,.88], left:['左爪',12,.5],
  right:['右爪',12,.5], both:['双爪',16,.66], fall:['晃到头晕',32,1.9],
  purr:['撒娇转身',40,1.6], stretch:['伸懒腰',24,1.25], meow:['喵一声',28,1.2], roll:['翻滚',16,.62],
  scrollUp:['上滚',16,.58], scrollDown:['下滚',16,.58],
  groom:['舔爪洗脸',32,2.8], scratch:['挠耳朵',24,2], watch:['追蝴蝶',32,3.2],
  knead:['踩奶',32,2.8], yawn:['打哈欠',24,2.4], brake:['左甩急刹',32,.72], brakeRight:['右甩急刹',32,.72],
  driftLeft:['左侧滑',16,.40], driftRight:['右侧滑',16,.40]
};
const TAU=Math.PI*2, {sin,cos,abs,min,max,PI,hypot}=Math;
const clamp=(n,a=0,b=1)=>max(a,min(b,n));
const mix=(a,b,t)=>a+(b-a)*t;
const ease=t=>(t=clamp(t),t*t*(3-2*t));
const smooth=(a,b,t)=>ease((t-a)/(b-a));
const windowed=(t,a,b,c,d)=>smooth(a,b,t)*(1-smooth(c,d,t));

// 猫的关节在身体局部坐标中运动。轴向分别为朝向、左右和离地高度。
function catPose(action,dir,t,tailPhase=t) {
  if(['groom','scratch','watch','knead','yawn'].includes(action)){
    const base=catPose('sit',dir,1+t);
    base.look-=.22*sin(base.q);
    return seatedGesture(base,action,t,false);
  }
  const q=t*TAU, walking=action==='walk',running=action==='run',stride=walking||running;
  const falling=action==='fall', rolling=action==='roll', asleep=action==='sleep';
  // Scrolling follows the vertical gesture. Keep all four supports in the same screen plane.
  const upScroll=action==='scrollUp',downScroll=action==='scrollDown';
  const reach=(upScroll||downScroll)?windowed(t,0,.38,.52,1):0;
  const rise=upScroll?reach:0, dip=downScroll?reach:0;
  const rest=action==='lie'?smooth(.18,.94,t):asleep?1:action==='wake'?1-smooth(.12,.51,t):0;
  const seat=falling?windowed(t,.025,.21,.76,.98):action==='sit'?smooth(0,.44,t):action==='load'?1:action==='lie'?1-rest:0;
  const stretch=action==='stretch'?windowed(t,0,.4,.64,1):action==='wake'?windowed(t,.25,.55,.68,.97):0;
  const mew=action==='meow'?windowed(t,.06,.31,.62,.94):0;
  const purr=action==='purr', bliss=purr?windowed(t,0,.12,.86,1):0;
  const impact=falling?windowed(t,.04,.19,.77,.93):0;
  // The desktop overlays position each diagonal target exactly under the pointer.
  const target=[[140,118],[138,132],[80,137],[22,132],[20,118],[22,28],[47,22],[138,28]][dir];
  const tapping=['left','right','both'].includes(action);
  const paw=tapping?windowed(t,0,.335,.48,.96):0;
  const poise=tapping?windowed(t,0,.14,.165,.34):0;
  const double=action==='both', leap=double?max(0,sin(PI*clamp(t/.36))):0;
  let angle=dir*PI/4;
  if (purr) angle+=TAU*smooth(.16,.81,t);

  const side=cos(angle),front=sin(angle);
  const gallop=running?gallopPose(t,false):null;
  let lift=(running?gallop.height:walking?.55*(1-cos(q*2)):0)+leap*(front<-.1?3:12);
  if(falling)lift+=sin(PI*clamp(t/.16))*4.5;
  if(purr) lift+=2*bliss*abs(sin(3*q));
  const roll=rolling?TAU*t:0;
  const breath=sin(q)*(asleep?1.4:1);
  const tilt=(smooth(.09,.34,t)-smooth(.63,.93,t))*.29;
  const tucked=rolling?windowed(t,0,.17,.83,1):0;
  const squish=sin(PI*clamp((t-.65)/.27))*(double?1:0)+
        (action==='left'||action==='right'?sin(PI*clamp(t/.19))*.43:0);
  const curious=action==='idle'&&abs(side)>.45&&front>0?windowed(t,.1,.32,.62,.84):0;
  const zoom=1-.135*tucked-.025*impact;
  const jump=front<-.1?paw:0;
  const shiftX=side*(paw*(front<-.1?25:abs(front)<.1?11:24)-poise*4);
  const shiftY=paw*(front>0?7:front<-.1?-14:0);
  const drop=impact*1.3+tucked*7;
  function project(f,l,h) {
    const x=(f*side+l*front)*zoom,y=mix((f*front-l*side)*.246-h*.95+35,(f*front-l*side)*.81-h*.53+13,jump)*zoom;
    return [80+shiftX+x*cos(roll)-y*sin(roll),84+shiftY+drop-lift+x*sin(roll)+y*cos(roll)];
  }
  if(action==='driftLeft'||action==='driftRight')return driftPose(action,t,false,catPose('idle',dir,0));
  if(action==='brake'||action==='brakeRight')return brakePose(t,false,catPose('idle',dir,0),action);
  const flex=running?7*gallop.reach:walking?1.2*cos(q*2):0;
  const rearH=running?gallop.rearH:-6*rise+1.7*dip+31.6-seat*16.5-rest*17+stretch*4+tucked*5+breath*.42-squish*4-flex*.37;
  const chestH=running?gallop.chestH:-impact*(8+sin(4*q)*1.7)+13*rise-12*dip+30.7+seat*5-rest*16-stretch*16+mew*3+bliss*2+breath*.86-squish*7-7*paw-flex*.36;
  const gait=walking?1.15*sin(q*2-.35):0;
  const rearF=running?gallop.rearF:-16.5+seat*7.5+tucked*7-flex*.58;
  const chestF=running?gallop.chestF:-10*rise+3*dip+14.5-seat*1.4-tucked*6+flex*.45;
  const rear=project(rearF,walking?-1.6*sin(q):0,rearH-gait);
  const chest=project(chestF,walking?1.2*sin(q+.5):impact*4.2*sin(2*q),chestH+gait);
  const headF=running?gallop.headF:-5.5*rise+1.2*dip+chestF+14+stretch*3-seat*7-mew*3-5*paw-8*rest-9*tucked;
  const headH=running?gallop.headH:1.8*rise-8*dip+chestH+25.6+seat*.5-rest*15-stretch*12+bliss*1.8-tucked*19;
  const head=project(headF,walking?sin(q)*1.2:bliss*sin(4*q)*3,headH+gait*.55+(walking?.57*cos(2*q):0));
  if(falling){
    head[0]+=impact*(8*sin(2*q-.3)+1.2*sin(5*q));
    head[1]+=impact*(4+2*cos(4*q));
  }
  if(paw && front<-.1) {
    head[0]-=side*14*paw;
    head[1]+=paw*8;
  }
  const look=angle+.12*impact*sin(2*q)+(abs(side)>.55?Math.sign(side)*.78*jump:0)+(tapping?0:1)*sin(PI/2-angle)*max(0,front)*.66+(action==='idle'?.16*sin(q):0)+(action==='sit'?.22*sin(q):0);
  const headTilt=roll+impact*.29*sin(2*q-.78)+(falling?.13*sin(7*q)*windowed(t,.75,.82,.9,.975):0)+side*(.22*dip-.35*rise)+(running?side*(.115+.075*sin(q)):walking?.04*sin(q):0)+
      (-.015-.19*rest+stretch*.12-mew*.24)*side+(action==='idle'?tilt*(abs(side)>.95?.2:side<0?-1:1):0)+
      (purr?.16*sin(3*q):0)+side*(front>=0?.26:-.33)*paw;
  const tail=[];
  const curve=(a,b,c,d,u)=>a*(1-u)**3+3*b*u*(1-u)**2+3*c*u*u*(1-u)+d*u**3;
  for(let i=0;i<=30;i++){
    const u=i/30;
    if(running){tail.push(project(...gallop.tail(u,side,front)));continue}
    const wave=sin(q-2*u+.2)*u;
    const drag=walking?.075+.055*cos(q):0;
    const v=u<.55?u/.55:(u-.55)/.45;
    const out=u<.55?curve(8,30,13,21,v):curve(21,26,35,36,v);
    const high=u<.55?curve(5,13,24,36,v):curve(36,44,43,37,v);
    let f=rearF-out-4*wave-8*drag*u;
    let l=(out+9*sin(PI*u)+3.5*wave)*front**3*(side<=.001?1:-1)+4*wave;
    let h=rearH+high-34*drag*u+2.5*wave+gait*.54*sin(PI*u);
    const square=abs(front)**7;
    if(square>.01) {
      l=mix(l,(front>0?1:-1)*(side<=.001?1:-1)*(u<.55?curve(4,51,32,37,v):curve(37,43,53,56,v))+wave*4,square);
      const low=u<.55?curve(-6,-18,-7,9,v):curve(9,27,30,21,v);
      h=mix(h,rearH+low+2*wave-12*drag*u,square*(front>0?1:.28));
    }
    if(paw>0) {
      // The tail slips behind the body as the kitten springs up.
      l=mix(l,0,paw);
      h=mix(h,rearH+2+u*15,paw);
    }
    if(seat>0){
      f=mix(f,rearF-6-u*36,seat);
      l=mix(l,(front>=0?1:-1)*(side<=.001?1:-1)*u*(28+21*impact+4*sin(q))+sin(PI*u)*5,seat);
      h=mix(h,4.6+8*(1-u)**5+u*(2*sin(3*PI*u+q)+1.75),seat);
    }
    if(rest>0){
      let s=side>=0?1:-1;
      f=mix(f,-18+26*(1-cos(u*PI*.93)),rest);
      l=mix(l,-s*(18*sin(u*PI*.86)+3),rest);
      h=mix(h,8+sin(u*PI*2)*2+wave,rest);
    }
    if(tucked>0){
      const k=tucked;
      f=mix(f,rearF-10-19*sin(u*PI),k);
      h=mix(h,rearH+u*28+5*wave,k);
      l=mix(l,16*u,k);
      f=mix(f,-19*cos(PI*u*.92),tucked);
      l=mix(l,(side<0?1:-1)*20*sin(PI*u),tucked);
      h=mix(h,35+16*sin(TAU*u+.2),tucked);
    }
    if(reach){
      h-=rise*18*u; f-=rise*8*u+dip*3*u;
      l+=sin(PI*u)*4*reach;
    }
    if(jump) {
      f=mix(f,rearF-9-27*u,jump);
      h=mix(h,rearH+8*sin(PI*u)+u*12,jump);
      l=mix(l,side*13*sin(PI*u),jump);
    }
    tail.push(project(f,l,h));
  }
  const legs=[];
  for (const fore of [false,true]) for(const sign of [-1,1]){
    if(running){legs.push(gallop.leg(fore,sign,side,front,project));continue}
    const phase=q+(fore?0:PI*.83)+(sign>0?PI:0);
    const cycle=stride?sin(phase):0;
    const step=13.25*cycle;
    const up=walking?max(0,cos(phase))**1.3*(fore?12:7.3):0;
    let x=(fore?chestF:rearF)+step, y=sign*(fore?9.1:9.6), z=5.1+up;
    const start=project(fore?chestF:rearF,y*.68,(fore?chestH:rearH)+(fore?gait:-gait)-1.7);
    if(fore) x+=1.6+stretch*21+rest*4+seat*4.3+sign*(stride?0:3.3);
    if(!fore) x+=seat*9+rest*9-stretch*6-2.2-sign*(stride?0:3.2);
    const raise=fore&&(double||sign===(action==='left'?1:-1))?paw:0;
    const lifted=fore&&sign===(side<0?-1:1)?curious:0;
    if(lifted){x+=lifted*14;z+=lifted*15.7;y+=sign*lifted*7.5;}
    z+=rest*3+tucked*19;
    x+=tucked*(fore?-2:4);
    if(impact&&fore){y+=sign*impact*6.1;x+=impact*(7+3*sign);}
    if(fore && reach){
      const primary=sign===(side<0?-1:1),stagger=primary?1:.57;
      x+=rise*(22+stagger*6)+dip*(21+stagger*8);
      y+=sign*reach*(primary?8:4);
      z+=rise*(26+stagger*22)-dip*1.75;
    }
    const knee=project(x*.4+(fore?chestF:rearF)*.6+(fore?-.8+up*.69+lifted*6:5+up*.48),y,
             ((fore?chestH:rearH)+z)*.54+up*.33+lifted*6);
    const foot=project(x,y,z+1.15);
    const toe=project(x+3.1+stretch*2+up*.29,y,z);
    if(raise>0) {
      const spread=double?sign*4.25:0;
      const tx=target[0]+spread*front,ty=target[1]-spread*side;
      const bendSign=action==='right'?-1:1;
      const swipe=poise*(front>=0?1:-1);
      toe[0]=mix(toe[0],tx,raise)+5*swipe*side;
      toe[1]=mix(toe[1],ty,raise)-swipe*12;
      const dx=toe[0]-start[0],dy=toe[1]-start[1],len=hypot(dx,dy)||1;
      const bow=(front<-.1?(side>.1?1:-1)*15:3.6*bendSign)*raise+2*swipe;
      knee[0]=mix(start[0],toe[0],.52)-dy/len*bow;
      knee[1]=mix(start[1],toe[1],.52)+dx/len*bow;
      foot[0]=toe[0]-dx/len*5; foot[1]=toe[1]-dy/len*5;
    }
    legs.push({lifted,start,knee,foot,toe,fore,near:-side*sign>.01||abs(side)<.01&&front>0&&fore,raise,sign,depth:x*front-y*side});
  }
  legs.sort((a,b)=>a.depth-b.depth);
  return frontCatPose({target,rise,dip,action,t,q,angle,look,roll,zoom,front,side,head,headTilt,chest,rear,tail,legs,asleep,
      rest,seat,stretch,mew,bliss,impact,paw,squish,tucked,leap,lift,breath,flex},false,tailPhase);
}

function renderCat(ctx,action,dir,t,orange=false,bones=false,opts={}) {
  const p=catPose(action,dir,t,opts.tailPhase);
  const {q,head:H,headTilt,legs,chest,rear,tail,seat,rest,side,front,zoom,roll}=p;
  const g=p.gesture,braking=action==='brake'||action==='brakeRight';
  const fur=orange?'#f59839':'#101012', deep=orange?'#d77522':'#292627', trim=orange?'#bc5419':'#252529';
  const gold=orange?'#fff3cd':'#ffbf27', black='#121012', white='#fffefa';

  const path=()=>new Path2D();
  const ell=(x,y,rx,ry=rx,r=0)=>{let b=path();b.ellipse(x,y,rx,ry,r,0,TAU);return b};
  const circle=(P,r)=>ell(...P,r);
  const fill=(b,c)=>{ctx.fillStyle=c;ctx.fill(b)};
  const stroke=(b,c,w)=>{ctx.lineWidth=w;ctx.strokeStyle=c;ctx.stroke(b)};
  const poly=(ps,close=false)=>{const b=path();b.moveTo(...ps[0]);for(let i=1;i<ps.length;i++)b.lineTo(...ps[i]);if(close)b.closePath();return b};
  const line=(ps,c,w)=>stroke(poly(ps),c,w);
  const tr=(P,r=0,k=1)=>{ctx.save();ctx.translate(...P);ctx.rotate(r);ctx.scale(k,k)};
  const pop=()=>ctx.restore();
  function tube(points,radii){
    const left=[],right=[];
    for(let i=0;i<points.length;i++){
      let a=points[max(0,i-1)],b=points[min(points.length-1,i+1)];
      let width=radii[i],len=hypot(b[1]-a[1],b[0]-a[0])||1;
      let nx=(a[1]-b[1])*width/len,ny=(b[0]-a[0])*width/len;
      let [x,y]=points[i];left.push([x+nx,y+ny]);right.push([x-nx,y-ny]);
    }
    const contour=poly(left.concat(right.reverse()),true);
    return contour;
  }
  ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
  if(opts.shadow!==false){
    tr([81+side*p.paw*19,120],0,1-p.lift*.009);ctx.scale(1,.24);
    let gr=ctx.createRadialGradient(0,0,1,0,0,51);
    gr.addColorStop(0,'rgba(43,32,21,.24)');gr.addColorStop(.6,'rgba(43,32,21,.09)');gr.addColorStop(1,'rgba(43,32,21,0)');
    fill(ell(0,0,51),gr);pop();
  }
  // 先画统一的白色外轮廓，再根据深度覆盖内部交叉部位。
  if(p.drift)drawDriftTracks(ctx,p);
  if(braking)skidMarks(ctx,p);
  if(g?.mat)drawKneadingPad(ctx,g);
  const outlines=[], layers=[];
  if(g?.limbs.length){
    seatedLimbs(g);
    for(const l of g.limbs)outlines.push(l.contour);
  }
  function solid(b,c){outlines.push(b);layers.push(()=>fill(b,c))}
  function limb(leg){
    if(leg.gesture)return;
    if(p.frontStep)return kittenFrontLeg(leg,false,orange,fur,deep,solid,layers,ell,stroke);
    const {start,knee,foot,toe,near,raise,fore}=leg, color=near||raise?fur:deep;
    // 前臂和小腿的内外弧单独拟合，肘膝向相反方向折叠，腕部收细。
    if(p.drift||action==='run'||(braking&&t<.88)){
      // Contour each paw along shoulder/elbow/wrist or hip/knee/hock.
      const paw=5.25;
      const limb=[start,knee,foot,toe],widths=[fore?paw*1.58:paw*2.16,fore?paw:paw*1.31,paw*.78,paw*.86];
      solid(tube(limb,widths),color);
      for(let i=0;i<3;i++)solid(circle(limb[i],widths[i]),color);
      if((braking&&fore&&p.skid>.02)||p.drift&&fore){
        const reveal=(p.skid||leg.up)*max(0,front)*(.6+.4*leg.up);
        shapePaw(leg,paw/5.25*(.7+.13*(p.skid||0)),side>=0?-.18-.42*leg.up:PI+.18+.42*leg.up,reveal);
        solid(leg.palm.path,orange?'#ffca80':color);
        layers.push(()=>pawDetails(ctx,leg,orange,!near));
        return;
      }
      const angle=side*clamp((toe[1]-foot[1])*.055,-.32,.44);
      solid(ell(toe[0]+side, toe[1],paw*(1.03+.23*abs(side)),paw*.91,angle),orange?'#ffca80':color);
      return;
    }
    const a=Math.atan2(toe[1]-start[1],toe[0]-start[0]),dx=cos(a),dy=sin(a);
    const len=hypot(toe[0]-start[0],toe[1]-start[1]);
    const offset=clamp((knee[1]-start[1])*dx-(knee[0]-start[0])*dy,-6,6);
    const bend=offset*clamp(len/16),radius=zoom*(fore?8.6:12);
    const w=zoom*(raise?6.1:5.3),b=path();
    const pos=(x,y)=>[start[0]+dx*x-dy*y,start[1]+dy*x+dx*y];
    // 通过肘、腕、掌三段间的切线控制足尖弯曲，保持步幅变化时的连续轮廓。
    if(raise>.001){
      const arm=path(),ex=toe[0],ey=toe[1],nx=-dy,ny=dx;
      arm.moveTo(start[0]+nx*7.4,start[1]+ny*7.4);
      arm.quadraticCurveTo(knee[0]+nx*5.8,knee[1]+ny*5.8,ex+nx*w*.88,ey+ny*w*.88);
      arm.lineTo(ex-nx*w*.88,ey-ny*w*.88);
      arm.quadraticCurveTo(knee[0]-nx*5.7,knee[1]-ny*5.7,start[0]-nx*7.4,start[1]-ny*7.4);
      arm.closePath();
      solid(arm,fur);solid(circle(toe,w*1.04),orange?'#ffc27b':fur);
      return;
    }
    const splay=leg.sign*front,flip=side>=0?1:-1;
    const sign=abs(side)>.56?flip:splay;
    const P=(x,y)=>[start[0]+dx*x-dy*y*sign,start[1]+dy*x+dx*y*sign];
    const bend1=sign*bend;
    const B=fore?clamp(bend1,-4.2,4.2):clamp(bend1,-6,2);
    const lifts=clamp((113-toe[1])/11)*(1-raise);
    const toeLead=clamp((len-7)/11)*(1-raise)*abs(side);
    const knuckle=fore?B:1.4;
    if(leg.lifted>.68){
      const sideSign=side<0?-1:1;
      const lift=leg.lifted;
      const x1=start[0],y1=start[1],x2=toe[0],y2=toe[1];
      const reach=(x2-x1)*.46;
      const arm=path();arm.moveTo(x1,y1-6.7);
      arm.bezierCurveTo(x1+reach*.84,y1-5.5*lift,x2-sideSign*1.5,y2-20*lift,x2+5.4*sideSign,y2-.2);
      arm.bezierCurveTo(x2+6*sideSign,y2+7,x2-4*sideSign,y2+7.3,x2-4.7*sideSign,y2+.8);
      arm.bezierCurveTo(x2-6*sideSign,y2-6*lift,x1+reach,y1+10,x1,y1+7);
      arm.closePath();solid(arm,color);
      if(orange)layers.push(()=>{ctx.save();ctx.clip(arm);fill(ell(x2,y2+2,5.2,3.4),'#ffca80');pop()});
      return;
    }
    b.moveTo(...P(-1,-radius));
    if(fore){
      b.bezierCurveTo(...P(.46*len,-radius+B),...P(.63*len,knuckle-w-1.3*lifts),...P(len-.8,-w));
    }else{
      b.bezierCurveTo(...P(.36*len,-radius+B*.48),...P(.46*len,B-5.2),...P(len*.61,-4.55));
      b.quadraticCurveTo(...P(.80*len,-3.1),...P(len-.9,-w));
    }
    b.bezierCurveTo(...P(len+6.9,-w-1.5*toeLead),...P(len+6.91,w+1.3*toeLead),...P(len-.8,w+1.27*toeLead));
    if(fore){
      b.bezierCurveTo(...P(.61*len,3.7+B*.74+toeLead*3),...P(.4*len,radius+B),...P(0,radius));
    }else{
      b.bezierCurveTo(...P(.68*len,7.4+toeLead),...P(.65*len,6.7+toeLead),...P(.52*len,6.7));
      b.bezierCurveTo(...P(.30*len,8.3),...P(.3*len,radius-.5),...P(0,radius));
    }
    b.bezierCurveTo(...P(-radius,radius),...P(-radius,-radius),...P(-1,-radius));
    b.closePath();solid(b,color);
    if(!raise&&len>12&&!p.tucked&&abs(roll)<.16){
      const pawX=toe[0]+side*1.85, pawY=toe[1]+1;
      const tiltPaw=side*.43*lifts;
      solid(ell(pawX,pawY,5.04+abs(side)*1.76,4.15,tiltPaw),color);
    }
    if(orange)layers.push(()=>{
      const a=Math.atan2(foot[1]-knee[1],foot[0]-knee[0]);
      ctx.save();ctx.clip(b);tr(toe,a,zoom);fill(ell(1,0,4.5,5.7),'#ffca80');pop();pop();
      if(rest<.4&&!p.tucked&&len>17){ctx.save();ctx.clip(b);tr(knee,a);fill(ell(0,0,1.45,5.5),trim);pop();pop()}
    });

  }
  function drawTail(){
    const widths=tail.map((_,i)=>mix(6.1,4.86,i/(tail.length-1))*zoom*(1-.22*seat));
    const cut=tube(tail,widths);solid(cut,fur);solid(circle(tail.at(-1),widths.at(-1)),fur);
    if(orange)layers.push(()=>{
      ctx.save();ctx.clip(cut);
      ctx.lineCap='butt';
      for(let j=5;j<=29;j+=4)stroke(poly([tail[j-1],tail[j]]),trim,2*widths[j]+2);
      pop();fill(circle(tail.at(-1),widths.at(-1)),'#ffe3af');
    })
  }
  if(rest<.45)drawTail();
  // Keep the contour of the ears and cheeks in front of the passing tail.
  // Paint it before the body so the chin still blends into the chest.
  if(p.raisedTail&&opts.outline!==false)layers.push(()=>{
    for(let i=headStart;i<outlines.length;i++)stroke(outlines[i],white,opts.outline||4.4);
  });
  legs.filter(leg=>!leg.near&&!leg.raise).forEach(limb);
  // 连续的背线、胸腔、腹线和后腰。奔跑收腿时拱背，腾身时拉长。
  const span=hypot(chest[1]-rear[1],chest[0]-rear[0]);
  const A=Math.atan2(chest[1]-rear[1],chest[0]-rear[0]);
  const orientation=cos(A)<0?-1:1;
  const P=(u,v)=>[rear[0]+u*cos(A)-v*sin(A)*orientation,rear[1]+u*sin(A)+v*cos(A)*orientation];
  const rump=(17.6+seat*1.25+rest*.75)*zoom, breast=(16.3+seat*1.5+rest*1.4)*zoom;
  const arch=(action==='run'?.76*p.flex-1.8:-3.6-.85*p.flex)*abs(side)*(1-seat)*(1-rest), waist=(2.3+1.6*p.stretch)*abs(side)*(1-rest)*(1-seat);
  const back=path();
  back.moveTo(...P(0,-rump));
  back.bezierCurveTo(...P(span*.43,-rump-1.8),...P(span*.64,-breast-arch*1.75),...P(span,-breast));
  back.bezierCurveTo(...P(span+breast*1.24,-breast),...P(span+breast*1.22,breast),...P(span,breast));
  back.bezierCurveTo(...P(span*.67,breast+5.1-3*seat),...P(span*.32,rump-waist*1.36),...P(0,rump));
  back.bezierCurveTo(...P(-1.28*rump,rump),...P(-1.35*rump,-rump),...P(0,-rump));
  back.closePath();
  solid(back,fur);
  const neck=path();

  const N=[H[0]+10.45*side,H[1]+4],B=[H[0]-10.1*side,H[1]+2];
  neck.moveTo(...N);
  neck.bezierCurveTo(N[0]-side*4,N[1]+14,chest[0]+side*11,chest[1]+5,chest[0]+side*7,chest[1]+10);
  neck.lineTo(chest[0]-side*16,chest[1]-10);
  neck.bezierCurveTo(chest[0]-side*5,chest[1]-11,B[0]-side*1,B[1]+7,...B);
  neck.closePath();
  solid(neck,fur);
  if(abs(side)<.92)solid(tube([chest,H],[11*zoom,9.4*zoom]),fur);
  if(orange)layers.push(()=>{
    ctx.save();ctx.clip(back);tr(rear,roll,zoom);
    const s=side<0?-1:1;ctx.scale(s,1);
    for(let i=0;i<3;i++){
      tr([i*6-5,-17+(i===0?1:0)],-.4+i*.09);
      fill(new Path2D('M-2 0 Q-2.5 6 1 11 Q2 6 2 0 Q0 -2 -2 0'),trim);pop()
    }pop();pop();
    if(front>0){tr(chest,roll,zoom);fill(ell(1,3,10,10),'#ffcb83');pop()}
  });
  legs.filter(leg=>leg.near||leg.raise).sort((a,b)=>Number(a.fore)-Number(b.fore)).forEach(limb);
  if(seat>.3&&abs(side)>.2){
    const foot=legs.find(l=>!l.fore&&l.near&&!l.gesture);
    if(foot)solid(ell(foot.toe[0]+side*2,foot.toe[1]+1,7,4),fur);
    layers.push(()=>{
      tr(rear,roll,zoom);ctx.scale(side<0?1:-1,1);
      const edge=path();edge.moveTo(6,-10);edge.bezierCurveTo(-9,-13,-14,5,-7,11);
      ctx.globalAlpha=smooth(.25,.85,seat)*abs(side);stroke(edge,orange?'#c36623':'#454142',.98);ctx.globalAlpha=1;pop()
    });
  }
  if(g?.mat)layers.push(()=>drawSeatedPaw(ctx,g,orange,fur));
  if(rest>=.45)drawTail();
  const fx=cos(p.look),fz=sin(p.look);
  const ears=[];
  const headScale=zoom*(1.195-.081*abs(fx)-.084*rest-.035*p.stretch);
  const width=22.7,height=19.9;
  const headMatrix=new DOMMatrix().translate(...H).rotate(headTilt*180/PI).scale(headScale);
  function place(b){const m=path();m.addPath(b,headMatrix);return m}
  const profile=abs(fx)>.87,fac=fx<0?-1:1;
  const headStart=outlines.length;
  if(p.frontal){
    kittenFrontHead(p,orange,fur,place,solid,ears);
  }else{
    let skull;
    if(profile){
      const face=new Path2D('M-21 0C-21 -13 -12 -20 0 -19.5C10 -19 18 -12 19 0C19 6 25 3 23 9Q20 18 4 18C-8 18 -14 16 -19 10Q-23 8 -20 6Q-24 4 -21 0Z');
      skull=path();skull.addPath(face,new DOMMatrix().scale(fac,1));
    }else{
      skull=new Path2D('M-22.4 1 C-22.4 -11 -14 -18.2 0 -18.2 C14 -18.2 22.4 -11 22.4 1 Q24.6 4 22.1 5.7 Q23.5 8.4 20 9.2 C16 15.9 7.8 18.6 0 18.6 C-7.8 18.6 -16 15.9 -20 9.2 Q-23.5 8.4 -22.1 5.7 Q-24.6 4 -22.4 1 Z');
    }
    for(const sign of [-1,1]){
      const twitch=p.earSweep?p.earSweep*.52:g?g.ears*(sign===-g.dir?1:.53):(action==='idle'||action==='sit')&&sign===1?windowed(t,.26,.34,.39,.49):0;
      const dx=(action==='run'?-fx*4.6:-fx*4*(p.earSweep||0))+sign*(profile?7.5:16.8)-fx*2+sign*(rest*4+p.bliss*1.1+twitch*3);
      const dy=(action==='run'?1.2*abs(fx):0)+(profile?-30.9:-30.2)+(sign===-1?-1.1:1)+rest*8+twitch*5+p.stretch*4+p.mew*3.8;
      const b=path();b.moveTo(sign*(profile?16:21),-4);
      b.quadraticCurveTo(sign*(profile?17:25),-16,dx+sign*2.6,dy+3.3);
      b.quadraticCurveTo(dx,dy-2.6,dx-sign*3,dy+1.6);
      b.quadraticCurveTo(dx-sign*8,-27,profile?-sign*5:sign*.9,-14);
      b.lineTo(sign*2,-5);b.closePath();ears.push([dx,dy]);
      solid(place(b),profile&&sign*fx>0?deep:fur);
    }
    solid(place(skull),fur);
  }
  if(opts.outline!==false){
    ctx.strokeStyle=white;ctx.fillStyle=white;ctx.lineWidth=opts.outline||4.4;
    for(const b of outlines){ctx.stroke(b);ctx.fill(b)}
  }
  layers.forEach(run=>run());
  tr(H,headTilt,headScale);
  // 脸部视角随身体旋转，侧面只露出一只眼睛。
  if(!p.frontal&&fz>-.38&&orange&&!profile){
    for(const [i,[x,y]] of ears.entries()){
      const s=i?1:-1;
      if(fz<.25&&fx*s<0)continue;
      const ear=path();ear.moveTo(x,y+6);ear.quadraticCurveTo(x+s*2,-21,s*(10+6*abs(fz)),-14);
      ear.lineTo(s*(2+6*abs(fz)),-17);ear.closePath();fill(ear,orange?'#e67349':'#383138');
    }
  }
  if(orange){
    for(let i=-1;i<=1;i++) {
      tr([i*5+fx*3,-16+abs(i)],.1*i-.16*fx);
      fill(new Path2D('M-1.9 0Q-2.1 6 0 9Q2 6 1.9 0 Q0 -1 -1.9 0'),trim);pop();
    }
    for(let i of [-1,1])if(abs(fx)<.5||i*fx<0){
      for(let j=0;j<2;j++)fill(ell(i*(19-j*1.35),3+j*4,3.25,.96,-.3*i),trim);
    }
  }
  if(fz>-.12) {
    const blink=(braking&&((t>=.063&&t<.16)||(t>=.63&&t<.735)))||(action==='fall'&&((t>.06&&t<.13)||(t>.805&&t<.91)))||(action==='idle'&&t>.7&&t<.786)||(action==='sit'&&t>.6&&t<.7);
    const closed=g?.closed||p.asleep||p.bliss>.2||p.mew>.45||p.stretch>.66||blink;
    const faceCenter=fx*(profile?12.8:11.95);
    for(const sign of [-1,1]){
      if(abs(fx)>.87&&sign*fx>0)continue;
      const ex=p.frontal?fx*11+sign*10.45:faceCenter+sign*(9.05*max(.055,fz)),ey=(p.frontal?.65:1.55)-p.mew*3-p.rise*1.8+p.dip*2+(g?.eyeY||0);
      const w=6.66*max(.48,1-.29*fx*fx-.26*max(0,sign*fx));
      if(closed){
        const arc=path();arc.moveTo(ex-w*.83,ey);
        arc.quadraticCurveTo(ex,ey+((p.asleep||blink)?5.2:-7),ex+w*.83,ey);
        stroke(arc,orange?black:gold,1.85)
      }else if(p.impact>.58){
        // A wide spiral stays legible even at the small desktop cursor size.
        tr([ex,ey],sign*q*2);
        const spiral=path();
        for(let i=0;i<=50;i++){
          const a=i*TAU*1.42/50,r=.48+6.28*i/50;
          spiral.lineTo(cos(a)*r,sin(a)*r);
        }
        stroke(spiral,orange?'#512512':'#ffc334',2.24);pop()
      }else if(p.frontal){
        const pupil=ex+fx*.85+(g?.eyeX||0);
        fill(ell(ex,ey,6.42,6.98),orange?'#fff0c5':'#ffb51c');
        fill(ell(pupil,ey+.77*(p.dip-p.rise),4.69,5.12),black);
        fill(ell(pupil-1.65,ey-2.48,1.29,1.34),white);
      }else{
        fill(ell(ex,ey,w,6.92),gold);fill(ell(ex+fx*.73+(g?.eyeX||0),ey+1.4*(p.dip-p.rise)+(g?.eyeY||0),w*(orange?.71:.673),4.67),black);
        if(orange&&w>3.8)fill(ell(ex-w*.2,ey-2.35,.92,1.02),white);
      }
    }
    const nose=fx*19.5;
    if(p.frontal&&p.mew<.22&&!g?.mouth){
      tr([fx*14,8]);
      if(orange)fill(ell(0,2,7.2,4.5),'#ffd391');
      fill(new Path2D('M-2.3 -.5 C-2.4 -1.8 2.4 -1.8 2.3 -.5 Q0 3.5 -2.3 -.5Z'),orange?'#613323':'#aa7778');
      stroke(new Path2D('M-3.7 2.8 Q-1.4 4.8 0 1.5 Q1.4 4.8 3.7 2.8'),orange?'#894723':'#68515a',.9);
      pop();
    }else if(!p.frontal&&orange&&abs(fx)<.95) {
      if(orange&&p.mew<.26)fill(ell(nose,10,6.2,4),'#ffcc85');
      const b=path();b.moveTo(nose-2.1,7);b.quadraticCurveTo(nose,5.8,nose+2.1,7);b.quadraticCurveTo(nose,11,nose-2.1,7);
      fill(b,orange?'#55302b':'#ea9991');
    }
    if(g?.mouth)drawYawn(ctx,fx*15,g);
    if(p.mew>.15) {
      tr([fx*15,11],0,p.mew);fill(ell(0,0,7.2,7.6),'#972d3d');fill(ell(0,3.9,5.3,3.6),'#ff848d');
      for(const s of [-1,1])fill(poly([[s*5.4,-4.6],[s*2.5,-5.8],[s*3.4,-1.3]],true),white);
      pop()
    }
  }
  if(!p.frontal&&fz>.15&&orange) {
    const jaw=path();jaw.ellipse(0,0,width-.2,height-1.7,0,.5,2.65);stroke(jaw,'#df7c2c',.85)
  }
  pop();
  if(g?.limbs.length&&!g.mat)drawSeatedPaw(ctx,g,orange,fur);
  if(g?.lick&&fz>-.12){
    tr(H,headTilt,headScale);
    const x=fx*15;
    const tongue=new Path2D();
    tongue.moveTo(x-2.8,10);
    tongue.bezierCurveTo(x-3.2,11+7*g.lick,x+3.9,11+7*g.lick,x+2.8,10);
    fill(tongue,'#ff8a93');
    pop();
  }
  if(g?.fly)drawButterfly(ctx,g,t);
  if(bones){
    const node=(v,col)=>{fill(circle(v,1.65),'#fff');stroke(circle(v,1.5),col,.52)};
    const chain=(vs,col)=>{line(vs,'#0008',1.85);line(vs,col,1.14);vs.forEach(v=>node(v,col))};
    chain([H,chest,rear,tail[0]],'#f8c54f');
    chain(tail.filter((v,i)=>!(i%2)),'#b597ff');
    for(const leg of legs)chain([leg.fore?chest:rear,leg.start,leg.knee,leg.foot,leg.toe],leg.sign<0?'#ff6592':'#65d4ff');
    tr(H,headTilt,headScale);
    for(let i=0;i<2;i++)chain([[0,0],[(i?1:-1)*12,-12],ears[i]],'#8dffca');
    pop()
  }
  drawPetCues(ctx,p,headScale,'MEOW!',{tr,pop,poly,ell,path,fill,stroke,line});
  ctx.restore();
}

function drawPetCues(ctx,p,headScale,call,{tr,pop,poly,ell,path,fill,stroke,line}){
  const {head:H,q,side,t,action}=p,white='#fffefa',black='#121012';
  if(p.asleep){
    tr([H[0]+19,H[1]-38+2*sin(q)],-.18);
    for(let i=0;i<2;i++){
      tr([i*9,-i*12],0,.66+i*.27);
      const z=poly([[-4,-5],[4,-5],[-4,5],[4,5]]);stroke(z,white,4);stroke(z,black,1.85);pop()
    }pop()
  }
  if(p.mew>.04){
    const x=clamp(H[0]-13,34,126),y=max(16,H[1]-53);
    tr([x,y],-.07,.4+.6*p.mew);ctx.globalAlpha=clamp(p.mew*2);
    for(let i=1;i<3;i++){const c=ell(9+4*i,8+6*i,3.6-i*.7);fill(c,white);stroke(c,black,1.35)}
    let b=ell(0,0,32,12);fill(b,white);stroke(b,black,1.85);
    ctx.fillStyle=black;ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='900 14.5px "Arial Rounded MT Bold",sans-serif';ctx.fillText(call,0,.75);
    pop()
  }
  if(p.bliss>.04){
    for(let i=0;i<2;i++){
      tr([H[0]+(side<0?-1:1)*(28+i*6),H[1]-18-i*13+sin(2*q+i)*2],-.25,p.bliss*(i?.84:.65));
      const b=new Path2D('M0 -2 C-6 -10 -15 0 0 9 C15 0 6 -10 0 -2');stroke(b,white,3);fill(b,'#ffbb26');pop()
    }
    for(let i of [-1,1]){
      for(let j=0;j<2;j++){
        const x=80+i*(48+4*j+2*sin(q*5)),b=path();
        b.moveTo(x,83);b.quadraticCurveTo(x+i*3.6,93,x,103);stroke(b,'#646464a0',1.2);
      }
    }
  }
  if(p.impact>.05){
    const cx=clamp(H[0],46,114),cy=max(17,H[1]-43*headScale);
    const star=poly(Array.from({length:10},(_,k)=>{
      const a=k*PI/5-PI/2,r=k%2?3.95:8.65;
      return [cos(a)*r,sin(a)*r];
    }),true);
    for(let i=0;i<3;i++){
      const a=2*q+TAU*i/3,z=sin(a);
      const glow=p.impact*(.9+z*.16);
      tr([cx+cos(a)*32,cy+6*z],.36*sin(a*2),glow);
      stroke(star,white,4);fill(star,'#ffbf22');stroke(star,'#e99309',.9);pop();
    }
  }
  if(action==='load'){
    tr([H[0],H[1]-18],q);for(let i=0;i<10;i++){
      ctx.rotate(TAU/10);line([[0,5],[0,8]],'rgba(255,255,255,'+(i+1)*.1+')',1.9)
    }pop()
  }
  if(p.rise+p.dip>.14){
    const k=p.rise+p.dip,xx=80+(side<0?-1:1)*56,yy=78+(p.dip-p.rise)*28;
    ctx.globalAlpha=k*.86;
    for(const i of [-1,1]){
      const x=xx+i*2.8,dy=(p.dip?1:-1)*(i<0?9:5.7);
      const lines=[[x,yy+dy*.56],[x,yy-dy]];
      line(lines,white,3.2);line(lines,'#dc9c16',1.45);
    }
  }
  // Contact sparks radiate from the pointer, never from the belly.
  if(p.paw>.77 && t>=.32 && t<.64){
    const u=clamp((t-.33)/.31),[x,y]=p.target;
    ctx.globalAlpha=1-u;
    for(let i=-2;i<=2;i++){
      const a=p.angle+i*.66,r=8.5+u*6,ex=cos(a),ey=sin(a);
      const pts=[[x+ex*r,y+ey*r],[x+ex*(r+4.6),y+ey*(r+4.6)]];
      line(pts,white,3.6);line(pts,'#ecac21',2.15);
    }
  }
}
