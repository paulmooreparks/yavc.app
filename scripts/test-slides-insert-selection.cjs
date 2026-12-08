// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
const assert=require('node:assert/strict'),pw=require('playwright');
const port=process.env.YAVC_CHROME_TEST_PORT||'8468';
(async()=>{for(const engine of process.argv.slice(2).length?process.argv.slice(2):['chromium','firefox','webkit']){
 const browser=await pw[engine].launch({headless:true});try{
  const p=await browser.newPage({viewport:{width:1500,height:1000}});p.setDefaultTimeout(15000);
  await p.route('**/synthetic-review.png',r=>r.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==','base64')}));
  await p.goto(`http://slides.localhost:${port}/`);await p.locator('.deck-film .deck-thumb').first().waitFor();
  const menu=async names=>{for(const name of names)await p.getByRole('menuitem',{name,exact:true}).click();};
  for(const kind of ['table','picture']){
   await p.getByRole('button',{name:'Text',exact:true}).click();const cm=p.locator('.deck-text .cm-content');await cm.waitFor();await cm.click();await p.keyboard.press('Control+a');await p.keyboard.insertText('{{slide}}\n## A slide\n\nSummary.\n');
   await p.getByRole('button',{name:'Visual',exact:true}).click();await p.locator('.deck-stage .ProseMirror').getByRole('heading',{name:'A slide'}).waitFor();
   await p.locator('.deck-stage .ProseMirror p').filter({hasText:'Summary.'}).click({position:{x:15,y:15}});await p.keyboard.press('End');await p.keyboard.press('Enter');
   if(kind==='table'){await menu(['Insert','Table','Insert Table']);await p.locator('.deck-stage .ProseMirror table').waitFor();}
   else{await menu(['Insert','Other','Picture']);const dialog=p.getByRole('dialog',{name:'Insert a Picture'});await dialog.getByLabel('Picture',{exact:true}).fill('/synthetic-review.png');await dialog.getByLabel('What It Shows').fill('An example');await dialog.getByRole('button',{name:'Insert',exact:true}).click();await p.locator('.deck-stage .ProseMirror figure').waitFor();}
   await p.getByRole('button',{name:'Text',exact:true}).click();const source=await cm.innerText(),insertion=kind==='table'?source.indexOf('| Heading 1'):source.indexOf('{{figure:');
   assert.ok(insertion>source.indexOf('Summary.')&&source.indexOf('Summary.')>source.indexOf('## A slide'),`${kind} was inserted in the wrong place: ${source}`);
  }
  console.log(engine+': immediate visual Picture and Table insertion follows the last paragraph');
 }finally{await browser.close();}
}})().catch(e=>{console.error(e);process.exitCode=1;});
