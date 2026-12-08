// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
const assert=require('node:assert/strict'),pw=require('playwright'),JSZip=require('../apps/slides/vendor/jszip-3.10.1/jszip.min.js'),fs=require('node:fs/promises');
const port=process.env.YAVC_CHROME_TEST_PORT||'8467';
const tables='| First | Value |\n| --- | --- |\n| Alpha | 1 |\n\n| Second | Value |\n| --- | --- |\n| Beta | 2 |\n';
(async()=>{for(const engine of process.argv.slice(2).length?process.argv.slice(2):['chromium','firefox','webkit']){
 const browser=await pw[engine].launch({headless:true});try{
  const page=await browser.newPage({acceptDownloads:true});page.setDefaultTimeout(30000);
  await page.goto(`http://slides.localhost:${port}/`);await page.locator('.deck-film .deck-thumb').first().waitFor();
  const load=text=>page.evaluate(text=>pudlActions.run('yavc.slides/load@1',{text},{grant:'all'}),text);
  const exportPptx=()=>page.evaluate(()=>pudlCommands.run('export-pptx',null,document.querySelector('[data-applet="slides"]')));
  await load('## Two tables\n\n'+tables);
  const pending=page.waitForEvent('download');await exportPptx();const download=await pending;
  const zip=await JSZip.loadAsync(await fs.readFile(await download.path()));const xml=await zip.file('ppt/slides/slide1.xml').async('string');
  const found=await page.evaluate(xml=>{
   const doc=new DOMParser().parseFromString(xml,'application/xml'),ns='http://schemas.openxmlformats.org/drawingml/2006/main',pns='http://schemas.openxmlformats.org/presentationml/2006/main';
   return Array.from(doc.getElementsByTagNameNS(pns,'graphicFrame')).flatMap(frame=>{
    const table=frame.getElementsByTagNameNS(ns,'tbl')[0];if(!table)return [];
    const y=Number(frame.getElementsByTagNameNS(ns,'off')[0].getAttribute('y')),height=Array.from(table.getElementsByTagNameNS(ns,'tr')).reduce((sum,row)=>sum+Number(row.getAttribute('h')),0);
    return [{cells:Array.from(table.getElementsByTagNameNS(ns,'t'),t=>t.textContent),y,height}];
   });
  },xml);
  assert.deepEqual(found.map(t=>t.cells),[['First','Value','Alpha','1'],['Second','Value','Beta','2']]);
  assert.ok(found[0].height>0&&found[1].height>0&&found[1].y>=found[0].y+found[0].height,'The two tables overlap');
  await load('{{slide:layout=title}}\n# Unsupported tables\n\n'+tables);await exportPptx();await page.locator('.toast.danger').filter({hasText:/slide 1.*table/i}).waitFor();
  console.log(engine+': both native PowerPoint tables retain their cells; unsupported table layout is refused');
 }finally{await browser.close();}
}})().catch(e=>{console.error(e);process.exitCode=1;});
