// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
// Uploading a name that is already a file in the folder asks first (DESIGN.md decision 223): Cancel uploads nothing, Replace overwrites, and Keep
// Both uploads the new file under the first free number. Several collisions are one question whose choice applies to all of them, and a file that
// does not collide uploads either way. Before, the upload overwrote the file and said only "Uploaded 1 file."
const assert=require('node:assert/strict'),pw=require('playwright');
const port=process.env.YAVC_CHROME_TEST_PORT||'8472';
const command=(p,id)=>p.evaluate(id=>{window.filesCommand=pudlCommands.run(id,null,document.querySelector('[data-applet]'));},id);
const file=(name,text)=>({name,mimeType:'text/plain',buffer:Buffer.from(text)});
(async()=>{for(const engine of process.argv.slice(2).length?process.argv.slice(2):['chromium','firefox','webkit']){
    const b=await pw[engine].launch({headless:true}),p=await b.newPage({viewport:{width:1200,height:900}}),errors=[];p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));
    try{
        await p.goto(`http://files.localhost:${port}/`);await p.locator('[data-applet-state="running"]').waitFor();await p.locator('table.fm-list').waitFor();await command(p,'home');
        const read=path=>p.evaluate(path=>pudlHost.fs.readText(path).then(t=>t,()=>null),path);
        const status=()=>p.locator('[data-role="status"]').textContent();
        const upload=async files=>{await p.locator('[data-role="file-input"]').setInputFiles(files);};
        const answer=async(title,button)=>{const d=p.getByRole('dialog',{name:title,exact:true});await d.waitFor();await d.getByRole('button',{name:button,exact:true}).click();await d.waitFor({state:'hidden'});};
        // A first upload, with nothing in the way, asks nothing.
        await upload([file('clash.txt','original')]);await p.waitForFunction(()=>/Uploaded 1 file\./.test(document.querySelector('[data-role="status"]').textContent));
        assert.equal(await read('~/clash.txt'),'original',engine+': the first upload is stored');
        // Cancel keeps the old file and uploads nothing.
        await upload([file('clash.txt','second')]);await answer('Replace clash.txt?','Cancel');
        assert.equal(await read('~/clash.txt'),'original',engine+': Cancel keeps the old file');assert.equal(await status(),'Nothing was uploaded.',engine+': Cancel says nothing was uploaded');
        // Replace overwrites, and says so.
        await upload([file('clash.txt','replaced')]);await answer('Replace clash.txt?','Replace');
        await p.waitForFunction(()=>/replacing 1/.test(document.querySelector('[data-role="status"]').textContent));
        assert.equal(await read('~/clash.txt'),'replaced',engine+': Replace overwrites the file');assert.equal(await status(),'Uploaded 1 file, replacing 1.',engine+': Replace says what it did');
        // Keep Both keeps the old file and stores the new one under the first free number.
        await upload([file('clash.txt','kept')]);await answer('Replace clash.txt?','Keep Both');
        await p.waitForFunction(()=>/kept as/.test(document.querySelector('[data-role="status"]').textContent));
        assert.equal(await read('~/clash.txt'),'replaced',engine+': Keep Both leaves the old file');assert.equal(await read('~/clash (2).txt'),'kept',engine+': Keep Both stores the new file as clash (2).txt');
        assert.equal(await status(),'Uploaded 1 file; 1 kept as clash (2).txt.',engine+': Keep Both says the new name');
        // A batch with two collisions is one question, and its choice applies to both; the file that does not collide uploads either way.
        await upload([file('other.txt','other one')]);await p.waitForFunction(()=>/Uploaded 1 file\./.test(document.querySelector('[data-role="status"]').textContent));
        await upload([file('clash.txt','batch clash'),file('other.txt','batch other'),file('fresh.txt','fresh')]);
        const d=p.getByRole('dialog',{name:'Replace 2 files?',exact:true});await d.waitFor();
        assert.match(await d.textContent(),/Your choice applies to all 2\..*Your other 1 file uploads either way\./s,engine+': the batch question says the choice covers both and the rest upload');
        await d.getByRole('button',{name:'Replace All',exact:true}).click();await d.waitFor({state:'hidden'});
        await p.waitForFunction(()=>/Uploaded 3 files, replacing 2\./.test(document.querySelector('[data-role="status"]').textContent));
        assert.deepEqual([await read('~/clash.txt'),await read('~/other.txt'),await read('~/fresh.txt'),await read('~/clash (2).txt')],['batch clash','batch other','fresh','kept'],engine+': Replace All replaces both, uploads the third and leaves the kept copy');
        // Move To into a folder that has a file of the name asks the same question, and Keep Both moves the file in under the first free number.
        await command(p,'new-folder');let nd=p.getByRole('dialog',{name:'New Folder',exact:true});if(await nd.count()){await nd.getByLabel('Name',{exact:true}).fill('dest');await nd.getByRole('button',{name:'Create',exact:true}).click();await nd.waitFor({state:'hidden'});}
        await p.locator('tr.fm-row[data-name="dest"]').dblclick();await p.locator('tr.fm-row').first().waitFor({state:'attached'}).catch(()=>{});
        await upload([file('clash.txt','already in dest')]);await p.waitForFunction(()=>/Uploaded 1 file\./.test(document.querySelector('[data-role="status"]').textContent));
        await command(p,'home');await p.locator('tr.fm-row[data-name="clash.txt"]').click();
        await command(p,'move');const md=p.getByRole('dialog',{name:'Move clash.txt',exact:true});await md.getByRole('textbox').fill('~/dest');await md.getByRole('button',{name:'Move',exact:true}).click();await md.waitFor({state:'hidden'});
        await answer('Replace clash.txt?','Keep Both');
        await p.waitForFunction(()=>/Moved clash\.txt to ~\/dest as clash \(2\)\.txt\./.test(document.querySelector('[data-role="status"]').textContent));
        assert.deepEqual([await read('~/dest/clash.txt'),await read('~/dest/clash (2).txt'),await read('~/clash.txt')],['already in dest','batch clash',null],engine+': Keep Both moves the file in as clash (2).txt and leaves the one that was there');
        assert.deepEqual(errors,[]);
        console.log(engine+': an upload or a move that collides asks, and Cancel, Replace, Keep Both and a batch of two do what they say.');
    }catch(err){console.error(engine,err);process.exitCode=1;}finally{await b.close();}
}})();
