const fs=require('node:fs');
process.chdir(__dirname);
const read=name=>fs.readFileSync('web/'+name,'utf8'),b64=name=>fs.readFileSync(name).toString('base64');
const rig=read('idle.js')+'\n'+read('gallop.js')+'\n'+read('front.js')+'\n'+read('cat.js')+'\n'+read('puppy-motion.js')+'\n'+read('puppy.js')+'\nconst renderSlim=(()=>{\n'+read('slim.js')+'\nreturn renderCat;})();';
const parts={styles:read('style.css')+'\n'+read('desktop.css'),logo:read('logo.svg'),icon:b64('web/logo.svg'),rig,chase:read('chase.js'),files:read('desktop.js'),behavior:read('app.js').replace('{{meow}}',b64('sound/meow.wav')).replace('{{meow2}}',b64('sound/meow2.wav')).replace('{{bark}}',b64('sound/bark.wav')).replace('{{bark2}}',b64('sound/bark2.wav'))};
for (const key of ['laser','paw','yarn','feather']) {
 const hot=key==='laser'?16:4;
 parts.styles+='\nhtml[data-cursor-style="'+key+'"] #arena {cursor:url("data:image/png;base64,'+b64('cursors/'+key+'-32.png')+'") '+hot+' '+hot+',auto}';
}
const themes = JSON.parse(fs.readFileSync('cursors/themes.json','utf8'));
for(const {id,hotX,hotY} of themes) {
 if(!/^theme-[a-z0-9-]+$/.test(id)) throw Error('Invalid theme name');
 parts.styles+='\nhtml[data-cursor-style="'+id+'"] #arena {cursor:url("data:image/png;base64,'+b64('cursors/small/'+id+'.png')+'") '+hotX+' '+hotY+',auto}';
}
const credits=fs.readFileSync('cursors/THIRD-PARTY-NOTICES.txt','utf8').replaceAll('--','—');
const html=read('index.html').replace(/\{\{(\w+)\}\}/g,(_,name)=>parts[name])+'\n<!--\n'+credits+'\n-->\n';
if(/\{\{\w+\}\}/.test(html))throw Error('Unresolved placeholder');
fs.writeFileSync('Playground.html',html);
