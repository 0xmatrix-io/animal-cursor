// All paths use logical cursor coordinates. The export is rendered at 4×.
function drawIcons(){
  const makeCanvas=size=>{
    const canvas=document.createElement('canvas');canvas.width=canvas.height=size;return canvas;
  };
  const surfaces={},urls={},ink='#211e23',white='#fffefb';
  for(const id of ['laser','paw','yarn','feather']){
    const canvas=makeCanvas(128),ctx=canvas.getContext('2d');
    ctx.scale(4,4);ctx.lineJoin='round';ctx.lineCap='round';
    const path=v=>typeof v==='string'?new Path2D(v):v;
    const fill=(p,c)=>{ctx.fillStyle=c;ctx.fill(path(p))};
    const stroke=(p,c,w)=>{ctx.lineWidth=w;ctx.strokeStyle=c;ctx.stroke(path(p))};
    const oval=(x,y,rx,ry=rx,angle=0)=>{
      const p=new Path2D();p.ellipse(x,y,rx,ry,angle,0,Math.PI*2);return p;
    };
    const stops=(g,list)=>{for(const [offset,c] of list)g.addColorStop(offset,c);return g};
    const vertical=(top,bottom,list)=>stops(ctx.createLinearGradient(0,top,0,bottom),list);
    const tip='M4 4 L14.6 6.7 7.3 14.2 Z';
    if(id==='laser'){
      // A small bright core marks the click, even against a white document.
      const radial=(r,list)=>stops(ctx.createRadialGradient(16,16,0,16,16,r),list);
      fill(oval(16,16,15.75),radial(15.75,[[0,'#ff1425'],[.24,'#ff1425ee'],[.40,'#ff183578'],[.65,'#ff294a29'],[1,'#ff002800']]));
      fill(oval(16,16,5.25),'#fffafa');
      fill(oval(16,16,4.36),radial(4.36,[[0,'#fffdf6'],[.30,'#fffdfa'],[.49,'#ff7d70'],[.63,'#ff292d'],[.90,'#fa0024'],[1,'#c6002b']]));
    }
    if(id==='paw'){
      // Four beans and a central pad. The pointed tip shares the black outline.
      const outline='M-8.2 4.8 C-13.5 3.1 -14.9 -5.9 -9.2 -7.1 Q-8.4 -7.3 -7.4 -7 C-7.6 -13.3 -2.2 -14.5 0 -10.1 C2.2 -14.5 7.6 -13.3 7.4 -7 Q8.4 -7.3 9.2 -7.1 C14.9 -5.9 13.5 3.1 8.2 4.8 C8.8 10.4 4.3 11.6 0 10.1 C-4.3 11.6 -8.8 10.4 -8.2 4.8Z';
      const rotate=()=>{ctx.translate(17.2,17.2);ctx.rotate(-.68)};
      stroke(tip,white,2.85);ctx.save();rotate();stroke(outline,white,2.85);ctx.restore();
      fill(tip,ink);rotate();fill(outline,ink);
      for(const [x,y,w,h,a] of [[-9,-1.74,2.18,3.22,-.43],[-3.47,-6.68,2.4,3.68,-.15],[3.47,-6.68,2.4,3.68,.15],[9,-1.74,2.18,3.22,.43]]){
        fill(oval(x,y,w,h,a),vertical(y-h,y+h,[[0,'#ffc8bb'],[.55,'#ff9b9e'],[1,'#f47385']]));
        fill(oval(x-.5,y-1.65,.7,.97,a),'#fff0d9d9');
      }
      const pad='M0 -1.25 C-2 -1.25 -3.35 .02 -4.25 1.74 C-5.1 3.2 -7.2 4.7 -6.03 7 C-4.65 9.9 -1.95 7.72 0 7.87 C1.95 7.72 4.65 9.9 6.03 7 C7.2 4.7 5.1 3.2 4.25 1.74 C3.35 .02 2 -1.25 0 -1.25Z';
      fill(pad,vertical(-1.25,8.6,[[0,'#ffc2ba'],[.6,'#ff969d'],[1,'#f57086']]));
      stroke('M-2.86 2.55 Q-2 1.02 -.42 .87','#fff3dcbf',1.13);
    }
    if(id==='yarn'){
      const thread='M13 22.6 C7.8 22.8 6.5 27.5 11.8 27.6 C16.8 27.8 20.2 23.3 25.7 25.4 Q27.6 26.5 27.5 27.4';
      const ball=oval(16.15,15.55,9.8);
      stroke(tip,white,2.8);stroke(thread,white,6.1);stroke(ball,white,4.9);
      fill(tip,ink);stroke(thread,ink,3.65);stroke(thread,'#f8bc2d',1.55);
      fill(ball,stops(ctx.createRadialGradient(11.5,10,1,16,14,12),[[0,'#fff0a6'],[.46,'#ffcf40'],[.74,'#fbbb27'],[1,'#dc8312']]));
      ctx.save();ctx.clip(ball);
      function wool(line){
        ctx.save();ctx.translate(0,1.02);stroke(line,'#ffed96',.84);ctx.restore();
        stroke(line,'#a85c12',1.06);
      }
      for(const line of [
        'M10 5 Q17 7.1 21.6 15.1','M14.6 4.2 Q22 7.3 24.6 15.4','M20 4.6 Q25 7.1 27 12.7',
        'M5 8 Q13.8 8.4 18.5 15.4','M5 11 Q11.9 11.2 15.65 17.5','M4 14 Q9.8 14 13.2 20','M4 17 Q8 17.5 11.45 22.3',
        'M9.9 24.75 Q16.4 12.65 27 15.4','M12.2 27 Q17 16.7 27.4 18.6','M16 27 Q19.5 20.8 26.1 21.6'
      ])wool(line);
      ctx.restore();stroke(ball,ink,1.75);
    }
    if(id==='feather'){
      const plume='M4 4 C9 4 13.7 4.7 17 6.96 L16.2 9.66 19.02 8.45 Q21 10.4 21.88 13.9 L20.06 15.13 22.25 15.75 Q22.87 18.3 21.6 21.3 Q16.9 22.85 12.78 20.33 L12.8 17.84 11.1 19.05 Q8.03 17.18 7.02 13.85 L9.35 13.98 6.2 11.98 Q4.65 8.7 4 4Z';
      const cord='M20.3 19.75 Q22.5 23.4 28.45 27.95';
      const ferrule='M19 22.2 L22.24 19.12 Q23.08 18.36 23.83 19.12 L25.1 20.5 Q25.91 21.27 25.15 22.05 L21.94 25.14 Q21.21 25.88 20.34 25.08 L19 23.78 Q18.24 23.03 19 22.2Z';
      stroke(cord,white,5.1);stroke(plume,white,4.45);stroke(ferrule,white,4.45);
      stroke(cord,ink,2.36);
      fill(plume,vertical(4,22,[[0,'#bbffdf'],[.52,'#66d7c3'],[1,'#19a8af']]));
      ctx.save();ctx.clip(path(plume));
      fill('M4 4 Q16.2 13.22 21.82 21.8 L9 25 1 8 Z',vertical(6,23,[[0,'#50c9c2'],[1,'#3e80c4']]));
      stroke('M8.5 9.7 Q12 10.4 12.8 12.3 M17.77 15.8 L17.02 12.35 M12.5 17.03 L17.8 16.48','#165a73',1.04);
      stroke('M9.05 6.53 Q12.32 7.14 14.86 8.83','#f4ffd9',1.30);
      ctx.restore();
      stroke(plume,ink,1.68);stroke('M6.4 5.94 Q16 13.3 21.85 21.82',ink,1.42);
      fill(ferrule,'#ffc636');stroke(ferrule,ink,1.54);stroke('M20.37 22.42 L22.63 20.39','#ffe994',.93);
    }
    const reduced=makeCanvas(32),small=reduced.getContext('2d');
    small.imageSmoothingEnabled=true;small.imageSmoothingQuality='high';small.drawImage(canvas,0,0,32,32);
    surfaces[id]=canvas;urls[id]={large:canvas.toDataURL(),small:reduced.toDataURL()};
    const h=id==='laser'?16:4;
    if(small.getImageData(h,h,1,1).data[3]<220)throw Error(id+': hotspot is transparent');
    for(const [x,y,w,h] of [[0,0,32,1],[0,31,32,1],[0,0,1,32],[31,0,1,32]]){
      if(small.getImageData(x,y,w,h).data.some((v,i)=>i%4===3&&v>24))throw Error(id+': clipping');
    }
  }
  const chart=makeCanvas(736);chart.height=464;
  const preview=chart.getContext('2d');preview.imageSmoothingQuality='high';
  for(let i=0;i<2;i++){
    preview.fillStyle=['#f4f3ef','#22232b'][i];preview.fillRect(0,i*232,736,232);
    Object.values(surfaces).forEach((s,j)=>{
      preview.drawImage(s,j*176+40,i*232+24,128,128);
      preview.drawImage(s,j*176+88,i*232+174,32,32);
    });
  }
  return {urls,chart:chart.toDataURL()};
}
