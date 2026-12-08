// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
const assert=require('node:assert/strict'),pw=require('playwright');
const port=process.env.YAVC_CHROME_TEST_PORT||'8470';
(async()=>{for(const engine of process.argv.slice(2).length?process.argv.slice(2):['chromium','firefox','webkit']){
 const browser=await pw[engine].launch({headless:true});try{for(const app of ['editor','docs']){
  const p=await browser.newPage({viewport:{width:1400,height:950}});p.setDefaultTimeout(10000);
  await p.goto(`http://${app}.localhost:${port}/`);await p.locator('.cm-content').waitFor({state:'attached'});
  const action=(name,input={})=>p.evaluate(({app,name,input})=>pudlActions.run('yavc.'+app+'/'+name+'@1',input,{grant:'all'}),{app,name,input});
  await action('new',{text:'# First\nSecond\nThird\nFourth\nFifth'});if(app==='docs')await action('view',{mode:'text'});
  const caret=()=>p.evaluate(()=>{const v=CM.EditorView.findFromDOM(document.querySelector('.cm-editor')),head=v.state.selection.main.head;return {head,line:v.state.doc.lineAt(head).number};});
  await p.getByRole('menuitem',{name:'Edit',exact:true}).click();await p.getByRole('menuitem',{name:'Go to Line…',exact:true}).click();
  const bar=p.getByRole('region',{name:'Go to Line',exact:true}),field=bar.getByRole('spinbutton',{name:'Line',exact:true});await field.waitFor();assert.ok((await bar.innerText()).includes('of 5'));
  await field.fill('3');await bar.getByRole('button',{name:'Increase',exact:true}).click();assert.equal(await field.inputValue(),'4');await bar.getByRole('button',{name:'Decrease',exact:true}).click();assert.equal(await field.inputValue(),'3');await field.press('ArrowUp');await bar.getByRole('button',{name:'Go',exact:true}).click();await bar.waitFor({state:'hidden'});assert.equal((await caret()).line,4);
  await p.locator('.cm-content').press('Control+Alt+g');await field.waitFor();assert.equal(await field.inputValue(),'4');
  const before=await caret();await field.fill('8');await field.press('Enter');await bar.getByRole('alert').filter({hasText:'Enter a line number from 1 to 5.'}).waitFor();assert.equal(await field.inputValue(),'8');assert.equal(await field.getAttribute('aria-invalid'),'true');assert.deepEqual(await caret(),before);
  await field.fill('3');await field.press('Tab');await field.fill('bad');await bar.getByRole('button',{name:'Go',exact:true}).click();await bar.getByRole('alert').filter({hasText:'Enter a line number from 1 to 5.'}).waitFor();await bar.getByRole('button',{name:'Go',exact:true}).click();assert.deepEqual(await caret(),before);assert.equal(await field.inputValue(),'bad');
  await field.fill('2.5');await field.press('Enter');await bar.getByRole('alert').filter({hasText:'Enter a line number from 1 to 5.'}).waitFor();assert.equal(await field.inputValue(),'2.5');assert.deepEqual(await caret(),before);
  await field.press('Escape');await bar.waitFor({state:'hidden'});assert.ok(await p.locator('.cm-content').evaluate(e=>document.activeElement===e));
  await p.locator('.cm-content').press('Control+Alt+g');await field.waitFor();await bar.getByRole('button',{name:'Close Go to Line',exact:true}).click();await bar.waitFor({state:'hidden'});assert.ok(await p.locator('.cm-content').evaluate(e=>document.activeElement===e));
  // The agent action keeps its existing clamping contract, separate from the human bar.
  assert.equal((await action('go-to',{line:99})).line,5);assert.equal((await caret()).line,5);await p.close();
 }console.log(engine+': Editor and Docs Go to Line validate the requested line and retain the caret on failure');}finally{await browser.close();}
}})().catch(e=>{console.error(e);process.exitCode=1;});
