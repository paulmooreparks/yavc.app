// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
// Three findings of the Editor review of 8 December 2026 (docs/review.md):
//   1. replace@1 with a regular expression puts the match's group for $1, in the Editor and in Docs, as the find bar does.
//   2. close@1 that runs out of time answers its own Save question Cancel, so the document stays open and no later answer can close it.
//   3. new@1 refuses a path whose folder is not there, and a save to such a folder says the folder does not exist.
const assert=require('node:assert/strict'),pw=require('playwright');
const port=process.env.YAVC_CHROME_TEST_PORT||'8466';
const SOURCE='# Heading One\n\n## Heading Two\n';
(async()=>{for(const engine of process.argv.slice(2).length?process.argv.slice(2):['chromium','firefox','webkit']){
    const browser=await pw[engine].launch({headless:true});try{
        const page=await browser.newPage({viewport:{width:1400,height:900}}),errors=[];page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(e.message));
        for(const [app,url] of [['editor',`http://localhost:${port}/applet/editor`],['docs',`http://localhost:${port}/applet/docs`]]){
            await page.goto(url);await page.locator('.cm-content').first().waitFor({state:'attached'});
            const call=(name,input={},opts={})=>page.evaluate(({app,name,input,opts})=>pudlActions.run('yavc.'+app+'/'+name+'@1',input,Object.assign({grant:'all'},opts)).then(r=>({ok:r}),e=>({error:e.message})),{app,name,input,opts});
            // 1. A regular expression's group.
            await call('new',{path:'~/groups-'+app+'.md',text:SOURCE});if(app==='docs')await call('view',{mode:'text'});
            const replaced=await call('replace',{find:'Heading (\\w+)',replace:'Section $1 ($&)',regex:true});
            assert.equal(replaced.ok&&replaced.ok.replaced,2,engine+' '+app+': two matches are replaced: '+JSON.stringify(replaced));
            assert.equal((await call('document')).ok.text,'# Section One (Heading One)\n\n## Section Two (Heading Two)\n',engine+' '+app+': $1 is the group and $& the match');
            if(app!=='editor')continue;
            // 2. A close that runs out of time leaves the document open, with no question left behind.
            await call('set-text',{text:'changed\n'});
            const closed=await call('close',{},{runMs:1500});
            assert.match(closed.error||'',/did not finish/,engine+': the close action fails when nobody answers in time: '+JSON.stringify(closed));
            await page.waitForTimeout(300);
            assert.equal(await page.locator('dialog[open]').filter({hasText:'Save changes'}).count(),0,engine+': no Save question is left open after the action failed');
            const docs=(await call('documents')).ok.documents;
            assert.ok(docs.some(d=>d.name==='groups-editor.md'&&d.modified),engine+': the changed document is still open: '+JSON.stringify(docs));
            // 3. A folder that is not there.
            const made=await call('new',{path:'~/no-such-folder/a.md',text:'x\n'});
            assert.match(made.error||'',/folder ~\/no-such-folder does not exist/,engine+': new@1 refuses a path in a missing folder: '+JSON.stringify(made));
            const saved=await call('save',{path:'~/no-such-folder/b.md'});
            assert.match(saved.error||'',/folder ~\/no-such-folder does not exist/,engine+': a save to a missing folder says so: '+JSON.stringify(saved));
        }
        assert.deepEqual(errors,[]);
        console.log(engine+': regex groups in replace, a timed-out close, and a missing folder all behave and say what happened.');
    }finally{await browser.close();}
}})().catch(error=>{console.error(error);process.exitCode=1;});
