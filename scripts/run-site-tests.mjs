// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
// Runs the site tests, each against a fresh server with its own empty data folder, and fails if any of them does.
//
//   node scripts/run-site-tests.mjs                 the tests in scripts/site-tests.txt
//   node scripts/run-site-tests.mjs --all           every test that talks to a server, to find which pass (nothing is promised)
//   node scripts/run-site-tests.mjs a.cjs b.cjs     only those tests
//
// The list file has one test per line. A line may end with " | " and the server flags that test needs, such as
// "test-x.cjs | -document-grouping tabbed". Blank lines and lines that begin with # are ignored. A test joins the list when
// it passes, and it is taken off only by deciding that it is wrong.
//
// A test that fails in one browser for a reason somebody has written down can be set aside in scripts/site-tests-set-aside.txt, with
// the browser, the date, an owner and the reason. A run of the list skips it in that browser and says so. A test given by name is
// always run, so a set-aside test can still be run to work on it. The server flags of a listed test apply when it is given by name.
//
// Environment: SITE_SERVER is a server already built (CI builds one); without it the runner builds ./cmd/yavc into its own run
// folder. SITE_ENGINE is the browser (default chromium), SITE_JOBS how many tests run at once (default 2), SITE_TIMEOUT the seconds
// one test may take (default 600), SITE_LOGS where each test's full output is kept. Without SITE_LOGS every run writes to a new
// folder under the temporary folder's yavc-site-test-logs, which is deleted when every test passed and kept when one failed, so the
// first log of a failure is never lost. Only the newest ten failed runs are kept there. Playwright must be resolvable, by NODE_PATH or by an install beside the repository.
//
// Nothing the runner starts may outlive it (Paul's rule of 16 December 2026, after left-over test servers made his PC unusable).
// Every server and test process is recorded by PID when it starts, and its whole process tree is killed when it is done, on a
// timeout, on an exception and on SIGINT, SIGTERM or SIGHUP: by taskkill /T /F on Windows, and on other systems by killing the
// process group each child is started in. The run folder (the built server, every data folder and the tests' temporary files,
// since TEMP, TMP and TMPDIR point into it) is deleted at the end. The runner and everything it starts run at below-normal
// priority, so a run cannot starve the desktop it runs on.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir, setPriority, constants } from 'node:os';
import { join, resolve } from 'node:path';
import http from 'node:http';
import net from 'node:net';

/* Windows gives a child the creating process's priority class when that class is below normal (CreateProcess, "Remarks"), and
   POSIX children inherit the nice value, so lowering the runner lowers the servers, the tests and their browsers. */
