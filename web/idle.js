// Work in a mirrored camera plane. Positive local x is always toward the
// kitten's nose. The hindquarters and supporting feet stay on the floor.
function seatedGesture(p,action,t,slim){
  const {head:H,legs,chest:C,rear:R,side,tail}=p;
  const dir=side<-.01?-1:1,q=t*TAU;
  const pulse=(a,b,c,d)=>windowed(t,a,b,c,d);
  const g={action,dir,slim,turn:0,closed:false,ears:0,eyeY:0,eyeX:0,lick:0,mouth:0,mat:0,limbs:[]};
  p.gesture=g;p.action=action;p.t=t;p.q=q;
  const pt=(origin,x,y)=>[origin[0]+dir*x,origin[1]+y];
  const towards=(a,b,k)=>[mix(a[0],b[0],k),mix(a[1],b[1],k)];
  const lean=(x,y,hx,hy,tilt)=>{
    C[0]+=dir*x;C[1]+=y;
    H[0]+=dir*hx;H[1]+=hy;p.headTilt+=dir*tilt;
    for(const l of legs)if(l.fore){
      l.start=pt(l.start,x,y);
      l.knee=pt(l.knee,x*.62,y*.45);
    }
  };
  // Four landmarks for the weight-bearing chain. The elbow and wrist
  // swing on different arcs. Anchor the other paw while shifting the torso.
  const limb=(fore,near,amount,knee,wrist,toe,press=0)=>{
    if(amount<.002)return;
    const l=legs.find(l=>l.fore===fore && l.sign===(near?-dir:dir));
    l.knee=towards(l.knee,knee,amount);
    l.foot=towards(l.foot,wrist,amount);
    l.toe=towards(l.toe,toe,amount);
    l.gesture=amount;l.press=press;
    g.limbs.push(l);
  };
  const face=(x,y)=>{
    const a=dir*p.headTilt,s=slim?.84:1;
    return pt(H,s*(x*cos(a)-y*sin(a)),s*(x*sin(a)+y*cos(a)));
  };
  let flick=0,sway=0;
  if(action==='groom'){
    const lift=pulse(.02,.19,.83,.986);
    const bow=pulse(.04,.205,.38,.53),wash=pulse(.36,.51,.79,.93);
    const lick=pulse(.15,.21,.238,.29)+pulse(.28,.33,.354,.406);
    const stroke=pulse(.39,.51,.53,.65)+pulse(.62,.728,.74,.846);
    const tuck=pulse(.41,.56,.65,.91);
    g.closed=t>.14&&t<.855;g.ears=.48*stroke;g.lick=lick;
    // Nose down to the lifted pads, then turn the cheek into the paw.
    p.look+=sin(PI/2-p.angle)*.33*lift;
    lean(4*lift-2*wash,4*lift+2*tuck,
         5*bow-4*wash,9*bow+2.4*lick+9*tuck-2*stroke,
         .22*bow-.24*wash-.09*stroke);
    g.turn=wash*(.68+.32*stroke);
    const muzzle=face(11,24-1.5*lick);
    const cheek=face(-12-3*stroke,15-17*stroke);
    const paw=towards(muzzle,cheek,wash);
    const elbow=pt(C,-4-6*wash,17-9*wash);
    const wrist=pt(paw,-9+4*wash,4+8*wash);
    limb(true,true,lift,elbow,wrist,paw);
    flick=3*bow+4*stroke;sway=sin(q)*lift;
  }else if(action==='scratch'){
    const brace=pulse(.02,.24,.74,.97),up=pulse(.08,.23,.75,.93);
    const beat=pulse(.17,.25,.715,.798)*(.5+.5*cos(5.5*q+.92));
    g.closed=t>.17&&t<.84;g.ears=.28*brace+.7*beat;
    // Sit on the far hip, brace on both front paws, lower the ear to
    // meet the hind foot. Most of the scratch comes from the hock.
    lean(6*brace,7*brace,4*brace-2*beat,15*brace-2.8*beat,-.51*brace-.14*beat);
    const paw=face(-28+4*beat,-6-13*beat);
    const hock=pt(R,-22+2*beat,7-6*beat);
    const shin=pt(paw,-7+beat*2,12);
    limb(false,true,up,hock,shin,paw);
    for(const l of legs)if(l.fore){
      l.toe=pt(l.toe,brace*6,0);l.foot=pt(l.foot,brace*5,0);
    }
    flick=brace*4+beat*2;sway=sin(q*2)*brace;
  }else if(action==='watch'){
    const show=pulse(0,.105,.85,.98),focus=pulse(.07,.245,.77,.97);
    const low=pulse(.17,.44,.495,.69),coil=pulse(.235,.395,.42,.535);
    const bat=pulse(.392,.512,.538,.703),poise=pulse(.2,.346,.63,.813);
    const x=80+dir*(52+7*cos(2*q)+3*low);
    const y=28+55*low+6*sin(3*q)-9*smooth(.68,.92,t);
    g.fly={x,y,show,wing:.3+.7*(.5+.5*cos(8*q+.6))};
    g.eyeY=focus*(1.6*low-1.12);g.eyeX=dir*focus*.51;
    g.ears=coil*.4;
    // Locate the butterfly, fold the wrist in anticipation, then swipe up.
    lean(8*bat-3*coil,6*coil-4*bat,7*bat-4*coil+focus*2,
         focus*(-5+6*low)+8*coil-5*bat,focus*(-.28+.43*low+.055*sin(2*q)));
    p.look-=sin(PI/2-p.angle)*.24*focus;
    g.turn=pulse(.402,.51,.567,.679);
    const raised=pt(C,16+5*coil,15-5*coil);
    const paw=towards(raised,[x-dir*10,88-13*smooth(.46,.58,t)],bat);
    const elbow=pt(C,2+11*bat,13+2*bat);
    const wrist=pt(paw,-6-4*bat,-10+14*bat);
    limb(true,true,poise,elbow,wrist,paw);
    flick=focus*(6+4*sin(2*q))+12*bat;sway=sin(3*q)*focus;
  }else if(action==='knead'){
    const leanIn=pulse(.03,.21,.81,.98),beat=3*q-.35;
    const weight=sin(beat),swing=leanIn*weight;
    const push=leanIn*weight*weight;
    g.mat=pulse(0,.16,.85,.995);
    g.padX=clamp(80+dir*(24+9*abs(side)),36,124);
    g.closed=t>.145&&t<.85;g.ears=.26*leanIn;
    // Lift the pelvis and bring the shoulders above the cushion. The
    // supporting paw spreads and dents the pad as the other wrist folds.
    R[1]-=5*leanIn;
    lean(11*leanIn+4*swing,4*leanIn+3*push,10*leanIn+3*swing,
         6*leanIn+3*push,.15*leanIn+.105*swing);
    p.look+=sin(PI/2-p.angle)*.25*leanIn;
    for(const near of [false,true]){
      const s=near?-1:1,beatSide=s*weight;
      const press=max(0,beatSide),lift=max(0,-beatSide);
      const paw=pt([g.padX,112],s*11-3*lift,(near?1:-1)-8*lift+3.1*press);
      const wrist=pt(paw,-4-lift*2,-6-4*lift);
      const elbow=pt(C,s*10-4-lift*3,11+2*press);
      limb(true,near,leanIn,elbow,wrist,paw,press);
    }
    flick=6*leanIn-3*swing;sway=leanIn*sin(beat-.45);
  }else if(action==='yawn'){
    const inhale=pulse(.005,.14,.16,.29),open=pulse(.14,.44,.59,.78);
    const nod=pulse(.64,.79,.8,.957),reach=pulse(.15,.42,.72,.94);
    g.closed=t>.09&&t<.875;g.ears=open*.76;
    g.mouth=open;g.eyeY=-2.15*open;
    p.look+=sin(PI/2-p.angle)*.37*open;
    lean(-3*open+2*nod,2*inhale-5.3*open+3.8*nod,
         -6.5*open+3*nod,4*inhale-9*open+7*nod,.12*inhale-.29*open+.21*nod);
    for(const l of legs)if(l.fore){
      l.toe=pt(l.toe,reach*(l.near?8:4),.6*reach);
      l.foot=pt(l.foot,reach*(l.near?6:3),0);
    }
    flick=12*pulse(.23,.51,.6,.91);sway=sin(q)*open;
  }
  for(let i=1;i<tail.length;i++){
    const u=i/(tail.length-1);
    tail[i][1]-=flick*u**3+3*sway*u*u;
    tail[i][0]+=dir*(flick*.38+5*sway)*u**3;
  }
  return p;
}

