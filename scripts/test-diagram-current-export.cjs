// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
const assert=require('node:assert/strict'),pw=require('playwright'),fs=require('node:fs/promises');
const port=process.env.YAVC_CHROME_TEST_PORT||'8469';
(async()=>{for(const engine of process.argv.slice(2).length?process.argv.slice(2):['chromium','firefox','webkit']){
 const browser=await pw[engine].launch({headless:true});try{
  const p=await browser.newPage({acceptDownloads:true,viewport:{width:1500,height:1000}});p.setDefaultTimeout(30000);const failures=[];
  await p.goto(`http://diagrams.localhost:${port}/`);await p.locator('.cm-content').waitFor();
  const action=(name,input={})=>p.evaluate(({name,input})=>pudlActions.run('yavc.diagrams/'+name+'@1',input,{grant:'all'}),{name,input});
  const cmd=id=>p.evaluate(id=>pudlCommands.run(id,null,document.querySelector('[data-applet="diagrams"]')),id);
  const download=async id=>{const pending=p.waitForEvent('download');await cmd(id);const d=await pending;return fs.readFile(await d.path());};
  const replace=async text=>{await p.locator('.dg .cm-content').click();await p.keyboard.press('Control+a');await p.keyboard.insertText(text);};
  const displayed=label=>p.waitForFunction(label=>{const place=document.querySelector('.dg-place');if(!place)return false;return place.textContent.includes(label)||Array.from(place.querySelectorAll('img')).some(img=>decodeURIComponent(img.getAttribute('src')||'').includes(label));},label);
  const pixels=buf=>p.evaluate(async bytes=>{const image=await createImageBitmap(new Blob([new Uint8Array(bytes)],{type:'image/png'})),c=document.createElement('canvas');c.width=image.width;c.height=image.height;const ctx=c.getContext('2d');ctx.drawImage(image,0,0);const data=ctx.getImageData(0,0,c.width,c.height).data;return [c.width,c.height,...new Uint8Array(await crypto.subtle.digest('SHA-256',data))];},Array.from(buf));
  for(const kind of ['d2','mermaid']){
   const text=label=>kind==='d2'?`direction: right\na: ${label}\nb: Finish\na -> b: Next\n`:`flowchart LR\n A[${label}] -->|Next| B[Finish]\n`;
   await action('new',{kind,text:text('Original label')});await action('view',{mode:'split'});
   const old=await pixels(await download('export-png-1'));
   await replace(text('Revised SVG label'));const svg=(await download('export-svg')).toString();if(!svg.includes('Revised SVG label')||svg.includes('Original label'))failures.push(kind+': immediate SVG did not contain the revised label');
   // A fresh source edit gives the PNG its own pending draw. Compare its pixels with a completed rendering of that same text.
   await displayed('Revised SVG label');
   await replace(text('Revised PNG label'));const immediate=await pixels(await download('export-png-1'));
   await displayed('Revised PNG label');const expectedSvg=(await download('export-svg')).toString();assert.ok(expectedSvg.includes('Revised PNG label'));
   const expected=await pixels(await download('export-png-1'));
   if(JSON.stringify(immediate)!==JSON.stringify(expected)||JSON.stringify(immediate)===JSON.stringify(old))failures.push(kind+': immediate PNG did not match the current drawing');
   // A mistaken new source must not download the last good drawing while its redraw is still queued.
   let downloads=0;const count=()=>downloads++;p.on('download',count);
   await replace(kind==='d2'?'a: {':'flowchart LR\n A --> [');await cmd('export-svg');
   await p.locator('.notice').filter({hasText:/could not be exported.*mistake/i}).waitFor();
   p.off('download',count);assert.equal(downloads,0,kind+': invalid source downloaded a drawing');
  }
  assert.deepEqual(failures,[]);console.log(engine+': immediate D2 and Mermaid SVG/PNG exports contain the edited drawing');
 }finally{await browser.close();}
}})().catch(e=>{console.error(e);process.exitCode=1;});