try { setPriority(constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* Not permitted here; the run goes on at the usual priority. */ }

const root = resolve(import.meta.dirname, '..');
const engine = process.env.SITE_ENGINE || 'chromium';
if (!['chromium', 'firefox', 'webkit'].includes(engine)) { console.error('SITE_ENGINE must be chromium, firefox or webkit.'); process.exit(2); }
const jobs = Math.max(1, Number(process.env.SITE_JOBS || 2));
const limit = Number(process.env.SITE_TIMEOUT || 600) * 1000;
const ownLogs = !process.env.SITE_LOGS;
const logHome = join(tmpdir(), 'yavc-site-test-logs');
const logs = process.env.SITE_LOGS || join(logHome, new Date().toISOString().replace(/[:.]/g, '-') + '-' + engine + '-' + process.pid);
/* The runner's own log folder keeps the logs of the newest ten failed runs and no more (the Software Director's bound, 16 December
   2026). A passing run deletes its own folder, so every folder left is a failure, and the names begin with the time the run started. */
const keptFailures = 10;
function pruneLogs() {
    let runs = [];
    try { runs = readdirSync(logHome, { withFileTypes: true }).filter(e => e.isDirectory() && /^\d{4}-\d{2}-\d{2}T/.test(e.name)).map(e => e.name).sort(); } catch { return; }
    for (const name of runs.slice(0, Math.max(0, runs.length - keptFailures))) { rmSync(join(logHome, name), { recursive: true, force: true }); }
}

/* Every child the runner has started and not yet seen killed, by PID. */
const live = new Set();
function killTree(pid) {
    if (process.platform === 'win32') { spawnSync('taskkill', ['/T', '/F', '/PID', String(pid)], { windowsHide: true, stdio: 'ignore' }); }
    else { try { process.kill(-pid, 'SIGKILL'); } catch { /* The group has already gone. */ } }
}
/* On Windows a PID is killed only while the process that had it is alive, because once it has exited the number can be given to
   somebody else's process. On other systems the group is killed even after its leader has exited, which reaches the leader's
   orphans; a group's ID is not reused while any process is still in the group. */
function start(command, argv, options) {
    const child = spawn(command, argv, { ...options, windowsHide: true, detached: process.platform !== 'win32' });
    if (child.pid) {
        live.add(child.pid);
        if (process.platform === 'win32') { child.once('exit', () => live.delete(child.pid)); }
    }
    return child;
}
function stop(child) {
    if (!child.pid) { return Promise.resolve(); }
    const ended = child.exitCode !== null || child.signalCode !== null;
    if (live.has(child.pid)) { killTree(child.pid); live.delete(child.pid); }
    return ended ? Promise.resolve() : new Promise(done => { child.once('exit', done); setTimeout(done, 3000); });
}
const run = mkdtempSync(join(tmpdir(), 'yavc-site-run-'));
let cleaned = false;
function cleanUp() {
    if (cleaned) { return; }
    cleaned = true;
    for (const pid of live) { killTree(pid); }
    live.clear();
    try { rmSync(run, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch (e) { console.error('Could not delete the run folder ' + run + ': ' + e.message); }
}
process.on('exit', cleanUp);
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) { process.on(signal, () => { console.error('\nStopped by ' + signal + '.'); process.exit(130); }); }
process.on('uncaughtException', e => { console.error(e); process.exit(1); });
process.on('unhandledRejection', e => { console.error(e); process.exit(1); });

const scratch = join(run, 'tmp');
mkdirSync(scratch);
let server = process.env.SITE_SERVER ? resolve(process.env.SITE_SERVER) : '';
if (!server) {
    server = join(run, process.platform === 'win32' ? 'yavc.exe' : 'yavc');
    console.log('Building the server into ' + run);
    const built = spawnSync('go', ['build', '-trimpath', '-o', server, './cmd/yavc'], { cwd: root, windowsHide: true, stdio: 'inherit' });
    if (built.status !== 0) { console.error('The server did not build.'); process.exit(2); }
}
mkdirSync(logs, { recursive: true });

function parseList(text) {
    return text.split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith('#')).map(line => {
        const [name, flags] = line.split('|').map(part => part.trim());
        return { name, flags: flags ? flags.split(/\s+/) : [] };
    });
}
/* A set-aside line is "test | browser | date | owner | reason". Every part is required, because a test set aside with no date and no
   owner is a test nobody will bring back. */
function parseSetAside(text) {
    return text.split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith('#')).map(line => {
        const [name, browser, date, owner, ...reason] = line.split('|').map(part => part.trim());
        const entry = { name, browser, date, owner, reason: reason.join(' | ') };
        if (!/^test-[\w.-]+\.cjs$/.test(name || '') || !['chromium', 'firefox', 'webkit'].includes(browser) || !/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !owner || !entry.reason) {
            console.error('A set-aside line needs a test, a browser, a date, an owner and a reason: ' + line); process.exit(2);
        }
        return entry;
    });
}
const args = process.argv.slice(2);
const listed = parseList(readFileSync(join(root, 'scripts', 'site-tests.txt'), 'utf8'));
const setAside = parseSetAside(readFileSync(join(root, 'scripts', 'site-tests-set-aside.txt'), 'utf8'));
for (const entry of setAside) { if (!listed.some(test => test.name === entry.name)) { console.error('A set-aside test is not in scripts/site-tests.txt: ' + entry.name); process.exit(2); } }
let tests, skipped = [];
if (args.includes('--all')) {
    tests = readdirSync(join(root, 'scripts')).filter(f => /^test-.*\.cjs$/.test(f) && readFileSync(join(root, 'scripts', f), 'utf8').includes('YAVC_CHROME_TEST_PORT')).sort().map(name => ({ name, flags: [] }));
} else if (args.length) {
    tests = args.map(name => ({ name, flags: listed.find(test => test.name === name)?.flags || [] }));
} else {
    skipped = setAside.filter(entry => entry.browser === engine);
    tests = listed.filter(test => !skipped.some(entry => entry.name === test.name));
}
for (const test of tests) { if (!/^test-[\w.-]+\.cjs$/.test(test.name)) { console.error('Not a site test file name: ' + test.name); process.exit(2); } }
console.log('Logs: ' + logs);
for (const entry of skipped) { console.log('SET ASIDE ' + entry.name + ' in ' + engine + ' since ' + entry.date + ', owner ' + entry.owner + ': ' + entry.reason); }