// Local paw coordinates: the wrist approaches from -x. A rounded instep
// broadens into four small toes, the middle pair reaching slightly farther.
const pawOutline='M-7 -3.7 C-5.5 -6.8 -2.9 -8.4 .2 -8.65 C3.6 -9.4 5.2 -8 5.5 -6.1 C8.6 -5.8 9.6 -2.7 8.15 -.3 C10.1 1.8 8.5 5.7 5.55 5.8 C5.15 8.45 2.5 9.65 -.5 8.55 C-3.5 8.1 -5.85 6.5 -7.1 3.8 Q-8.7 0 -7 -3.7 Z';
function shapePaw(l,scale,angle,turn,press=0) {
  const [x,y]=l.toe;
  const sx=scale*(.97-.16*press),sy=scale*(.85+.16*turn+.18*press);
  const matrix=new DOMMatrix().translate(x,y).rotate(angle*180/PI).scale(sx,sy);
  const path=new Path2D();path.addPath(new Path2D(pawOutline),matrix);
  l.palm={matrix,path,turn};
}
function pawDetails(ctx,l,orange,shade) {
  const {matrix,path,turn}=l.palm;
  ctx.save();
  ctx.clip(path);
  ctx.transform(matrix.a,matrix.b,matrix.c,matrix.d,matrix.e,matrix.f);
  // Rounded toe cap and two very short folds, visible on the top of the foot.
  const cap=new Path2D('M-3.5 -11 C.3 -4 -2 2 -5.3 11 L14 11 14 -11 Z');
  ctx.fillStyle=orange?(shade?'#ffc57b':'#ffda9b'):'#201f24';ctx.fill(cap);
  ctx.globalAlpha=.93-.65*turn;
  ctx.strokeStyle=orange?'#be6c2c':'#9a9493';ctx.lineWidth=1.08;
  ctx.stroke(new Path2D('M5.7 -6.5 Q5.2 -5 3.3 -4.6 M8.8 -.4 Q7 .2 5.1 -.28 M5.9 6.7 Q5 5.3 3.5 4.8'));
  if(turn>.01){
    // The pads rotate into view only as the sole turns toward us.
    ctx.translate(0,5.7*(1-turn));ctx.scale(1,.57+.43*turn);
    ctx.globalAlpha=smooth(0,.6,turn);
    ctx.fillStyle=orange?'#e87c78':'#f397a5';
    ctx.fill(new Path2D('M-5.3 0 C-7 -4.4 -4.6 -6 -2.2 -4.5 C-.8 -3.7 .4 -3.2 .3 -1.5 C1.4 -.7 1.4 .7 .3 1.5 C.4 3.2 -1 3.9 -2.2 4.5 C-4.7 6 -7 4.5 -5.3 0Z'));
    for(const sign of [-1,1]){
      ctx.beginPath();ctx.ellipse(4.95,sign*2.18,2.17,1.68,sign*.21,0,TAU);ctx.fill();
      ctx.beginPath();ctx.ellipse(1.93,sign*5.88,1.98,1.48,sign*.57,0,TAU);ctx.fill();
    }
  }
  ctx.restore();
}

