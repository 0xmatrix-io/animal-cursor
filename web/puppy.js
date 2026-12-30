// Keep the common contact coordinates and gait clock, then pose a spaniel's
// short legs, flapping ears and wagging tail on that same ground plane.
function puppyPose(action,dir,t){
  const p=catPose(action,dir,t),q=t*TAU;
  const {front,side,rear:R,chest:C,head:H,seat,rest}=p;
  const run=action==='run',walk=action==='walk',skid=p.skidPhase!==undefined;
  const lift=run?sin(q+.84)*2.1:walk?sin(q*2-.25)*1.3:0;
  const crouch=(1-seat)*(1-rest)*(1-p.paw)*(skid?.25:1);
  H[1]+=2*crouch+lift;
  C[1]+=crouch*2.2;
  R[1]+=crouch*2;
  p.headTilt+=side*(run?.075*sin(q-.5):walk?.032*sin(2*q):action==='idle'?.16*windowed(t,.16,.34,.54,.79):0);
  p.earBounce=run?.91+.34*sin(q-1.3):walk?.17+.18*sin(2*q-.8):
    skid?.72*windowed(t,0,.18,.29,.73):p.paw*.45+p.mew*.25+.1*p.bliss;
  p.pant=run?.9+.1*sin(q):walk?.55+.18*cos(2*q):
    action==='idle'||action==='sit'?.74*windowed(t,.18,.32,.61,.78):p.bliss;
  // Keep the blade of the tail behind the body at speed. The tip responds
  // a little later than the root. Brake and corner clips inherit hip swing.
  const dx=abs(side)<.06?1:-Math.sign(side);
  const speed=run?1:walk?.5:0;
  const beats=run||walk?1:action==='purr'?6:action==='sit'||action==='idle'?4:3;
  const strength=(1-rest)*(1-.5*speed)*(1-p.impact);
  for(let i=0;i<p.tail.length;i++){
    const v=i/(p.tail.length-1),wave=sin(q*beats-1.5*v+.2)*strength;
    const x=R[0]+dx*(4+v*(28+5*speed+abs(front)*10+wave*5))+front*wave*v*11;
    const y=R[1]-4+v*(-22+17*speed+16*seat+9*wave)-4*sin(PI*v)+front*8*v;
    const carry=skid?.94:clamp(rest+p.tucked+.82*p.paw+.72*speed);
    const a=p.tail[i];
    p.tail[i]=[mix(x,R[0]+(a[0]-R[0])*.85,carry),mix(y,R[1]+(a[1]-R[1])*.85-(run?6*v:0),carry)];
  }
  // A play bow and alternate backwards scrapes for digging.
  if(action==='knead'){
    const active=windowed(t,.05,.26,.79,.96);
    R[1]-=11*active;C[1]+=3*active;H[1]+=2*active;
    for(const l of p.legs)if(l.fore){
      const phase=q*4+(l.sign<0?0:PI);
      const dx=p.gesture.dir*10*sin(phase)*active,dy=-6*max(0,cos(phase))*active;
      for(const joint of [l.foot,l.toe]){joint[0]+=dx;joint[1]+=dy}
      l.knee[0]+=dx*.42;
    }
  }
  return p;
}

