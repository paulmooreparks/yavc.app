// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
// A lost path must never recreate the old file or overwrite the renamed one.
const assert = require('node:assert/strict'), pw = require('playwright');
const port = process.env.YAVC_CHROME_TEST_PORT || '8440';
const action = (p, name, input = {}) => p.evaluate(({name, input}) => pudlActions.run('yavc.docs/' + name + '@1', input, {grant:'all'}), {name, input});
const command = (p, app, id) => p.evaluate(({app, id}) => { window.commandDone = pudlCommands.run(id, null, document.querySelector('.win[data-win="' + app + '"] [data-applet]')); }, {app, id});
const read = (p, resource) => p.evaluate(resource => pcSiteFs.contentResources.read({resource}), resource);
(async () => {
    for (const engine of process.argv.slice(2).length ? process.argv.slice(2) : ['chromium', 'firefox', 'webkit']) {
        const b = await pw[engine].launch({headless:true}), p = await b.newPage({viewport:{width:1500,height:1000}}), errors = [];
        p.setDefaultTimeout(20000);
        p.on('pageerror', e => errors.push(e.message));
        let phase = 'open';
        try {
            const original = '# Review note\n\nOriginal words.\n';
            await p.goto('http://localhost:' + port + '/?open=files');
            const files = p.locator('.win[data-win="files"]'), docs = p.locator('.win[data-win="docs"]');
            await files.locator('table.fm-list').waitFor();
            await p.evaluate(async text => { const F = await yavcUtil.siteFs(); const result = await F.write(F.home(), 'review-note.md', text, false); if (result.error) throw new Error(result.error); }, original);
            await command(p, 'files', 'home');
            await p.evaluate(() => commandDone);
            await p.evaluate(() => pudlHost.fileResolution.open({resource:'~/review-note.md'}));
            await docs.locator('.ProseMirror').waitFor();
            assert.equal((await action(p, 'document')).text, original);
            await docs.locator('.ProseMirror p').last().click();
            await p.keyboard.press('End');
            await p.keyboard.type(' Added draft.');
            const draft = await action(p, 'document');
            assert.equal(draft.modified, true);
            assert.equal(draft.text, '# Review note\n\nOriginal words. Added draft.\n');

            phase = 'rename in Files';
            await p.evaluate(() => pudlWindows.raise('files'));
            await files.locator('tr.fm-row[data-name="review-note.md"]').click();
            await command(p, 'files', 'rename');
            const rename = p.getByRole('dialog', {name:'Rename', exact:true});
            await rename.getByRole('textbox').fill('renamed-note.md');
            await rename.getByRole('button', {name:'Rename', exact:true}).click();
            await p.evaluate(() => commandDone);
            await files.locator('tr.fm-row[data-name="renamed-note.md"]').waitFor();
            assert.equal((await read(p, '~/renamed-note.md')).text, original);

            phase = 'Save after rename';
            await p.evaluate(() => pudlWindows.raise('docs'));
            await command(p, 'docs', 'save');
            await p.evaluate(() => commandDone);
            const warning = docs.locator('.yavc-notice:visible').filter({hasText:/renamed, moved or deleted/});
            await warning.waitFor();
            assert.match(await warning.innerText(), /renamed, moved or deleted.*Nothing was saved.*Your edits are still open.*Save As/s);
            assert.equal((await action(p, 'document')).text, draft.text);
            assert.equal((await action(p, 'document')).modified, true);
            assert.equal(await p.evaluate(() => pcSiteFs.resolve(pcSiteFs.home(), 'review-note.md')), null);
            assert.equal((await read(p, '~/renamed-note.md')).text, original);

            phase = 'recover via Save As';
            await command(p, 'docs', 'save-as');
            const picker = p.locator('.fb-picker[open]');
            await picker.getByLabel('File Name', {exact:true}).fill('recovered-note.md');
            await picker.getByRole('button', {name:'Save', exact:true}).click();
            await p.evaluate(() => commandDone);
            assert.equal((await read(p, '~/recovered-note.md')).text, draft.text);
            assert.equal((await read(p, '~/renamed-note.md')).text, original);
            assert.equal(await p.evaluate(() => pcSiteFs.resolve(pcSiteFs.home(), 'review-note.md')), null);
            assert.equal((await action(p, 'document')).modified, false);
            await warning.waitFor({state:'hidden'});
            assert.deepEqual(errors, []);
            console.log(engine + ': rename in Files leaves a Docs draft recoverable through Save As');
        } catch (error) { throw new Error(engine + ' ' + phase + ': ' + error.message); }
        finally { await b.close(); }
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
