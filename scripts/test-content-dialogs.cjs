// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
const assert=require('node:assert/strict'),pw=require('playwright'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const dialogLayout=require('./dialog-layout.cjs');
const port=process.env.YAVC_CHROME_TEST_PORT||'8442',out=path.join(os.tmpdir(),'yavc-content-dialog-evidence'+(process.env.YAVC_DIALOG_LARGE_TEXT==='1'?'-large':''));fs.mkdirSync(out,{recursive:true});
const action=(p,app,name,input={})=>p.evaluate(({app,name,input})=>pudlActions.run('yavc.'+app+'/'+name+'@1',input,{grant:'all'}),{app,name,input});
/* A D2 drawing selects on the release of a press that began on its hit layer (apps/diagrams/canvas.js). The review before each pick changes the
   window size and the colour mode, and a mode change makes d2.js draw the picture again: the place is aria-busy while it compiles, then its
   children are replaced and canvas.js puts the layer back over the new picture. So the test waits until the drawing in view is idle, with its
   layer in the page, shown and lying over the picture, and then clicks once, without force, so that Playwright reports anything covering the
   item. That one click must select it. */
async function drawingIdle(p){await p.waitForFunction(()=>{const place=Array.from(document.querySelectorAll('.dg-editable')).find(n=>n.offsetParent!==null);if(!place||place.getAttribute('aria-busy')==='true')return false;
 const layer=place.querySelector(':scope > .dg-layer'),img=place.querySelector(':scope > img.sc-diagram-image');if(!layer||!img||getComputedStyle(layer).display==='none')return false;
 const a=layer.getBoundingClientRect(),b=img.getBoundingClientRect();return ['left','top','width','height'].every(k=>Math.abs(a[k]-b[k])<1);});}
// A straight vertical or horizontal connection has a box of zero width or height, which Playwright counts as not visible, so a connection is
// clicked at the middle of its path, after checking that the path is the topmost element there, which is what Playwright's own check confirms.
// A click that selects nothing has happened once in 107 hosted rounds (stress run 48037695048, docs/backlog.md), with no cause in its log. So each
// pick records the pointer events on the drawing and, only when the selection does not come, prints them with the layer, the picture, the drawing's
// selection and the modes that can take a click (connecting, placing, panning, dragging), so that the next failure says why.
function watchPick(){window.pickLog=[];if(window.pickWatching)return;window.pickWatching=true;
 const name=n=>n&&n.getAttribute?(n.tagName+'.'+String(n.getAttribute('class')||'').split(' ').join('.')).slice(0,60):String(n);
 for(const t of ['pointerdown','pointermove','pointerup','pointercancel','gotpointercapture','lostpointercapture','click'])document.addEventListener(t,e=>{const place=Array.from(document.querySelectorAll('.dg-editable')).find(n=>n.offsetParent!==null),l=place&&place.querySelector(':scope > .dg-layer');window.pickLog.push({t,at:Math.round(performance.now()),target:name(e.target),x:Math.round(e.clientX||0),y:Math.round(e.clientY||0),layerIn:!!(l&&l.isConnected),busy:place&&place.getAttribute('aria-busy'),selected:Array.from(document.querySelectorAll('.dg-hit.is-selected')).map(name)});},{capture:true});}
function pickState(at){const root=document.querySelector('[data-applet]'),place=Array.from(document.querySelectorAll('.dg-editable')).find(n=>n.offsetParent!==null);
 const r=n=>n?(b=>[Math.round(b.left),Math.round(b.top),Math.round(b.width),Math.round(b.height)])(n.getBoundingClientRect()):null,layer=place&&place.querySelector(':scope > .dg-layer'),img=place&&place.querySelector(':scope > img.sc-diagram-image');
 return {log:window.pickLog,rootClasses:root&&String(root.className),placeClasses:place&&String(place.className),busy:place&&place.getAttribute('aria-busy'),layer:r(layer),layerIn:!!(layer&&layer.isConnected),img:r(img),
  atPoint:at?(n=>n&&(n.tagName+'.'+String(n.getAttribute('class')||'')).slice(0,60))(document.elementFromPoint(at.x,at.y)):null,selected:Array.from(document.querySelectorAll('.dg-hit.is-selected')).map(n=>String(n.getAttribute('class'))),
  dialogs:Array.from(document.querySelectorAll('dialog[open]')).map(d=>(d.querySelector('h1,h2,h3')||{}).textContent),status:Array.from(document.querySelectorAll('[role=status],[role=alert],.toast')).map(n=>n.textContent.trim()).filter(Boolean).slice(0,4),active:document.activeElement&&String(document.activeElement.className).slice(0,60)};}
async function pick(p,target,selected){await drawingIdle(p);await p.evaluate(watchPick);let at=null;
 if(target.includes('dg-hit-line')){at=await p.locator(target).first().evaluate(path=>{const svg=path.ownerSVGElement,m=path.getScreenCTM(),q=path.getPointAtLength(path.getTotalLength()/2),pt=svg.createSVGPoint();pt.x=q.x;pt.y=q.y;const s=pt.matrixTransform(m);return {x:s.x,y:s.y,top:document.elementFromPoint(s.x,s.y)===path};});
  assert.equal(at.top,true,'something covers the middle of the connection');await p.mouse.click(at.x,at.y);}
 else await p.locator(target).first().click();
 await p.waitForFunction(s=>!!document.querySelector(s),selected,{timeout:5000}).catch(async()=>{const state=await p.evaluate(pickState,at).catch(e=>({unreadable:e.message}));throw new Error('one click on '+target+' did not select it. At the failure: '+JSON.stringify(state));});}
const command=(p,id)=>p.evaluate(id=>{window.contentDialogCommand=pudlCommands.run(id,null,document.querySelector('[data-applet]'));},id);
async function review(p,app,id,engine){
 const dialog=p.locator('dialog[open]').last();await dialog.waitFor();
 if(id==='insert-sc-toc'){
  const field=dialog.getByLabel('From Heading Level',{exact:true});await field.fill('invalid');await field.press('Tab');await dialog.getByRole('button',{name:'Insert',exact:true}).click();assert.equal(await dialog.isVisible(),true);assert.equal(await field.getAttribute('aria-invalid'),'true');await field.fill('2');await field.press('Tab');
 }
 if(id==='cv-resize'){
  const before=(await action(p,app,'diagram')).text,field=dialog.getByLabel('Width (px)',{exact:true});await field.fill('invalid');await field.press('Tab');await dialog.getByRole('button',{name:'Resize',exact:true}).click();assert.equal(await dialog.isVisible(),true);assert.equal((await action(p,app,'diagram')).text,before);await field.fill('200');await field.press('Tab');await dialog.getByRole('button',{name:'Resize',exact:true}).click();await dialog.waitFor({state:'hidden'});assert.equal(JSON.parse((await action(p,app,'diagram')).text).nodes[0].width,200);await command(p,id);await dialog.waitFor();
 }
 if(id==='typography')await p.waitForFunction(()=>document.querySelector('.md-typography-dialog .dialog-body')?.getAttribute('aria-busy')!=='true');
 if(id==='properties'||id==='deck-title'){await dialog.getByRole('button',{name:'Add a Property',exact:true}).click();await dialog.getByLabel('Name',{exact:true}).fill('review');await dialog.getByLabel('Value',{exact:true}).fill('Custom property value');}
 const title=await dialog.evaluate(d=>d.getAttribute('aria-label') || (d.getAttribute('aria-labelledby')||'').split(/\s+/).map(id=>document.getElementById(id)?.textContent||'').join(' '));assert.ok(title.trim(),id+' has no name');
 for(const width of [1200,360]){await p.setViewportSize({width,height:900});await p.evaluate(theme=>pudlSetTheme(theme),width===360?'dark':'light');assert.equal(await dialog.evaluate(d=>d.scrollWidth>d.clientWidth+2),false,app+' '+id+' overflow');
  if(width===1200&&['header-footer','cv-select-items'].includes(id))assert.ok((await dialog.boundingBox()).width>=600,id+' is capped at the default dialog width');
  if(id==='page-setup')assert.equal(await dialog.locator('.number-field:visible').evaluateAll(fields=>fields.every(n=>n.getBoundingClientRect().width>=120)),true,'Page Setup measurements need room for digits and spin buttons');
  await dialog.screenshot({animations:'disabled',path:path.join(out,engine+'-'+app+'-'+id+'-'+width+'.png')});
  if(width===360&&(id==='properties'||id==='deck-title')){const value=dialog.getByLabel('Value',{exact:true});await value.scrollIntoViewIfNeeded();assert.ok((await value.boundingBox()).width>=150,'custom property value is cramped');await dialog.screenshot({animations:'disabled',path:path.join(out,engine+'-'+app+'-'+id+'-custom-'+width+'.png')});}}
 for(let i=0;i<8;i++){await p.keyboard.press(i%2?'Shift+Tab':'Tab');assert.equal(await dialog.evaluate(d=>d.contains(document.activeElement)||d===document.activeElement),true,id+' loses focus');}
 const cancel=dialog.getByRole('button',{name:'Cancel',exact:true});if(await cancel.count())await cancel.click();else await p.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});await p.setViewportSize({width:1200,height:900});
 return {engine,app,id,title,result:'rendered, narrow layout, cancellation and keyboard checked'};
}
(async()=>{const results=[];for(const engine of process.argv.slice(2).length?process.argv.slice(2):['chromium','firefox','webkit']){
 const browser=await pw[engine].launch({headless:true});
 try{for(const app of ['docs','slides','diagrams']){
  const p=await browser.newPage({viewport:{width:1200,height:900}});await dialogLayout.prepare(p);p.setDefaultTimeout(20000);let phase='boot';
  try{
   await p.goto(`http://${app}.localhost:${port}/`);await p.locator('[data-applet][data-applet-state="running"]').waitFor();
   if(app==='docs')await p.locator('.cm-content').waitFor({state:'attached'});
   if(app==='diagrams'){
    await action(p,app,'new',{kind:'canvas'});await action(p,app,'set-text',{text:JSON.stringify({nodes:[{id:'a',type:'text',x:0,y:0,width:160,height:80,text:'First shape'},{id:'b',type:'text',x:240,y:80,width:160,height:80,text:'Second shape'}],edges:[{id:'ab',fromNode:'a',toNode:'b'}]})});
    for(const id of ['cv-select-items','cv-connect','cv-resize','cv-reconnect-start','cv-reconnect-end','common-toolbar-customize']){phase=id;await action(p,app,'canvas-view',{op:'select',kind:id.includes('reconnect')?'edge':'node',key:id.includes('reconnect')?'ab':'a'});await command(p,id);results.push(await review(p,app,id,engine));}
    phase='canvas searchable selection';await action(p,app,'canvas-view',{op:'select',key:'a'});await command(p,'cv-select-items');let d=p.getByRole('dialog',{name:'Select Canvas Items',exact:true});await d.getByLabel('Find an Item',{exact:true}).fill('Second shape');const list=d.getByRole('listbox');await list.focus();await p.keyboard.press('Home');await p.keyboard.press('Space');assert.match(await d.locator('[data-selection-count]').innerText(),/2 selected/);await d.getByLabel('Find an Item',{exact:true}).fill('no match');assert.equal(await d.locator('[data-no-items]').isVisible(),true);await d.getByRole('button',{name:'Select',exact:true}).click();await d.waitFor({state:'hidden'});await command(p,'cv-select-items');d=p.getByRole('dialog',{name:'Select Canvas Items',exact:true});await d.waitFor();assert.equal(await d.locator('[data-item-row][aria-selected="true"]').count(),2);await d.getByRole('button',{name:'Cancel',exact:true}).click();
    phase='D2 forms';await action(p,app,'new',{kind:'d2'});await action(p,app,'set-text',{text:'a: First\nb: Second\nbox: Container\na -> b: Next\n'});await action(p,app,'view',{mode:'preview'});await action(p,app,'render');
    for(const id of ['shape-label','shape-rename','shape-move-into']){phase=id;await pick(p,'.dg-hit-shape','.dg-hit-shape.is-selected');await command(p,id);results.push(await review(p,app,id,engine));}
    phase='connection label';await pick(p,'.dg-hit-line .dg-hit-wide','.dg-hit-line.is-selected');await command(p,'shape-label');results.push(await review(p,app,'connection-label',engine));
   }else{
    if(app==='docs')await action(p,app,'new',{path:'~/dialog-review.docs.md',text:'# Review\n\nEditable paragraph.\n'});
    else await action(p,app,'load',{text:'# Review\n\nEditable paragraph.\n\n---\n\n# Second\n\nOther paragraph.\n'});
    await action(p,app,'view',{mode:'visual'});await p.locator('.ProseMirror').waitFor();
    const before=(await action(p,app,app==='docs'?'document':'text')).text;
    const base=app==='docs'?['page-setup','typography','header-footer','properties','stylesheet','custom-shortcodes','document-zoom-custom']:['deck-colours','slide-colours','deck-stylesheet','deck-style-block','custom-shortcodes','slide-class','background-image','deck-title','slide-delete'];
    const ids=base.concat(['color','class','link','common-toolbar-customize'],['figure','video','applet','code','toc','status','kbd','glyph','page','anchor'].map(n=>'insert-sc-'+n));
    for(const id of ids){phase=id;if(app==='docs')await action(p,app,'view',{mode:['page-setup','header-footer','document-zoom-custom'].includes(id)?'document':'visual'});await p.locator('.ProseMirror h1').first().click();await command(p,id);results.push(await review(p,app,id,engine));assert.equal((await action(p,app,app==='docs'?'document':'text')).text,before,app+' '+id+' changed on cancellation');}
   }
   assert.equal(await p.locator('.site-menubar .menubar-title[data-menu-id="go"]').count(),0);console.log(engine+' '+app+': content dialog rendering and cancellation checked');
  }catch(error){await p.screenshot({animations:'disabled',path:path.join(out,engine+'-'+app+'-failed.png')}).catch(()=>{});throw new Error(engine+' '+app+' '+phase+': '+error.message);}finally{await p.close();}
 }}finally{await browser.close();fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(results,null,2));}
}})().catch(error=>{console.error(error);process.exitCode=1;});
