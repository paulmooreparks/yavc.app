// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
// Going from a Docs tab in Visual to a tab in Text shows the Text tab's editor (docs/review.md, "A Text tab after a Visual one is drawn"):
// with the tab row's arrow keys and Enter, as the Yavc.App Tester did, and with a click. Before, leaving the Visual tab set the view to Text but
// kept the page's classes, so the Text tab's editor was hidden and Tab skipped it. No text is lost either way.
const assert=require('node:assert/strict'),pw=require('playwright');
const port=process.env.YAVC_CHROME_TEST_PORT||'8477';
(async()=>{for(const engine of process.argv.slice(2).length?process.argv.slice(2):['chromium','firefox','webkit']){
    const browser=await pw[engine].launch({headless:true});try{
        const p=await browser.newPage({viewport:{width:1300,height:900}}),errors=[];p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));
        await p.goto(`http://localhost:${port}/applet/docs`);await p.locator('.cm-content').first().waitFor({state:'attached'});
        const call=(name,input={})=>p.evaluate(({name,input})=>pudlActions.run('yavc.docs/'+name+'@1',input,{grant:'all'}),{name,input});
        const textShown=async how=>{
            await p.waitForFunction(()=>{const e=document.querySelector('.cm-editor'),r=e&&e.getBoundingClientRect();return !!r&&r.width>100&&r.height>50;},null,{timeout:5000}).catch(()=>{});
            const box=await p.locator('.cm-editor').first().boundingBox();
            assert.ok(box&&box.width>100&&box.height>50,engine+' '+how+': the Text tab\'s editor is drawn ('+JSON.stringify(box)+')');
            await p.locator('.cm-content').first().focus();
            assert.equal(await p.evaluate(()=>!!document.activeElement.closest('.cm-editor')),true,engine+' '+how+': the editor takes the focus');
            assert.equal((await call('document')).text,'# One\n\nText tab.\n',engine+' '+how+': no text is lost');
        };
        await call('new',{path:'~/one.md',text:'# One\n\nText tab.\n'});await call('view',{mode:'text'});
        await call('new',{path:'~/two.md',text:'# Two\n\nVisual tab.\n'});await call('view',{mode:'visual'});await p.locator('.ProseMirror').first().waitFor();
        // The Tester's steps: focus the selected tab, the left arrow to the Text tab, Enter.
        await p.locator('.doc-tabs [role=tab][aria-selected="true"]').focus();await p.keyboard.press('ArrowLeft');await p.keyboard.press('Enter');
        await p.waitForFunction(()=>/one\.md/.test((document.querySelector('.doc-tabs [role=tab][aria-selected="true"]')||{}).textContent||''));
        await textShown('from the keyboard');
        // Back to the Visual tab, then to the Text tab with a click.
        await p.locator('.doc-tabs [role=tab]').filter({hasText:'two.md'}).click();await p.locator('.ProseMirror').first().waitFor();
        await p.locator('.doc-tabs [role=tab]').filter({hasText:'one.md'}).click();
        await p.waitForFunction(()=>/one\.md/.test((document.querySelector('.doc-tabs [role=tab][aria-selected="true"]')||{}).textContent||''));
        await textShown('with a click');
        assert.deepEqual(errors,[]);
        console.log(engine+': a Text tab after a Visual one shows its editor, from the keyboard and with a click.');
    }finally{await browser.close();}
}})().catch(error=>{console.error(error);process.exitCode=1;});