function renderPuppy(ctx,action,dir,t,cream=false,bones=false,opts={}){
  const p=puppyPose(action,dir,t),g=p.gesture;
  const {chest:C,rear:R,head:H,legs,side,front,tail,headTilt}=p;
  const ink='#241c22',ivory='#fff6df',white='#fffefa';
  const fur=cream?'#f2b761':'#352d32',shadow=cream?'#cc7b36':'#221c23';
  const ears=cream?'#a65527':'#211c23',earEdge=cream?'#d88438':'#51434a';
  const tan=cream?'#ffda93':'#dd9050',sock=cream?'#fff0cd':'#fff1d7';
  const collar=cream?'#0b918a':'#ed5040';
  const path=d=>d?new Path2D(d):new Path2D();
  const ell=(x,y,rx,ry=rx,a=0)=>{const b=path();b.ellipse(x,y,rx,ry,a,0,TAU);return b};
  const poly=(v,close=false)=>{const b=path();v.forEach(([x,y],i)=>i?b.lineTo(x,y):b.moveTo(x,y));if(close)b.closePath();return b};
  const fill=(b,c)=>{ctx.fillStyle=c;ctx.fill(b)};
  const stroke=(b,c,w)=>{ctx.strokeStyle=c;ctx.lineWidth=w;ctx.stroke(b)};
  const line=(vs,c,w)=>stroke(poly(vs),c,w);
  const tr=(o,a=0,k=1)=>{ctx.save();ctx.translate(...o);ctx.rotate(a);ctx.scale(k,k)};
  const pop=()=>ctx.restore();
  const place=(b,m)=>{const out=path();out.addPath(b,m);return out};
  const outlines=[],layers=[];
  const solid=(b,c)=>{outlines.push(b);layers.push(()=>fill(b,c))};
  const stripe=(b,c,w)=>layers.push(()=>stroke(b,c,w));
  const clip=(mask,draw)=>layers.push(()=>{ctx.save();ctx.clip(mask);draw();ctx.restore()});
  function tube(pts,radii,color){
    const plus=[],minus=[];
    for(let i=0;i<pts.length;i++){
      const a=pts[max(0,i-1)],b=pts[min(pts.length-1,i+1)];
      const s=radii[i]/(hypot(b[0]-a[0],b[1]-a[1])||1);
      const x=(a[1]-b[1])*s,y=(b[0]-a[0])*s;
      plus.push([pts[i][0]+x,pts[i][1]+y]);minus.push([pts[i][0]-x,pts[i][1]-y]);
    }
    solid(poly(plus.concat(minus.reverse()),true),color);
    solid(ell(...pts[0],radii[0]),color);solid(ell(...pts.at(-1),radii.at(-1)),color);
  }
  ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
  if(opts.shadow!==false){
    tr([81+side*p.paw*19,120],0,1-p.lift*.009);ctx.scale(1,.24);
    const grad=ctx.createRadialGradient(0,0,1,0,0,50);
    grad.addColorStop(0,'#462d2044');grad.addColorStop(1,'#462d2000');fill(ell(0,0,50),grad);pop();
  }
  if(p.drift)drawDriftTracks(ctx,p);else if(p.skidPhase!==undefined)skidMarks(ctx,p);
  if(g?.mat)drawKneadingPad(ctx,g);
  const drawTail=()=>{
    const widths=tail.map((v,i)=>6.1-2*i/(tail.length-1));
    tube(tail,widths,fur);tube(tail.slice(-9),widths.slice(-9),ivory);
  };
  if(p.rest<.5)drawTail();
  function limb(l){
    const {start,knee,foot,toe,near,fore,raise}=l;
    const lit=near||raise||l.gesture,base=lit?fur:shadow;
    const wrist=[mix(foot[0],toe[0],.3),mix(foot[1],toe[1],.3)];
    tube([start,knee,wrist],[fore?8.2:11.8,fore?6.1:7.5,5.1],base);
    solid(ell(...knee,fore?6.1:7.5),base);
    const hock=[mix(knee[0],wrist[0],.38),mix(knee[1],wrist[1],.38)];
    tube([hock,wrist,toe],[5.4,5.3,5.1],lit?tan:cream?'#c48241':'#ad6638');
    const pad=clamp((l.up||0)*max(0,front)+(g?.turn||0)*(l.gesture||0)+raise*.9);
    const turn=side<-.04?PI:0;
    shapePaw(l,fore?.82:.77,turn,pad,l.press||0);
    solid(l.palm.path,lit?sock:'#dfc7a3');
    layers.push(()=>{
      if(pad>.18)pawDetails(ctx,l,true,!lit);
      else{
        tr(toe,turn);stroke(path('M2 5 L2 3.2 M5 3.6 L5 2'),'#b88257',.95);pop();
      }
    });
  }
  const behind=l=>!l.near&&!l.raise&&!l.gesture;
  legs.filter(behind).forEach(limb);
  const bodyAngle=Math.atan2(C[1]-R[1],C[0]-R[0]);
  const span=hypot(C[0]-R[0],C[1]-R[1]);
  const bodyFrame=new DOMMatrix().translate(...R).rotate(bodyAngle*180/PI).scale(1,cos(bodyAngle)<0?-1:1);
  const body=path();
  body.moveTo(0,-18);body.bezierCurveTo(span*.4,-18,span*.55,-15.4,span,-17.4);
  body.bezierCurveTo(span+22,-18,span+24,18,span,17);
  body.bezierCurveTo(span*.56,18.2,span*.38,15.3,0,18);
  body.bezierCurveTo(-25,18,-24,-18,0,-18);body.closePath();
  const torso=place(body,bodyFrame);solid(torso,fur);
  clip(torso,()=>{
    fill(place(ell(4,17,30,6.5),bodyFrame),tan);
    fill(place(ell(span+9,1,15,21,-.26),bodyFrame),ivory);
  });
  tube([C,H],[14.5,14],fur);
  if(front>-.25)solid(ell(C[0]+side*8,C[1]+2,10+3*max(front,0),13.7,side*.3),ivory);
  const raised=l=>l.gesture||l.raise;
  legs.filter(l=>!behind(l)&&!raised(l)).forEach(limb);
  if(p.rest>=.5)drawTail();
  const tag=[C[0]+side*9.7,C[1]-1+p.rest*2];
  if(!p.asleep&&p.rest<.6){
    const band=poly([[C[0]-12,C[1]-10-side*2],[C[0],C[1]-6],[C[0]+12,C[1]-10+side*2]]);
    stripe(band,collar,6.4);
    if(front>-.3){
      solid(ell(...tag,4.4),'#a86318');solid(ell(tag[0],tag[1]-.7,3.7),'#ffc53e');
      solid(ell(tag[0]-1.1,tag[1]-1.7,1.25),'#fff0ae');
    }
  }
  // Head local coordinates are mirrored with the gaze. In profile the
  // forehead stays round while the lower jaw extends out to the nose.
  const fx=cos(p.look),fz=sin(p.look),s=fx<0?-1:1,k=abs(fx);
  const profile=smooth(.65,.99,k),away=fz<-.20;
  const scale=p.zoom*(1.125-.08*profile-.06*p.rest);
  const origin=[clamp(H[0],39,121),H[1]];
  const face=new DOMMatrix().translate(...origin).rotate(headTilt*180/PI).scale(s*scale,scale);
  const part=(b,c)=>solid(place(b,face),c);
  const trace=(b,c,w)=>stripe(place(b,face),c,w*scale);
  const spot=(x,y,w,h,c,tilt=0)=>part(ell(x,y,w,h,tilt),c);
  const tips=[];
  function flap(sign){
    const near=sign<0;
    const kick=p.earBounce+(g?.ears||0)*.23;
    const lag=sign*(.05+.075*sin(2*p.q+.8*sign)+kick*.66);
    const rotation=lag-.68*k*kick-.15*k;
    const m=face.translate(sign*(17-10*profile)+k*.5,-15).rotate(-rotation*180/PI).scale(sign,1);
    const ear=place(path('M-4 0 C-2 -6 7 -5 12 1 C16 7 19 20 13 25 C9 29 4 29 1 25 C-3 20 -4 8 -4 0Z'),m);
    solid(ear,near||!profile?ears:shadow);
    stripe(place(path('M1 0 Q8 -1 11 7'),m),earEdge,1.65);
    const a=m.transformPoint({x:9,y:24});tips.push([a.x,a.y]);
  }
  if(k>.14||away)flap(1);
  const skull=path('M-22 0 C-22 -15 -14 -21 0 -21 C14 -21 22 -14 22 0 C22 11 16 19 0 19 C-16 19 -22 12 -22 0Z');
  part(skull,fur);
  if(!away){
    const snout=18.4*k,eyeY=-1.7+(g?.eyeY||0)+1.6*(p.dip-p.rise);
    clip(place(skull,face),()=>{
      const blaze=path('M-4 -22 Q0 -16 -2 -9 Q-3 -1 -11 9 L11 10 Q3 0 3 -9 Q2 -17 5 -22Z');
      fill(place(blaze,face.translate(k*16,0).scale(1-.62*profile,1)),ivory);
    });
    const closed=p.asleep||g?.closed||p.bliss>.1||p.stretch>.84||
      ((action==='idle'||action==='sit')&&t>.69&&t<.77)||
      (p.skidPhase!==undefined&&t>.06&&t<.15);
    for(const sign of [-1,1]){
      if(sign===1&&profile>.6)continue;
      const x=12.4*k+sign*(9.6-5.1*profile);
      spot(x,eyeY+4,6.5,5.4,tan);
      spot(x-.1,eyeY-7.3,4.45,2.2,cream?'#a35e28':tan,sign*.18);
      if(closed){
        const eye=path();eye.moveTo(x-4,eyeY);eye.quadraticCurveTo(x,eyeY+(p.asleep?4:-4),x+4,eyeY);
        trace(eye,ink,2.1);
      }else if(p.impact>.54){
        const spiral=path();
        for(let i=0;i<53;i++){
          const v=i/52,a=v*TAU*2.3+p.q,r=6*v;
          spiral.lineTo(x+r*cos(a),eyeY+r*sin(a));
        }
        trace(spiral,cream?ink:'#ffe4b3',1.8);
      }else{
        spot(x,eyeY,4.8,5.55,'#fff7e6');
        spot(x+.42,eyeY+.15,4.55,5.14,'#21181c');
        spot(x-.8,eyeY-1.75,1.65,1.72,'white');
        spot(x+2,eyeY+2.15,.63,.65,'#ffe0ad');
      }
    }
    const nose=snout+profile*7,lip=snout+profile*2;
    spot(lip,9,13.9-profile*3,9.6,ivory,-.08);
    const open=clamp(p.mew+(g?.mouth||0)*1.45+p.pant*.68+(g?.lick||0));
    if(open>.08){
      spot(lip-.5,12.1,5.7,2.4+open*6.5,'#501f27');
      spot(lip-.6,13+open*4.9,3.95,2.25+open*3.9,'#f37b7d');
      trace(poly([[lip-.6,14],[lip-.65,14+4*open]]),'#c14a5e',1);
    }
    const smile=path();
    smile.moveTo(lip-7,10.2);smile.quadraticCurveTo(lip-5.4,14,lip+1,10);
    if(profile<.55)smile.quadraticCurveTo(lip+5,14,lip+7.3,10.2);
    trace(smile,ink,1.5);
    const noseShape=path('M-5 -1 C-5 -4 5 -4 5 -1 Q5 1.9 1 3.8 Q-3 4 -5 -1Z');
    part(place(noseShape,new DOMMatrix().translate(nose,6.2)),ink);
    spot(nose-1.4,4.95,1.85,.72,'#91746a');
  }
  if(k<=.14&&!away)flap(1);
  flap(-1);
  legs.filter(raised).forEach(limb);
  if(opts.outline!==false)for(const b of outlines){stroke(b,white,opts.outline||4.6);fill(b,white)}
  layers.forEach(draw=>draw());
  if(g?.fly)drawButterfly(ctx,g,t);
  if(bones){
    const chain=(v,c)=>{line(v,ink,2);line(v,c,1.15);for(const a of v)fill(ell(...a,1.55),white)};
    chain([H,C,R,...tail.filter((_,i)=>i%5===0)],'#ffbf29');
    chain([tips[0],origin,tips[1]],'#62e2bf');
    for(const l of legs)chain([l.start,l.knee,l.foot,l.toe],l.sign>0?'#62dbff':'#f160aa');
  }
  drawPetCues(ctx,p,scale,'WOOF!',{tr,pop,poly,ell,path,fill,stroke,line});
  ctx.restore();
}
