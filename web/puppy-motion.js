// Spaniel rig. Author in nose / dog's left / height coordinates, then
// project the bones once. Clip names and pointer anchors are the desktop ABI.
function puppyPose(action,dir,t,golden=false){
  const q=t*TAU,angle=dir*PI/4,side=cos(angle),front=sin(angle);
  const w=(a,b,c,d)=>windowed(t,a,b,c,d);
  const blend=(v,to,k)=>v.map((x,i)=>mix(x,to[i],k));
  const p={action,t,q,angle,side,front,look:angle,headTilt:0,seat:0,rest:0,zoom:1,
    lift:0,pant:0,earBounce:0,earLag:0,paw:0,impact:0,stretch:0,bliss:0,
    asleep:false,rise:0,dip:0,mew:0,gesture:{},legs:[],
    target:[[140,118],[138,132],[80,137],[22,132],[20,118],[22,28],[47,22],[138,28]][dir]};
  const g=p.gesture;
  let C=[16,0,32],R=[-18,0,31],H=[31,0,54];
  let wag=3*q,wagWidth=18,carry=22,length=31,bank=0,roll=0;
  for(const fore of [false,true])for(const sign of [-1,1]){
    const near=abs(side)<.01?fore===(front>0):side*sign<0;
    p.legs.push({sign,fore,near,pad:[fore?19:-18,sign*(fore?10.5:11.5),0],
      raise:0,gesture:0,press:0,skating:0,fold:0});
  }
  const sit=k=>{
    p.seat=k;
    C=blend(C,[6,0,35],k);R=blend(R,[-13,0,13],k);H=blend(H,[13,0,60],k);
    for(const l of p.legs)l.pad=blend(l.pad,[l.fore?14:-5,l.sign*(l.fore?9:15),0],k);
    carry=mix(carry,5,k);length=mix(length,35,k);
  };
  const bow=(k,sniff=0)=>{
    C=blend(C,[12,0,13],k);R=blend(R,[-21,4*sin(wag),36],k);
    H=blend(H,[30,0,30-5*sniff],k);
    for(const l of p.legs){
      l.pad=blend(l.pad,[l.fore?45:-24,l.sign*(l.fore?14:12),0],k);
      l.fold=k*(l.fore?1:.25);
    }
    p.headTilt+=side*(.15+.35*sniff)*k;carry=mix(carry,31,k);
    wagWidth+=10*k;length-=6*k;
  };
  // A diagonal trot with a short breakover at the wrist. The pad travels
  // linearly under load. Only the airborne half of the step swings forward.
  function trot(){
    const bounce=.5-.5*cos(2*q-.48);
    C=[16,1.7*sin(q),30+5*bounce];R=[-18,-2*sin(q),31-1.9*cos(2*q-.95)];
    H=[32,2.3*sin(q-.4),52-3.6*cos(2*q-1.1)];
    for(const l of p.legs){
      const {fore,sign}=l;
      const u=(t+(fore?0:.46)+(sign>0?.5:0))%1;
      const air=clamp((u-.52)/.48),arc=sin(PI*air);
      const stride=1-2*min(u/.52,1)+2*ease(air);
      l.pad[0]+=(fore?14:13)*stride-(fore?3:1)*arc;
      l.pad[2]=(fore?16:11)*arc*(1+.25*cos(PI*air));
      l.fold=arc;l.press=sin(PI*clamp(u/.52));
    }
    p.headTilt=.054*side*sin(2*q-.9)+.049*sin(q);
    p.earBounce=.21+.28*sin(2*q-1.8);p.pant=.6+.18*sin(2*q-1.3);
    wag=2*q;carry=19;
  }
  // Rotary gallop. Each paw has a distinct contact instant. Haunches
  // compress under the body, then kick through as the chest leads the jump.
  function bound(){
    const flight=.5+.5*cos(q),gather=.5-.5*cos(q-.54);
    p.lift=13*flight;
    C=[18-5*gather,1.8*sin(q),28+p.lift+3*cos(q+.98)];
    R=[-20+7*gather,-1.7*sin(q),31+p.lift-3*cos(q+.98)];
    H=[34-6*gather,2*sin(q),46+p.lift+5*cos(q+.45)];
    for(const l of p.legs){
      const {fore,sign}=l;
      const u=(t+1-(fore?.115:.47)-(sign===1?.115:0))%1;
      const down=fore?.27:.25;
      const a=clamp((u-down)/(1-down)),arc=sin(PI*a);
      const swing=fore?ease((a-.21)/.64):ease((a-.18)/.62);
      const stride=1-2*clamp(u/down)+2*swing;
      l.pad[0]=(fore?17:-19)+(fore?25:24)*stride+(fore?-5:4)*arc;
      l.pad[2]=arc*(fore?27:24)+p.lift*smooth(0,.23,a)*(1-smooth(.84,1,a));
      l.fold=arc;l.press=sin(PI*clamp(u/down));
    }
    p.headTilt=side*(.08+.16*sin(q-.5));
    p.earBounce=.8+.47*cos(q-1.17);p.earLag=.16*sin(q-.95);
    p.pant=.92+.08*sin(q);wag=q;carry=5-8*sin(q-.85);wagWidth=10;length=37;
  }
  function skid(turn,corner){
    const load=w(0,.24,.48,.9),swing=w(.04,.34,.48,.93)-.21*w(.57,.79,.8,1);
    const recoil=w(.28,.52,.6,.95),rise=w(.58,.78,.81,.98);
    const over=turn*swing,slide=corner?26:31;
    p.skidPhase=t;p.drift=corner?turn:0;p.slideAxis=[turn*front,-turn*side];
    if(corner||t<.24){
      bound();
      const f=corner?w(0,.22,.69,1):smooth(0,.22,t);
      C=blend(C,[16,0,32],f);R=blend(R,[-18,0,31],f);H=blend(H,[31,0,54],f);
      for(const l of p.legs){
        l.pad=blend(l.pad,[l.fore?19:-18,l.sign*(l.fore?10.5:11.5),0],f);
        l.fold*=1-f;l.press*=1-f;
      }
      p.lift*=1-f;p.pant*=1-f;p.earBounce*=1-f;p.headTilt*=1-f;
      length=mix(length,31,f);carry=mix(carry,22,f);
    }
    C[0]-=7*load;C[1]-=turn*load*4;C[2]-=load*(corner?8:12)-rise*4;
    R[0]+=swing*(corner?8:16);R[1]+=over*slide;R[2]-=load*6+recoil*(corner?2:13);
    H[0]-=8*load;H[1]-=turn*load*7;H[2]+=-11*load+11*recoil+rise*5;
    for(const l of p.legs){
      const {fore,sign}=l;
      const scrabble=sin(q*(corner?1.5:3)+sign*1.4);
      const skid=load*(corner&&sign===turn?.55:1);
      l.pad[0]+=fore?skid*(22+6*scrabble):swing*(18+sign*turn*7);
      l.pad[1]+=fore?skid*(sign*7-turn*5):over*(slide+5);
      l.pad[2]+=(fore?8:6)*max(0,scrabble)*recoil;
      l.skating=skid;l.press+=skid;l.fold+=skid*(fore?.24:.75);
    }
    p.headTilt+=over*.31-side*recoil*.32;
    p.look+=.14*over;p.earBounce+=.82*w(.04,.21,.28,.58);p.pant+=rise*.68;
    bank=over*13;carry+=10*recoil;length-=9*load;wag=2*q;
  }
  function pounce(){
    const both=action==='both',coil=w(0,.12,.14,.29),push=w(.1,.34,.47,.95);
    const hop=w(.12,.27,.31,.52),land=w(.3,.45,.52,.83),high=max(0,-front);
    p.paw=push;
    const lead=action==='left'?1:-1;
    const lean=both?0:lead*push;
    p.lift=(both?13:6)*hop*(1-.86*high)+10*high*push;
    C=[16+10*push,5*lean,32-7*coil-10*land+22*high*push+p.lift];
    R=[-18+12*push,-5*lean,31-9*coil+4*hop+p.lift*.58];
    H=[31+6*push,4*lean,54-8*coil-10*land+6*high*push+p.lift];
    for(const l of p.legs){
      if(l.fore&&(both||l.sign===lead))l.raise=push;
      l.pad[0]+=push*(l.fore?12:6);l.pad[2]+=hop*(l.fore?13:7)+high*push*9;
      l.fold=coil+hop;l.press=land;
    }
    p.headTilt=side*(.23*land-.25*high*push)+lean*.095;
    p.earBounce=.71*hop+.3*land;carry+=9*coil;wag=2*q;
  }
  // All five random activities start and finish on the same haunches.
  // Let the ears trail the head and the shoulders trail the ears.
  function downtime(){
    const active=w(.03,.2,.76,.965);
    sit(action==='knead'?1-active:1);
    if(action==='groom'){
      const shake=w(.13,.29,.66,.86),beat=5*q;
      const turn=sin(beat)*shake;
      H[1]+=13*turn;H[2]-=9*active;C[1]+=6*sin(beat-.97)*shake;
      R[1]+=2*sin(beat-1.8)*shake;
      p.look+=.44*turn;p.headTilt=.56*turn-.14*side*active;
      p.earBounce=.48*shake;p.earLag=.84*sin(beat-1.51)*shake;
      g.closed=shake>.13;g.splash=shake;p.pant=w(.74,.84,.88,.96);
      wag=4*q;
    }else if(action==='scratch'){
      const scratch=w(.12,.27,.71,.86),kick=.5+.5*sin(5*q-.7);
      const near=side>.01?-1:1;
      H[0]-=7*active;H[1]+=5*near*active;H[2]-=(10-3*kick)*active;
      C[1]-=4*near*active;
      p.headTilt=side*(-.39+.12*kick)*active;
      g.closed=scratch>.14;p.pant=scratch*.73;
      for(const l of p.legs)if(!l.fore&&l.sign===near){
        l.pad=blend(l.pad,[H[0]-11,near*21,H[2]-19+14*kick],scratch);
        l.gesture=scratch;l.fold=.9*scratch;
      }
      p.earLag=.38*scratch*(kick-.5);wag=4*q;
    }else if(action==='watch'){
      // A tennis ball drops, gets a nose bump, then bounces twice.
      const d=side<0?-1:1;
      const arcs=[[.03,.29,62,4,106,0],[.29,.59,4,52,0,56],
                  [.59,.79,52,57,0,23],[.79,.93,57,65,0,9]];
      const arc=arcs.find(a=>t>=a[0]&&t<a[1]);
      if(arc){
        const [a,b,start,end,fall,bounce]=arc,u=(t-a)/(b-a);
        const x=mix(start,end,u),z=fall*(1-u*u)+4*bounce*u*(1-u);
        g.ball=[80+d*(54+x*.15),108-z*.83,w(.03,.12,.82,.93)];
        if(golden){
          g.catchBall=w(.22,.29,.8,.93);
          g.ball[2]=w(.03,.12,.89,.93);
        }
        g.eyeY=clamp(2.4-.07*z,-3,2);
        g.eyeX=1.3;
        p.look-=front*d*.25*active;
      }
      const bump=w(.16,.29,.31,.45);
      H[0]+=15*bump;H[2]-=26*bump;C[0]+=8*bump;C[2]-=12*bump;
      p.headTilt=d*(.28*bump-.32*w(.34,.43,.49,.6)+.13*w(.7,.78,.82,.92));
      p.pant=golden?0:.73*w(.49,.67,.83,.94);
      for(const l of p.legs)if(l.fore&&l.near){
        const pat=w(.42,.55,.6,.75);
        l.pad[0]+=17*pat;l.pad[2]+=18*pat;l.fold=pat;l.gesture=pat;
      }
      wag=5*q;
    }else if(action==='knead'){
      const dig=w(.12,.27,.74,.91);
      bow(dig,.64);wag=5*q;
      const beat=4*q-.27;
      C[1]+=3.8*sin(beat)*dig;H[1]+=4.4*sin(beat-.67)*dig;
      H[0]-=6*dig;H[2]+=(6+2*cos(beat*2))*dig;
      for(const l of p.legs)if(l.fore){
        const a=beat+(l.sign>0?PI:0);
        l.pad[0]-=(14+17*sin(a))*dig;l.pad[2]+=15*max(0,-cos(a))*dig;
        l.gesture=dig;l.fold=dig*.7;
      }
      g.dig=dig;
    }else{
      const inhale=w(.11,.39,.62,.85),yawn=w(.22,.43,.57,.77);
      H[0]-=9*inhale;H[2]+=7*inhale-8*w(.68,.8,.83,.95);C[2]+=4*inhale;
      p.headTilt=-side*.57*yawn+.16*side*w(.64,.75,.81,.93);
      g.closed=inhale>.28;g.mouth=yawn;g.yawn=yawn;
      wag=2*q;wagWidth*=1-.8*inhale;
    }
  }
  function nap(){
    const wake=action==='wake',sleep=action==='sleep';
    if(!wake)sit(1);
    const low=sleep?1:wake?1-smooth(.24,.89,t):smooth(.08,.76,t);
    const chin=sleep?1:wake?1-smooth(.04,.51,t):smooth(.33,.94,t);
    p.rest=low;p.asleep=sleep||(wake?t<.13:t>.74);
    C=blend(C,[13,0,12+sin(q)],low);R=blend(R,[-19,0,11],low);
    H=blend(H,[27,0,22+.7*sin(q)],chin);p.headTilt=.12*side*chin;
    for(const l of p.legs){
      l.pad=blend(l.pad,[l.fore?39:-15,l.sign*(l.fore?11:16),0],low);
      l.fold=low;
    }
    carry=mix(carry,-8,low);length=mix(length,36,low);wagWidth*=1-.97*low;
    if(wake){
      p.earBounce=w(.13,.33,.34,.64)*.46;
      p.headTilt-=side*.22*w(.22,.41,.55,.88);
    }
  }
  switch(action){
    case 'walk':trot();break;
    case 'run':bound();break;
    case 'driftLeft':case 'driftRight':case 'brake':case 'brakeRight':
      skid(action.endsWith('Right')?-1:1,action.startsWith('drift'));break;
    case 'left':case 'right':case 'both':pounce();break;
    case 'groom':case 'scratch':case 'watch':case 'knead':case 'yawn':downtime();break;
    case 'sleep':case 'lie':case 'wake':nap();break;
    case 'scrollUp':{
      const k=w(0,.35,.54,.98);
      p.rise=k;sit(k);
      C[2]+=10*k;H[2]+=9*k;H[0]-=6*k;
      for(const l of p.legs)if(l.fore){
        l.pad[2]+=k*(27+3*l.sign);l.pad[0]+=11*k;l.fold=k;l.gesture=k;
      }
      p.headTilt=-.41*side*k;p.earBounce=.28*k;p.pant=.56*k;wag=2*q;break;
    }
    case 'scrollDown':
      p.dip=w(0,.38,.59,.98);bow(p.dip,1);
      H[1]+=5*p.dip*sin(q);H[2]+=p.dip*sin(q*2)*2;wag=2*q;break;
    case 'stretch':{
      const k=w(.02,.34,.72,.99);wag=4*q;
      bow(k);p.pant=.93*k;H[2]+=3*k*sin(wag-.5);
      R[1]+=5*k*sin(wag-.9);p.headTilt+=.11*k*sin(wag);break;
    }
    case 'purr':{
      const chase=w(0,.21,.8,1),turn=TAU*smooth(.08,.93,t);
      trot();p.angle+=turn;
      C[1]+=9*chase;R[1]+=10*chase;H[1]+=24*chase;H[0]-=19*chase;
      H[2]-=9*chase;p.look=p.angle-1.02*chase;p.headTilt=.27*chase;
      for(const l of p.legs){
        l.pad[1]+=8*chase;l.pad[0]+=8*chase*sin(4*q+l.sign*1.55);
        l.pad[2]+=chase*8*max(0,cos(4*q+l.sign*1.55));
      }
      bank=20*chase;length-=13*chase;p.pant=.95*chase;
      wag=5*q;wagWidth=12;break;
    }
    case 'roll':{
      const belly=w(.01,.24,.75,.99);
      roll=TAU*smooth(.01,.98,t);
      C[2]-=11*belly;R[2]-=10*belly;H[2]-=23*belly;
      p.headTilt=.49*sin(roll);p.earBounce=.55*belly;
      p.belly=.5-.5*cos(roll);g.closed=belly>.3;carry-=14*belly;
      for(const l of p.legs){
        l.pad[0]+=belly*(l.fore?-2:2)*sin(2*q);
        l.pad[2]+=belly*(3+3*sin(2*q+l.sign));l.fold=belly;
      }
      break;
    }
    case 'fall':{
      const dizzy=w(.02,.19,.74,.96);
      sit(dizzy);H[1]+=12*dizzy*cos(2*q);H[2]-=dizzy*(8+5*sin(2*q));
      C[1]+=6*dizzy*cos(2*q-.71);p.headTilt=dizzy*.46*cos(2*q+.51);
      p.impact=dizzy;p.earLag=dizzy*.44*sin(2*q);wagWidth*=1-dizzy;break;
    }
    case 'meow':{
      const bark=w(.04,.15,.18,.35)+w(.38,.49,.54,.77);
      H[0]-=8*bark;H[2]+=9*bark;C[2]+=7*bark;
      for(const l of p.legs)if(l.fore)l.pad[2]+=7*bark;
      p.mew=bark;p.headTilt=-.52*side*bark;p.earBounce=.66*bark;
      p.pant=.56*w(.63,.76,.84,.98);wag=4*q;break;
    }
    case 'load':case 'sit':case 'idle':{
      const sitting=action==='sit',wait=action==='load';
      if(sitting||wait)sit(wait?1:smooth(.01,.41,t));
      const curious=wait?sin(q):w(.12,.33,.56,.83);
      H[2]+=1.9*sin(q);C[2]+=1.2*sin(q);
      H[1]+=4*curious;p.look-=.12*curious*side;
      p.headTilt=(side<0?-1:1)*.31*curious;
      p.pant=.93*w(.13,.28,.61,.86);wag=wait?2*q:3*q;
      if(!sitting&&!wait)R[1]+=2.6*sin(wag-.4);
      break;
    }
    default:throw Error('Unknown puppy clip '+action);
  }
  // Retrievers stand taller. Keep the ground plane, sleep, and the pointer
  // anchors fixed while extending the stride and shifting weight into the chest.
  if(golden){
    const upright=(1-p.rest)*(1-p.paw)*(1-p.dip)*(1-(p.belly||0));
    const lengthen=upright*(1-p.seat);
    const bounce=action==='run'?2*cos(q-.2):action==='walk'?1.6*cos(q*2):0;
    R[0]-=3*lengthen;R[2]+=(4-bounce)*lengthen;
    C[0]+=2*upright;C[2]+=(5-bounce)*upright;
    H[0]+=2*upright;H[2]+=(5-bounce)*upright;
    p.earBounce*=.74;p.earLag*=.84;
    for(const l of p.legs){
      l.pad[0]*=1+.13*lengthen;l.pad[1]*=1+.07*upright;
      if(l.gesture&&action==='scratch')l.pad[2]+=5*upright;
    }
    carry-=6*upright;wagWidth+=4*upright;length+=6;wag-=.35;
    if(action==='idle'||action==='sit')p.pant=.65+.23*sin(2*q);
  }
  const sx=p.side=cos(p.angle),sz=p.front=sin(p.angle);
  const project=([f,l,h])=>[80+sx*f+sz*l,117+.295*(sz*f-sx*l)-h];
  p.chest=project(C);p.rear=project(R);p.head=project(H);
  // At the back-facing click the viewer sees the paw over the shoulder.
  // Move the shoulder with it, maintaining reach without a rubber foreleg.
  if(front<-.1&&p.paw){
    const dx=(p.target[0]-80)*.33*p.paw;
    p.head[0]+=dx*.45;p.chest[0]+=dx;
  }
  p.tail=Array.from({length:31},(_,i)=>{
    const u=i/30,swish=sin(wag-u*(golden?1.94:1.35));
    const sweep=(wagWidth*swish+bank+sz*12)*u;
    const tip=carry*u+sin(PI*u)*(1-p.rest)*(golden?3:6)+swish*u*wagWidth*.58;
    const tail=project([R[0]-7-length*u*(1-.21*swish*swish)*(1-.32*p.rest),
      R[1]+sweep*(1-p.rest),R[2]-1+tip]);
    // Foreshortening on head-on views, and a flat tail along the ground in sleep.
    tail[0]+=sz*(1-p.rest)*u*7;
    tail[1]+=p.rest*u*2;
    // Perspective shortens a sideways sweep as the plume turns toward us.
    if(golden)tail[1]+=u*7*sin(PI*u)*(1-p.rest);
    const x=tail[0]-80;
    if(abs(x)>58)tail[0]=80+Math.sign(x)*(58+11*Math.tanh((abs(x)-58)/11));
    return tail;
  });
  for(const l of p.legs){
    const {fore,sign,pad,fold,raise}=l;
    const root=fore?C:R;
    const ankle=[pad[0]-(fore?2.6:5.6),pad[1],pad[2]+(fore?4:6)];
    const joint=[root[0],root[1]+sign*(fore?9:10),root[2]-1];
    const knee=blend(joint,ankle,fore?.57:.46);
    knee[0]+=(fore?-1:1)*((fore?2.8:6.8)+fold*5.7);
    knee[2]+=3*fold;
    function limbPoint([f,lateral,h]){
      const z=h-root[2];
      return project([f,lateral*cos(roll)-z*sin(roll),root[2]+z*cos(roll)+lateral*sin(roll)]);
    }
    l.start=limbPoint(joint);l.knee=limbPoint(knee);l.foot=limbPoint(ankle);l.toe=limbPoint(pad);
    l.lifted=pad[2];l.up=clamp(pad[2]/19);l.depth=sz*pad[0]-sx*pad[1];
    if(raise>0){
      const spread=action==='both'?sign*4.25:0;
      const end=[p.target[0]+spread*front,p.target[1]-spread*side];
      const arc=sin(raise*PI);
      l.toe=blend(l.toe,end,raise);l.toe[1]-=15*arc;
      l.start=blend(l.start,blend(p.chest,end,.29),raise);
      l.foot=blend(l.toe,l.start,.16);
      l.knee=blend(l.start,l.toe,.51);
      l.knee[0]-=5*side*raise;l.knee[1]+=8*raise;
    }
  }
  return p;
}
