// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
// The Word and PDF exports take their author and dates from the front matter: Word's "last modified by" is the author
// rather than the docx library's "Un-named", and the front matter's date is the created and modified date of both files.
// A note without a date, or with a date that is not a real one, keeps the time of export.
const assert=require('node:assert/strict'),pw=require('playwright'),JSZip=require('../apps/slides/vendor/jszip-3.10.1/jszip.min.js');
const port=process.env.YAVC_CHROME_TEST_PORT||'8462';
const dated='---\ntitle: Clinic note\nauthor: Padmā Test & Co\ndate: 2026-11-30\n---\n\nSeen today.\n';
const timed='---\ntitle: Clinic note\nauthor: A. Author\ndate: 2026-11-30T09:15:30+08:00\n---\n\nSeen today.[^1]\n\n[^1]: A footnote, so the PDF goes through the footnote writer.\n';
const bogus='---\ntitle: Clinic note\ndate: 2026-02-30\n---\n\nSeen today.\n';
const undated='---\ntitle: Clinic note\n---\n\nSeen today.[^1]\n\n[^1]: Footnote.\n';
(async()=>{for(const engine of process.argv.slice(2).length?process.argv.slice(2):['chromium','firefox','webkit']){
    const browser=await pw[engine].launch({headless:true});try{
        const page=await browser.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
        await page.goto(`http://localhost:${port}/applet/docs`);await page.locator('.cm-content').waitFor({state:'attached'});
        const exported=await page.evaluate(async notes=>{
            const K=yavcMdEditor,E=await K.exports(),m=await yavcMdEngine(),out={};
            await K.loadScript(K.here+'vendor/pdf-lib-1.17.1/pdf-lib.min.js'+K.stamp);
            for(const [name,text] of Object.entries(notes)){
                const options={text,engine:m.withMacros(text,''),current:()=>true};
                const docx=await E.build('docx',options),pdf=await E.build('pdf',options);
                const read=await PDFLib.PDFDocument.load(await pdf.blob.arrayBuffer(),{updateMetadata:false});
                out[name]={docx:Array.from(new Uint8Array(await docx.blob.arrayBuffer())),created:read.getCreationDate()?.toISOString()||null,modified:read.getModificationDate()?.toISOString()||null,author:read.getAuthor()||''};
            }
            return out;
        },{dated,timed,bogus,undated});
        async function core(bytes){
            const xml=await (await JSZip.loadAsync(Buffer.from(bytes))).file('docProps/core.xml').async('string');
            const field=name=>{const found=new RegExp('<'+name+'[^>]*>([^<]*)</'+name+'>').exec(xml);return found?found[1]:null;};
            return {lastModifiedBy:field('cp:lastModifiedBy'),creator:field('dc:creator'),title:field('dc:title'),created:field('dcterms:created'),modified:field('dcterms:modified')};
        }
        const now=Date.now(),recent=value=>Math.abs(Date.parse(value)-now)<15*60*1000;
        assert.deepEqual(await core(exported.dated.docx),{lastModifiedBy:'Padmā Test &amp; Co',creator:'Padmā Test &amp; Co',title:'Clinic note',created:'2026-11-30T00:00:00Z',modified:'2026-11-30T00:00:00Z'});
        assert.deepEqual([exported.dated.created,exported.dated.modified,exported.dated.author],['2026-11-30T00:00:00.000Z','2026-11-30T00:00:00.000Z','Padmā Test & Co']);
        assert.deepEqual(await core(exported.timed.docx),{lastModifiedBy:'A. Author',creator:'A. Author',title:'Clinic note',created:'2026-11-30T01:15:30Z',modified:'2026-11-30T01:15:30Z'});
        assert.deepEqual([exported.timed.created,exported.timed.modified],['2026-11-30T01:15:30.000Z','2026-11-30T01:15:30.000Z']);
        for(const name of ['bogus','undated']){
            const props=await core(exported[name].docx);
            assert.equal(props.lastModifiedBy,null,name+': a note without an author has no "last modified by"');
            assert.ok(recent(props.created)&&recent(props.modified),name+': Word keeps the time of export, not '+props.created);
            assert.ok(recent(exported[name].created),name+': PDF keeps the time of export, not '+exported[name].created);
        }
        assert.deepEqual(errors,[]);
        console.log(engine+': Word "last modified by" and both files\' dates follow the front matter, and an absent or impossible date keeps the export time.');
    }finally{await browser.close();}
}})().catch(error=>{console.error(error);process.exitCode=1;});
