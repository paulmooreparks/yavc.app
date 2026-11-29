// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
// The desktop host's own part of the taskbar and the launcher: taskbar.js and start.js keep and restore the preferences, and Docs asks before an
// unsaved document's window closes. PUDL draws and operates the launcher and the taskbar, and PUDL's own suite tests that (launcher-resize,
// launcher-browse-focus, launcher-escape, launcher-return-focus, compact-taskbar, taskbar-arrange-toggle, taskbar-folding, taskbar-stacks and
// taskbar-pins), so this test does not repeat it. It was test-pudl-upgrade.cjs until the tests audit of 29 November 2026 (reviews-20261129,
// item 9) took the PUDL phases out.
const assert=require('node:assert/strict'),pw=require('playwright');
const port=process.env.YAVC_CHROME_TEST_PORT||'8448';
const state=p=>p.evaluate(()=>pudlLauncher.state(document.getElementById('site-start')));
const saved=(p,name)=>p.evaluate(async name=>(await(await fetch('/config/'+name)).json()),name);
// Polls the server's copy of a preference until the condition holds, since the host saves after the change.
const committed=(p,name,key,value)=>p.evaluate(async({name,key,value})=>{const get=async()=>(await(await fetch('/config/'+name)).json());const limit=Date.now()+20000;
    while(JSON.stringify(key.split('.').reduce((o,k)=>o?.[k],await get()))!==JSON.stringify(value)){if(Date.now()>limit)throw new Error(name+' '+key+' never became '+JSON.stringify(value));await new Promise(r=>setTimeout(r,50));}},{name,key,value});
