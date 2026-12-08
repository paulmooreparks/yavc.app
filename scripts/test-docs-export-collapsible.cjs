// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
// Word and PDF export a collapsible section open, as print does (decision 221): its title as a bold paragraph and its body after it, with a warning
// that the frame is not kept. A section inside another, a section in a list item and a table in a section's body are all exported, once each and in order.
const assert=require('node:assert/strict'),pw=require('playwright'),JSZip=require('../apps/slides/vendor/jszip-3.10.1/jszip.min.js');
const port=process.env.YAVC_CHROME_TEST_PORT||'8463';
const note='# Visit\n\nIntro paragraph.\n\n{{expand:PlanTitle}}\nPlanBody one.\n\nPlanBody two.\n\n{{expand:InnerTitle}}\nInnerBody.\n{{/expand}}\n\n| Dose | When |\n| --- | --- |\n| CellDose | CellWhen |\n{{/expand}}\n\n- ListItem before.\n- ListItem with a section:\n\n  {{expand:ItemTitle}}\n  ItemBody.\n  {{/expand}}\n\nClosing paragraph.\n';
const order=['Intro paragraph','PlanTitle','PlanBody one','PlanBody two','InnerTitle','InnerBody','CellDose','CellWhen','ListItem before','ListItem with a section','ItemTitle','ItemBody','Closing paragraph'];
const WARNING='Collapsible sections are exported open, without their frame.';
(async()=>{for(const engine of process.argv.slice(2).length?process.argv.slice(2):['chromium','firefox','webkit']){
    const browser=await pw[engine].launch({headless:true});try{
        const page=await browser.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
        await page.goto(`http://localhost:${port}/applet/docs`);await page.locator('.cm-content').waitFor({state:'attached'});
        const out=await page.evaluate(async text=>{
            const E=await yavcMdEditor.exports(),m=await yavcMdEngine(),options={text,engine:m.withMacros(text,''),current:()=>true},result={};
            for(const format of ['docx','pdf']){
                try{const built=await E.build(format,options);result[format]={bytes:format==='docx'?Array.from(new Uint8Array(await built.blob.arrayBuffer())):built.blob.size,warnings:built.warnings};}
                catch(err){result[format]={error:err.message};}
            }
            return result;
        },note);
        assert.equal(out.docx.error,undefined,engine+': Word export does not refuse the note: '+out.docx.error);
        assert.equal(out.pdf.error,undefined,engine+': PDF export does not refuse the note: '+out.pdf.error);
        const xml=await (await JSZip.loadAsync(Buffer.from(out.docx.bytes))).file('word/document.xml').async('string');
        const paragraphs=Array.from(xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)).map(p=>({text:Array.from(p[0].matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)).map(t=>t[1]).join(''),bold:/<w:b\/>|<w:b [^>]*\/>/.test(p[0])})).filter(p=>p.text);
        const text=paragraphs.map(p=>p.text).join('\n'),places=order.map(mark=>text.indexOf(mark));
        assert.ok(places.every(at=>at>=0),engine+': every part of the note is in the Word file: '+order.filter((mark,i)=>places[i]<0).join(', '));
        assert.deepEqual(places.slice().sort((a,b)=>a-b),places,engine+': the parts are in order in the Word file');
        for(const mark of order)assert.equal(text.split(mark).length-1,1,engine+': '+mark+' is in the Word file once');
        for(const title of ['PlanTitle','InnerTitle','ItemTitle'])assert.ok(paragraphs.find(p=>p.text===title)&&paragraphs.find(p=>p.text===title).bold,engine+': '+title+' is a bold paragraph of its own');
        assert.ok(!paragraphs.find(p=>p.text.includes('ItemBody')&&p.text.includes('ItemTitle')),engine+': a section in a list item keeps its title and body apart');
        assert.ok(out.pdf.bytes>1000,engine+': the PDF has content');
        assert.deepEqual(out.docx.warnings,[WARNING],engine+': Word says the frame is not kept');
        assert.ok(out.pdf.warnings.includes(WARNING),engine+': PDF says the frame is not kept');
        assert.deepEqual(errors,[]);
        console.log(engine+': Word and PDF export collapsible sections open, nested, in a list item and with a table, and say the frame is not kept.');
    }finally{await browser.close();}
}})().catch(error=>{console.error(error);process.exitCode=1;});
