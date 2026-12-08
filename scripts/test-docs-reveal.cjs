// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
// Tests yavc.docs/reveal@1 on long documents in Document view, Text view, a read-only
// instance, and two side-by-side instances routed via the yavc-docs-action event.
const assert = require('node:assert/strict'), pw = require('playwright');
const port = process.env.YAVC_CHROME_TEST_PORT || '8466';

function longDoc(title, tailPhrase) {
    const parts = ['# ' + title, '', 'Opening paragraph with distant beacon phrase near the top.'];
    for (let i = 1; i <= 52; i++) {
        parts.push('', 'Paragraph ' + i + '. ' + Array.from({ length: 24 }, (_, k) => 'filler' + i + '_' + k).join(' ') + '.');
    }
    parts.push('', 'Later paragraph with distant beacon phrase far below the visible start.');
    parts.push('', 'Closing paragraph holding the ' + tailPhrase + ' at the bottom.');
    return parts.join('\n') + '\n';
}

const DOC_MAIN = longDoc('Long Document Main', 'final harbour lantern');
const DOC_A = longDoc('Read-Only Document One', 'final harbour lantern');
const DOC_B = longDoc('Read-Only Document Two', 'final harbour lantern');

async function docsEvent(page, selector, ref, input = {}) {
    return page.evaluate(async ({ selector, ref, input }) => {
        const root = document.querySelector(selector);
        const detail = { ref, input, grant: 'all', result: null };
        root.dispatchEvent(new CustomEvent('yavc-docs-action', { detail }));
        try { return { ok: await detail.result }; }
        catch (err) { return { error: String(err && err.message || err) }; }
    }, { selector, ref, input });
}