function seatedLimbs(g){
  for(const l of g.limbs){
    const {start:a,knee:b,foot:c,toe:d,press}=l;
    const mid=[(b[0]+c[0])*.5,(b[1]+c[1])*.5];
    const k=g.slim?.86:1,path=new Path2D();
    const disc=(x,y,r)=>{path.moveTo(x+r,y);path.arc(x,y,r,0,TAU)};
    // Stop at the wrist. The paw bends independently from the forearm.
    const end=[mix(c[0],d[0],.6),mix(c[1],d[1],.6)];
    for(let i=0;i<=36;i++){
      const u=i/36,t=i<=18?2*u:2*u-1,v=1-t;
      const P=i<=18?a:mid,B=i<=18?b:c,Q=i<=18?mid:end;
      const x=P[0]*v*v+2*B[0]*t*v+Q[0]*t*t;
      const y=P[1]*v*v+2*B[1]*t*v+Q[1]*t*t;
      const width=mix(l.fore?8.25:10.4,4.52,smooth(.07,.87,u));
      disc(x,y,width*k);
    }
    const dx=g.dir*(d[0]-c[0]),dy=d[1]-c[1];
    let angle=Math.atan2(dy,dx);
    if(g.mat)angle=mix(angle,.69-.53*press,l.gesture);
    else if(g.action==='groom')angle=mix(angle,-1.26,.76*g.turn);
    else if(g.action==='watch')angle-=.33*g.turn;
    const turn=l.gesture*g.turn;
    const scale=k*mix(.77,l.fore?(g.mat?1:.99):.9,l.gesture);
    shapePaw(l,scale,g.dir===1?angle:PI-angle,turn,press);
    path.addPath(l.palm.path);
    l.contour=path;
  }
}

