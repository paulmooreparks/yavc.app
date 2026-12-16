// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
// A stand-in for the shared translator (apps/content-kit/i18n.js) for tests that run content-kit and
// md-editor modules without a browser. It answers in English from english.json, which holds the
// messages those modules raise, and from any applet's locales/en.json that exists, so a test reads
// what a person reads.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
const i18n = createRequire(import.meta.url)('../i18n.js');
const map = JSON.parse(readFileSync(new URL('english.json', import.meta.url), 'utf8'));
for (const app of readdirSync(new URL('../../', import.meta.url))) {
    const file = new URL('../../' + app + '/locales/en.json', import.meta.url);
    if (existsSync(file)) Object.assign(map, JSON.parse(readFileSync(file, 'utf8')));
}
export const translator = { t: (key, vars) => Object.prototype.hasOwnProperty.call(map, key) ? i18n.format(map[key], vars) : key };
export function install(target) { target.yavcI18n = translator; return target; }