/* The operating system chooses a port that is free now. Another process could take it before the server does, so a test whose server
   did not start is tried again on a new port. */
function freePort() {
    return new Promise((done, fail) => { const probe = net.createServer(); probe.on('error', fail); probe.listen(0, '127.0.0.1', () => { const { port } = probe.address(); probe.close(() => done(port)); }); });
}
function up(port) {
    return new Promise(done => { const request = http.get({ host: '127.0.0.1', port, path: '/', timeout: 1000 }, response => { response.resume(); done(true); }); request.on('error', () => done(false)); request.on('timeout', () => { request.destroy(); done(false); }); });
}
async function waitFor(port, process_) {
    for (let i = 0; i < 100; i++) { if (process_.exitCode !== null) { return false; } if (await up(port)) { return true; } await new Promise(r => setTimeout(r, 200)); }
    return false;
}
async function runOne(test, port) {
    /* One try on one port. */
    const started = Date.now(), data = mkdtempSync(join(run, 'data-')), log = join(logs, test.name + '.log');
    let output = '', status = 'fail', child = null;
    const host = start(server, ['-addr', '127.0.0.1:' + port, '-data', data, ...test.flags], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
    let hostOutput = ''; host.stdout.on('data', d => { hostOutput += d; }); host.stderr.on('data', d => { hostOutput += d; });
    try {
        if (!await waitFor(port, host)) { output = 'The server did not start.\n' + hostOutput; }
        else {
            const env = { ...process.env, TEMP: scratch, TMP: scratch, TMPDIR: scratch, YAVC_CHROME_TEST_PORT: String(port), CANVAS_TEST_URL: 'http://127.0.0.1:' + port + '/' };
            child = start(process.execPath, [join('scripts', test.name), engine], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
            child.stdout.on('data', d => { output += d; }); child.stderr.on('data', d => { output += d; });
            const timer = setTimeout(() => { output += '\nTimed out after ' + limit / 1000 + ' seconds.\n'; stop(child); }, limit);
            const code = await new Promise(done => { child.on('exit', done); child.on('error', () => done(1)); });
            clearTimeout(timer);
            status = code === 0 ? 'pass' : 'fail';
        }
    } finally {
        if (child) { await stop(child); }
        await stop(host);
        try { rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* The run folder's removal at the end tries again. */ }
    }
    writeFileSync(log, output + '\n--- server ---\n' + hostOutput);
    return { name: test.name, status, seconds: Math.round((Date.now() - started) / 1000), output };
}

const results = [], queue = tests.slice();
async function worker() {
    while (queue.length) {
        const test = queue.shift();
        let result = await runOne(test, await freePort());
        for (let again = 0; again < 2 && result.status !== 'pass' && result.output.startsWith('The server did not start.'); again++) { result = await runOne(test, await freePort()); }
        results.push(result);
        console.log((result.status === 'pass' ? 'PASS ' : 'FAIL ') + result.name + ' (' + result.seconds + ' s)');
        if (result.status !== 'pass') { console.log(result.output.split(/\r?\n/).filter(l => l.trim() && !/^\s+at .*node:/.test(l)).slice(-14).map(l => '    ' + l.slice(0, 300)).join('\n')); }
    }
}
await Promise.all(Array.from({ length: Math.min(jobs, tests.length) }, worker));
const failed = results.filter(r => r.status !== 'pass');
console.log('\n' + (results.length - failed.length) + ' of ' + results.length + ' site tests passed in ' + engine + '.' + (skipped.length ? ' ' + skipped.length + ' set aside.' : ''));
if (args.includes('--all')) { console.log('PASSING:\n' + results.filter(r => r.status === 'pass').map(r => r.name).sort().join('\n')); }
if (failed.length) {
    console.log('FAILED: ' + failed.map(r => r.name).join(', ') + '\nLogs kept: ' + logs);
    if (ownLogs) { pruneLogs(); }
    process.exit(1);
}
if (ownLogs) { rmSync(logs, { recursive: true, force: true }); }
