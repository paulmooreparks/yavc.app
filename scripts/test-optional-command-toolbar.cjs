// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
const assert = require('node:assert/strict'), http = require('node:http'), fs = require('node:fs/promises'), path = require('node:path'), pw = require('playwright');
const artifact = path.resolve(process.argv[2]), prefix = '/receiving-host/';
const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.wasm':'application/wasm','.svg':'image/svg+xml','.woff2':'font/woff2'};
(async () => {
    const manifest = JSON.parse(await fs.readFile(path.join(artifact,'manifest.json'),'utf8'));
    const allowed = new Set(manifest.files.map(f=>f.path)), requested = [];
    const server = http.createServer(async (req,res) => {
        try {
            const url = new URL(req.url,'http://localhost');
            if (!url.pathname.startsWith(prefix)) return res.writeHead(404).end();
            const name = decodeURIComponent(url.pathname.slice(prefix.length));
            requested.push(name);
            if (!allowed.has(name)) return res.writeHead(404).end();
            let body = await fs.readFile(path.join(artifact,name));
            if (name === 'workspace-lab/index.html') body = Buffer.from(body.toString().replace('<script defer src="../support/command-toolbar.js"></script>',''));
            res.setHeader('Content-Type',types[path.extname(name)]||'application/octet-stream'); res.end(body);
        } catch (error) { res.writeHead(500).end(error.message); }
    });
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    try { for (const engine of process.argv.slice(3).length ? process.argv.slice(3) : ['chromium','firefox','webkit']) {
        const browser = await pw[engine].launch({headless:true});
        try {
            const page = await browser.newPage({viewport:{width:1440,height:1200}}), errors = [];
            page.setDefaultTimeout(30000); page.on('pageerror',error=>errors.push(error.message));
            await page.goto(`http://127.0.0.1:${server.address().port}${prefix}workspace-lab/index.html?apps=editor,docs&plain`);
            await page.locator('#source .cm-content').waitFor({state:'attached'});
            await page.locator('#document .ProseMirror').waitFor();
            assert.deepEqual(await page.evaluate(()=>[typeof pudlHost.commandToolbar,typeof window.yavcCommandToolbar]),['undefined','undefined']);
            assert.deepEqual(await page.evaluate(()=>pudlActions.problems()),[],'Both action manifests install without a commandToolbar service.');
            await page.evaluate(()=>pudlActions.run('yavc.editor/view@1',{mode:'text'},{grant:'all'}));
            await page.locator('#source .cm-content').click(); await page.keyboard.press('ControlOrMeta+End'); await page.keyboard.type('\nToolbar-free editor change.');
            await page.evaluate(()=>pudlCommands.run('save',null,document.querySelector('#source')));
            const paragraph = page.locator('#document .ProseMirror p').filter({hasText:'Plain words.'});
            await paragraph.click(); await page.keyboard.press('End'); await page.keyboard.type(' Toolbar-free Docs change.');
            await page.evaluate(()=>pudlCommands.run('save',null,document.querySelector('#document')));
            const saved = await page.evaluate(()=>({source:fixture.records.get('memory:source.md'),docs:fixture.records.get('memory:document.docs.md'),writes:fixture.writes.map(w=>w.resource)}));
            assert.match(saved.source.text,/Toolbar-free editor change/); assert.equal(saved.source.revision,2);
            assert.match(saved.docs.text,/Toolbar-free Docs change/); assert.equal(saved.docs.revision,2);
            assert.deepEqual(saved.writes,['memory:source.md','memory:document.docs.md']);
            assert.deepEqual(errors,[]);
            assert.ok(!requested.includes('support/command-toolbar.js'),'The optional toolbar implementation is not loaded.');
            console.log(engine+': Editor and Docs install, open, edit and save without commandToolbar.');
        } finally { await browser.close(); }
    } } finally { await new Promise(resolve=>server.close(resolve)); }
})().catch(error=>{console.error(error);process.exitCode=1;});
