// Only the destination belongs to the mouse. The kitten keeps its own screen position.
const directionOf=(x,y)=>(Math.round(Math.atan2(y,x)*4/PI)+8)%8;
const standOff=(size,gap)=>.487*size+gap;
const slideTime=.48;
const driftTime=.30;
const insideScreen=(x,y,margin)=>x>=margin&&x<=innerWidth-margin&&y>=margin&&y<=innerHeight-margin;
function restingSpot(target,from,size,gap){
  const r=standOff(size,gap),margin=min(size*.39,r*.68);
  const bearing=Math.atan2(from.y-target.y,from.x-target.x);
  for(let i=0;i<=180;i++)for(const sign of [1,-1]){
    const a=bearing+sign*i*PI/180;
    const x=target.x+r*cos(a),y=target.y+r*sin(a);
    if(insideScreen(x,y,margin))return {x,y};
  }
  return {x:innerWidth/2,y:innerHeight/2};
}
class KittenChase{
  constructor(){this.phase=0;this.facing=1;this.stop()}
  stop(){
    this.speed=0;this.running=false;this.pursuing=false;this.runAge=0;
    this.ax=0;this.ay=0;
    this.stroll=null;this.nextStroll=null;this.brake=null;
    this.headings=[];this.drift=null;this.nextTurn=0;this.outside=0;
  }
  cancelBrake(){if(this.brake)this.stop()}
  turn(ux,uy,remaining,time,dt,enabled){
    const recent=this.headings;
    while(recent.length&&time-recent[0].time>.30)recent.shift();
    // A direct reversal should follow the pointer immediately, even halfway through a slide.
    if(!enabled||!this.running||remaining<18||ux*this.ax+uy*this.ay<-.906){
      recent.length=0;this.drift=null;this.outside=0;return 0;
    }
    if(!this.drift&&time>=this.nextTurn&&this.speed>=340&&remaining>55){
      // Compare against earlier headings, not only the previous frame: a fast arc
      // can turn through 90 degrees with very small individual pointer deltas.
      for(const old of recent){
        const dot=old.x*ux+old.y*uy;
        const cross=old.x*uy-old.y*ux;
        // With a fast L gesture the pointer has already turned while the cat
        // is still behind it. Allow a little more steering time only when
        // the pointer has really crossed the previous line of travel.
        const px=this.tx-old.px,py=this.ty-old.py,across=old.x*py-old.y*px;
        const corner=across*cross>0&&abs(across)>max(100,abs(old.x*px+old.y*py),650*(time-old.time));
        if(!corner&&time-old.time>.15)continue;
        if(dot>(corner ? .88 : .8192)||dot<-.906)continue;
        this.outside=Math.sign(cross);
        this.drift={m:cross>0?'driftRight':'driftLeft',old,entry:max(this.speed,old.speed),age:0,angle:abs(cross)};
        this.nextTurn=time+.58;recent.length=0;break;
      }
    }
    const a=this.drift;
    if(!a)return 0;
    // A real L-shaped mouse path first registers as a shallow bend while the cat
    // is still catching up. Carry the original velocity as the turn tightens.
    if(a.age<.09)a.angle=max(a.angle,abs(a.old.x*uy-a.old.y*ux));
    const span=this.outside*clamp(.15*a.entry*a.angle,34,158);
    const before=1-clamp(a.age/driftTime);
    a.age+=dt;
    if(a.age>=motions[a.m][2]){this.drift=null;return 0}
    const after=1-clamp(a.age/driftTime);
    return span*(before*before-after*after);
  }
  brakeSwing(x,y,spot,span,size,margin,time,glide,r){
    const px=(spot.y-y)/span,py=(x-spot.x)/span;
    // A very short stop has less forward travel. Keep the lateral component
    // small enough that the center is still approaching the pointer.
    const amount=min(clamp(size*.18,10,21),Math.sqrt(.23*glide*r));
    // Check the whole unshifted segment against both screen edges. A right
    // turn throws the rear to the left of the new heading, and vice versa.
    const room=(a,b,v,limit)=>v>0?(limit-margin-max(a,b))/v:v<0?(min(a,b)-margin)/-v:Infinity;
    const space=side=>max(0,min(amount,room(x,spot.x,side*px,innerWidth),room(y,spot.y,side*py,innerHeight)));
    let side=this.outside&&time<this.nextTurn+.4?this.outside:(Math.random()<.5?1:-1);
    if(space(-side)>space(side))side=-side;
    const swing=side*space(side);
    return {m:side>0?'brake':'brakeRight',sx:px*swing,sy:py*swing};
  }
  slide(time){
    const b=this.brake,age=time-b.start,duration=motions[b.m][2];
    if(age>=duration){
      this.stop();
      return {x:b.ex,y:b.ey,d:this.facing};
    }
    // The first paw plant sheds speed quickly. Then the paws slide until they grip.
    // Integrating the two decreasing speeds keeps the travel independent of frame rate.
    const u=clamp(age/slideTime),plant=1-clamp(age/b.plant);
    const skid=b.glide*slideTime*(u-u**5/5);
    const catchUp=(b.speed-b.glide)*b.plant*(1-plant**3)/3;
    const f=u===1?1:clamp((skid+catchUp)/b.span);
    this.speed=b.glide*(1-u**4)+(b.speed-b.glide)*plant**2;
    const swing=smooth(0,.29,age)-smooth(.29,.55,age);
    return {x:mix(b.x,b.ex,f)+b.sx*swing,y:mix(b.y,b.ey,f)+b.sy*swing,d:this.facing,m:b.m,t:age/duration};
  }
  gait(from,x,y,size,dt,excess=0){
    const dx=x-from.x,dy=y-from.y,travel=hypot(dx,dy);
    if(travel<.001||dt<=0){
      this.running=false;this.runAge=0;
      return {x,y,d:this.facing};
    }
    this.facing=directionOf(dx,dy);
    const speed=travel/dt;
    // Complete the first bound while moving. Stopping or strolling always overrides it.
    const run=excess>0&&(excess>=85||speed>=235||(this.running&&(speed>110||this.runAge<.26)));
    if(!this.running||!run)this.runAge=0;
    const rhythm=run?clamp(speed/(size*.85),this.runAge<.26?1/.26:3.2,4.2):min(2.25,speed/(size*.57));
    this.running=run;
    if(run)this.runAge+=dt;
    this.phase=(this.phase+min(.24,rhythm*dt))%1;
    return {x,y,d:this.facing,m:this.running?'run':'walk',t:this.phase};
  }
  chase(from,target,size,gap,dt,time,canStroll,quietLeft=3,allowBrake=true,allowDrift=allowBrake){
    dt=clamp(dt,.001,.05);
    const r=standOff(size,gap),margin=min(size*.39,r*.68);
    const still=this.tx===target.x&&this.ty===target.y;
    this.tx=target.x;this.ty=target.y;
    if(this.brake){
      if(allowBrake&&still&&this.brake.r===r)return this.slide(time);
      this.stop();
    }
    const x=clamp(from.x,margin,innerWidth-margin),y=clamp(from.y,margin,innerHeight-margin);
    const dx=target.x-x,dy=target.y-y,dist=hypot(dx,dy);
    if(!canStroll){this.stroll=null;this.nextStroll=null}
    // Start only beyond a small dead band. Moving the pointer closer never pushes the cat away.
    if(dist>r+(this.pursuing?.5:4)){
      this.pursuing=true;
      this.stroll=this.nextStroll=null;
      const spot=restingSpot(target,{x,y},size,gap);
      const tx=spot.x-x,ty=spot.y-y,remaining=hypot(tx,ty);
      const finish=allowBrake&&still&&this.running&&this.runAge>=.26;
      if(finish&&remaining>4&&remaining<=60&&this.speed*slideTime*.8>=remaining){
        // Match the last running step exactly. Both speeds are positive and the
        // area under their sum is the distance to the usual resting spot.
        const plant=min(.15,1.2*remaining/this.speed);
        const glide=(remaining-this.speed*plant/3)/(slideTime*.8-plant/3);
        this.running=false;this.drift=null;this.headings.length=0;
        const swing=this.brakeSwing(x,y,spot,remaining,size,margin,time,glide,r);
        this.brake={x,y,ex:spot.x,ey:spot.y,r,start:time-dt,speed:this.speed,span:remaining,plant,glide,...swing};
        return this.slide(time);
      }
      const ux=tx/max(.001,remaining),uy=ty/max(.001,remaining);
      const lateral=this.turn(ux,uy,dist-r,time,dt,allowDrift);
      const speed=this.speed*max(0,ux*this.ax+uy*this.ay);
      this.ax=ux;this.ay=uy;
      const grip=this.drift ? .55+.45*smooth(.065,.17,this.drift.age) : 1;
      this.speed=speed+clamp(min(1150,7.5*remaining)-speed,-5200*dt,5200*dt*grip);
      // Even a long rendering frame must leave room for braking.
      if(finish&&remaining>60)this.speed=min(this.speed,(remaining-50)/dt);
      if(lateral)this.speed=min(this.speed,Math.sqrt(1150**2-(lateral/dt)**2));
      const travel=min(remaining,this.speed*dt);
      let nx=x+ux*travel,ny=y+uy*travel;
      if(lateral){
        // The perpendicular component follows the latest target as the pointer
        // keeps turning. At a screen edge only take a step that still closes in.
        const side=Math.sign(lateral)*min(abs(lateral),.99*Math.sqrt(max(0,travel*(2*dist-travel))));
        const sx=clamp(nx+uy*side,margin,innerWidth-margin);
        const sy=clamp(ny-ux*side,margin,innerHeight-margin);
        const distance=hypot(target.x-sx,target.y-sy);
        if(distance>=r&&distance<dist){nx=sx;ny=sy}
      }
      const step=this.gait(from,nx,ny,size,dt,dist-r);
      if(this.drift&&this.running){
        const {m,age}=this.drift;
        this.facing=directionOf(dx,dy);
        return {x:nx,y:ny,d:this.facing,m,t:age/motions[m][2]};
      }
      this.drift=null;
      if(allowDrift&&this.running&&this.speed>=340&&time>=this.nextTurn){
        this.headings.push({time,x:ux,y:uy,speed:this.speed,px:this.tx,py:this.ty});
      }else this.headings.length=0;
      return step;
    }
    this.drift=null;this.headings.length=0;
    if(dist>3)this.facing=directionOf(dx,dy);
    if(this.pursuing&&dist>r){
      this.stop();
      const spot=restingSpot(target,{x,y},size,gap);
      if(hypot(spot.x-x,spot.y-y)<1)return {...spot,d:this.facing};
    }
    this.pursuing=this.running=false;
    this.speed=this.runAge=0;
    // One chance to take a short walk before settling into the seated clips.
    if(canStroll&&this.nextStroll===null){
      this.nextStroll=quietLeft>=1.6&&Math.random()<.25?time+.5+Math.random()*min(.65,quietLeft-1.6):Infinity;
    }
    if(canStroll&&!this.stroll&&time>=this.nextStroll){
      this.nextStroll=Infinity;
      for(let i=0;quietLeft>.8&&i<30;i++){
        const turn=(Math.random()*2-1)*1.25,angle=Math.atan2(-dy,-dx)+turn;
        const radius=r*(.68+.31*Math.random());
        const ex=target.x+radius*cos(angle),ey=target.y+radius*sin(angle);
        const travel=hypot(ex-x,ey-y);
        if(!insideScreen(ex,ey,margin)||travel<.18*size||travel>.7*size)continue;
        this.stroll={x,y,ex,ey,began:time,duration:min(quietLeft-.1,.7+.29*abs(turn))};
        break;
      }
    }
    if(this.stroll){
      const s=this.stroll,u=ease((time-s.began)/s.duration);
      if(u===1)this.stroll=null;
      return this.gait(from,mix(s.x,s.ex,u),mix(s.y,s.ey,u),size,dt);
    }
    return {x,y,d:this.facing};
  }
}
