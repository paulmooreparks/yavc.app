// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
// Three findings of the Slides review of 8 December 2026 (docs/review.md):
//   1. PowerPoint export keeps a picture's caption, as a line under it, and what it shows, as its description, not "preencoded.png".
//   2. Insert, Other, Picture in Visual offers Browse, as Docs' picture dialog does, when the host has a file service.
//   3. A thumbnail's accessible name follows a renamed slide heading at once, not only when the filmstrip is rebuilt.
const assert=require('node:assert/strict'),fs=require('node:fs'),pw=require('playwright'),JSZip=require('../apps/slides/vendor/jszip-3.10.1/jszip.min.js');
const port=process.env.YAVC_CHROME_TEST_PORT||'8464';
const PIXEL='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const deck='---\ntitle: Review deck\n---\n\n# Old heading\n\nFirst slide.\n\n---\n\n# Chart\n\n{{figure:'+PIXEL+' alt="Three synthetic bars" caption="Synthetic bar chart"}}\n';
const action=(page,name,input={})=>page.evaluate(({name,input})=>pudlActions.run('yavc.slides/'+name+'@1',input,{grant:'all'}),{name,input});
(async()=>{for(const engine of process.argv.slice(2).length?process.argv.slice(2):['chromium','firefox','webkit']){
    const browser=await pw[engine].launch({headless:true});try{
        const page=await browser.newPage({viewport:{width:1400,height:950}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(30000);
        await page.goto(`http://slides.localhost:${port}/`);await page.locator('.yavc-command-toolbar').waitFor();
        await action(page,'load',{text:deck});await action(page,'view',{mode:'text'});
        // 1. The PowerPoint file's second slide has the picture's description and its caption.
        const pending=page.waitForEvent('download');await page.evaluate(()=>pudlCommands.run('export-pptx',null,document.querySelector('[data-applet]')));
        const zip=await JSZip.loadAsync(fs.readFileSync(await (await pending).path()));
        const slide=await zip.file('ppt/slides/slide2.xml').async('string'),descr=(/<p:pic>[\s\S]*?descr="([^"]*)"/.exec(slide)||[])[1];
        assert.equal(descr,'Three synthetic bars',engine+': the picture is described by what it shows');
        assert.match(slide,/<a:t>Synthetic bar chart<\/a:t>/,engine+': the caption is on the slide');
        // 3. Renaming the first slide's heading in Text renames its thumbnail for a screen reader as well as for the eye.
        await page.evaluate(()=>{const cm=CM.EditorView.findFromDOM(document.querySelector('.cm-editor')),text=cm.state.doc.toString(),at=text.indexOf('Old heading');cm.dispatch({changes:{from:at,to:at+'Old heading'.length,insert:'New heading'}});});
        await page.waitForFunction(()=>(document.querySelector('.deck-thumb[data-slide="0"]')||{}).title==='New heading');
        assert.equal(await page.locator('.deck-thumb[data-slide="0"]').getAttribute('aria-label'),'1. New heading',engine+': the thumbnail\'s accessible name follows the heading');
        // 2. Insert, Other, Picture in Visual offers Browse beside the address.
        await action(page,'view',{mode:'visual'});await page.locator('.ProseMirror').first().waitFor();
        await page.evaluate(()=>{pudlCommands.run('insert-sc-figure',null,document.querySelector('[data-applet]'));});
        const dialog=page.getByRole('dialog');await dialog.waitFor();
        assert.equal(await dialog.getByRole('button',{name:'Browse…',exact:true}).count(),1,engine+': the picture dialog offers Browse');
        await dialog.getByRole('button',{name:'Cancel',exact:true}).click();await dialog.waitFor({state:'detached'});
        assert.deepEqual(errors,[]);
        console.log(engine+': PowerPoint keeps a picture\'s caption and description, the picture dialog offers Browse, and a thumbnail\'s name follows its heading.');
    }finally{await browser.close();}
}})().catch(error=>{console.error(error);process.exitCode=1;});
