// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
// PDF export draws the letters of a PFO clinical note, ā, ǚ, ṭ and ḻ, whether the note holds them composed or as a letter and combining marks,
// in both PDF writers (DESIGN.md decision 222). Each export is written, and the PDF's text layer maps glyphs back to every one of the letters
// in their composed form. A symbol that only the old font had, ≤, still exports. Before the change the export refused the note.
const assert=require('node:assert/strict'),pw=require('playwright'),zlib=require('node:zlib');
const port=process.env.YAVC_CHROME_TEST_PORT||'8469';
const LETTERS=['ā','ǚ','ṭ','ḻ'];
const note=(form,footnote)=>'---\ntitle: "Practice review"\ndate: 2026-12-08\nauthor: "Example counsellor"\n---\n\n# Session note\n\nClient **also** described mā, nǚ, paṭam and tamiḻ during the exercise, scored ≤ 3.'+(footnote?'[^1]':'')+'\n\n- [x] Reviewed breathing\n- [ ] Follow-up\n\n*Italic ḻ* and ***bold italic ǚ***.\n'+(footnote?'\n[^1]: A footnote with ṭ.\n':'');
// Every Unicode text a PDF's ToUnicode maps glyphs to, from its compressed streams: bfchar pairs and bfrange runs.
function textLayer(bytes){
    const out=new Set(),buf=Buffer.from(bytes),hex=h=>{let s='';for(let i=0;i+4<=h.length;i+=4)s+=String.fromCharCode(parseInt(h.slice(i,i+4),16));return s;};
    let at=0;while((at=buf.indexOf('stream',at))>=0){
        let start=at+6;if(buf[start]===13)start++;if(buf[start]===10)start++;const end=buf.indexOf('endstream',start);if(end<0)break;at=end+9;
        let text;try{text=zlib.inflateSync(buf.subarray(start,end)).toString('latin1');}catch(err){continue;}
        if(!text.includes('begincmap'))continue;
        for(const block of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g))for(const m of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g))out.add(hex(m[2]));
        for(const block of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g))for(const m of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(\[[^\]]*\]|<[0-9a-fA-F]+>)/g)){
            if(m[3][0]==='[')for(const d of m[3].matchAll(/<([0-9a-fA-F]+)>/g))out.add(hex(d[1]));
            else{const first=parseInt(m[1],16),last=parseInt(m[2],16),base=hex(m[3].slice(1,-1));for(let k=0;k<=last-first&&k<4096;k++)out.add(base.slice(0,-1)+String.fromCharCode(base.charCodeAt(base.length-1)+k));}
        }
    }
    return out;
}
(async()=>{for(const engine of process.argv.slice(2).length?process.argv.slice(2):['chromium','firefox','webkit']){
    const browser=await pw[engine].launch({headless:true});try{
        const page=await browser.newPage(),errors=[];page.setDefaultTimeout(60000);page.on('pageerror',e=>errors.push(e.message));
        await page.goto(`http://localhost:${port}/applet/docs`);await page.locator('.cm-content').first().waitFor({state:'attached'});
        for(const form of ['NFC','NFD'])for(const footnote of [false,true]){
            const text=note(form,footnote).normalize(form),label=engine+' '+form+(footnote?' with a footnote':'');
            if(form==='NFD')assert.ok(/̄/.test(text),'the decomposed note holds a combining macron');
            const result=await page.evaluate(async text=>{const E=await yavcMdEditor.exports(),m=await yavcMdEngine();try{const built=await E.build('pdf',{text,engine:m.withMacros(text,''),current:()=>true});return {bytes:Array.from(new Uint8Array(await built.blob.arrayBuffer())),warnings:built.warnings};}catch(err){return {error:err.message};}},text);
            assert.equal(result.error,undefined,label+': the PDF is written: '+result.error);
            assert.equal(Buffer.from(result.bytes.slice(0,5)).toString(),'%PDF-',label+': the file is a PDF');
            const layer=textLayer(result.bytes);
            for(const letter of LETTERS.concat(['≤']))assert.ok(layer.has(letter),label+': the text layer maps a glyph to '+letter+' (U+'+letter.codePointAt(0).toString(16).toUpperCase()+')');
            assert.ok(result.warnings.includes('PDF uses Noto Sans instead of the document font.'),label+': the warning names the PDF font');
        }
        assert.deepEqual(errors,[]);
        console.log(engine+': both PDF writers draw ā, ǚ, ṭ and ḻ, composed or decomposed, keep ≤, and the text layer holds every letter.');
    }finally{await browser.close();}
}})().catch(error=>{console.error(error);process.exitCode=1;});
