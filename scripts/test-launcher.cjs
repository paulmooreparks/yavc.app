// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
// Supply Playwright via NODE_PATH and run against a disposable server.
const { strict: assert } = require('node:assert');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const playwright = require('playwright');
const port = process.env.YAVC_CHROME_TEST_PORT || '8430';
if (!/^\d+$/.test(port)) throw new Error('Invalid local port');
const evidence = path.join(os.tmpdir(), 'yavc-launcher-review'); fs.mkdirSync(evidence, { recursive: true });
(async () => {
    for (const engine of process.argv.slice(2).length ? process.argv.slice(2) : ['chromium', 'firefox', 'webkit']) {
        const browser = await playwright[engine].launch({ headless: true });
        const context = await browser.newContext({ viewport: { width: 1280, height: 900 } }), page = await context.newPage();
        page.setDefaultTimeout(15000);
        const errors = []; page.on('pageerror', e => errors.push(e.message));
        try {
            await page.goto(`http://localhost:${port}/?open=dice&top=dice`);
            await page.waitForFunction(() => !!window.pudlHost && !!window.pudlLauncher?.state(document.getElementById('site-start')));
            await page.locator('[data-applet="dice"][data-applet-state="running"]').waitFor();
            assert.equal(await page.locator('#site-start-button, .site-menubar [data-menu-id="applets"]').count(), 0);
            const root = page.locator('#site-start');
            async function open() { await page.waitForFunction(()=>window.pudlLauncher?.state(document.getElementById('site-start'))); await page.evaluate(() => { const catalog=document.getElementById('site-start'); if(pudlLauncher.state(catalog).visible) pudlLauncher.open(catalog); else pudlMenubar.launcherButton({visible:true}).click(); }); await root.waitFor({ state: 'visible' }); }
            await open();
            for (const text of ['Settings', 'About yavc.app']) {
                const action = root.locator('header').getByRole('link', { name: text, exact: true });
                assert.equal(await action.locator('.glyph').count(), 1);
            }
            await root.locator('header').getByRole('link', { name: 'About yavc.app', exact: true }).click();
            await page.locator('#about-site').waitFor({ state: 'visible' });
            await root.waitFor({ state: 'hidden' });
            /* Closing About goes Back to the launcher's address. Until PUDL 0.112.2 its regions module then loaded that address as a new page,
               and the test waited for that load. PUDL 0.112.2 no longer reloads a page that has no regions ("Back and Forward no longer reload
               a page that has no regions", its changelog), so the page stays and start.js restores the launcher from the address in its
               popstate listener. The test checks that the page was not replaced, and waits for the address and for About to close. */
            await page.evaluate(() => { window.launcherPageKept = true; });
            await page.keyboard.press('Escape');
            await page.waitForURL(url => new URL(url).pathname === '/');
            await page.locator('#about-site').waitFor({ state: 'hidden' });
            assert.equal(await page.evaluate(() => window.launcherPageKept === true), true, 'closing About replaced the page');
            await open();
            await root.locator('header').getByRole('link', { name: 'Settings', exact: true }).click();
            await page.locator('.win[data-win="settings"]').waitFor({ state: 'visible' });
            await root.waitFor({ state: 'hidden' });
            assert.ok(new URL(page.url()).searchParams.get('open').split(',').includes('dice'));
            await open();
            const row = root.locator('[data-win-pin-target="editor"]');
            await root.locator(':scope > header').hover();
            const rowActions = await root.locator('[data-row-actions]').evaluateAll(buttons => buttons.map(button => {
                const style = getComputedStyle(button), box = button.getBoundingClientRect();
                return { visible: style.visibility === 'visible' && style.display !== 'none' && Number(style.opacity) > 0 && box.width > 0 && box.height > 0, tabIndex: button.tabIndex, name: button.getAttribute('aria-label') };
            }));
            assert.ok(rowActions.length > 0);
            assert.ok(rowActions.every(button => button.visible && button.tabIndex === 0 && /^Actions for .+/.test(button.name)), 'Every launcher row action stays visible, tabbable and named at rest');
            await row.locator('a.start-item').focus();
            await page.keyboard.press('Tab');
            assert.equal(await row.locator('[data-row-actions]').evaluate(button => button === document.activeElement), true);
            await page.keyboard.press('Enter');
            await page.getByRole('menuitem', { name: 'Pin to taskbar', exact: true }).click();
            const pin = page.locator('.win-bar [data-win-pin="editor"]');
            await pin.waitFor();
            assert.equal(await page.locator('.win[data-win="editor"]').count(), 0, 'Pinning must not launch the app');
            await page.evaluate(async ()=>{const condition=async()=>(await pudlHost.config.load('desktop-taskbar', {})).pins?.includes('editor');const limit=Date.now()+20000;while(!(await condition())){if(Date.now()>limit)throw new Error('The condition never held');await new Promise(resolve=>setTimeout(resolve,50));}});
            await root.locator('[data-launcher-close]').click();
            await page.reload(); await pin.waitFor();
            assert.equal(await page.locator('.win[data-win="editor"]').count(), 0);
            await pin.click();
            await page.locator('.win[data-win="editor"] .cm-editor').waitFor({ state: 'attached' });
            await page.waitForFunction(() => document.querySelector('.win-bar [data-win-pin="editor"]').getAttribute('aria-busy') !== 'true');
            await page.locator('.win[data-win="editor"] [data-win-action="close"]').click();
            await page.locator('.win[data-win="editor"]').waitFor({ state: 'detached' });
            await pin.waitFor();
            await pin.click({ button: 'right' });
            await page.getByRole('menuitem', { name: 'Unpin from taskbar', exact: true }).click();
            await pin.waitFor({ state: 'detached' });
            await page.evaluate(async ()=>{const condition=async()=>!(await pudlHost.config.load('desktop-taskbar', {})).pins?.includes('editor');const limit=Date.now()+20000;while(!(await condition())){if(Date.now()>limit)throw new Error('The condition never held');await new Promise(resolve=>setTimeout(resolve,50));}});
            await open(); await root.locator('[data-launcher-pin]').click();
            await page.waitForFunction(() => pudlLauncher.state(document.querySelector('#site-start'))?.presentation === 'pane');
            assert.equal(new URL(page.url()).searchParams.get('start-mode'), 'pane');
            await page.evaluate(async ()=>{const condition=async()=>(await (await fetch('/config/site-launcher')).json()).presentation === 'pane';const limit=Date.now()+20000;while(!(await condition())){if(Date.now()>limit)throw new Error('The condition never held');await new Promise(resolve=>setTimeout(resolve,50));}});
            // A fresh address uses the saved presentation and must canonicalize it for Back.
            await page.goto(`http://localhost:${port}/?open=dice&top=dice`);
            await page.waitForFunction(() => new URL(location.href).searchParams.get('start-mode') === 'pane');
            await root.locator('[data-start-category-key="games"]').click();
            // Back keeps the page here too, for the reason given at About above, and start.js restores the launcher from the address.
            await page.evaluate(() => { window.launcherPageKept = true; });
            await page.goBack({ waitUntil: 'commit' });
            await page.waitForFunction(() => new URL(location.href).searchParams.get('start-category') === null);
            assert.equal(await page.evaluate(() => window.launcherPageKept === true), true, 'Back replaced the page');
            await page.waitForFunction(() => window.pudlLauncher?.state(document.querySelector('#site-start'))?.presentation === 'pane' && window.pudlStart?.state(document.querySelector('#site-start'))?.category === '');
            await page.screenshot({ path: path.join(evidence, engine + '-pane.png') });
            await root.locator('[data-launcher-pin]').click();
            // The click saves the launcher's presentation. The test leaves this page below, and a save still on its way then would be cut off.
            await page.evaluate(async ()=>{const condition=async()=>(await (await fetch('/config/site-launcher')).json()).presentation === pudlLauncher.state(document.querySelector('#site-start')).presentation;const limit=Date.now()+20000;while(!(await condition())){if(Date.now()>limit)throw new Error('The launcher presentation was never saved');await new Promise(resolve=>setTimeout(resolve,50));}});
            if (await root.isHidden()) await open();
            await root.locator('[data-start-query]').focus();
            await page.setViewportSize({ width: 360, height: 850 });
            await page.screenshot({ path: path.join(evidence, engine + '-narrow.png') });
            await page.keyboard.press('Escape');
            await page.waitForFunction(() => document.querySelector('.win-bar .win-bar-launcher') === document.activeElement);
            await page.setViewportSize({ width: 1280, height: 900 });
            /* The file has to exist on this origin. The page leaves a file out of its address when it cannot open it, and that is right, so a
               test that names a file nobody made passes or fails by how quickly the page finds out. */
            /* A second page of the same browser context makes the file, and its errors are read before it is closed. Diagrams is still fetching its D2
               engine when the file has been saved, and a page that is left then has that fetch cancelled, which WebKit reports as a page error. Closing
               the page after its errors are read keeps the check on the errors a page raises while it is in use. */
            const maker = await context.newPage(), makerErrors = []; maker.setDefaultTimeout(15000); maker.on('pageerror', e => makerErrors.push(e.message));
            await maker.goto(`http://diagrams.localhost:${port}/`); await maker.locator('.cm-content').waitFor();
            await maker.evaluate(async ()=>{const condition=async()=>{ try { await pudlActions.run('yavc.diagrams/new@1', { kind: 'canvas', text: '{"nodes":[],"edges":[]}' }, { grant: 'all' }); return true; } catch (error) { return false; } };const limit=Date.now()+20000;while(!(await condition())){if(Date.now()>limit)throw new Error('The condition never held');await new Promise(resolve=>setTimeout(resolve,50));}}); await maker.evaluate(async () => { await pudlActions.run('yavc.diagrams/save@1', { path: '~/Documents/example.canvas' }, { grant: 'all' }); });
            assert.deepEqual(makerErrors, []); await maker.close();
            await page.goto(`http://diagrams.localhost:${port}/?file=~/Documents/example.canvas&start=1`);
            await root.waitFor({ state: 'visible' });
            await root.locator('header').getByRole('link', { name: 'Settings', exact: true }).click();
            await page.locator('.win[data-win="settings"]').waitFor({ state: 'visible' });
            assert.equal(new URL(page.url()).hostname, 'diagrams.localhost');
            assert.equal(new URL(page.url()).searchParams.get('file'), '~/Documents/example.canvas');
            assert.deepEqual(errors, []);
            console.log(engine + ': Launcher header, Settings, About, dormant pins, activation, persistence, unpin, pane and Back passed');
        } catch (error) { await page.screenshot({ path: path.join(evidence, engine + '-failure.png') }); throw error; }
        finally { await browser.close(); }
    }
})().catch(e => { console.error(e); process.exitCode = 1; });