function drawSeatedPaw(ctx,g,orange,fur) {
  for(const l of g.limbs){
    const {start:a,toe:d,gesture:u,contour:path}=l;
    const far=g.mat&&l.sign===g.dir;
    ctx.save();
    const grad=ctx.createLinearGradient(...a,...d);
    const color=orange?'#b86221':'#a29a99';
    grad.addColorStop(0,color+'00');grad.addColorStop(.48,color+'72');grad.addColorStop(.84,color+'ec');
    ctx.strokeStyle=grad;ctx.lineWidth=(orange?2.35:2.65)*u;ctx.stroke(path);
    const coat=ctx.createLinearGradient(...a,...d);
    coat.addColorStop(0,fur);coat.addColorStop(.62,far?(orange?'#da7524':'#2a2729'):fur);
    coat.addColorStop(1,orange?'#ffca82':'#201f24');
    ctx.fillStyle=coat;ctx.fill(path);
    pawDetails(ctx,l,orange,far);
    ctx.restore();
  }
}

function drawYawn(ctx,x,g) {
  ctx.save();
  ctx.translate(x,10.25);ctx.scale(.5+.5*g.mouth,g.mouth);
  const mouth=new Path2D('M-6 -3 Q-6 -6 0 -5 Q6 -6 6 -3 C5 11 -5 11 -6 -3Z');
  ctx.fillStyle='#6a2731';ctx.fill(mouth);
  ctx.lineWidth=1.08;ctx.strokeStyle='#fb9c91';ctx.stroke(mouth);
  ctx.clip(mouth);
  ctx.fillStyle='#ff9291';ctx.beginPath();ctx.ellipse(0,5.9,4.85,4.95,0,0,TAU);ctx.fill();
  ctx.fillStyle='#ffead2';ctx.fill(new Path2D('M-5 -5 L-4 -2.5 L-3 -5 Z M5 -5 L4 -2.5 L3 -5 Z'));
  ctx.restore();
}
function drawButterfly(ctx,g,t) {
  const {x,y,show,wing}=g.fly;
  if(!show)return;
  ctx.save();ctx.translate(x,y);ctx.rotate(.32*sin(t*TAU*2)-g.dir*.2);
  ctx.scale(show,show);
  const wings=new Path2D('M0 0 C-13 -18 -15 -1 -7 0 C-13 6 -4 10 0 2 C4 10 13 6 7 0 C15 -1 13 -18 0 0Z');
  ctx.save();ctx.scale(wing,1);
  ctx.strokeStyle='#fffefa';ctx.lineWidth=4;ctx.stroke(wings);
  ctx.strokeStyle='#854919';ctx.lineWidth=1.5;ctx.stroke(wings);
  ctx.fillStyle='#ffba28';ctx.fill(wings);
  ctx.fillStyle='#fff0ac';
  for(const x of [-6,6]){ctx.beginPath();ctx.arc(x,-3.5,1.85,0,TAU);ctx.fill()}
  ctx.restore();
  ctx.strokeStyle='#543221';ctx.lineWidth=2.4;
  ctx.stroke(new Path2D('M0 -2.7 L0 3'));
  ctx.lineWidth=1.15;ctx.stroke(new Path2D('M0 -2 Q0 -6 -3 -7 M0 -2 Q0 -6 3 -7'));
  ctx.restore();
}

function drawKneadingPad(ctx,g) {
  const [far,near]=g.limbs;
  const a=3*(far?.press||0),b=3*(near?.press||0);
  ctx.save();ctx.translate(g.padX,123);ctx.scale(g.dir*g.mat,g.mat);
  const top=new Path2D();
  top.moveTo(-29,-8);top.quadraticCurveTo(-24,-11,-19,-10);
  top.quadraticCurveTo(-11,-11+b*2,-3,-10);
  top.quadraticCurveTo(0,-11,5,-11);
  top.quadraticCurveTo(12,-11+a*2,19,-10);
  top.quadraticCurveTo(35,-13,32,0);
  const pad=new Path2D(top);
  pad.bezierCurveTo(38,12,24,10,15,10);
  pad.bezierCurveTo(-10,12,-38,14,-32,0);pad.quadraticCurveTo(-34,-10,-29,-8);
  ctx.lineWidth=4;ctx.strokeStyle='#fffefa';ctx.stroke(pad);
  ctx.fillStyle='#a58fc1';ctx.fill(pad);
  top.bezierCurveTo(23,6,-23,6,-32,0);top.quadraticCurveTo(-34,-10,-29,-8);
  ctx.fillStyle='#dbcdf1';ctx.fill(top);
  for(const l of g.limbs)if(l.press>0){
    ctx.fillStyle='rgba(116,85,167,'+l.press*.44+')';
    ctx.beginPath();ctx.ellipse(g.dir*(l.toe[0]-g.padX),-3,10,4,0,0,TAU);ctx.fill();
  }
  ctx.restore();
}
