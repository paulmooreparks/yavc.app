// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
// A form that refuses to open because an edit is unfinished says why in the host's notice, as an error, and opens no dialog (docs/review.md,
// "A refused form says why in a notice"). Before, the refusal was thrown before the command's promise existed, so it reached no notice at all.
const assert=require('node:assert/strict'),pw=require('playwright');
const port=process.env.YAVC_CHROME_TEST_PORT||'8465',REASON='Finish the current edit before opening this form.';
(async()=>{for(const engine of process.argv.slice(2).length?process.argv.slice(2):['chromium','firefox','webkit']){
    const browser=await pw[engine].launch({headless:true});try{
        const page=await browser.newPage({viewport:{width:1400,height:950}}),errors=[];page.setDefaultTimeout(30000);
        page.on('pageerror',e=>errors.push(e.message));
        await page.addInitScript(()=>{window.unhandled=[];window.addEventListener('unhandledrejection',e=>window.unhandled.push(String(e.reason&&e.reason.message||e.reason)));});
        await page.goto(`http://localhost:${port}/applet/docs`);await page.locator('.cm-content').waitFor({state:'attached'});
        const call=(name,input={})=>page.evaluate(({name,input})=>pudlActions.run('yavc.docs/'+name+'@1',input,{grant:'all'}),{name,input});
        await call('new',{path:'~/refusal.md',text:'# Note\n\nA paragraph.\n'});await call('view',{mode:'visual'});
        await page.locator('.ProseMirror').first().waitFor();await page.locator('.ProseMirror p').first().click();
        // The page says an edit is unfinished, as it does while a source block is being edited.
        await page.evaluate(()=>{window.yavcMdEditor._page.flush=function(){return false;};});
        await page.evaluate(()=>{pudlCommands.run('insert-sc-figure',null,document.querySelector('[data-applet]'));});
        await page.waitForFunction(reason=>Array.from(document.querySelectorAll('.yavc-notice:not([hidden]), [role="alert"]')).some(n=>n.textContent.includes(reason)),REASON);
        assert.equal(await page.getByRole('dialog').count(),0,engine+': no picture dialog opens');
        assert.deepEqual(await page.evaluate(()=>window.unhandled),[],engine+': the refusal is not an unhandled rejection');
        assert.deepEqual(errors,[],engine+': no page errors');
        console.log(engine+': a form refused for an unfinished edit says why in a notice and opens no dialog.');
    }finally{await browser.close();}
}})().catch(error=>{console.error(error);process.exitCode=1;});