async function seed(p,name,value){assert.equal(await p.evaluate(({name,value})=>pudlHost.config.set(name,value),{name,value}),null);}
async function settle(p){await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));}
(async()=>{for(const engine of process.argv.slice(2).length?process.argv.slice(2):['chromium','firefox','webkit']){
 const b=await pw[engine].launch({headless:true}),p=await b.newPage({viewport:{width:1280,height:1000}}),errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(20000);let phase='startup';
 try{
  const address=`http://localhost:${port}/?open=docs,dice&top=docs`;
  await p.goto(address);await p.waitForFunction(()=>pudlLauncher.state(document.getElementById('site-start')));await p.locator('.win[data-win="docs"] .ProseMirror').waitFor();

  // taskbar.js keeps pins it cannot resolve now (a menu that no longer exists, an application that is gone) and their references, so a pin
  // survives a release that drops it for a while.
  phase='taskbar pin envelope';
  const ids=await p.evaluate(()=>({view:pudlMenubar.siteMenuDestinationId('view'),missingMenu:pudlMenubar.siteMenuDestinationId('missing-menu-'+'x'.repeat(50))}));assert.ok(ids.missingMenu.length>128);
  const pins=['docs',ids.view,ids.missingMenu,'missing-app'],references=pins.map(id=>({id,provider:id.startsWith('pudl-menu-')?'pudl-site-menus':'applications'}));
  await seed(p,'desktop-taskbar',{version:1,pins,order:pins.map(id=>'pin:'+id),references});
  // The launcher's preference shape before version 2, when it had pinned and collapsed flags; start.js reads it as the pane presentation.
  await seed(p,'site-launcher',{pinned:true,collapsed:false,width:940,height:710,paneSize:{width:360}});
  await p.goto(address);await p.waitForFunction(()=>pudlLauncher.state(document.getElementById('site-start'))?.presentation==='pane');await p.locator('.win-bar [data-win-pin="docs"]').waitFor();
  await p.evaluate(()=>pudlWindows.pinTaskbar('dice',true));
  await p.evaluate(async()=>{const limit=Date.now()+20000;while(!(await(await fetch('/config/desktop-taskbar')).json()).pins.includes('dice')){if(Date.now()>limit)throw new Error('The dice pin was never saved');await new Promise(r=>setTimeout(r,50));}});
  let taskbar=await saved(p,'desktop-taskbar');for(const id of pins){assert.ok(taskbar.pins.includes(id),'pin '+id+' was dropped');assert.ok(taskbar.references.some(ref=>ref.id===id),'reference '+id+' was dropped');}
  await p.reload();await p.locator('.win-bar [data-win-pin="docs"]').waitFor();taskbar=await saved(p,'desktop-taskbar');assert.ok(taskbar.pins.includes(ids.missingMenu));assert.ok(taskbar.pins.includes('missing-app'));

  phase='old launcher preferences';
  await p.waitForFunction(()=>pudlLauncher.state(document.getElementById('site-start'))?.presentation==='pane');
  let s=await state(p);assert.equal(s.width,940);assert.equal(s.height,710);assert.equal(s.paneSize.width,360);

  // start.js saves the launcher's presentation and sizes as version 2, and restores them after a reload, in the compact layout too.
  phase='launcher preferences saved and restored';
  await p.setViewportSize({width:360,height:850});await p.waitForFunction(()=>pudlLauncher.state(document.getElementById('site-start'))?.compact);
  await committed(p,'site-launcher','presentation','pane');await committed(p,'site-launcher','version',2);
  await p.reload();await p.waitForFunction(()=>pudlLauncher.state(document.getElementById('site-start'))?.compact);s=await state(p);assert.equal(s.presentation,'pane');assert.equal(s.width,940);
  await p.setViewportSize({width:1280,height:1000});await p.waitForFunction(()=>pudlLauncher.state(document.getElementById('site-start'))?.compact===false);
  const root=p.locator('#site-start'),size=p.locator('#site-launcher-size');
  await root.locator('[data-launcher-size]').click();await size.waitFor({state:'visible'});await size.locator('[data-launcher-width]').fill('422');await size.locator('[data-launcher-width]').press('Tab');await p.keyboard.press('Escape');
  await committed(p,'site-launcher','paneSize.width',422);await p.reload();await p.waitForFunction(()=>pudlLauncher.state(document.getElementById('site-start'))?.paneSize?.width===422);
  s=await state(p);assert.equal(s.presentation,'pane');assert.equal(s.width,940);

  // Docs asks before the window of an unsaved document closes, and Cancel keeps the window.
  phase='unsaved document on close';
  await p.locator('.win[data-win="docs"] .ProseMirror').waitFor();
  await p.evaluate(()=>pudlActions.run('yavc.docs/new@1',{path:'~/preferences-review.docs.md',text:'# Unsaved preferences review\n'},{grant:'all'}));
  await p.locator('.win[data-win="docs"] .ProseMirror h1').click();await p.keyboard.press('End');await p.keyboard.type(' changed');
  await p.locator('.win[data-win="docs"] [data-win-action="close"]').click();const confirm=p.getByRole('dialog',{name:/Save changes/});await confirm.waitFor();
  await confirm.getByRole('button',{name:'Cancel',exact:true}).click();assert.equal(await p.locator('.win[data-win="docs"]').count(),1);

  // A launcher opened and typed into before start.js has loaded the preferences stays open with its text, and the stored pane survives.
  phase='early launcher interaction';
  for(const width of [1280,390]){const early=await b.newPage({viewport:{width,height:900}});let release;const gate=new Promise(resolve=>release=resolve);
   try{
    await early.goto(`http://localhost:${port}/`);await early.waitForFunction(()=>pudlLauncher.state(document.getElementById('site-start')));
    await seed(early,'site-launcher',{version:2,presentation:'pane',paneSize:{width:360},width:940,height:710});
    await early.route('**/static/config.js*',async route=>{await gate;await route.continue();});
    await early.goto(`http://localhost:${port}/`,{waitUntil:'domcontentloaded'});await early.waitForFunction(()=>window.pudlMenubar?.launcherButton({visible:true}));
    await early.evaluate(()=>pudlMenubar.launcherButton({visible:true}).click());await early.locator('#site-start').waitFor({state:'visible'});await early.locator('[data-start-query]').fill('dice');
    release();await early.waitForFunction(()=>pudlLauncher.state(document.getElementById('site-start')));
    assert.equal(await early.locator('#site-start').isVisible(),true);assert.equal(await early.locator('[data-start-query]').inputValue(),'dice');
    if(width===390){assert.equal((await state(early)).presentation,'pane');await early.setViewportSize({width:1280,height:900});await early.waitForFunction(()=>pudlLauncher.state(document.getElementById('site-start'))?.compact===false);assert.equal((await state(early)).presentation,'pane');assert.equal((await state(early)).paneSize.width,360);}
   }finally{release();await early.close();}}

  // When the launcher preferences cannot be loaded, start.js writes nothing, so a passing failure cannot overwrite what was stored.
  phase='failed preference load';
  const failed=await b.newPage();
  try{
   await failed.goto(`http://localhost:${port}/`);await failed.waitForFunction(()=>pudlLauncher.state(document.getElementById('site-start')));
   await seed(failed,'site-launcher',{version:2,presentation:'pane',width:940,height:710});const original=await saved(failed,'site-launcher');
   await failed.route('**/static/start.js*',async route=>{const url=new URL(route.request().url());url.hostname='127.0.0.1';const response=await route.fetch({url:url.href});
    await route.fulfill({response,body:`{window.launcherWriteAttempts=0;const load=pudlHost.config.load,set=pudlHost.config.set;pudlHost.config.load=function(name,defaults){return name==='site-launcher'?Promise.reject(Error('Synthetic unavailable preferences')):load(name,defaults);};pudlHost.config.set=function(name,changes){if(name==='site-launcher')launcherWriteAttempts++;return set(name,changes);};}\n`+await response.text()});});
   await failed.reload();await failed.waitForFunction(()=>pudlLauncher.state(document.getElementById('site-start')));await failed.evaluate(()=>pudlLauncher.open(document.getElementById('site-start')));
   await failed.locator('[data-launcher-pin]').click();await settle(failed);
   assert.equal(await failed.evaluate(()=>launcherWriteAttempts),0);assert.deepEqual(await saved(failed,'site-launcher'),original);
  }finally{await failed.close();}

  assert.deepEqual(errors,[]);console.log(engine+': taskbar pin envelope, old launcher preferences, launcher save and restore, unsaved document on close, early launcher interaction and failed preference load passed');
 }catch(e){throw Error(engine+' '+phase+': '+e.message,{cause:e});}finally{await b.close();}
}})().catch(e=>{console.error(e);process.exitCode=1;});
