// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
// Reproduces the Canvas Save As sequence from docs/backlog.md:
// Create a blank Canvas, place an oval, a rounded rectangle and a text-only node,
// label them in the Inspector, connect the oval to the rectangle, label the connector,
// move and resize the rectangle, undo both geometry changes and redo both, then Save As
// review-flow.canvas and verify the picker closes and the saved file reopens intact.
const assert = require('node:assert/strict'), pw = require('playwright');
const port = process.env.YAVC_CHROME_TEST_PORT || '8464';

(async () => {
    const engines = process.argv.slice(2).length ? process.argv.slice(2) : ['chromium'];
    for (const engine of engines) {
        const browser = await pw[engine].launch({ headless: true });
        try {
            const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
            const errors = [], consoleErrors = [], pendingRequests = new Set();
            page.on('pageerror', e => errors.push(e.message));
            page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
            page.on('request', r => pendingRequests.add(r.url()));
            page.on('requestfinished', r => pendingRequests.delete(r.url()));
            page.on('requestfailed', r => pendingRequests.delete(r.url()));
            page.setDefaultTimeout(30000);

            const action = (name, input = {}) => page.evaluate(({ name, input }) => window.pudlActions.run('yavc.diagrams/' + name + '@1', input, { grant: 'all' }), { name, input });
            const command = id => page.evaluate(id => window.pudlCommands.run(id, null, document.querySelector('.dg')), id);
            const doc = async () => JSON.parse((await action('diagram')).text);
            const idle = () => page.waitForFunction(() => document.querySelector('.dg-cv-editor') && !document.querySelector('.dg-place.sc-diagram-stale'));
            const hit = id => page.locator(`.dg-cv-hit[data-id="${id}"]`);
            const stage = page.locator('.dg-stage');
            const drag = async (target, dx, dy) => {
                const b = await target.boundingBox();
                assert.ok(b, engine + ': drag target has bounding box');
                await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
                await page.mouse.down();
                await page.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 2 + dy, { steps: 6 });
                await page.mouse.up();
                await idle();
            };

            await page.goto(`http://diagrams.localhost:${port}/`);
            await page.waitForFunction(() => !!window.pudlActions && !!document.querySelector('.dg .cm-editor'));
            await page.getByRole('separator', { name: 'Resize the Text', exact: true }).press('End');

            // 1. Create a blank Canvas.
            await action('new', { kind: 'canvas', style: 'blank' });
            await idle();

            // 2. Place an oval, a rounded rectangle, and a text-only node, labeling each in the Inspector.
            const ground = await page.locator('.dg-cv-editor').boundingBox();
            assert.ok(ground, engine + ': canvas editor has bounding box');

            const placeAndLabel = async (tool, relX, relY, label) => {
                await command(tool);
                await page.mouse.click(ground.x + relX, ground.y + relY);
                await idle();
                const field = page.locator('.dg-inspector textarea[data-set="text"]');
                await field.waitFor({ state: 'visible' });
                await field.fill(label);
                await field.dispatchEvent('change');
                await idle();
            };

            await placeAndLabel('tool-oval', 140, 200, 'Start');
            await placeAndLabel('tool-rounded', 360, 200, 'Process');
            await placeAndLabel('tool-text', 250, 380, 'Note');

            let d = await doc();
            assert.equal(d.nodes.length, 3, engine + ': three nodes placed');
            const ovalId = d.nodes[0].id, rectId = d.nodes[1].id;

            // 3. Connect the oval to the rounded rectangle and label the connector.
            await hit(ovalId).click();
            await page.locator('[data-grip="right"][data-kind="connect"]').waitFor({ state: 'visible' });
            const grip = await page.locator('[data-grip="right"][data-kind="connect"]').boundingBox();
            const targetBox = await hit(rectId).boundingBox();
            await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
            await page.mouse.down();
            await page.mouse.move(targetBox.x + 6, targetBox.y + targetBox.height / 2, { steps: 8 });
            await page.mouse.up();
            await idle();

            const edgeLabel = page.locator('.dg-inspector input[data-set="label"]');
            await edgeLabel.waitFor({ state: 'visible' });
            await edgeLabel.fill('flows to');
            await edgeLabel.dispatchEvent('change');
            await idle();

            d = await doc();
            assert.equal(d.edges.length, 1, engine + ': connector created');
            assert.equal(d.edges[0].label, 'flows to', engine + ': connector labeled');

            // 4. Move and resize the rounded rectangle, then undo both and redo both.
            await command('cv-actual');
            await hit(rectId).click();
            const beforeMove = (await doc()).nodes[1];
            await drag(hit(rectId), 64, 32);
            const afterMove = (await doc()).nodes[1];
            assert.notEqual(afterMove.x, beforeMove.x, engine + ': rectangle moved');

            await hit(rectId).click();
            await page.locator('[data-grip="se"][data-kind="resize"]').waitFor({ state: 'visible' });
            await drag(page.locator('[data-grip="se"][data-kind="resize"]'), 80, 48);
            const afterResize = (await doc()).nodes[1];
            assert.notEqual(afterResize.width, afterMove.width, engine + ': rectangle resized');

            await stage.focus();
            await page.keyboard.press('Control+z'); await idle();
            assert.equal((await doc()).nodes[1].width, afterMove.width, engine + ': undo resize');
            await page.keyboard.press('Control+z'); await idle();
            assert.equal((await doc()).nodes[1].x, beforeMove.x, engine + ': undo move');
            await page.keyboard.press('Control+y'); await idle();
            assert.equal((await doc()).nodes[1].x, afterMove.x, engine + ': redo move');
            await page.keyboard.press('Control+y'); await idle();
            assert.equal((await doc()).nodes[1].width, afterResize.width, engine + ': redo resize');

            // 5. Click Save, type review-flow.canvas in the Save As picker, and click Save.
            await page.evaluate(() => { window.pudlCommands.run('save', null, document.querySelector('.dg')); });
            const dlg = page.locator('dialog.fb-picker');
            await dlg.waitFor({ state: 'visible' });
            const nameInput = dlg.locator('input[data-pick="input"]');
            await nameInput.fill('review-flow.canvas');
            const saveBtn = dlg.locator('button[data-pick="ok"]');
            await saveBtn.click();

            try {
                await dlg.waitFor({ state: 'detached', timeout: 15000 });
            } catch (err) {
                const diag = await page.evaluate(() => {
                    const d = document.querySelector('dialog.fb-picker');
                    const ok = d && d.querySelector('button[data-pick="ok"]');
                    const msg = d && d.querySelector('[data-pick="error"]');
                    return {
                        present: !!d,
                        busy: d ? d.getAttribute('aria-busy') : null,
                        okText: ok ? ok.textContent : null,
                        okDisabled: ok ? ok.disabled : null,
                        msg: msg ? msg.textContent : null
                    };
                });
                throw new Error(engine + ': Save As picker did not close within 15s: ' + JSON.stringify({ diag, errors, consoleErrors, pendingRequests: Array.from(pendingRequests) }));
            }

            // 6. Reopen ~/review-flow.canvas and verify all nodes, edge, labels, and final geometry survived.
            await action('new', { kind: 'canvas', style: 'blank' });
            await idle();
            await action('open-file', { path: '~/review-flow.canvas' });
            await idle();
            const reopened = await doc();
            assert.equal(reopened.nodes.length, 3, engine + ': reopened canvas has 3 nodes');
            assert.equal(reopened.edges.length, 1, engine + ': reopened canvas has 1 edge');
            assert.equal(reopened.edges[0].label, 'flows to', engine + ': reopened connector label preserved');
            assert.equal(reopened.nodes[1].x, afterResize.x, engine + ': reopened rectangle x preserved');
            assert.equal(reopened.nodes[1].width, afterResize.width, engine + ': reopened rectangle width preserved');
            assert.deepEqual(errors, [], engine + ': no page errors');
            console.log(engine + ': Canvas Save As after Undo/Redo saved and reopened review-flow.canvas.');
        } finally {
            await browser.close();
        }
    }
})().catch(err => { console.error(err); process.exitCode = 1; });
