// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
// A native Text editor's accessible name follows the accepted Save As name.
const assert=require('node:assert/strict'),pw=require('playwright');
const port=process.env.YAVC_CHROME_TEST_PORT||'8440';
(async()=>{for(const engine of process.argv.slice(2).length?process.argv.slice(2):['chromium','firefox','webkit']){
 const b=await pw[engine].launch({headless:true}),p=await b.newPage({viewport:{width:1440,height:960}});p.setDefaultTimeout(20000);
 try{
  await p.goto('http://docs.localhost:'+port+'/?view=text');const text=p.locator('.cm-content:visible');await text.waitFor();assert.equal(await text.getAttribute('aria-label'),'Text of untitled-1.docs.md');
  await text.focus();const original='# Invented note\n\nKeep these words.\n';await p.keyboard.insertText(original);await p.keyboard.press('ControlOrMeta+s');
  const picker=p.getByRole('dialog',{name:'Save As',exact:true});await picker.waitFor();await picker.getByRole('textbox',{name:'File Name',exact:true}).fill('keyboard-note.md');await picker.getByRole('button',{name:'Save',exact:true}).click();await picker.waitFor({state:'hidden'});
  await p.waitForFunction(()=>document.querySelector('[data-role="where"]').textContent==='~/keyboard-note.md');
  assert.equal(await text.getAttribute('aria-label'),'Text of keyboard-note.md');
  assert.equal((await p.evaluate(()=>pcSiteFs.contentResources.read({resource:'~/keyboard-note.md'}))).text,original);
  console.log(engine+': the Text accessible name follows Save As and the saved bytes are exact');
 }finally{await b.close();}
}})().catch(err=>{console.error(err);process.exitCode=1;});
