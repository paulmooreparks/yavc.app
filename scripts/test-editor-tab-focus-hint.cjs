// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
// Editor Text view and both Stylesheet editors (Document Stylesheet and Shared Stylesheet)
// describe Tab indenting and Ctrl+M focus navigation via aria-describedby, and pressing
// Ctrl+M (Shift+Alt+M on macOS) then Tab moves focus out of the editor.
const assert = require('node:assert/strict'), pw = require('playwright');
const port = process.env.YAVC_CHROME_TEST_PORT || '8466';
const toggleKey = process.platform === 'darwin' ? 'Shift+Alt+m' : 'Control+m';

async function checkHintAndEscape(page, cmSelector, label, leaveKey = 'Tab') {
    const cm = page.locator(cmSelector);
    await cm.waitFor({ state: 'visible' });
    await cm.click();
    const info = await page.evaluate(sel => {
        const content = document.querySelector(sel);
        const ids = (content && content.getAttribute('aria-describedby') || '').trim().split(/\s+/).filter(Boolean);
        const texts = ids.map(id => {
            const node = document.getElementById(id);
            return node ? { id, text: node.textContent.trim(), hiddenClass: node.classList.contains('visually-hidden') } : null;
        }).filter(Boolean);
        return { ids, texts };
    }, cmSelector);
    assert.ok(info.texts.some(t => /Tab indents/.test(t.text) && /Ctrl\+M/.test(t.text) && t.hiddenClass), label + ': accessible description explains Tab and Ctrl+M: ' + JSON.stringify(info));
    await page.keyboard.press(toggleKey);
    await page.keyboard.press(leaveKey);
    const stillInside = await page.evaluate(sel => {
        const content = document.querySelector(sel);
        const editor = content && content.closest('.cm-editor');
        return !!(editor && editor.contains(document.activeElement));
    }, cmSelector);
    assert.equal(stillInside, false, label + ': Ctrl+M then ' + leaveKey + ' leaves the editor');
}

(async () => {
    for (const engine of process.argv.slice(2).length ? process.argv.slice(2) : ['chromium', 'firefox', 'webkit']) {
        const browser = await pw[engine].launch({ headless: true });
        try {
            const page = await browser.newPage({ viewport: { width: 1400, height: 900 } }), errors = [];
            page.setDefaultTimeout(30000);
            page.on('pageerror', e => errors.push(e.message));

            // 1. Editor Text view.
            await page.goto(`http://localhost:${port}/applet/editor`);
            await page.locator('.cm-content').first().waitFor({ state: 'attached' });
            const callEd = (name, input = {}) => page.evaluate(({ name, input }) =>
                pudlActions.run('yavc.editor/' + name + '@1', input, { grant: 'all' }).then(r => ({ ok: r }), e => ({ error: e.message })),
                { name, input });
            await callEd('new', { path: '~/tab-focus-check.txt', text: 'plain line\n' });
            await page.locator('.cm-line').first().click();
            await page.keyboard.press('Tab');
            const indented = (await callEd('document')).ok.text;
            assert.match(indented, /^\s+plain line/, engine + ' editor: Tab indents before Ctrl+M');
            // On /applet/editor the editor is the last focusable element in the document;
            // in headless Firefox forward Tab does not wrap back into the document, so
            // Shift+Tab verifies focus leaves the editor to the preceding control without outdenting.
            await checkHintAndEscape(page, '.ed-surface .cm-content', engine + ' Editor Text view', 'Shift+Tab');
            assert.equal((await callEd('document')).ok.text, indented, engine + ' editor: Ctrl+M then Shift+Tab does not change text');

            // 2. Document Stylesheet and Shared Stylesheet editors in Docs.
            await page.goto(`http://localhost:${port}/applet/docs`);
            await page.locator('.cm-content').first().waitFor({ state: 'attached' });
            await page.evaluate(() => window.pudlHost.fs.writeText('~/shared-tab-focus.css', 'p { color: #222; }\n'));
            const callDocs = (name, input = {}) => page.evaluate(({ name, input }) =>
                pudlActions.run('yavc.docs/' + name + '@1', input, { grant: 'all' }).then(r => ({ ok: r }), e => ({ error: e.message })),
                { name, input });
            await callDocs('new', { path: '~/styled-tab-focus.md', text: '---\nstylesheet: ~/shared-tab-focus.css\n---\n\n# Styled\n\nBody.\n' });
            await page.locator('.ProseMirror').waitFor({ state: 'visible' });
            await callDocs('settled');

            const openDialog = async id => {
                const start = await page.evaluate(id => {
                    const root = document.querySelector('[data-applet="docs"]');
                    const cmd = pudlCommands.find(id, root);
                    if (!cmd) return { error: 'missing command ' + id };
                    const disabled = typeof cmd.disabled === 'function' ? cmd.disabled() : !!cmd.disabled;
                    if (disabled) return { error: 'disabled: ' + (typeof cmd.reason === 'function' ? cmd.reason() : cmd.reason || id) };
                    pudlCommands.run(id, null, root);
                    return { ok: true };
                }, id);
                assert.ok(start.ok, engine + ': ' + id + ' command should be enabled: ' + JSON.stringify(start));
            };

            await openDialog('stylesheet');
            await checkHintAndEscape(page, '.md-style-dialog .cm-content', engine + ' Document Stylesheet editor');
            await page.keyboard.press('Escape');
            await page.locator('.md-style-dialog').waitFor({ state: 'detached' });

            await openDialog('shared-stylesheet');
            await checkHintAndEscape(page, '.md-style-dialog .cm-content', engine + ' Shared Stylesheet editor');
            await page.keyboard.press('Escape');
            await page.locator('.md-style-dialog').waitFor({ state: 'detached' });

            assert.deepEqual(errors, []);
            console.log(engine + ': Editor Text view and both Stylesheet editors expose the Tab/Ctrl+M description and leave on Ctrl+M then Tab.');
        } finally {
            await browser.close();
        }
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
