/* Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0 */
/* The words the diagram modules show a person. tr(key, vars, english) asks the applet that is running (Diagrams sets
   window.yavcDiagramsT to its catalog lookup) and otherwise gives the English text with its {name} placeholders filled, so
   a module that runs in the Editor, in Docs, on a page or under Node still says what it always said. */
(function (root) {
    'use strict';
    function fill(text, vars) {
        return String(text).replace(/\{(\w+)\}/g, function (all, name) { return vars && Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : all; });
    }
    function tr(key, vars, english) {
        var lookup = root.yavcDiagramsT;
        if (typeof lookup === 'function') {
            var found = lookup(key, vars);
            if (typeof found === 'string' && found) { return found; }
        }
        return fill(english, vars);
    }
    root.yavcDiagramTr = tr;
    if (typeof module === 'object' && module.exports) { module.exports = tr; }
}(typeof window !== 'undefined' ? window : globalThis));
