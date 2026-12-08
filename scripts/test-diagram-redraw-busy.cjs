// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
// A D2 diagram is busy as soon as a change of the site's mode makes a redraw due, and not only when the redraw starts 50 ms later, so a wait for
// an idle drawing cannot end in that gap and then have its click land while the picture and its layer are replaced (docs/review.md, "A diagram is
// busy as soon as a redraw is due"). After the redraw, one click at the exact middle of a connection selects it.
const assert=require('node:assert/strict'),pw=require('playwright');
const port=process.env.YAVC_CHROME_TEST_PORT||'8468';
const action=(p,name,input={})=>p.evaluate(({name,input})=>pudlActions.run('yavc.diagrams/'+name+'@1',input,{grant:'all'}),{name,input});
const idle=p=>p.waitForFunction(()=>{const place=Array.from(document.querySelectorAll('.dg-editable')).find(n=>n.offsetParent!==null);if(!place||place.getAttribute('aria-busy')==='true')return false;
    const layer=place.querySelector(':scope > .dg-layer'),img=place.querySelector(':scope > img.sc-diagram-image');if(!layer||!img||getComputedStyle(layer).display==='none')return false;
    const a=layer.getBoundingClientRect(),b=img.getBoundingClientRect();return ['left','top','width','height'].every(k=>Math.abs(a[k]-b[k])<1);});
(async()=>{for(const engine of process.argv.slice(2).length?process.argv.slice(2):['chromium','firefox','webkit']){
    const browser=await pw[engine].launch({headless:true});try{
        const p=await browser.newPage({viewport:{width:1200,height:900}}),errors=[];p.setDefaultTimeout(30000);p.on('pageerror',e=>errors.push(e.message));
        await p.goto(`http://localhost:${port}/applet/diagrams`);await p.locator('.cm-content').first().waitFor({state:'attached'});
        await action(p,'new',{kind:'d2'});await action(p,'set-text',{text:'a: First\nb: Second\na -> b: Next\n'});await action(p,'view',{mode:'preview'});await action(p,'render');
        await idle(p);
        for(const theme of ['dark','light']){
            // The mode changes; once the page has heard of it, the drawing is busy, before its redraw has begun.
            const busy=await p.evaluate(async theme=>{pudlSetTheme(theme);await new Promise(r=>setTimeout(r,0));const place=Array.from(document.querySelectorAll('.dg-editable')).find(n=>n.offsetParent!==null);return place.getAttribute('aria-busy');},theme);
            assert.equal(busy,'true',engine+': the drawing is busy as soon as the '+theme+' mode makes a redraw due');
            await idle(p);
            const at=await p.locator('.dg-hit-line .dg-hit-wide').first().evaluate(path=>{const svg=path.ownerSVGElement,m=path.getScreenCTM(),q=path.getPointAtLength(path.getTotalLength()/2),pt=svg.createSVGPoint();pt.x=q.x;pt.y=q.y;const s=pt.matrixTransform(m);return {x:s.x,y:s.y,top:document.elementFromPoint(s.x,s.y)===path};});
            assert.equal(at.top,true,engine+': the connection is the topmost element at its middle');
            await p.mouse.click(at.x,at.y);
            await p.waitForFunction(()=>!!document.querySelector('.dg-hit-line.is-selected'),null,{timeout:5000});
            await p.mouse.click(5,5);
        }
        assert.deepEqual(errors,[]);
        console.log(engine+': a D2 diagram is busy as soon as a mode change makes a redraw due, and one click selects a connection after it.');
    }finally{await browser.close();}
}})().catch(error=>{console.error(error);process.exitCode=1;});
