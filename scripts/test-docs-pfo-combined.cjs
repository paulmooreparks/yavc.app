// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
// Combined PFO fixture on the Docs-only profile package (docs/editing-settings-contract.md):
//   go run ./cmd/yavc-content -profile docs -out <new folder>
//   node scripts/test-docs-pfo-combined.cjs <that folder> [chromium firefox webkit]
// Combines save: "docs", fileCommands: false, documentName: false, spellcheck: false,
// menus: "host", a strict style-src nonce policy, and a read-only note alongside an editable note,
// reusing scripts/fixtures/portable-workspace without a new harness.
const assert = require('node:assert/strict'), http = require('node:http'), fs = require('node:fs/promises'), path = require('node:path'), pw = require('playwright');
const artifact = path.resolve(process.argv[2]), prefix = '/pfo/assets/', fixture = path.resolve(__dirname, 'fixtures', 'portable-workspace');
const NONCE = 'k3Yx9QpL7vWz2aBn';
const policy = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'nonce-" + NONCE + "'; font-src 'self'; img-src 'self' data:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
const headers = { 'Content-Security-Policy': policy, 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' };
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const FILE_COMMANDS = ['new', 'new-template', 'new-markdown', 'open', 'save-as', 'import-docx', 'export-docx', 'export-pdf', 'print-document'];
const READ_ONLY_NOTE = '# Read-Only Reference\n\nClient intake summary.\n\n- Keep alongside editable note.\n- Must remain read-only.\n';

const hostExtra = `
(function(){
    fixture.records.set('memory:readonly.docs.md',{text:${JSON.stringify(READ_ONLY_NOTE)},revision:1,name:'Reference.docs.md'});
    fixture.joins=[];
    var join=pudlHost.snapshot.join;
    pudlHost.snapshot=Object.assign({},pudlHost.snapshot,{join:function(root,take,options){fixture.joins.push(root.id);return join.apply(this,arguments);}});
    document.addEventListener('pudl:applet-state',function(event){if(event.target.id==='note-ro')event.detail.state='file='+encodeURIComponent('memory:readonly.docs.md');});
})();`;

const patchIndex = html => html
    .replace('</head>', `<style nonce="${NONCE}">#pfo-notes{display:grid;grid-template-columns:1fr 1fr;gap:16px}</style></head>`)
    .replace('<div id="document" data-applet="docs" data-applet-flush></div>', '<div id="pfo-notes"><div id="document" data-applet="docs" data-applet-flush></div><div id="note-ro" data-applet="docs" data-docs-mode="read" data-applet-flush></div></div>');

(async () => {
    const manifest = JSON.parse(await fs.readFile(path.join(artifact, 'manifest.json'), 'utf8'));
    assert.equal(manifest.profile, 'docs', 'the folder is not a docs profile package');
    const allowed = new Set(manifest.files.map(f => f.path));
    const omits = manifest.omits.flatMap(f => f.paths);
    const isOmitted = n => omits.some(o => n === o || (o.endsWith('/') && n.startsWith(o)));
    const served = [];
    const server = http.createServer(async (req, res) => {
        try {
            const u = new URL(req.url, 'http://localhost');
            if (!u.pathname.startsWith(prefix)) return res.writeHead(404).end();
            const name = decodeURIComponent(u.pathname.slice(prefix.length));
            const own = name.startsWith('workspace-lab/');
            const file = own ? path.join(fixture, name.slice('workspace-lab/'.length)) : allowed.has(name) ? path.join(artifact, name) : null;
            if (!file || /\.\./.test(name) || (own && !/^[\w.-]+$/.test(name.slice('workspace-lab/'.length)))) {
                served.push([404, name]);
                return res.writeHead(404).end();
            }
            let body = await fs.readFile(file);
            if (name === 'workspace-lab/host.js') body = Buffer.from(body + '\n' + hostExtra);
            if (name === 'workspace-lab/index.html') body = Buffer.from(patchIndex(body.toString()));
            served.push([200, name]);
            for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
            res.setHeader('Content-Type', types[path.extname(name)] || 'application/octet-stream');
            res.end(body);
        } catch (error) { res.writeHead(500).end(error.message); }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
        for (const engine of process.argv.slice(3).length ? process.argv.slice(3) : ['chromium', 'firefox', 'webkit']) {
            const browser = await pw[engine].launch({ headless: true });
            const p = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
            const errors = [], wasm = [];
            p.setDefaultTimeout(30000);
            p.on('pageerror', e => errors.push(e.message));
            p.on('request', r => { if (/\.wasm(\?|$)/.test(r.url())) wasm.push(r.url()); });
            await p.addInitScript(() => {
                window.__violations = [];
                document.addEventListener('securitypolicyviolation', e => window.__violations.push(e.effectiveDirective + ' ' + e.blockedURI + ' ' + (e.sourceFile || '').split('/').pop() + ':' + e.lineNumber));
            });
            const act = (id, name, input = {}) => p.evaluate(async ({ id, name, input }) => {
                const detail = { ref: 'yavc.docs/' + name + '@1', input, grant: 'all', result: null };
                document.getElementById(id).dispatchEvent(new CustomEvent('yavc-docs-action', { detail }));
                try { return { ok: await detail.result }; }
                catch (err) { return { error: String(err && err.message || err) }; }
            }, { id, name, input });
            const exists = (id, cmd) => p.evaluate(({ id, cmd }) => !!pudlCommands.find(cmd, document.getElementById(id)), { id, cmd });
            try {
                served.length = 0;
                await p.goto(`http://127.0.0.1:${server.address().port}${prefix}workspace-lab/index.html?apps=docs&plain&editing=pfo&menubar&nonce=${NONCE}`);
                await p.locator('#document .ProseMirror').waitFor();
                await p.waitForFunction(() => document.querySelector('#note-ro [data-ed-page]') && /Read-Only Reference/.test(document.querySelector('#note-ro').textContent));

                // 1. menus: "host" suppresses Docs' own menu bar in both instances.
                assert.equal(await p.locator('#document .ed-own-menubar, #note-ro .ed-own-menubar').count(), 0, engine + ': menus: "host" draws no own menu bar');

                // 2. fileCommands: false removes file commands while save: "docs" keeps Save.
                for (const id of FILE_COMMANDS) {
                    assert.equal(await exists('document', id), false, engine + ': ' + id + ' is removed by fileCommands: false');
                }
                assert.equal(await exists('document', 'save'), true, engine + ': save: "docs" keeps Save');
                for (const name of ['new', 'open-file']) {
                    const r = await act('document', name, name === 'open-file' ? { path: 'memory:document.docs.md' } : {});
                    assert.ok(r.error && /file commands/.test(r.error), engine + ': ' + name + '@1 is refused: ' + JSON.stringify(r));
                }

                // 3. spellcheck: false applies to both Visual (.ProseMirror) and Text (.cm-content).
                assert.equal(await p.locator('#document .ProseMirror').getAttribute('spellcheck'), 'false', engine + ': Visual spellcheck is false');

                // 4. documentName: false hides the private document name in Text view and status messages.
                await p.locator('#document').getByRole('button', { name: 'Text', exact: true }).click();
                await p.locator('#document .cm-content').waitFor({ state: 'visible' });
                assert.equal(await p.locator('#document .cm-content').getAttribute('spellcheck'), 'false', engine + ': Text spellcheck is false');
                assert.equal(await p.locator('#document').getByRole('textbox', { name: 'Document text', exact: true }).count(), 1, engine + ': Text view hides private document name');
                assert.equal(await p.locator('#document').getByRole('textbox', { name: 'Text of Document.docs.md', exact: true }).count(), 0, engine + ': private document name absent');
                await p.locator('#document').getByRole('button', { name: 'Visual', exact: true }).click();
                await p.locator('#document .ProseMirror[aria-busy="false"]').waitFor();

                // 5. Editing and saving in #document writes through save: "docs" without exposing the private filename.
                await p.locator('#document .ProseMirror p').last().click();
                await p.keyboard.press('ControlOrMeta+End');
                await p.keyboard.type(' Saved under PFO settings.');
                assert.ok((await act('document', 'save')).ok, engine + ': save@1 succeeds');
                assert.equal(await p.locator('#document [data-role="message"]').textContent(), 'Saved this document.', engine + ': save message omits private filename');
                assert.match(await p.evaluate(() => fixture.records.get('memory:document.docs.md').text), /Saved under PFO settings\./, engine + ': host record updated');

                // 6. Side-by-side read-only note remains read-only, keeps no snapshot, and isolates Find.
                const roShape = await p.evaluate(() => {
                    const r = document.getElementById('note-ro'), vis = e => !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length);
                    return {
                        editable: Array.from(r.querySelectorAll('[contenteditable="true"],textarea')).filter(vis).length,
                        views: Array.from(r.querySelectorAll('[data-command^="view-"],[data-command-choice="ed-view"]')).filter(vis).length,
                        tabs: Array.from(r.querySelectorAll('[data-role="tabs"],[data-role="status-bar"]')).filter(vis).length,
                        joins: fixture.joins.slice()
                    };
                });
                assert.equal(roShape.editable, 0, engine + ': read-only note has no editable controls');
                assert.equal(roShape.views, 0, engine + ': read-only note has no view switch');
                assert.equal(roShape.tabs, 0, engine + ': read-only note has no tabs or status bar');
                assert.ok(!roShape.joins.includes('note-ro'), engine + ': read-only note joins no snapshot');
                assert.ok(roShape.joins.includes('document'), engine + ': editable note joins snapshot');

                for (const [name, input] of [['set-text', { text: 'x' }], ['save', {}], ['insert', { text: 'x' }]]) {
                    const r = await act('note-ro', name, input);
                    assert.ok(r.error && /read-only/.test(r.error), engine + ': read-only ' + name + '@1 refused: ' + JSON.stringify(r));
                }
                const roDoc = await act('note-ro', 'document');
                assert.ok(roDoc.ok && roDoc.ok.readOnly === true && /Read-Only Reference/.test(roDoc.ok.text), engine + ': read-only document@1 returns note');

                await p.evaluate(() => pudlCommands.run('find', null, document.getElementById('note-ro')));
                await p.waitForFunction(() => {
                    const f = document.querySelector('#note-ro [data-role="find-place"]');
                    return !!f && !f.hidden && f.children.length > 0;
                });
                assert.equal(await p.evaluate(() => {
                    const f = document.querySelector('#document [data-role="find-place"]');
                    return !!f && !f.hidden && f.children.length > 0;
                }), false, engine + ': Find in read-only note does not open in editable note');
                await p.keyboard.press('Escape');

                // 7. Single WASM fetch, strict nonce CSP clean, and no unexpected 404s.
                assert.equal(wasm.length, 1, engine + ': WASM engine fetched once for both instances');
                const unexpected404 = served.filter(([code, n]) => code !== 200 && !isOmitted(n));
                assert.deepEqual(unexpected404, [], engine + ': no unexpected 404 requests');
                assert.deepEqual(await p.evaluate(() => window.__violations), [], engine + ': no CSP nonce violations');
                assert.deepEqual(errors, [], engine + ': no page errors');
                console.log(engine + ': combined PFO editing settings, nonce policy, and side-by-side read-only note passed on docs profile.');
            } finally {
                await browser.close();
            }
        }
    } finally {
        await new Promise(resolve => server.close(resolve));
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
