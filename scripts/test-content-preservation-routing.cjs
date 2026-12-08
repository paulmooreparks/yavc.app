// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
const assert=require('node:assert/strict'),pw=require('playwright'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const port=process.env.YAVC_CHROME_TEST_PORT||'8441',evidence=path.join(os.tmpdir(),'yavc-preservation-routing-evidence');fs.mkdirSync(evidence,{recursive:true});
const action=(p,name,input={})=>p.evaluate(({name,input})=>pudlActions.run('yavc.slides/'+name+'@1',input,{grant:'all'}),{name,input});
const sources=[
 '',
 '# Heading with trailing spaces  \n\nUnknown {{future-widget:option=keep}}.\n\n<!-- retained -->',
 '\ufeff---\r\n# keep this front comment\r\ntitle: "Preserved title"\r\ncustom: untouched\r\n---\r\n\r\n{{slide}}\r\n# One  \r\n\r\n--- \t\r\n\r\n## Two\r\n\r\n```md\r\n---\r\n```\r\n',
 '# Mixed first\r\n\r\n---  \n\n# Mixed second  \r\n\r\n---\r\n\n# Final without newline',
 '# Legacy CR\r\r--- \r\r# Second\r'
];
const firstBytes=(p,name)=>p.evaluate(async name=>Array.from(new Uint8Array((await pcSiteFs.contentBytes.read({resource:'~/'+name,maxBytes:1024*1024})).bytes)).slice(0,3),name);
// Invented notes only. Each fixture has one editable paragraph between two source spans that must survive byte for byte.
const clinicalNotes=[
 {
  name:'intake',eol:'\n',
  before:'---\ntitle: "Practice intake"\ndate: 2026-12-01\nauthor: "Example counsellor"\n---\n\n# Observations\n\nPronunciation examples: mā and nǚ.  \nThe client corrected the spelling\nwhile describing the exercise.\n\n',
  paragraph:'Client described the words mā, nǚ, paṭam and tamiḻ with care.',
  after:'\n\n# Follow-up\n\n- Discuss routine\n  - Revisit paṭam\n  - Revisit tamiḻ\n- Record preferences\n\n1. Review the exercise\n   1. Note the tone\n   2. Note the spelling\n2. Discuss the next visit\n\n- [x] Discussed consent\n- [ ] Review goals\n'
 },
 {
  name:'review',eol:'\r\n',
  before:'---\ntitle: "Practice review"\ndate: 2026-12-02\nauthor: "Example counsellor"\n---\n\n# Plan review\n\n1. Discuss mā\n   1. Repeat nǚ\n   2. Repeat paṭam\n2. Review the list\n\n- [x] Agreed on the exercise\n- [ ] Confirm the next visit\n\n',
  paragraph:'Client recorded tamiḻ and nǚ, then read the spelling of mā and paṭam aloud.',
  after:'\n\nThe appointment was calm.  \nThe note includes the same\nwords as the exercise.\n\n- Review preferences\n  - Keep the client’s wording\n- Check the plan\n'
 },
 {
  name:'closing',eol:'\n',
  before:'---\ntitle: "Practice closing note"\ndate: 2026-12-03\nauthor: "Example counsellor"\n---\n\n# Session summary\n\n- Discuss written examples\n  - mā, nǚ, paṭam, tamiḻ\n- Record feedback\n\n',
  // The same letters in decomposed form must retain their code points too.
  paragraph:'Client repeated the examples ' + 'mā, nǚ, paṭam and tamiḻ'.normalize('NFD') + ' and checked the spelling.',
  after:'\n\nWritten summary sent.  \nThe next step is to retain\nthe original wording.\n\n1. Confirm understanding\n   1. Review the written examples\n2. Agree on the plan\n\n- [x] Summary reviewed\n- [ ] Follow-up arranged'
 }
];
const readBytes=(p,name)=>p.evaluate(async name=>Array.from(new Uint8Array((await pcSiteFs.contentBytes.read({resource:'~/'+name,maxBytes:65536})).bytes)),name).then(Buffer.from);

async function checkClinicalNote(docs,note){
 const name='clinical-preserve-'+note.name+'.md';
 const prefix=Buffer.from(note.before.replaceAll('\n',note.eol)),suffix=Buffer.from(note.after.replaceAll('\n',note.eol));
 const source=Buffer.concat([prefix,Buffer.from(note.paragraph),suffix]);
 const edited=note.paragraph.replace('Client ','Client also ');
 await docs.evaluate(async({name,bytes})=>{const F=await yavcUtil.siteFs();const result=await F.writeBytes(F.home(),name,new Uint8Array(bytes),'text/plain');if(result.error)throw new Error(result.error);},{name,bytes:[...source]});
 assert.deepEqual(await readBytes(docs,name),source,'The input file must contain the fixture bytes');
 await docs.evaluate(async name=>{await pudlActions.run('yavc.docs/open-file@1',{path:'~/'+name},{grant:'all'});await pudlActions.run('yavc.docs/view@1',{mode:'visual'},{grant:'all'});},name);
 await docs.waitForFunction(()=>document.querySelector('[data-command="view-visual"]')?.getAttribute('aria-pressed')==='true');
 const paragraph=docs.locator('.doc-page .ProseMirror[aria-busy="false"] > p').filter({hasText:note.paragraph});
 await paragraph.waitFor();
 assert.equal(await paragraph.textContent(),note.paragraph,'The Visual paragraph must retain the original text');
 assert.equal(await paragraph.evaluate(p=>p.isContentEditable),true);
 await paragraph.click();
 await docs.keyboard.press('Home');
 for(const _ of 'Client ')await docs.keyboard.press('ArrowRight');
 // Verify the insertion point in the drawn paragraph before typing. A click alone need not place it there.
 assert.equal(await paragraph.evaluate(p=>{const sel=getSelection();if(!sel.isCollapsed||!p.contains(sel.anchorNode))return null;const range=document.createRange();range.selectNodeContents(p);range.setEnd(sel.anchorNode,sel.anchorOffset);return range.toString();}),'Client ');
 await docs.keyboard.type('also ');
 await docs.evaluate(()=>pudlActions.run('yavc.docs/save@1',{}, {grant:'all'}));
 const saved=await readBytes(docs,name);
 const expected=Buffer.concat([prefix,Buffer.from(edited),suffix]);
 if(!saved.equals(expected)){
  fs.writeFileSync(path.join(evidence,name+'.before'),source);
  fs.writeFileSync(path.join(evidence,name+'.expected'),expected);
  fs.writeFileSync(path.join(evidence,name+'.saved'),saved);
 }
 assert.ok(saved.subarray(0,prefix.length).equals(prefix),'Every byte before the edited paragraph must survive: '+JSON.stringify(saved.toString('utf8')));
 assert.ok(saved.subarray(saved.length-suffix.length).equals(suffix),'Every byte after the edited paragraph must survive: '+JSON.stringify(saved.toString('utf8')));
 assert.equal(saved.subarray(prefix.length,saved.length-suffix.length).toString('utf8'),edited,'Only the inserted word may change in the paragraph');
 assert.deepEqual(saved,expected,'The saved UTF-8 bytes must match the intended edit');
 assert.equal((await docs.evaluate(()=>pudlActions.run('yavc.docs/document@1',{}, {grant:'all'}))).modified,false);
}
(async()=>{for(const engine of process.argv.slice(2).length?process.argv.slice(2):['chromium','firefox','webkit']){
 const browser=await pw[engine].launch({headless:true}),p=await browser.newPage({viewport:{width:1450,height:1000}});p.setDefaultTimeout(25000);let phase='boot';const errors=[];p.on('pageerror',e=>errors.push(e.message));
 try{
  phase='Editor native no-op saves';await p.goto(`http://editor.localhost:${port}/`);await p.locator('.cm-content').waitFor({state:'attached'});
  for(let i=0;i<sources.length;i++){
   const name='editor-preserve-'+i+'.md',source=sources[i];await p.evaluate(async({name,source})=>{const F=await yavcUtil.siteFs();await F.write(F.home(),name,source,false);},{name,source});
   /* The Editor opens a Markdown file only as its text, and only when asked for the text (DESIGN.md, decision 131). */
   await assert.rejects(p.evaluate(name=>pudlActions.run('yavc.editor/open-file@1',{path:'~/'+name},{grant:'all'}),name),/A Markdown document opens in Docs\. Use yavc\.docs\/open-file@1/);
   await p.evaluate(async name=>{await pudlActions.run('yavc.editor/open-file@1',{path:'~/'+name,view:'text'},{grant:'all'});await pudlActions.run('yavc.editor/save@1',{}, {grant:'all'});},name);
   assert.equal(await p.evaluate(name=>pcSiteFs.readHome(pcSiteFs.resolve(pcSiteFs.home(),name)),name),source);
   assert.equal((await p.evaluate(()=>pudlActions.run('yavc.editor/document@1',{}, {grant:'all'}))).modified,false);
  }
  /* Split is drawn by Docs now, so the save that follows a drawn view is tested there. */
  phase='Docs Split no-op saves';const docs=await browser.newPage({viewport:{width:1450,height:1000}});docs.setDefaultTimeout(25000);docs.on('pageerror',e=>errors.push(e.message));await docs.goto(`http://docs.localhost:${port}/`);await docs.locator('.cm-content').waitFor({state:'attached'});
  for(let i=0;i<sources.length;i++){
   const name='docs-preserve-'+i+'.md',source=sources[i];await docs.evaluate(async({name,source})=>{const F=await yavcUtil.siteFs();await F.write(F.home(),name,source,false);},{name,source});
   await docs.evaluate(async name=>{await pudlActions.run('yavc.docs/open-file@1',{path:'~/'+name},{grant:'all'});await pudlActions.run('yavc.docs/view@1',{mode:'split'},{grant:'all'});await pudlActions.run('yavc.docs/save@1',{}, {grant:'all'});},name);
   assert.equal(await docs.evaluate(name=>pcSiteFs.readHome(pcSiteFs.resolve(pcSiteFs.home(),name)),name),source);
   assert.equal((await docs.evaluate(()=>pudlActions.run('yavc.docs/document@1',{}, {grant:'all'}))).modified,false);
  }
  for(const note of clinicalNotes){phase='Docs Visual clinical note '+note.name;await checkClinicalNote(docs,note);console.log(engine+': clinical note '+note.name+' saved with only the intended word inserted');}
  await docs.close();
  phase='native Editor copy';await p.evaluate(()=>pudlActions.run('yavc.editor/open-file@1',{path:'~/editor-preserve-3.md',view:'text'},{grant:'all'}));await p.evaluate(()=>{window.copyDone=pudlCommands.run('save-as',null,document.querySelector('[data-applet]'));});const picker=p.locator('.fb-picker[open]');await picker.waitFor();await picker.getByLabel('File Name',{exact:true}).fill('native-copy.md');await picker.getByRole('button',{name:'Save',exact:true}).click();await p.evaluate(()=>copyDone);assert.equal(await p.evaluate(()=>pcSiteFs.readHome(pcSiteFs.resolve(pcSiteFs.home(),'native-copy.md'))),sources[3]);
  phase='Markdown typed preservation';const markdown='# Heading\r\n\r\n<!-- retain this comment -->\r\n\r\n{{future-widget:mode=keep}}\r\n\r\n```custom language=keep\r\nraw <tag>\r\n```\r\n';const typed=await p.evaluate(async source=>{const m=await yavcMdEngine();const doc=m.doc(source);const unchanged=m.markdown(JSON.parse(JSON.stringify(doc)));doc.content[0].content[0].text='Edited';return {unchanged,edited:m.markdown(doc)};},markdown);assert.equal(typed.unchanged,markdown);assert.match(typed.edited,/Edited/);assert.ok(typed.edited.includes('<!-- retain this comment -->'));assert.ok(typed.edited.includes('{{future-widget:mode=keep}}'));assert.ok(typed.edited.includes('```custom language=keep\r\nraw <tag>\r\n```'));
  await p.evaluate(()=>pudlHost.config.set('editor',{}));
  await p.goto(`http://slides.localhost:${port}/`);await action(p,'deck');
  for(let i=0;i<sources.length;i++){
   phase='unchanged source '+i;const name='preserve-'+i+'.slides.md',source=sources[i];await p.evaluate(async({name,source})=>{const F=await yavcUtil.siteFs();await F.write(F.home(),name,source,false);},{name,source});await action(p,'open',{path:'~/'+name});
   assert.equal((await action(p,'text')).text,source.replace(/^\ufeff/,''));for(const mode of ['text','visual','split'])await action(p,'view',{mode});await action(p,'save');assert.equal(await p.evaluate(name=>pcSiteFs.readHome(pcSiteFs.resolve(pcSiteFs.home(),name)),name),source);assert.deepEqual(await firstBytes(p,name),source.startsWith('\ufeff')?[239,187,191]:[...Buffer.from(source.slice(0,3))]);
  }
  phase='one slide edit';await action(p,'open',{path:'~/preserve-2.slides.md'});await action(p,'set-text',{index:1,text:'# Edited first\n'});const edited=(await action(p,'text')).text;assert.match(edited,/^---\r\n# keep this front comment\r\ntitle: "Preserved title"\r\ncustom: untouched\r\n---\r\n/);assert.ok(edited.endsWith('--- \t\r\n\r\n## Two\r\n\r\n```md\r\n---\r\n```\r\n'));await action(p,'save');
  phase='metadata edit';await action(p,'set-deck',{title:'Changed title'});const changed=(await action(p,'text')).text;assert.match(changed,/custom: untouched/);assert.match(changed,/# keep this front comment/);assert.ok(changed.endsWith('--- \t\r\n\r\n## Two\r\n\r\n```md\r\n---\r\n```\r\n'));
  phase='plan-only host';const windows=await p.locator('.win').count();const plan=await p.evaluate(()=>pudlHost.fileResolution.resolve({name:'intro.slides.md',mime:'text/plain',verifiedText:true,writable:true}));assert.equal(plan.plan.applet,'slides');assert.equal(plan.plan.view,'visual');assert.equal(await p.locator('.win').count(),windows);
  const missing=await p.evaluate(()=>pudlHost.fileResolution.resolve({name:'notes.md',verifiedText:true}));assert.equal(missing.status,'resolved');assert.equal(missing.plan.applet,'docs');assert.equal(missing.plan.view,'visual');
  phase='valid preferences';const preferences={version:1,rules:[{id:'markdown-source',match:{suffix:'.md'},type:'markdown',applet:'editor',operation:'open',view:'text'}]};await p.evaluate(value=>pudlHost.config.set('file-associations',value),preferences);assert.equal((await p.evaluate(()=>pudlHost.fileResolution.resolve({name:'notes.md',verifiedText:true}))).plan.applet,'editor');
  phase='invalid preferences';await p.evaluate(()=>pudlHost.config.set('file-associations',{version:99,rules:[]}));const retained=await p.evaluate(()=>pudlHost.fileResolution.resolve({name:'notes.md',verifiedText:true}));assert.equal(retained.plan.applet,'editor');assert.match(retained.preferenceError,/retained/);assert.equal((await p.evaluate(()=>pudlHost.config.load('file-associations',{}))).version,99);
  assert.deepEqual(errors,[]);await p.screenshot({path:path.join(evidence,engine+'.png')});console.log(engine+': native deck source, untouched spans, metadata and plan-only host resolution passed');
 }catch(err){await p.screenshot({path:path.join(evidence,engine+'-failed.png')}).catch(()=>{});fs.writeFileSync(path.join(evidence,engine+'-failed.txt'),phase+'\n'+err.stack+'\n'+errors.join('\n'));throw new Error(engine+' '+phase+': '+err.message);}finally{await browser.close();}
}})().catch(err=>{console.error(err);process.exitCode=1;});
