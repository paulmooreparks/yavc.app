// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
// A table row taller than a page in a host's flowing block is cut inside the row (decision 173), also when a cell holds a list (decision 183), a code block (decision 219) or a nested table (decision 220): each list item is there once and in order, the row has a gap in it, and
// no item runs off the page. Document view on a small page, against a built content package in an independent host:
//   node scripts/test-row-nested-list.cjs <artifact> [chromium firefox webkit]
const assert = require('node:assert/strict'), http = require('node:http'), fs = require('node:fs/promises'), path = require('node:path'), pw = require('playwright');
const artifact = path.resolve(process.argv[2]), prefix = '/independent/content-release/';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const SOURCE = '# Requirements\n\n{{gklist}}\n\nAfter the table.\n';
// The marks in print whose text is not inside the element it belongs to. A printed piece that begins and ends inside one list, code block or nested table
// must keep that element around it, and a piece that lost it shows bare items, lines run together or loose rows (decision 220).
const loose = (page, mark, selector) => page.locator('.ed-print-frame').evaluate((f, [mark, selector]) => {
    const out = [], walker = f.contentDocument.createTreeWalker(f.contentDocument.body, NodeFilter.SHOW_TEXT); let node;
    while ((node = walker.nextNode())) for (const m of node.data.matchAll(new RegExp(mark + '\\d+ ', 'g'))) if (!node.parentElement.closest(selector)) out.push(m[0].trim());
    return out;
}, [mark, selector]);
(async () => {
    const manifest = JSON.parse(await fs.readFile(path.join(artifact, 'manifest.json'), 'utf8')), allowed = new Set(manifest.files.map(f => f.path)), addon = await fs.readFile(path.join(__dirname, 'fixtures/host-flow.js'), 'utf8');
    const server = http.createServer(async (req, res) => {
        try {
            const u = new URL(req.url, 'http://localhost'); if (!u.pathname.startsWith(prefix)) return res.writeHead(404).end();
            const name = decodeURIComponent(u.pathname.slice(prefix.length)); if (!allowed.has(name)) return res.writeHead(404).end();
            let body = await fs.readFile(path.join(artifact, name)); if (name === 'workspace-lab/host.js') body = Buffer.from(body + String.fromCharCode(10) + addon);
            res.setHeader('Content-Type', types[path.extname(name)] || 'application/octet-stream'); res.end(body);
        } catch (error) { res.writeHead(500).end(error.message); }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
        for (const engine of process.argv.slice(3).length ? process.argv.slice(3) : ['chromium', 'firefox', 'webkit']) {
            const browser = await pw[engine].launch({ headless: true }), p = await browser.newPage({ viewport: { width: 1400, height: 1000 } }), errors = []; p.setDefaultTimeout(30000);
            p.on('pageerror', e => errors.push(e.message));
            try {
                for (const [code, count] of [['gklist', 60], ['gkloose', 60], ['gkordered', 90]]) {
                    await p.goto(`http://127.0.0.1:${server.address().port}${prefix}workspace-lab/index.html?apps=docs&plain`); await p.locator('#document .ProseMirror').waitFor();
                    await p.evaluate(t => pudlActions.run('yavc.docs/set-text@1', { text: t }, { grant: 'all' }), '# Requirements\n\n{{' + code + '}}\n\nAfter the table.\n');
                    await p.evaluate(() => pudlActions.run('yavc.docs/view@1', { mode: 'document' }, { grant: 'all' }));
                    await p.waitForFunction(c => document.querySelectorAll('#document [data-host-shortcode="' + c + '"] li').length >= 60, code);
                    let last = -1, same = 0; for (let i = 0; i < 30 && same < 3; i++) { await p.waitForTimeout(700); const n = await p.evaluate(() => document.querySelectorAll('#document .doc-page-gap').length); same = n > 0 && n === last ? same + 1 : 0; last = n; }
                    const shape = await p.evaluate(() => {
                        const root = document.querySelector('#document .ProseMirror'), page = root.closest('.doc-paginated'), sheet = parseFloat(page.style.getPropertyValue('--sheet-height')), top = page.getBoundingClientRect().top, zoom = Number(page.style.zoom) || 1;
                        const found = Array.from(root.querySelectorAll('li')).filter(l => !l.closest('.doc-page-gap')).map(l => l.textContent.trim()).filter(t => /^Item\d+ /.test(t)).map(t => Number(/^Item(\d+) /.exec(t)[1]));
                        const row = Array.from(root.querySelectorAll('tr')).find(r => /R-2/.test(r.textContent) && !r.closest('.doc-page-gap'));
                        // An item that is wholly past the bottom of its sheet is one that ran off the page.
                        const over = Array.from(root.querySelectorAll('li')).filter(l => !l.closest('.doc-page-gap') && /^Item\d+ /.test(l.textContent)).filter(l => { const r = l.getBoundingClientRect(); const at = (r.top - top) / zoom, end = (r.bottom - top) / zoom, sheets = Math.floor(at / (sheet + 24)); return end > sheets * (sheet + 24) + sheet + 1; }).length;
                        return { found, gaps: row ? row.querySelectorAll('.doc-page-gap').length : -1, over };
                    });
                    assert.deepEqual(shape.found, Array.from({ length: count }, (_, i) => i + 1), engine + ': each list item is there once and in order');
                    assert.ok(shape.gaps >= 1, engine + ': the row is cut inside (' + shape.gaps + ' gaps in it)');
                    assert.equal(shape.over, 0, engine + ': no item runs off its page (' + shape.over + ')');
                    // The same row in print: each item once, in order.
                    await p.evaluate(() => { window.printed = 0; const append = document.body.append.bind(document.body); document.body.append = (...nodes) => { append(...nodes); for (const n of nodes) { if (n.tagName === 'IFRAME') { n.contentWindow.print = () => { window.printed++; }; } } }; return pudlCommands.run('print-document', null, document.querySelector('#document')); });
                    await p.waitForFunction(() => window.printed === 1);
                    const printedItems = await p.locator('.ed-print-frame').evaluate(f => (f.contentDocument.body.textContent.match(/Item\d+ /g) || []).map(t => Number(/\d+/.exec(t)[0])));
                    assert.deepEqual(printedItems, Array.from({ length: count }, (_, i) => i + 1), engine + ': print has each item once, in order');
                    assert.deepEqual(await loose(p, 'Item', 'ul > li, ol > li'), [], engine + ': every printed item is in a list');
                    // Each printed piece of a numbered list goes on from the number its first item has, and does not start again at 1.
                    if (code === 'gkordered') {
                        const pieces = await p.locator('.ed-print-frame').evaluate(f => Array.from(f.contentDocument.querySelectorAll('ol')).map(ol => { const item = Array.from(ol.children).find(li => li.tagName === 'LI' && /Item\d+ /.test(li.textContent)); return item ? [Number(/Item(\d+) /.exec(item.textContent)[1]), ol.start] : null; }).filter(Boolean));
                        assert.ok(pieces.length >= 3, engine + ': the numbered list prints in three or more pieces (' + pieces.length + ')');
                        assert.deepEqual(pieces.map(([first, start]) => start), pieces.map(([first]) => first), engine + ': each printed piece of the numbered list starts at its first item\'s number');
                    }
                    assert.deepEqual(errors, []);
                    console.log(engine + ': a row with a ' + code + ' list in a cell is cut inside the row, each item once and in order');
                }
                // A row with a code block in a cell is cut inside the code block, between its lines: each line is there once and in order, on the page and in print, and none runs off its page.
                await p.goto(`http://127.0.0.1:${server.address().port}${prefix}workspace-lab/index.html?apps=docs&plain`); await p.locator('#document .ProseMirror').waitFor();
                await p.evaluate(t => pudlActions.run('yavc.docs/set-text@1', { text: t }, { grant: 'all' }), '# Requirements\n\n{{gkcode}}\n\nAfter the table.\n');
                await p.evaluate(() => pudlActions.run('yavc.docs/view@1', { mode: 'document' }, { grant: 'all' }));
                await p.waitForFunction(() => /Code90 /.test((document.querySelector('#document [data-host-shortcode="gkcode"] pre') || {}).textContent || ''));
                let lastCode = -1, sameCode = 0; for (let i = 0; i < 30 && sameCode < 3; i++) { await p.waitForTimeout(700); const n = await p.evaluate(() => document.querySelectorAll('#document .doc-page-gap').length); sameCode = n > 0 && n === lastCode ? sameCode + 1 : 0; lastCode = n; }
                const code = await p.evaluate(() => {
                    const root = document.querySelector('#document .ProseMirror'), page = root.closest('.doc-paginated'), sheet = parseFloat(page.style.getPropertyValue('--sheet-height')), top = page.getBoundingClientRect().top, zoom = Number(page.style.zoom) || 1;
                    const row = Array.from(root.querySelectorAll('tr')).find(r => /R-2/.test(r.textContent) && !r.closest('.doc-page-gap'));
                    const found = [], over = [], range = document.createRange(), walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
                    let node; while ((node = walker.nextNode())) {
                        if (node.parentElement.closest('.doc-page-gap')) continue;
                        for (const m of node.data.matchAll(/Code(\d+) /g)) {
                            found.push(Number(m[1])); range.setStart(node, m.index); range.setEnd(node, m.index + m[0].length);
                            const r = range.getBoundingClientRect(), at = (r.top - top) / zoom, end = (r.bottom - top) / zoom, sheets = Math.floor(at / (sheet + 24));
                            if (end > sheets * (sheet + 24) + sheet + 1) over.push(Number(m[1]));
                        }
                    }
                    return { found, gaps: row ? row.querySelectorAll('.doc-page-gap').length : -1, over, tooTall: /indivisible block is taller than the page/.test(document.body.innerText) };
                });
                assert.deepEqual(code.found, Array.from({ length: 90 }, (_, i) => i + 1), engine + ': each line of code is there once and in order');
                assert.ok(code.gaps >= 1, engine + ': the row is cut inside (' + code.gaps + ' gaps in it)');
                assert.deepEqual(code.over, [], engine + ': no line of code runs off its page');
                assert.equal(code.tooTall, false, engine + ': the page does not say the row is too tall');
                await p.evaluate(() => { window.printed = 0; const append = document.body.append.bind(document.body); document.body.append = (...nodes) => { append(...nodes); for (const n of nodes) { if (n.tagName === 'IFRAME') { n.contentWindow.print = () => { window.printed++; }; } } }; return pudlCommands.run('print-document', null, document.querySelector('#document')); });
                await p.waitForFunction(() => window.printed === 1);
                const printedCode = await p.locator('.ed-print-frame').evaluate(f => (f.contentDocument.body.textContent.match(/Code\d+ /g) || []).map(t => Number(/\d+/.exec(t)[0])));
                assert.deepEqual(printedCode, Array.from({ length: 90 }, (_, i) => i + 1), engine + ': print has each line of code once, in order');
                assert.deepEqual(await loose(p, 'Code', 'pre'), [], engine + ': every printed line of code is in a code block');
                assert.deepEqual(errors, []);
                console.log(engine + ': a row with a code block in a cell is cut between the lines of code, each line once and in order');
                // A row with a table in a cell is cut between the rows of that table (decision 220): each inner row is there once and in order, on the page and in print,
                // the cells of one inner row are on the same page, and none runs off its page. gknested has one column; gknested2 has two, of uneven height, with a paragraph either side.
                for (const [nested, count, marks] of [['gknested', 60, ['Item']], ['gknested2', 40, ['Left', 'Right']]]) {
                    await p.goto(`http://127.0.0.1:${server.address().port}${prefix}workspace-lab/index.html?apps=docs&plain`); await p.locator('#document .ProseMirror').waitFor();
                    await p.evaluate(t => pudlActions.run('yavc.docs/set-text@1', { text: t }, { grant: 'all' }), '# Requirements\n\n{{' + nested + '}}\n\nAfter the table.\n');
                    await p.evaluate(() => pudlActions.run('yavc.docs/view@1', { mode: 'document' }, { grant: 'all' }));
                    await p.waitForFunction(c => document.querySelectorAll('#document [data-host-shortcode="' + c + '"] table table tr').length >= 40, nested);
                    let lastNested = -1, sameNested = 0; for (let i = 0; i < 30 && sameNested < 3; i++) { await p.waitForTimeout(700); const n = await p.evaluate(() => document.querySelectorAll('#document .doc-page-gap').length); sameNested = n > 0 && n === lastNested ? sameNested + 1 : 0; lastNested = n; }
                    const shape = await p.evaluate(marks => {
                        const root = document.querySelector('#document .ProseMirror'), page = root.closest('.doc-paginated'), sheet = parseFloat(page.style.getPropertyValue('--sheet-height')), top = page.getBoundingClientRect().top, zoom = Number(page.style.zoom) || 1;
                        const row = Array.from(root.querySelectorAll('tr')).find(r => /R-2/.test(r.textContent) && !r.closest('.doc-page-gap') && !r.parentElement.closest('table table'));
                        const range = document.createRange(), sheetOf = r => Math.floor(((r.top - top) / zoom) / (sheet + 24)), pastFoot = r => (r.bottom - top) / zoom > sheetOf(r) * (sheet + 24) + sheet + 1;
                        const found = Object.fromEntries(marks.map(m => [m, []])), split = [], over = [];
                        for (const inner of row.querySelectorAll('table tr')) {
                            if (inner.classList.contains('doc-page-gap')) continue;
                            const sheets = [];
                            for (const cell of inner.cells) {
                                const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT); let node;
                                while ((node = walker.nextNode())) {
                                    if (node.parentElement.closest('.doc-page-gap')) continue;
                                    for (const m of node.data.matchAll(new RegExp('(' + marks.join('|') + ')(\\d+) ', 'g'))) {
                                        found[m[1]].push(Number(m[2])); range.setStart(node, m.index); range.setEnd(node, m.index + m[0].length);
                                        const r = range.getBoundingClientRect(); sheets.push(sheetOf(r)); if (pastFoot(r)) over.push(m[0]);
                                    }
                                }
                            }
                            if (new Set(sheets).size > 1) split.push(inner.textContent.slice(0, 20));
                        }
                        return { found, split, over, gaps: row.querySelectorAll('.doc-page-gap').length, tooTall: /indivisible block is taller than the page/.test(document.body.innerText) };
                    }, marks);
                    for (const m of marks) assert.deepEqual(shape.found[m], Array.from({ length: count }, (_, i) => i + 1), engine + ' ' + nested + ': each ' + m + ' row is there once and in order');
                    assert.ok(shape.gaps >= 1, engine + ' ' + nested + ': the row is cut inside (' + shape.gaps + ' gaps in it)');
                    assert.deepEqual(shape.split, [], engine + ' ' + nested + ': no inner row has its cells on two pages');
                    assert.deepEqual(shape.over, [], engine + ' ' + nested + ': no inner row runs off its page');
                    assert.equal(shape.tooTall, false, engine + ' ' + nested + ': the page does not say the row is too tall');
                    await p.evaluate(() => { window.printed = 0; const append = document.body.append.bind(document.body); document.body.append = (...nodes) => { append(...nodes); for (const n of nodes) { if (n.tagName === 'IFRAME') { n.contentWindow.print = () => { window.printed++; }; } } }; return pudlCommands.run('print-document', null, document.querySelector('#document')); });
                    await p.waitForFunction(() => window.printed === 1);
                    const printed = await p.locator('.ed-print-frame').evaluate((f, mark) => (f.contentDocument.body.textContent.match(new RegExp(mark + '\\d+ ', 'g')) || []).map(t => Number(/\d+/.exec(t)[0])), marks[marks.length - 1]);
                    assert.deepEqual(printed, Array.from({ length: count }, (_, i) => i + 1), engine + ' ' + nested + ': print has each inner row once, in order');
                    for (const m of marks) assert.deepEqual(await loose(p, m, 'table table td'), [], engine + ' ' + nested + ': every printed ' + m + ' row is in the nested table');
                    assert.deepEqual(errors, []);
                    console.log(engine + ': a row with a ' + nested + ' table in a cell is cut between the inner rows, each row once, in order and on one page');
                }
                // A row whose nested table has a merged cell is not cut (decision 220), so it is said to be too tall, on the page and in print, and does not run off the page without a word.
                await p.goto(`http://127.0.0.1:${server.address().port}${prefix}workspace-lab/index.html?apps=docs&plain`); await p.locator('#document .ProseMirror').waitFor();
                await p.evaluate(t => pudlActions.run('yavc.docs/set-text@1', { text: t }, { grant: 'all' }), '# Requirements\n\n{{gkmerged}}\n\nAfter the table.\n');
                await p.evaluate(() => pudlActions.run('yavc.docs/view@1', { mode: 'document' }, { grant: 'all' }));
                await p.waitForFunction(() => /indivisible block is taller than the page/.test(document.body.innerText), null, { timeout: 30000 });
                const printNested = await p.evaluate(() => pudlActions.run('yavc.docs/print@1', {}, { grant: 'all' }).then(() => 'printed', e => 'refused: ' + e.message));
                assert.match(printNested, /^refused: .*taller than the page/, engine + ': print refuses the row that is too tall, with the reason: ' + printNested);
                // The reason print gave is a lasting notice beside the tabs, as the refusals for shortcodes are, and not a toast that goes away (decision 189).
                await p.waitForTimeout(300);
                const lasting = await p.evaluate(() => Array.from(document.querySelectorAll('.yavc-notice:not([hidden])')).map(n => n.textContent).filter(t => /Print: .*taller than the page/.test(t)));
                assert.equal(lasting.length, 1, engine + ': a notice beside the tabs says why print refused: ' + JSON.stringify(lasting));
                await p.waitForTimeout(6000);
                assert.equal(await p.evaluate(() => Array.from(document.querySelectorAll('.yavc-notice:not([hidden])')).filter(n => /Print: .*taller than the page/.test(n.textContent)).length), 1, engine + ': the notice is still there after a toast would have gone');
                assert.equal(await p.evaluate(() => Array.from(document.querySelectorAll('.pudl-toast, .toast')).filter(t => /taller than the page/.test(t.textContent)).length), 0, engine + ': the reason is not a toast');
                console.log(engine + ': a row whose nested table has a merged cell is said to be too tall, on the page and in print');
            } catch (err) { console.error(engine, errors.length ? 'page errors: ' + errors.join(' / ') : ''); throw err; } finally { await browser.close(); }
        }
    } finally { server.close(); }
})().catch(error => { console.error(error.message || error); process.exitCode = 1; });
