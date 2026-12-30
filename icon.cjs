const {chromium}=require('playwright-core'),fs=require('node:fs'),{execFileSync}=require('child_process');
(async()=>{
const b=await chromium.launch({channel:'chrome'}),p=await b.newPage({viewport:{width:1024,height:1024}});
await p.setContent(`<style>body{margin:0;display:grid;place-items:center;background:transparent}div{margin:10%;width:80%;height:80%;display:grid;place-items:center;box-shadow:0 23px 30px -6px #0003, inset 0 4px 6px #ffffffe0,inset 0 -6px 12px #d58c18a6;border-radius:22.4%;background:linear-gradient(#ffdb6b,#ffb72a)} svg{width:84%;filter:drop-shadow(0 4px 2px #9d50032e)}</style><div>${fs.readFileSync('web/logo.svg')}</div>`);
await p.screenshot({path:'icon.png',omitBackground:true});
await b.close();
fs.mkdirSync('AppIcon.iconset',{recursive:true});
for(const x of [16,32,128,256,512])for(const k of [1,2])execFileSync('sips',['-z',String(x*k),String(x*k),'icon.png','--out',`AppIcon.iconset/icon_${x}x${x}${k===2?'@2x':''}.png`]);
execFileSync('iconutil',['--convert','icns','-o','native-assets/AppIcon.icns','AppIcon.iconset']);
})()
