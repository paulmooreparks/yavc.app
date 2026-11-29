// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
// Docs' Document Stylesheet and Slides' Edit Style Blocks open with Mod+Shift+B, and Mod+Shift+F opens nothing in either, since Dinah's file
// search takes it (DESIGN.md decision 216). The key is pressed in the editor's text, where a person would press it. No customer text is used.
const assert=require('node:assert/strict'),pw=require('playwright');
const port=process.env.YAVC_CHROME_TEST_PORT||'8449';
const action=(p,app,name,input={})=>p.evaluate(({app,name,input})=>pudlActions.run('yavc.'+app+'/'+name+'@1',input,{grant:'all'}),{app,name,input});
async function settle(p){await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(r,200)))));}
(async()=>{for(const engine of process.argv.slice(2).length?process.argv.slice(2):['chromium','firefox','webkit']){
 const browser=await pw[engine].launch({headless:true});
 try{for(const app of ['docs','slides']){
  const p=await browser.newPage({viewport:{width:1200,height:900}}),errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(20000);
  try{
   await p.goto(`http://${app}.localhost:${port}/`);await p.locator('[data-applet][data-applet-state="running"]').waitFor();
   if(app==='docs')await action(p,app,'new',{path:'~/stylesheet-key.docs.md',text:'# Key review\n\nEditable paragraph.\n'});
   else await action(p,app,'load',{text:'# Key review\n\nEditable paragraph.\n'});
   await action(p,app,'view',{mode:'visual'});await p.locator('.ProseMirror h1').first().click();
   const dialogs=p.locator('dialog[open]');
   await p.keyboard.press('ControlOrMeta+Shift+F');await settle(p);
   assert.equal(await dialogs.count(),0,app+': Mod+Shift+F opened a dialog');
   await p.keyboard.press('ControlOrMeta+Shift+B');const dialog=dialogs.last();await dialog.waitFor();
   const name=await dialog.evaluate(d=>d.getAttribute('aria-label')||(d.getAttribute('aria-labelledby')||'').split(/\s+/).map(id=>document.getElementById(id)?.textContent||'').join(' '));
   assert.match(name,/Stylesheet|Style/,app+': Mod+Shift+B opened '+name);
   await dialog.getByRole('button',{name:'Cancel',exact:true}).click();await dialog.waitFor({state:'hidden'});
   assert.deepEqual(errors,[]);console.log(engine+' '+app+': Mod+Shift+B opens "'+name.trim()+'", Mod+Shift+F opens nothing');
  }finally{await p.close();}
 }}finally{await browser.close();}
}})().catch(e=>{console.error(e);process.exitCode=1;});
