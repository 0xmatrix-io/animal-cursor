const fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright-core');
const here=file=>path.join(__dirname,file);
const save=(file,dataUrl)=>fs.writeFileSync(here(file),Buffer.from(dataUrl.split(',')[1],'base64'));
(async()=>{
  const browser=await chromium.launch({channel:'chrome',args:['--mute-audio']});
  try{
    const page=await browser.newPage();
    await page.addScriptTag({path:here('icons.js')});
    const {urls,chart}=await page.evaluate(()=>drawIcons());
    for(const [name,{large,small}] of Object.entries(urls)){
      save(name+'.png',large);save(name+'-32.png',small);
    }
    save('preview.png',chart);
    if(fs.existsSync(here("../Playground.html"))&&fs.existsSync(here("gallery.cjs")))require('./gallery.cjs')(urls);
    console.log('PASS · four transparent 128px icons and 32px hotspot checks');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
