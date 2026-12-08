// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
// A picture or a status label already in a note can be changed from the keyboard alone (docs/review.md, "A picture or label can be changed from
// the keyboard"): Ctrl+End and the left arrow select it, as the Yavc.App Tester found, Enter opens its form, and Shift+F10 opens a context menu
// whose Change It opens the same form. Before, both took a press of the pointer.
const assert=require('node:assert/strict'),pw=require('playwright');
const port=process.env.YAVC_CHROME_TEST_PORT||'8478';
const PIXEL='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const CASES=[['picture','# Picture\n\n{{figure:'+PIXEL+' alt="A dot"}}\n','Change the Picture'],['status label','# Label\n\nThe work is {{status:green Done}}\n','Change the Status Label']];
(async()=>{for(const engine of process.argv.slice(2).length?process.argv.slice(2):['chromium','firefox','webkit']){
    const browser=await pw[engine].launch({headless:true});try{
        const p=await browser.newPage({viewport:{width:1300,height:900}}),errors=[];p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));
        await p.goto(`http://localhost:${port}/applet/docs`);await p.locator('.cm-content').first().waitFor({state:'attached'});
        const call=(name,input={})=>p.evaluate(({name,input})=>pudlActions.run('yavc.docs/'+name+'@1',input,{grant:'all'}),{name,input});
        for(const [what,text,title] of CASES){
            await call('new',{path:'~/'+what.replace(' ','-')+'.md',text});await call('view',{mode:'visual'});
            const page=p.locator('.ProseMirror').first();await page.locator('h1').waitFor();await page.focus();
            const select=async()=>{await p.keyboard.press('Control+End');await p.keyboard.press('ArrowLeft');
                await p.waitForFunction(()=>!!document.querySelector('.ProseMirror .pm-source.selected, .ProseMirror .pm-sc.selected'),null,{timeout:5000});};
            // Enter on the selected object opens its form.
            await select();await p.keyboard.press('Enter');
            let d=p.getByRole('dialog',{name:title,exact:true});await d.waitFor();
            await p.keyboard.press('Escape');await d.waitFor({state:'hidden'});
            assert.equal((await call('document')).text,text,engine+' '+what+': Enter and Escape leave the note as it was');
            // Shift+F10 opens the context menu, whose first row is Change It; Enter on it opens the same form.
            await page.focus();await select();await p.keyboard.press('Shift+F10');
            const item=p.getByRole('menuitem',{name:'Change It…'});await item.waitFor();
            assert.equal(await item.evaluate(n=>n===document.activeElement||n.contains(document.activeElement)||n.getAttribute('tabindex')==='0'),true,engine+' '+what+': Change It is where the menu starts');
            await p.keyboard.press('Enter');
            d=p.getByRole('dialog',{name:title,exact:true});await d.waitFor();
            await p.keyboard.press('Escape');await d.waitFor({state:'hidden'});
        }
        assert.deepEqual(errors,[]);
        console.log(engine+': a picture and a status label open their forms with Enter and with Shift+F10, Change It, from the keyboard alone.');
    }finally{await browser.close();}
}})().catch(error=>{console.error(error);process.exitCode=1;});
