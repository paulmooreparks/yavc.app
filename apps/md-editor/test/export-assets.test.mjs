// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const fontkit = require('../vendor/fontkit-1.1.1/fontkit.js');
const font = path => fontkit.create(readFileSync(new URL('../vendor/' + path, import.meta.url)));

// The export checks a character against the regular style of each family only (export.js, drawable), so every style must have the same characters.
test('the export glyph check covers every shipped PDF font variant', () => {
    for (const [family, names] of [['noto-sans-2.015/NotoSans-', ['Regular', 'Bold', 'Italic', 'BoldItalic']], ['pdfmake-0.2.23/Roboto-', ['Regular', 'Medium', 'Italic', 'MediumItalic']]]) {
        const supported = font(family + names[0] + '.ttf').characterSet;
        for (const name of names.slice(1)) assert.deepEqual(font(family + name + '.ttf').characterSet, supported, family + name + ' differs from the validated coverage');
    }
});

// DESIGN.md decision 222: the PDF font draws the letters of a PFO note and the combining marks, and Roboto still has what Noto Sans lacks.
test('Noto Sans has the letters and marks of a PFO note, and Roboto the symbols it falls back to', () => {
    const noto = new Set(font('noto-sans-2.015/NotoSans-Regular.ttf').characterSet), roboto = new Set(font('pdfmake-0.2.23/Roboto-Regular.ttf').characterSet);
    for (const ch of 'āǚṭḻ') assert.ok(noto.has(ch.codePointAt(0)), 'Noto Sans has ' + ch);
    for (let cp = 0x0300; cp <= 0x036F; cp++) assert.ok(noto.has(cp), 'Noto Sans has the combining mark U+' + cp.toString(16));
    for (const range of [[0x0100, 0x024F], [0x1E00, 0x1EFF]]) for (let cp = range[0]; cp <= range[1]; cp++) if (roboto.has(cp)) assert.ok(noto.has(cp), 'Noto Sans keeps U+' + cp.toString(16) + ', which Roboto had');
    for (const ch of '≤≥≠●') assert.ok(!noto.has(ch.codePointAt(0)) && roboto.has(ch.codePointAt(0)), ch + ' is drawn by the Roboto fallback');
});
