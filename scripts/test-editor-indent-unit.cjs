// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
// The Editor takes a file's indent from the file when it opens it (docs/review.md, "The Editor indents as the file does"): Tab puts in four spaces
// in a file indented by four, a tab in a tab-indented file, and the default two spaces in a file with no indented lines.
const assert=require('node:assert/strict'),pw=require('playwright');
const port=process.env.YAVC_CHROME_TEST_PORT||'8467';
const FILES=[
    ['~/four.js','function outer() {\n    if (a) {\n        inner();\n    }\n    return 1;\n}\n/**\n * A comment.\n */\nplain();\n','    '],
    ['~/tabs.js','function outer() {\n\tif (a) {\n\t\tinner();\n\t}\n}\nplain();\n','\t'],
    ['~/flat.txt','one\ntwo\nplain\n','  ']
];
(async()=>{for(const engine of process.argv.slice(2).length?process.argv.slice(2):['chromium','firefox','webkit']){
    const browser=await pw[engine].launch({headless:true});try{
        const page=await browser.newPage({viewport:{width:1400,height:900}}),errors=[];page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(e.message));
        await page.goto(`http://localhost:${port}/applet/editor`);await page.locator('.cm-content').first().waitFor({state:'attached'});
        const call=(name,input={})=>page.evaluate(({name,input})=>pudlActions.run('yavc.editor/'+name+'@1',input,{grant:'all'}).then(r=>({ok:r}),e=>({error:e.message})),{name,input});
        for(const [path,text,expected] of FILES){
            assert.ok((await call('new',{path,text})).ok,engine+': '+path+' is made');assert.ok((await call('save')).ok,engine+': '+path+' is saved');
            assert.ok((await call('close')).ok,engine+': '+path+' is closed');assert.ok((await call('open-file',{path})).ok,engine+': '+path+' is opened');
            // Press Tab at the start of the last line, which has no indent of its own.
            await page.locator('.cm-content').first().click();
            await page.evaluate(()=>{const v=CM.EditorView.findFromDOM(document.querySelector('.cm-editor')),last=v.state.doc.line(v.state.doc.lines-1);v.dispatch({selection:{anchor:last.from}});v.focus();});
            await page.keyboard.press('Tab');
            const line=await page.evaluate(()=>{const v=CM.EditorView.findFromDOM(document.querySelector('.cm-editor'));return v.state.doc.line(v.state.doc.lines-1).text;});
            assert.equal(line,expected+'plain'+(path.endsWith('.txt')?'':'();'),engine+': Tab in '+path+' puts in '+JSON.stringify(expected));
        }
        assert.deepEqual(errors,[]);
        console.log(engine+': the Editor indents a four-space file by four, a tab-indented file with a tab, and a flat file by the default.');
    }finally{await browser.close();}
}})().catch(error=>{console.error(error);process.exitCode=1;});
