// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
// Four findings of the Docs working review of 8 December 2026 (docs/review.md):
//   1. Preview is read-only: formatting and insert commands on the toolbar and in the Format and Insert menus are disabled with their reasons, and Bold changes no bytes.
//   2. Find in Preview: Ctrl+F and the Find command open Preview's own find bar and locate matches in the rendered page.
//   3. Checklists: tight and loose task items show their checkboxes without a bullet disc in Document, Visual, Split and Preview.
//   4. Office export refusal: an unsupported layout shows a lasting PUDL notice beside the tabs rather than a vanishing toast.
const assert = require('node:assert/strict'), pw = require('playwright');
const port = process.env.YAVC_CHROME_TEST_PORT || '8466';
const SOURCE = [
    '# Checklist and Export Review',
    '',
    'Searchable needle paragraph for preview find.',
    '',
    '- [ ] Tight open task',
    '- [x] Tight done task',
    '',
    '- Plain bullet item',
    '',
    '- [ ] Loose open task',
    '',
    '- [x] Loose done task',
    '',
    '{{info:Callout}}',
    'Office export cannot represent this flex layout yet.',
    '{{/info}}',
    ''
].join('\n');

(async () => {
    for (const engine of process.argv.slice(2).length ? process.argv.slice(2) : ['chromium', 'firefox', 'webkit']) {
        const browser = await pw[engine].launch({ headless: true });
        try {
            const page = await browser.newPage({ viewport: { width: 1400, height: 900 } }), errors = [];
            page.setDefaultTimeout(30000);
            page.on('pageerror', e => errors.push(e.message));
            await page.goto(`http://localhost:${port}/applet/docs`);
            await page.locator('.cm-content').first().waitFor({ state: 'attached' });
            const call = (name, input = {}) => page.evaluate(({ name, input }) =>
                pudlActions.run('yavc.docs/' + name + '@1', input, { grant: 'all' }).then(r => ({ ok: r }), e => ({ error: e.message })),
                { name, input });

            await call('new', { path: '~/docs-review-fixes.md', text: SOURCE });
            await page.locator('.ProseMirror').waitFor({ state: 'visible' });

            // 3. Checklists in Document, Visual, Split and Preview: task items have no bullet disc, while plain bullets keep theirs.
            for (const mode of ['document', 'visual', 'split', 'preview']) {
                await call('view', { mode });
                if (mode === 'preview') {
                    await page.waitForFunction(() => document.querySelectorAll('[data-ed-page] input[type="checkbox"]').length >= 4);
                } else {
                    await page.waitForFunction(() => document.querySelectorAll('.ProseMirror input[type="checkbox"]').length >= 4);
                }
                const styles = await page.evaluate(() => {
                    const checks = Array.from(document.querySelectorAll('[data-ed-page] li')).filter(li => li.querySelector(':scope > input[type="checkbox"], :scope > p:first-child > input[type="checkbox"], :scope > .pm-check > input[type="checkbox"]'));
                    const plain = Array.from(document.querySelectorAll('[data-ed-page] li')).filter(li => /Plain bullet item/.test(li.textContent) && !li.querySelector('input[type="checkbox"]'));
                    return {
                        checks: checks.map(li => ({ text: li.textContent.trim(), listStyleType: getComputedStyle(li).listStyleType })),
                        plain: plain.map(li => ({ text: li.textContent.trim(), listStyleType: getComputedStyle(li).listStyleType }))
                    };
                });
                assert.equal(styles.checks.length, 4, engine + ' ' + mode + ': four task items are rendered: ' + JSON.stringify(styles));
                for (const item of styles.checks) {
                    assert.equal(item.listStyleType, 'none', engine + ' ' + mode + ': task item has no bullet disc: ' + JSON.stringify(item));
                }
                assert.equal(styles.plain.length, 1, engine + ' ' + mode + ': plain bullet item is rendered');
                assert.notEqual(styles.plain[0].listStyleType, 'none', engine + ' ' + mode + ': plain bullet keeps its disc');
            }

            // 1. Preview is read-only: formatting and insert commands are disabled with reasons, and Bold changes no bytes.
            const states = await page.evaluate(() => {
                const root = document.querySelector('[data-applet="docs"]');
                const ids = ['bold', 'italic', 'style', 'link', 'insert', 'table', 'box', 'footnote', 'insert-timestamp', 'insert-date', 'stamp-modified'];
                const out = {};
                for (const id of ids) {
                    const entry = pudlCommands.find(id, root);
                    out[id] = entry ? {
                        disabled: typeof entry.disabled === 'function' ? !!entry.disabled() : !!entry.disabled,
                        reason: typeof entry.reason === 'function' ? entry.reason() : entry.reason
                    } : null;
                }
                const boldBtn = root.querySelector('[data-command="bold"]');
                return { commands: out, boldBtnDisabled: boldBtn ? boldBtn.disabled : null, boldBtnTitle: boldBtn ? boldBtn.title : null };
            });
            for (const id of ['bold', 'italic', 'style']) {
                assert.equal(states.commands[id] && states.commands[id].disabled, true, engine + ': ' + id + ' is disabled in Preview: ' + JSON.stringify(states.commands[id]));
                assert.equal(states.commands[id].reason, 'Switch to an editable view to format.', engine + ': ' + id + ' explains why it is disabled');
            }
            for (const id of ['link', 'insert', 'table', 'box', 'footnote', 'insert-timestamp', 'insert-date', 'stamp-modified']) {
                assert.equal(states.commands[id] && states.commands[id].disabled, true, engine + ': ' + id + ' is disabled in Preview: ' + JSON.stringify(states.commands[id]));
                assert.equal(states.commands[id].reason, 'Switch to an editable view to insert.', engine + ': ' + id + ' explains why it is disabled');
            }
            assert.equal(states.boldBtnDisabled, true, engine + ': Bold toolbar button is disabled in Preview');
            // Check Format and Insert menus also show disabled items in Preview.
            await page.getByRole('menuitem', { name: 'Format', exact: true }).click();
            assert.equal(await page.getByRole('menuitem', { name: /^Bold\b/ }).isDisabled(), true, engine + ': Bold in Format menu is disabled in Preview');
            await page.keyboard.press('Escape');
            await page.getByRole('menuitem', { name: 'Insert', exact: true }).click();
            assert.equal(await page.getByRole('menuitem', { name: /^Footnote/ }).isDisabled(), true, engine + ': Footnote in Insert menu is disabled in Preview');
            await page.keyboard.press('Escape');
            // Attempting to invoke Bold in Preview (by command or shortcut) leaves the document unchanged byte for byte.
            const before = (await call('document')).ok.text;
            await page.evaluate(() => {
                const root = document.querySelector('[data-applet="docs"]');
                try { return Promise.resolve(pudlCommands.run('bold', null, root)).catch(() => null); } catch (_) { return null; }
            });
            await page.locator('[data-ed-page] p', { hasText: 'Searchable needle' }).click();
            await page.keyboard.press(process.platform === 'darwin' ? 'Meta+b' : 'Control+b');
            const after = (await call('document')).ok.text;
            assert.equal(after, before, engine + ': Bold in Preview changes no bytes');

            // 2. Find in Preview: Ctrl+F and the Find command open Preview's own find bar and locate matches.
            await page.locator('[data-ed-page] p', { hasText: 'Searchable needle' }).click();
            await page.keyboard.press(process.platform === 'darwin' ? 'Meta+f' : 'Control+f');
            const findInput = page.locator('.ed-read-find [data-role="read-find-input"]');
            await findInput.waitFor({ state: 'visible' });
            await findInput.fill('needle');
            await findInput.press('Enter');
            assert.match(await page.locator('.ed-read-find [data-role="read-find-count"]').textContent(), /1 of 1/, engine + ': Ctrl+F finds match in Preview');
            assert.match(await page.evaluate(() => String(getSelection())), /needle/i, engine + ': Preview Find selects the match');
            await findInput.press('Escape');
            await findInput.waitFor({ state: 'hidden' });
            // Opening Find via the Find command (as the toolbar button and Edit > Find do) also opens Preview's find bar.
            await page.evaluate(() => { const root = document.querySelector('[data-applet="docs"]'); pudlCommands.run('find', null, root); });
            await findInput.waitFor({ state: 'visible' });
            // Switching back to Visual closes Preview's find bar cleanly.
            await call('view', { mode: 'visual' });
            await findInput.waitFor({ state: 'hidden' });

            // 4. Office export refusal shows as a lasting PUDL notice beside the tabs, not a vanishing toast.
            await page.evaluate(() => { const root = document.querySelector('[data-applet="docs"]'); pudlCommands.run('export-docx', null, root); });
            const notice = page.locator('.yavc-notice:not([hidden])').filter({ hasText: /Office export cannot represent/ });
            await notice.waitFor({ state: 'visible' });
            assert.equal(await page.locator('.toast, .pudl-toast').filter({ hasText: /Office export|could not be exported/ }).count(), 0, engine + ': Office export refusal does not use a toast');
            await page.waitForTimeout(1000);
            assert.equal(await notice.isVisible(), true, engine + ': Office export refusal notice stays visible');

            assert.deepEqual(errors, []);
            console.log(engine + ': Preview read-only commands, Preview Find, checklist markers and lasting Office export refusal all pass.');
        } finally {
            await browser.close();
        }
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