(async () => {
    for (const engine of process.argv.slice(2).length ? process.argv.slice(2) : ['chromium', 'firefox', 'webkit']) {
        const browser = await pw[engine].launch({ headless: true });
        try {
            const page = await browser.newPage({ viewport: { width: 1400, height: 900 } }), errors = [];
            page.setDefaultTimeout(30000);
            page.on('pageerror', e => errors.push(e.message));
            await page.goto(`http://localhost:${port}/applet/docs`);
            await page.locator('.cm-content').first().waitFor({ state: 'attached' });

            // 1. Long document in Document view: reveal words far below the visible part.
            const made = await docsEvent(page, '[data-applet="docs"]', 'yavc.docs/new@1', { path: '~/reveal-main.md', text: DOC_MAIN });
            assert.ok(made.ok, engine + ': created main doc: ' + JSON.stringify(made));
            await docsEvent(page, '[data-applet="docs"]', 'yavc.docs/view@1', { mode: 'document' });
            await page.waitForFunction(() => {
                const s = document.querySelector('[data-applet="docs"] .ed-scroll');
                return s && s.scrollHeight > s.clientHeight + 500 && document.querySelector('.ProseMirror');
            });
            await page.evaluate(() => { document.querySelector('[data-applet="docs"] .ed-scroll').scrollTop = 0; });

            const rev1 = await docsEvent(page, '[data-applet="docs"]', 'yavc.docs/reveal@1', { text: 'FINAL HARBOUR LANTERN' });
            assert.deepEqual(rev1.ok, { occurrence: 0, matches: 1 }, engine + ' document view: reveal returns occurrence 0 of 1: ' + JSON.stringify(rev1));
            const docCheck = await page.evaluate(() => {
                const root = document.querySelector('[data-applet="docs"]');
                const scroll = root.querySelector('.ed-scroll');
                const sRect = scroll.getBoundingClientRect();
                const sel = window.getSelection();
                const rRect = sel && sel.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : null;
                return {
                    selText: sel ? sel.toString() : '',
                    pageSel: window.yavcMdEditor && window.yavcMdEditor._page ? window.yavcMdEditor._page.selectionText() : '',
                    scrollTop: scroll.scrollTop,
                    onScreen: !!(rRect && rRect.height > 0 && rRect.top >= sRect.top - 2 && rRect.bottom <= sRect.bottom + 2),
                    findOpen: !root.querySelector('[data-role="find-place"]').hidden || !!root.querySelector('.cm-search')
                };
            });
            assert.equal(docCheck.selText.toLowerCase(), 'final harbour lantern', engine + ' document view: DOM selection matches');
            assert.equal(docCheck.pageSel.toLowerCase(), 'final harbour lantern', engine + ' document view: page model selection matches');
            assert.ok(docCheck.scrollTop > 0, engine + ' document view: scrolled down to match');
            assert.equal(docCheck.onScreen, true, engine + ' document view: revealed words are on screen: ' + JSON.stringify(docCheck));
            assert.equal(docCheck.findOpen, false, engine + ' document view: no Find bar opened');
            assert.equal((await docsEvent(page, '[data-applet="docs"]', 'yavc.docs/document@1')).ok.text, DOC_MAIN, engine + ' document view: text unchanged');

            // Second occurrence (0-based index 1) and out-of-range refusal.
            const rev2 = await docsEvent(page, '[data-applet="docs"]', 'yavc.docs/reveal@1', { text: 'distant beacon phrase', occurrence: 1 });
            assert.deepEqual(rev2.ok, { occurrence: 1, matches: 2 }, engine + ' document view: reveals occurrence 1 of 2');
            assert.equal(await page.evaluate(() => window.getSelection().toString().toLowerCase()), 'distant beacon phrase');
            const missingOcc = await docsEvent(page, '[data-applet="docs"]', 'yavc.docs/reveal@1', { text: 'distant beacon phrase', occurrence: 2 });
            assert.ok(missingOcc.error && /occurrence 2/i.test(missingOcc.error), engine + ': out-of-range occurrence refuses: ' + JSON.stringify(missingOcc));
            const missingText = await docsEvent(page, '[data-applet="docs"]', 'yavc.docs/reveal@1', { text: 'nonexistent phrase xyz' });
            assert.ok(missingText.error && /no match/i.test(missingText.error), engine + ': missing text refuses: ' + JSON.stringify(missingText));

            // 2. Text view: reveals off-screen words without opening CodeMirror search panel.
            await docsEvent(page, '[data-applet="docs"]', 'yavc.docs/view@1', { mode: 'text' });
            await page.evaluate(() => { const sc = document.querySelector('[data-applet="docs"] .cm-scroller'); if (sc) sc.scrollTop = 0; });
            const revText = await docsEvent(page, '[data-applet="docs"]', 'yavc.docs/reveal@1', { text: 'final harbour lantern' });
            assert.deepEqual(revText.ok, { occurrence: 0, matches: 1 }, engine + ' text view: reveal returns occurrence 0 of 1');
            const textCheck = await page.evaluate(() => {
                const root = document.querySelector('[data-applet="docs"]');
                const sel = window.getSelection();
                return { selText: sel ? sel.toString() : '', searchPanel: !!root.querySelector('.cm-search') };
            });
            assert.equal(textCheck.selText.toLowerCase(), 'final harbour lantern', engine + ' text view: selection matches');
            assert.equal(textCheck.searchPanel, false, engine + ' text view: no Find bar opened');
            assert.equal((await docsEvent(page, '[data-applet="docs"]', 'yavc.docs/document@1')).ok.text, DOC_MAIN, engine + ' text view: text unchanged');

            // 3. Two read-only Docs instances on long documents: reveal via yavc-docs-action on one leaves the other untouched.
            await page.evaluate(async ({ a, b }) => {
                await window.pudlHost.fs.writeText('~/reveal-a.md', a);
                await window.pudlHost.fs.writeText('~/reveal-b.md', b);
                const host = document.createElement('div');
                host.id = 'reveal-pair';
                host.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:12px;height:380px;';
                host.innerHTML =
                    '<div id="read-a" data-applet="docs" data-docs-mode="read" data-applet-flush style="height:360px;overflow:hidden;"></div>' +
                    '<div id="read-b" data-applet="docs" data-docs-mode="read" data-applet-flush style="height:360px;overflow:hidden;"></div>';
                document.addEventListener('pudl:applet-state', function (event) {
                    if (event.target.id === 'read-a') event.detail.state = 'file=' + encodeURIComponent('~/reveal-a.md');
                    if (event.target.id === 'read-b') event.detail.state = 'file=' + encodeURIComponent('~/reveal-b.md');
                });
                document.body.appendChild(host);
                window.pudlApplets.boot(host);
            }, { a: DOC_A, b: DOC_B });
            await page.waitForFunction(() => ['#read-a', '#read-b'].every(sel => {
                const el = document.querySelector(sel + ' .ed-scroll');
                const pageEl = document.querySelector(sel + ' [data-ed-page]');
                return el && el.scrollHeight > el.clientHeight + 400 && pageEl && pageEl.textContent.includes('final harbour lantern');
            }));
            await page.evaluate(() => {
                document.querySelector('#read-a .ed-scroll').scrollTop = 0;
                document.querySelector('#read-b .ed-scroll').scrollTop = 0;
            });

            const revRead = await docsEvent(page, '#read-a', 'yavc.docs/reveal@1', { text: 'FINAL HARBOUR LANTERN' });
            assert.deepEqual(revRead.ok, { occurrence: 0, matches: 1 }, engine + ' read-only instance: reveal succeeds: ' + JSON.stringify(revRead));
            const pairCheck = await page.evaluate(() => {
                const aRoot = document.querySelector('#read-a'), bRoot = document.querySelector('#read-b');
                const aScroll = aRoot.querySelector('.ed-scroll'), bScroll = bRoot.querySelector('.ed-scroll');
                const aRect = aScroll.getBoundingClientRect();
                const sel = window.getSelection();
                const rRect = sel && sel.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : null;
                return {
                    selText: sel ? sel.toString() : '',
                    inA: !!(sel && sel.anchorNode && aRoot.contains(sel.anchorNode)),
                    inB: !!(sel && sel.anchorNode && bRoot.contains(sel.anchorNode)),
                    aScrollTop: aScroll.scrollTop,
                    bScrollTop: bScroll.scrollTop,
                    aOnScreen: !!(rRect && rRect.height > 0 && rRect.top >= aRect.top - 2 && rRect.bottom <= aRect.bottom + 2),
                    aFindOpen: !aRoot.querySelector('[data-role="find-place"]').hidden
                };
            });
            assert.equal(pairCheck.selText.toLowerCase(), 'final harbour lantern', engine + ' read-only: DOM selection matches');
            assert.equal(pairCheck.inA, true, engine + ' read-only: selection is inside targeted instance #read-a');
            assert.equal(pairCheck.inB, false, engine + ' read-only: selection is not inside untouched instance #read-b');
            assert.ok(pairCheck.aScrollTop > 0, engine + ' read-only: #read-a scrolled down');
            assert.equal(pairCheck.bScrollTop, 0, engine + ' read-only: #read-b scroll stayed at 0');
            assert.equal(pairCheck.aOnScreen, true, engine + ' read-only: revealed words are on screen in #read-a: ' + JSON.stringify(pairCheck));
            assert.equal(pairCheck.aFindOpen, false, engine + ' read-only: no Find bar opened');
            assert.equal((await docsEvent(page, '#read-a', 'yavc.docs/document@1')).ok.text, DOC_A, engine + ' read-only: #read-a text unchanged');
            assert.equal((await docsEvent(page, '#read-b', 'yavc.docs/document@1')).ok.text, DOC_B, engine + ' read-only: #read-b text unchanged');

            assert.deepEqual(errors, []);
            console.log(engine + ': yavc.docs/reveal@1 works in Document view, Text view, read-only instances and multi-instance event routing.');
        } finally {
            await browser.close();
        }
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
