function renderPuppy(ctx,action,dir,t,cream=false,bones=false,opts={}){
  return drawDog(ctx,action,dir,t,cream,bones,opts,false);
}

function renderGolden(ctx,action,dir,t,light=false,bones=false,opts={}){
  return drawDog(ctx,action,dir,t,light,bones,opts,true);
}

function drawDog(ctx,action,dir,t,cream,bones,opts,golden){
  const p=puppyPose(action,dir,t,golden),g=p.gesture;
  const {chest:C,rear:R,head:H,legs,side,front,tail,headTilt}=p;
  const ink='#241c22',ivory=golden?(cream?'#fff5d8':'#ffe4a7'):'#fff6df',white='#fffefa';
  const [fur,shadow,ears,earEdge,tan,sock,collar]=golden?
    (cream?['#f9d995','#dfa559','#e2a453','#ffc875','#ffe6af','#ffe9bc','#d55341']:
           ['#eba039','#c47125','#bb621e','#e1892b','#ffcb69','#ffd383','#116fa3']):
    (cream?['#f2b761','#cc7b36','#a65527','#d88438','#ffda93','#fff0cd','#0b918a']:
           ['#352d32','#221c23','#211c23','#51434a','#dd9050','#fff1d7','#ed5040']);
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

  const drawTail=()=>{
    if(golden){
      // Long feathered plume. The underside falls away from the sweep of
      // the top ridge and tapers into three locks just short of the tip.
      const widths=tail.map((_,i)=>5.6+3.4*sin(PI*i/30)-3.5*i/30);
      const fringe=tail.map(([x,y],i)=>[x,y+(2.5+6*sin(PI*i/30))*(1-p.rest)]);
      tube(fringe,widths.map(r=>r*.93),tan);
      for(const i of [12,18,23]){
        const [x,y]=fringe[i],tip=fringe[i+6];
        const tuft=path();tuft.moveTo(x,y-4);
        tuft.quadraticCurveTo(tip[0],tip[1]+3,tip[0],tip[1]+9*(1-p.rest));
        tuft.quadraticCurveTo(x,y+8,x,y+2);solid(tuft,tan);
      }
      tube(tail,widths,fur);
      stripe(poly(tail.slice(12,29)),tan,2.7);
      return;
    }
    const widths=tail.map((v,i)=>6.1-2*i/(tail.length-1));
    tube(tail,widths,fur);tube(tail.slice(-9),widths.slice(-9),ivory);
  };
  if(front>=-.4)drawTail();
  function limb(l){
    const {start,knee,foot,toe,near,fore,raise}=l;
    const lit=near||raise||l.gesture,base=lit?fur:shadow;
    const wrist=foot;
    const radius=(fore?6.45:7.7)+(golden?.75:0);
    tube([start,knee,wrist],[fore?8.2:11.8,radius,4.65],base);
    solid(ell(...knee,radius),base);
    const hock=[mix(knee[0],wrist[0],.48),mix(knee[1],wrist[1],.48)];
    tube([hock,wrist,toe],[5.65,5.1,4.8],lit?(golden?fur:tan):golden?shadow:cream?'#c48241':'#ad6638');
    // Broad canine paw and a compact heel. Roll off the toes only on
    // breakover, show the sole in a high five and on the raised front paws.
    const pad=clamp((l.up||0)*max(0,front)*.9+raise+(p.belly||0));
    const tilt=side*(.56*l.fold-.6*raise)*(1-pad);
    const palm=new DOMMatrix().translate(...toe).rotate(tilt*180/PI)
      .scale((side<-.04?-1:1)*(fore?1:.92)*(1+.08*l.press),1-.12*l.press+.22*pad);
    const shape=place(path('M-7 0 C-7 -5 -4 -6 0 -6 C5 -6 8 -3 8 1 Q8 6 3 6 L-3 6 Q-7 6 -7 0Z'),palm);
    solid(shape,lit?sock:golden?tan:'#dfc7a3');
    clip(shape,()=>{
      ctx.transform(palm.a,palm.b,palm.c,palm.d,palm.e,palm.f);
      if(pad>.26){
        ctx.globalAlpha=clamp((pad-.26)*1.8);
        const c=cream?'#a9543d':'#935451';
        fill(ell(0,2,3.65,2.6),c);
        for(let j=-1;j<=1;j++)fill(ell(4.1*j,-3+abs(j)*1.3,1.36,1.69,.37*j),c);
      }else stroke(path('M1 6 Q2 4 1.4 3 M4.5 6 Q5.5 4 4.7 2.7'),'#b88257',1);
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
  if(p.belly>.02)clip(torso,()=>{
    fill(place(ell(span*.58,0,span*.56+8,14*p.belly),bodyFrame),ivory);
  });
  tube([C,H],[14.5,14],fur);
  if(front>-.25)solid(ell(C[0]+side*8,C[1]+2,10+3*max(front,0),13.7,side*.3),ivory);
  const raised=l=>l.gesture||l.raise;
  legs.filter(l=>!behind(l)&&!raised(l)).forEach(limb);
  if(front<-.4)drawTail();
  if(golden&&front>-.4){
    // Under the collar the two layers of the ruff fan out over the chest.
    const m=new DOMMatrix().translate(C[0]+side*7,C[1]-3)
      .rotate(-side*12).scale(1-.28*abs(side),1-.51*p.rest);
    solid(place(path('M-17 -16 Q-23 -6 -22 6 L-17 3 Q-20 12 -14 17 L-11 13 Q-9 21 1 23 L0 19 Q9 22 15 15 L12 12 Q21 13 22 5 L17 4 Q22 -8 15 -17Z'),m),tan);
    solid(place(path('M-13 -10 Q-15 -2 -12 6 L-9 3 Q-8 12 1 16 L2 12 Q10 13 14 3 L11 4 L14 -10Z'),m),ivory);
  }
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
  const profile=smooth(.65,.99,k),away=fz<-.48;
  const scale=p.zoom*(1.125-.08*profile-.06*p.rest)*(golden?.946:1);
  const origin=[clamp(H[0],golden?43:39,golden?117:121),H[1]];
  const face=new DOMMatrix().translate(...origin).rotate(headTilt*180/PI).scale(s*scale,scale);
  const part=(b,c)=>solid(place(b,face),c);
  const trace=(b,c,w)=>stripe(place(b,face),c,w*scale);
  const spot=(x,y,w,h,c,tilt=0)=>part(ell(x,y,w,h,tilt),c);
  const tips=[];
  function flap(sign){
    const near=sign<0;
    const kick=p.earBounce+(g?.ears||0)*.23;
    const lag=sign*(.05+.075*sin(2*p.q+.8*sign)+kick*.66);
    const rotation=lag-.68*k*kick-.15*k+p.earLag*s;
    const m=face.translate(sign*(17-10*profile)+k*.5,-15).rotate(-rotation*180/PI).scale(sign,1);
    const ear=place(path(golden?
      'M-5 1 C-3 -5 7 -6 14 1 Q22 9 20 19 L17 16 Q20 25 12 30 L12 26 Q6 34 1 27 Q-4 23 -5 13Z':
      'M-4 0 C-2 -6 7 -5 12 1 C16 7 19 20 13 25 C9 29 4 29 1 25 C-3 20 -4 8 -4 0Z'),m);
    solid(ear,near||!profile?ears:shadow);
    stripe(place(path('M1 0 Q8 -1 11 7'),m),earEdge,1.65);
    if(golden)stripe(place(path('M5 12 Q5 21 10 22 M10 10 Q13 14 13 18'),m),earEdge,2);
    const a=m.transformPoint({x:9,y:24});tips.push([a.x,a.y]);
  }
  if(k>.14||away)flap(1);
  const skull=path('M-22 0 C-22 -15 -14 -21 0 -21 C14 -21 22 -14 22 0 C22 11 16 19 0 19 C-16 19 -22 12 -22 0Z');
  if(golden){
    part(path('M-18 -9 Q-21 3 -27 8 L-23 8 Q-25 12 -27 14 Q-22 17 -17 15 L-19 19 Q-9 19 -5 14 L5 14 Q9 19 19 19 L17 15 Q22 17 27 14 L23 8 L27 8 Q21 3 18 -9Z'),tan);
    part(path('M-9 -17 Q-8 -25 1 -25 L-1 -22 Q7 -25 13 -19 L13 -13Z'),fur);
  }
  part(skull,fur);
  if(!away){
    const snout=(golden?21.7:18.4)*k,eyeY=-1.7+(g?.eyeY||0)+1.6*(p.dip-p.rise);
    if(!golden)clip(place(skull,face),()=>{
      const blaze=path('M-4 -22 Q0 -16 -2 -9 Q-3 -1 -11 9 L11 10 Q3 0 3 -9 Q2 -17 5 -22Z');
      fill(place(blaze,face.translate(k*16,0).scale(1-.62*profile,1)),ivory);
    });
    const closed=p.asleep||g?.closed||p.bliss>.1||p.stretch>.84||
      ((action==='idle'||action==='sit')&&t>.69&&t<.77)||
      (p.skidPhase!==undefined&&t>.06&&t<.15);
    for(const sign of [-1,1]){
      if(sign===1&&profile>.6)continue;
      const x=12.4*k+sign*(9.6-5.1*profile)+(g.eyeX||0);
      spot(x,eyeY+4,6.5,5.4,tan);
      spot(x-.1,eyeY-7.3,4.45,golden?1.5:2.2,golden?shadow:cream?'#a35e28':tan,sign*.18);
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
    spot(lip,9,golden?15.1-profile*2:13.9-profile*3,9.6,ivory,-.08);
    if(golden){
      for(const z of [-1,1])spot(lip+z*8.5,8.5,.95,.91,shadow);
    }
    const open=clamp(p.mew+(g?.mouth||0)*1.45+p.pant*.68+(g?.lick||0));
    if(open>.08){
      spot(lip-.5,12.1,5.7+2*(g.yawn||0),2.4+open*6.5+3*(g.yawn||0),'#501f27');
      spot(lip-.6,13+open*4.9,3.95,2.25+open*3.9,'#f37b7d');
      trace(poly([[lip-.6,14],[lip-.65,14+4*open]]),'#c14a5e',1);
    }
    const smile=path();
    smile.moveTo(lip-7,10.2);smile.quadraticCurveTo(lip-5.4,14,lip+1,10);
    if(profile<.55)smile.quadraticCurveTo(lip+5,14,lip+7.3,10.2);
    trace(smile,ink,1.5);
    const noseShape=path('M-5 -1 C-5 -4 5 -4 5 -1 Q5 1.9 1 3.8 Q-3 4 -5 -1Z');
    part(place(noseShape,new DOMMatrix().translate(nose,6.2).scale(golden?1.23:1)),ink);
    if(g.catchBall){
      const mouth=face.transformPoint({x:lip+3,y:17});
      g.ball[0]=mix(g.ball[0],mouth.x,g.catchBall);g.ball[1]=mix(g.ball[1],mouth.y,g.catchBall);
    }
    spot(nose-1.4,4.95,1.85,.72,'#91746a');
  }
  if(k<=.14&&!away)flap(1);
  flap(-1);
  legs.filter(raised).forEach(limb);
  if(opts.outline!==false)for(const b of outlines){stroke(b,white,opts.outline||4.6);fill(b,white)}
  layers.forEach(draw=>draw());
  function playEffects(){
    if(g.ball){
      const [x,y,v]=g.ball;
      tr([x,y],p.q*1.7,v);
      const ball=ell(0,0,9.3);
      stroke(ball,white,4.4);fill(ball,'#a4cb25');
      ctx.clip(ball);
      stroke(path('M-10 -7 Q-1 0 -10 7 M10 -7 Q1 0 10 7'),ivory,2.2);
      fill(ell(-2,-4,2.6,1.35,-.51),'#dfff70');
      pop();
    }
    if(g.splash>.05)for(const sign of [-1,1])for(let i=0;i<3;i++){
      const u=(t*4+i/3+(sign<0?.12:0))%1;
      const x=clamp(H[0]+sign*(30+26*u),10,150),y=H[1]-8-19*sin(u*PI)+i*10;
      tr([x,y],sign*(.71+1.25*u),sin(PI*u)*g.splash);
      const drop=path('M0 6 C-2 2 -6 -1 -3 -4 Q0 -7 3 -4 C6 -1 2 2 0 6Z');
      stroke(drop,white,3.5);fill(drop,'#56bcee');pop();
    }
    if(g.dig>.05){
      const d=side<0?-1:1;
      for(let i=0;i<5;i++){
        const u=(t*4+i*.2)%1;
        const x=80+d*(19-73*u),y=124+(i%2)*5-(12+i*3)*sin(PI*u);
        tr([x,y],i+u*4,sin(PI*u)*g.dig);
        const dirt=ell(0,0,3.4+i%2,2.65);
        stroke(dirt,white,2.75);fill(dirt,i%2?'#ad6f42':'#77452f');pop();
      }
    }
  }
  playEffects();
  if(bones){
    const chain=(v,c)=>{line(v,ink,2);line(v,c,1.15);for(const a of v)fill(ell(...a,1.55),white)};
    chain([H,C,R,...tail.filter((_,i)=>i%5===0)],'#ffbf29');
    chain([tips[0],origin,tips[1]],'#62e2bf');
    for(const l of legs)chain([l.start,l.knee,l.foot,l.toe],l.sign>0?'#62dbff':'#f160aa');
  }
  drawPetCues(ctx,p,scale,'WOOF!',{tr,pop,poly,ell,path,fill,stroke,line});
  ctx.restore();
}
