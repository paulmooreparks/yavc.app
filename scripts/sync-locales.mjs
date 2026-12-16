// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
// Editor and Docs share one workspace and one editing kit, so their catalogs
// are built from the shared sources and are identical:
//   apps/text-workspace/locales/en.json   words of the shared workspace
//   apps/md-editor/locales/en.json        words of the editing kit (Slides uses it too)
//   apps/content-kit/locales/en.json      the common.* words of the shared dialogs and toolbar (all four applets)
//   apps/<app>/locales/own.json           optional words of that applet alone
// into apps/editor/locales/en.json and apps/docs/locales/en.json, each with
// a qps-ploc.json pseudo catalog. Run `node scripts/sync-locales.mjs`, or
// with --check to fail when a generated file is out of date (scripts/check.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCES = ['apps/content-kit/locales/en.json', 'apps/text-workspace/locales/en.json', 'apps/md-editor/locales/en.json'];
const TARGETS = { editor: SOURCES, docs: SOURCES };

function read(file) {
  const p = path.join(root, file);
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : {};
}
function merged(app) {
  const out = {};
  for (const file of [...TARGETS[app], `apps/${app}/locales/own.json`]) {
    const map = read(file);
    for (const key of Object.keys(map)) {
      if (key in out && out[key] !== map[key]) throw new Error(`${file}: key ${key} is defined twice with different words`);
      out[key] = map[key];
    }
  }
  const sorted = {};
  for (const key of Object.keys(out).sort()) sorted[key] = out[key];
  return sorted;
}

const check = process.argv.includes('--check');
let stale = 0;
for (const app of Object.keys(TARGETS)) {
  const dir = path.join(root, 'apps', app, 'locales'), file = path.join(dir, 'en.json');
  const text = JSON.stringify(merged(app), null, 2) + '\n';
  const have = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (have === text) continue;
  if (check) { console.error(`${path.relative(root, file)} is out of date; run node scripts/sync-locales.mjs`); stale++; continue; }
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, text);
  execFileSync(process.execPath, [path.join(root, 'scripts/pseudo-locale.mjs'), dir], { stdio: 'inherit', windowsHide: true });
}
process.exit(stale ? 1 : 0);
