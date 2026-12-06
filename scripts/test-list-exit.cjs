// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
// Enter on an empty list item ends the list, as every other editor does, and Backspace at the start of an empty item does the same. In a
// nested list the empty item moves out one level instead. This holds for bulleted, numbered and check-box lists, at the end of the
// document and in its middle, in the visual view and in the Markdown text view of Docs, in the Editor, and in the Slides text pane.
// Before the fix the text view's first Enter on an empty item only turned the list loose and wrote another empty item (docs/review.md).
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const playwright = require('playwright');
const port = process.env.YAVC_CHROME_TEST_PORT || '8418';
const evidence = path.join(os.tmpdir(), 'yavc-list-exit-evidence'); fs.mkdirSync(evidence, { recursive: true });
function action(page, app, name, input = {}) { return page.evaluate(({ app, name, input }) => pudlActions.run('yavc.' + app + '/' + name + '@1', input, { grant: 'all' }), { app, name, input }); }
/* Each case starts from a document, puts the caret at the end of the text "at" (or in an empty document), types what "typed" says and
   presses the keys, then types X so the caret's place shows in the source. */
const CASES = [
    { name: 'bulleted list typed in an empty document', text: '', typed: '- One', keys: ['Enter', 'Enter'], want: '- One\n\nX' },
    { name: 'numbered list typed in an empty document', text: '', typed: '1. One', keys: ['Enter', 'Enter'], want: '1. One\n\nX' },
    { name: 'check-box list typed in an empty document', text: '', typed: '- [ ] One', keys: ['Enter', 'Enter'], want: '- [ ] One\n\nX' },
    { name: 'list last in the document', text: 'Intro.\n\n- One\n- Two', at: 'Two', keys: ['Enter', 'Enter'], want: 'Intro.\n\n- One\n- Two\n\nX' },
    { name: 'list in the middle of the document', text: '- One\n- Two\n\nAfter.\n', at: 'Two', keys: ['Enter', 'Enter'], want: '- One\n- Two\n\nX\n\nAfter.\n' },
    { name: 'nested bulleted item moves out one level', text: '- One\n  - Inner', at: 'Inner', keys: ['Enter', 'Enter'], want: '- One\n  - Inner\n- X' },
    { name: 'nested numbered item moves out one level', text: '1. One\n   1. Inner', at: 'Inner', keys: ['Enter', 'Enter'], want: '1. One\n   1. Inner\n2. X' },
    { name: 'nested list ends after two levels', text: '- One\n  - Inner', at: 'Inner', keys: ['Enter', 'Enter', 'Enter'], want: '- One\n  - Inner\n\nX' },
    { name: 'Backspace on an empty item', text: '- One\n- Two', at: 'Two', keys: ['Enter', 'Backspace'], want: '- One\n- Two\n\nX' },
    { name: 'Backspace on an empty nested item', text: '- One\n  - Inner', at: 'Inner', keys: ['Enter', 'Backspace'], want: '- One\n  - Inner\n- X' },
];
function sourceOf(page) { return page.evaluate(() => CM.EditorView.findFromDOM(document.querySelector('.cm-editor')).state.doc.toString()); }
async function settle(page, app, want) {
    const until = Date.now() + 8000; let text = '';
    while (Date.now() < until) { text = (await action(page, app, 'document')).text; if (text === want) return text; await page.waitForTimeout(150); }
    return text;
}
async function placeText(page, root, text, at) {
    await page.locator(root + ' .cm-editor').evaluate((element, { text, at }) => {
        const view = CM.EditorView.findFromDOM(element), anchor = at ? text.indexOf(at) + at.length : view.state.doc.length;
        view.dispatch({ selection: { anchor } }); view.focus();
    }, { text, at });
}
async function placeVisual(page, root, at) {
    const surface = page.locator(root + ' .ProseMirror[aria-busy="false"]'); await surface.waitFor();
    if (!at) { await surface.click(); await page.keyboard.press('Control+End'); return; }
    await surface.locator('li p', { hasText: new RegExp('^' + at + '$') }).last().click(); await page.keyboard.press('End');
}
async function type(page, keys) {
    for (const key of keys) { await page.keyboard.press(key); await page.waitForTimeout(60); }
    await page.keyboard.type('X');
}
(async () => {
    for (const engine of process.argv.slice(2).length ? process.argv.slice(2) : ['chromium', 'firefox', 'webkit']) {
        const browser = await playwright[engine].launch({ headless: true }); const page = await browser.newPage({ viewport: { width: 1400, height: 900 } }); page.setDefaultTimeout(15000);
        const errors = []; page.on('pageerror', err => errors.push(err.message));
        let phase = 'start', failures = [];
        try {
            let n = 0;
            for (const [app, modes] of [['docs', ['text', 'visual']], ['editor', ['text']]]) {
                await page.goto(`http://${app}.localhost:${port}/`); await page.locator('.cm-editor').waitFor({ state: 'attached' });
                for (const mode of modes) {
                    for (const c of CASES) {
                        phase = app + ' ' + mode + ': ' + c.name;
                        await action(page, app, 'new', { path: '~/list-exit-' + (n++) + '.md', text: c.text }); await action(page, app, 'view', { mode });
                        if (mode === 'text') await placeText(page, '', c.text, c.at); else await placeVisual(page, '', c.at);
                        if (c.typed) { await page.keyboard.type(c.typed); await page.waitForTimeout(150); }
                        await type(page, c.keys);
                        const got = await settle(page, app, c.want);
                        if (got !== c.want) failures.push(phase + '\n    want ' + JSON.stringify(c.want) + '\n    got  ' + JSON.stringify(got));
                    }
                }
            }
            phase = 'slides text pane';
            await page.goto(`http://slides.localhost:${port}/`); await page.locator('.yavc-command-toolbar').waitFor();
            for (const c of CASES) {
                phase = 'slides text: ' + c.name;
                await action(page, 'slides', 'load', { text: '## Lists\n' }); await action(page, 'slides', 'view', { mode: 'text' });
                await page.locator('.cm-editor').waitFor();
                await page.locator('.cm-editor').evaluate((element, text) => { const view = CM.EditorView.findFromDOM(element); view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } }); }, c.text);
                await placeText(page, '', c.text, c.at);
                if (c.typed) { await page.keyboard.type(c.typed); await page.waitForTimeout(150); }
                await type(page, c.keys);
                await page.waitForTimeout(150);
                const got = await sourceOf(page);
                if (got !== c.want) failures.push(phase + '\n    want ' + JSON.stringify(c.want) + '\n    got  ' + JSON.stringify(got));
            }
            assert.deepEqual(errors, []);
            assert.equal(failures.length, 0, failures.length + ' case(s) failed:\n  ' + failures.join('\n  '));
            console.log(engine + ': Enter and Backspace on an empty list item end the list, or move a nested item out, in every view');
        } catch (err) { await page.screenshot({ path: path.join(evidence, engine + '-failure.png') }).catch(() => {}); throw new Error(engine + ' ' + phase + ': ' + err.message, { cause: err }); }
        finally { await browser.close(); }
    }
})().catch(err => { console.error(err); process.exitCode = 1; });
