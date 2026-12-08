// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
// A read-only Docs instance contributes no host menu, and disposing an editable
// instance disconnects its PUDL toolbar observers.
const assert = require('node:assert/strict'), http = require('node:http'), fs = require('node:fs/promises'), path = require('node:path'), pw = require('playwright');
const artifact = path.resolve(process.argv[2]), prefix = '/independent/content-release/';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
(async () => {
    const manifest = JSON.parse(await fs.readFile(path.join(artifact, 'manifest.json'), 'utf8')), allowed = new Set(manifest.files.map(f => f.path));
    const server = http.createServer(async (req, res) => {
        try {
            const u = new URL(req.url, 'http://localhost'); if (!u.pathname.startsWith(prefix)) return res.writeHead(404).end();
            const name = decodeURIComponent(u.pathname.slice(prefix.length)); if (!allowed.has(name)) return res.writeHead(404).end();
            let body = await fs.readFile(path.join(artifact, name));
            if (name === 'workspace-lab/index.html' && u.searchParams.has('readmenu')) {
                body = body.toString().replace('</head>', '<script defer src="../pudl/pudl-menubar.js"></script></head>')
                    .replace('<body>', '<body><nav class="menubar" data-menubar aria-label="Host"><ul data-menubar-source hidden><li>Host<ul><li><a href="#home">Home</a></li></ul></li></ul></nav>')
                    .replace('id="document" data-applet="docs"', 'id="document" data-applet="docs" data-docs-mode="read"');
            }
            res.setHeader('Content-Type', types[path.extname(name)] || 'application/octet-stream'); res.end(body);
        } catch (error) { if (!res.headersSent) res.writeHead(500); res.end(error.message); }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    let failures = [];
    try {
        for (const engine of process.argv.slice(3).length ? process.argv.slice(3) : ['chromium', 'firefox', 'webkit']) {
            const browser = await pw[engine].launch({ headless: true });
            const url = `http://127.0.0.1:${server.address().port}${prefix}workspace-lab/index.html?plain&apps=docs`;
            const run = async (name, test) => {
                const p = await browser.newPage({ viewport: { width: 1500, height: 1000 } }), errors = [];
                p.on('pageerror', e => errors.push(e.message)); p.setDefaultTimeout(30000);
                try { await test(p); assert.deepEqual(errors, []); console.log(engine + ': ' + name); }
                catch (error) { failures.push(engine + ': ' + name + ': ' + error.message); }
                finally { await p.close(); }
            };
            try {
                await run('read-only Docs leaves only the host menu', async p => {
                    await p.goto(url + '&readmenu');
                    await p.locator('#document [data-ed-page]').waitFor();
                    await p.locator('[data-menubar] .menubar-title:visible', { hasText: 'Host' }).waitFor();
                    const titles = await p.locator('[data-menubar] .menubar-title:visible').allTextContents();
                    assert.deepEqual(titles.map(t => t.trim()), ['Host']);
                });
                await run('disposing Docs disconnects its toolbar observers', async p => {
                    await p.addInitScript(() => {
                        window.observedBars = new Map();
                        for (const name of ['MutationObserver', 'ResizeObserver']) {
                            const C = window[name], observe = C.prototype.observe, disconnect = C.prototype.disconnect;
                            C.prototype.observe = function (target) {
                                if (target.matches && target.matches('.toolbar[data-toolbar-fold]')) window.observedBars.set(this, target);
                                return observe.apply(this, arguments);
                            };
                            C.prototype.disconnect = function () { window.observedBars.delete(this); return disconnect.apply(this, arguments); };
                        }
                    });
                    await p.goto(url);
                    await p.locator('#document .ProseMirror').waitFor();
                    await p.waitForFunction(() => [...observedBars.values()].filter(t => t.closest('#document')).length >= 2);
                    const remaining = await p.evaluate(() => {
                        const root = document.getElementById('document');
                        const owned = [...observedBars].filter(([, t]) => root.contains(t)).map(([o]) => o);
                        pudlApplets.destroy(root.parentNode);
                        return owned.filter(o => observedBars.has(o)).length;
                    });
                    assert.equal(remaining, 0, 'toolbar observers still connected');
                });
            } finally { await browser.close(); }
        }
    } finally { server.close(); }
    assert.deepEqual(failures, []);
})().catch(error => { console.error(error.message || error); process.exitCode = 1; });
