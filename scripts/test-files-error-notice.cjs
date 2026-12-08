// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
// A failed operation in Files is a lasting PUDL notice above the list, not a toast that goes away (DESIGN.md decision 224). It stays after a toast
// would have gone, a second failure replaces it rather than adding another, and Dismiss hides it.
const assert=require('node:assert/strict'),pw=require('playwright');
const port=process.env.YAVC_CHROME_TEST_PORT||'8474';
const command=(p,id)=>p.evaluate(id=>{window.filesCommand=pudlCommands.run(id,null,document.querySelector('[data-applet]'));},id);
(async()=>{for(const engine of process.argv.slice(2).length?process.argv.slice(2):['chromium','firefox','webkit']){
    const b=await pw[engine].launch({headless:true}),p=await b.newPage({viewport:{width:1200,height:900}}),errors=[];p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));
    try{
        await p.goto(`http://files.localhost:${port}/`);await p.locator('[data-applet-state="running"]').waitFor();await p.locator('table.fm-list').waitFor();await command(p,'home');
        const folder=async name=>{await command(p,'new-folder');const d=p.getByRole('dialog',{name:'New Folder',exact:true});await d.getByLabel('Name',{exact:true}).fill(name);await d.getByRole('button',{name:'Create',exact:true}).click();await d.waitFor({state:'hidden'});await p.locator('tr.fm-row[data-name="'+name+'"]').waitFor();};
        const move=async(name,to)=>{await p.locator('tr.fm-row[data-name="'+name+'"]').click();await command(p,'move');const d=p.getByRole('dialog',{name:'Move '+name,exact:true});await d.getByRole('textbox').fill(to);await d.getByRole('button',{name:'Move',exact:true}).click();await d.waitFor({state:'hidden'});};
        const notices=()=>p.locator('.pc-files .yavc-notice:not([hidden])');
        // ~/dest holds a folder called box, so moving ~/box there fails: the file service will not replace a folder.
        await folder('dest');await folder('box');await folder('crate');
        await p.locator('tr.fm-row[data-name="dest"]').dblclick();await folder('box');await folder('crate');await command(p,'home');await p.locator('tr.fm-row[data-name="box"]').waitFor();
        await move('box','~/dest');
        await notices().first().waitFor();
        assert.match(await notices().first().textContent(),/box already exists/,engine+': the failure is said in a notice');
        assert.equal(await notices().first().getAttribute('role'),'alert',engine+': the notice is announced as an alert');
        assert.equal(await p.locator('.toast, .pudl-toast').filter({hasText:'already exists'}).count(),0,engine+': the failure is not a toast');
        await p.waitForTimeout(6500);
        assert.equal(await notices().count(),1,engine+': the notice is still there after a toast would have gone');
        // A second failure replaces the first in the same notice.
        await move('crate','~/dest');
        await p.waitForFunction(()=>/crate already exists/.test((document.querySelector('.pc-files .yavc-notice:not([hidden])')||{}).textContent||''));
        assert.equal(await notices().count(),1,engine+': a second failure replaces the first and adds no other notice');
        // Dismiss hides it.
        await notices().first().getByRole('button',{name:'Dismiss',exact:true}).click();
        assert.equal(await notices().count(),0,engine+': Dismiss hides the notice');
        // Going to another folder clears an error about the last one.
        await move('box','~/dest');await notices().first().waitFor();
        await p.locator('tr.fm-row[data-name="dest"]').dblclick();
        await p.waitForFunction(()=>!document.querySelector('.pc-files .yavc-notice:not([hidden])'));
        // A folder that cannot be loaded says its reason as it is, without the "Error: " that String() would put before it.
        await command(p,'home');await p.locator('tr.fm-row[data-name="dest"]').waitFor();
        await p.evaluate(async()=>{const F=await yavcUtil.siteFs(),load=F.load;F.load=function(node){if(node&&node.name==='dest'){F.load=load;return Promise.reject(new Error('The folder could not be read.'));}return load.apply(this,arguments);};});
        await p.locator('tr.fm-row[data-name="dest"]').dblclick();await notices().first().waitFor();
        assert.equal((await notices().first().locator('.notice-body').textContent()).trim(),'The folder could not be read.',engine+': the notice says the reason without "Error: "');
        assert.deepEqual(errors,[]);
        console.log(engine+': a failed move in Files is a lasting notice that a second failure replaces, Dismiss hides and another folder clears.');
    }catch(err){console.error(engine,err);process.exitCode=1;}finally{await b.close();}
}})();
