/* Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0 */
/* Shared page setup. Draft dimensions stay in points while display units change. */
(function () {
    'use strict';
    var count = 0, units = { in: 72, mm: 72 / 25.4, cm: 72 / 2.54, pt: 1 };
    function T(key, vars) { return window.yavcI18n.t(key, vars); }
    var GROUPS = { 'Common': 'pageSetup.group.common', 'Architectural': 'pageSetup.group.architectural', 'Chinese and Taiwanese': 'pageSetup.group.chinese', 'ISO A': 'pageSetup.group.isoA', 'ISO B': 'pageSetup.group.isoB', 'ISO Envelopes': 'pageSetup.group.isoEnvelopes', 'ISO Untrimmed and Cards': 'pageSetup.group.isoCards', 'Japanese': 'pageSetup.group.japanese', 'North American': 'pageSetup.group.northAmerican', 'Other Inch Sizes': 'pageSetup.group.otherInch', 'Other Metric': 'pageSetup.group.otherMetric', 'Photo': 'pageSetup.group.photo' };
    var presets = [
        { id: 'normal', key: 'pageSetup.preset.normal', values: [72, 72, 72, 72] },
        { id: 'narrow', key: 'pageSetup.preset.narrow', values: [36, 36, 36, 36] },
        { id: 'moderate', key: 'pageSetup.preset.moderate', values: [72, 54, 72, 54] },
        { id: 'wide', key: 'pageSetup.preset.wide', values: [72, 144, 72, 144] },
        { id: 'none', key: 'pageSetup.preset.none', values: [0, 0, 0, 0] }
    ];
    function same(values) { return values.every(function (n) { return Math.abs(n - values[0]) < 1e-7; }); }
    function fmt(value) { return String(+value.toFixed(9)); }
    async function open(opts) {
        if (!opts.current() || opts.signal.aborted) { return; }
        var P = window.yavcDocumentPages, esc = window.yavcUtil.esc, id = 'page-setup-' + (++count), api = null;
        var source = opts.properties, stock = P.lookup(source.page), initialProblem = '', initial;
        try { initial = P.settings(source); }
        catch (err) { initialProblem = err.message; try { initial = P.settings({ page: source.page, orientation: source.orientation, margins: '0' }); } catch (_) { initial = P.settings({}); } }
        var draft = { width: initial.width, height: initial.height, margins: [initial.margins[1], initial.margins[2], initial.margins[3], initial.margins[0]] };
        var authoredUnit = /(in|mm|cm|pt)\b/.exec(source.page || source.margins || '');
        var unit = stock ? stock.unit : authoredUnit ? authoredUnit[1] : 'mm', linked = same(draft.margins), paperId = stock ? stock.id : 'custom', rendered = {};
        function field(key, label) { return '<div class="form-group"><label class="form-label" for="' + id + '-' + key + '">' + esc(label) + '</label><div class="md-page-measure"><span class="number-field"><input class="form-input" type="number" step="any" min="0" id="' + id + '-' + key + '" data-measure="' + key + '"></span><span data-unit-label aria-hidden="true"></span></div></div>'; }
        function choice(key, label, options) { return '<div class="form-group"><label class="form-label" for="' + id + '-' + key + '">' + esc(label) + '</label><span class="form-select-wrap"><select class="form-select" id="' + id + '-' + key + '" data-choice="' + key + '">' + options + '</select></span></div>'; }
        function option(value, label) { return '<option value="' + esc(value) + '">' + esc(label) + '</option>'; }
        function control(key) { return api.body.querySelector('[data-measure="' + key + '"]'); }
        function visible(node) { return node.closest('.form-group').querySelector('label').control || node; }
        function select(key) { return api.body.querySelector('[data-choice="' + key + '"]'); }
        function commitActive() { var node = document.activeElement; if (node && api.body.contains(node) && node.closest('.number-field')) { node.blur(); } }
        function number(key) {
            var node = control(key), n = node.value.trim() === '' ? NaN : Number(node.value);
            if ((visible(node).getAttribute('aria-invalid') === 'true' && node.dataset.pageError !== 'layout') || !Number.isFinite(n) || n < 0 || ((key === 'width' || key === 'height') && n === 0)) { throw Object.assign(new Error(T('pageSetup.error.measure', { field: key, unit: unit })), { field: key, numeric: true }); }
            if (rendered[key] && node.value === rendered[key].text) { return rendered[key].points; }
            return n * units[unit];
        }
        function margins() { return linked ? Array(4).fill(number('all')) : ['top','right','bottom','left'].map(number); }
        function capture() {
            draft.width = number('width'); draft.height = number('height');
            draft.margins = margins();
        }
        function error(err) {
            var notice = window.yavcUtil.notice(api.body, err.message, true), key = err.field || 'width';
            if (key === 'margins') { key = linked ? 'all' : 'top'; }
            var node = control(key) || select(key) || select('paper');
            var target = node.matches('[data-measure]') ? visible(node) : node;
            if (notice) { notice.id = id + '-error'; node.setAttribute('aria-describedby', notice.id); target.setAttribute('aria-describedby', notice.id); }
            node.dataset.pageError = err.numeric ? 'number' : 'layout'; node.setAttribute('aria-invalid', 'true'); target.setAttribute('aria-invalid', 'true'); target.focus();
        }
        function presetId() { var match = presets.find(function (p) { return p.values.every(function (n, i) { return Math.abs(n - draft.margins[i]) < 1e-7; }); }); return match ? match.id : 'custom'; }
        function render() {
            ['width','height'].forEach(function (key) { control(key).value = fmt(draft[key] / units[unit]); });
            ['top','right','bottom','left'].forEach(function (key, i) { control(key).value = fmt(draft.margins[i] / units[unit]); control(key).disabled = linked; });
            control('all').value = fmt(draft.margins[0] / units[unit]);
            control('all').closest('.form-group').hidden = !linked;
            api.body.querySelector('[data-link-margins]').checked = linked;
            select('paper').value = paperId; select('units').value = unit; select('preset').value = presetId();
            select('orientation').value = draft.width > draft.height ? 'landscape' : 'portrait';
            api.body.querySelectorAll('[data-unit-label]').forEach(function (node) { node.textContent = unit; });
            api.body.querySelectorAll('[data-measure]').forEach(function (node) {
                var key = node.dataset.measure;
                rendered[key] = { text: node.value, points: key === 'width' || key === 'height' ? draft[key] : draft.margins[key === 'all' ? 0 : ['top','right','bottom','left'].indexOf(key)] };
                node.removeAttribute('aria-invalid'); node.removeAttribute('aria-describedby'); delete node.dataset.pageError;
                node.setAttribute('aria-label', T('pageSetup.measureLabel', { label: node.closest('.form-group').querySelector('label').textContent, unit: unit }));
                if (window.pudlFields) { window.pudlFields.refresh(node); }
            });
        }
        function papers(filter) {
            var groups = new Map(), favorites = ['letter','a4','legal','tabloid','a3','a5'];
            window.yavcPaperSizes.filter(function (item) { return !item.variant && (!filter || (item.label + ' ' + item.group + ' ' + item.pwg).toLowerCase().includes(filter.toLowerCase())); }).forEach(function (item) {
                var group = favorites.indexOf(item.id) >= 0 ? 'Common' : item.group;
                if (!groups.has(group)) { groups.set(group, []); } groups.get(group).push(item);
            });
            var html = option('custom', T('pageSetup.paper.custom'));
            Array.from(groups.keys()).sort(function (a, b) { return a === 'Common' ? -1 : b === 'Common' ? 1 : a.localeCompare(b); }).forEach(function (group) {
                html += '<optgroup label="' + esc(GROUPS[group] ? T(GROUPS[group]) : group) + '">' + groups.get(group).map(function (item) { return option(item.id, T('pageSetup.paper.option', { label: item.label, width: item.width, height: item.height, unit: item.unit })); }).join('') + '</optgroup>';
            });
            if (paperId !== 'custom' && !Array.from(groups.values()).some(function (items) { return items.some(function (item) { return item.id === paperId; }); })) {
                var current = P.lookup(paperId); if (current) { html += option(current.id, T('pageSetup.paper.current', { label: current.label })); }
            }
            select('paper').innerHTML = html; select('paper').value = paperId;
        }
        function abort() { if (api) { api.close('cancel'); } }
        try {
            return await window.yavcDialog.open({ title: T('pageSetup.dialog.title'), className: 'md-page-setup', body:
                '<div class="md-page-setup-units">' + choice('units',T('pageSetup.field.units'),option('in',T('pageSetup.unit.in')) + option('mm',T('pageSetup.unit.mm')) + option('cm',T('pageSetup.unit.cm')) + option('pt',T('pageSetup.unit.pt'))) + '</div>' +
                '<div class="md-page-setup-grid"><fieldset class="form-fieldset md-page-settings"><legend>' + esc(T('pageSetup.legend.paper')) + '</legend>' +
                '<div class="form-group"><label class="form-label" for="' + id + '-filter">' + esc(T('pageSetup.field.filter')) + '</label><input class="form-input" type="search" id="' + id + '-filter" data-paper-filter placeholder="' + esc(T('pageSetup.filter.placeholder')) + '"></div>' +
                choice('paper',T('pageSetup.field.paper'),'') + '<div class="md-page-pair">' + field('width',T('pageSetup.field.width')) + field('height',T('pageSetup.field.height')) + '</div>' +
                choice('orientation',T('pageSetup.field.orientation'),option('portrait',T('pageSetup.orientation.portrait')) + option('landscape',T('pageSetup.orientation.landscape'))) +
                '<p class="form-help">' + esc(T('pageSetup.help.paper')) + '</p></fieldset>' +
                '<fieldset class="form-fieldset md-page-settings"><legend>' + esc(T('pageSetup.legend.margins')) + '</legend>' + choice('preset',T('pageSetup.field.preset'),presets.map(function (p) { return option(p.id,T(p.key)); }).join('') + option('custom',T('pageSetup.preset.custom'))) +
                '<label class="check"><input type="checkbox" data-link-margins>' + esc(T('pageSetup.field.linkMargins')) + '</label>' + field('all',T('pageSetup.field.all')) +
                '<div class="md-page-pair">' + field('top',T('pageSetup.field.top')) + field('bottom',T('pageSetup.field.bottom')) + field('left',T('pageSetup.field.left')) + field('right',T('pageSetup.field.right')) + '</div></fieldset></div>',
                buttons: [{ id: 'cancel', label: T('pageSetup.cancel') }, { id: 'apply', label: T('pageSetup.apply'), primary: true }],
                onOpen: function (opened) {
                    api = opened; api.dialog.querySelector('form').noValidate = true;
                    opts.signal.addEventListener('abort', abort, { once: true }); papers(''); render();
                    api.body.querySelector('[data-paper-filter]').addEventListener('input', function (event) { papers(event.target.value); });
                    select('paper').addEventListener('change', function () {
                        commitActive();
                        var next = select('paper').value;
                        try { draft.margins = margins(); } catch (err) { select('paper').value = paperId; error(err); return; }
                        paperId = next;
                        if (paperId === 'custom') { visible(control('width')).focus(); return; }
                        var item = P.lookup(paperId), dims = [P.length(item.width + item.unit), P.length(item.height + item.unit)].sort(function (a,b) { return a-b; });
                        if (select('orientation').value === 'landscape') { dims.reverse(); } draft.width = dims[0]; draft.height = dims[1]; render();
                    });
                    select('orientation').addEventListener('change', function () {
                        commitActive();
                        try { capture(); var w = draft.width, h = draft.height, landscape = select('orientation').value === 'landscape'; draft.width = landscape ? Math.max(w,h) : Math.min(w,h); draft.height = landscape ? Math.min(w,h) : Math.max(w,h); render(); } catch (err) { error(err); }
                    });
                    select('units').addEventListener('change', function () { commitActive(); var next = select('units').value; try { capture(); unit = next; render(); } catch (err) { select('units').value = unit; error(err); } });
                    select('preset').addEventListener('change', function () {
                        commitActive();
                        try { draft.width = number('width'); draft.height = number('height'); } catch (err) { select('preset').value = presetId(); error(err); return; }
                        var preset = presets.find(function (p) { return p.id === select('preset').value; });
                        if (preset) { draft.margins = preset.values.slice(); linked = same(draft.margins); render(); }
                    });
                    api.body.querySelector('[data-link-margins]').addEventListener('change', function (event) { try { capture(); linked = event.target.checked; if (linked) { draft.margins.fill(draft.margins[0]); } render(); } catch (err) { event.target.checked = linked; error(err); } });
                    api.body.querySelectorAll('[data-measure]').forEach(function (node) { node.addEventListener('input', function () {
                        var key = node.dataset.measure;
                        if (key === 'width' || key === 'height') {
                            paperId = 'custom'; select('paper').value = paperId;
                            try { draft[key] = number(key); select('orientation').value = number('width') > number('height') ? 'landscape' : 'portrait'; } catch (_) { }
                        } else {
                            select('preset').value = 'custom';
                            if (key === 'all') { ['top','right','bottom','left'].forEach(function (side) { control(side).value = node.value; }); }
                            try { if (key === 'all') { draft.margins.fill(number(key)); } else { draft.margins[['top','right','bottom','left'].indexOf(key)] = number(key); } } catch (_) { }
                        }
                    }); });
                    api.body.addEventListener('input', function (event) {
                        var group = event.target.closest('.form-group'), node = group && group.querySelector('[data-measure]');
                        if (node && node.dataset.pageError) { node.removeAttribute('aria-invalid'); node.removeAttribute('aria-describedby'); visible(node).removeAttribute('aria-invalid'); visible(node).removeAttribute('aria-describedby'); delete node.dataset.pageError; }
                    }, true);
                    if (initialProblem) { window.yavcUtil.notice(api.body, T('pageSetup.problem', { problem: initialProblem }), true); }
                },
                check: function () {
                    commitActive();
                    try {
                        if (!opts.current() || opts.signal.aborted) { throw new Error(T('pageSetup.error.changed')); }
                        capture();
                        var orientation = select('orientation').value, dims = [draft.width,draft.height].sort(function (a,b) { return a-b; });
                        // Dimensions are physical; orientation follows their order after a manual edit.
                        if (paperId === 'custom') { orientation = draft.width > draft.height ? 'landscape' : 'portrait'; }
                        var values = { page: paperId === 'custom' ? fmt(dims[0] / units[unit]) + unit + ' x ' + fmt(dims[1] / units[unit]) + unit : paperId,
                            orientation: orientation, margins: (same(draft.margins) ? [draft.margins[0]] : draft.margins).map(function (n) { return fmt(n / units[unit]) + unit; }).join(' ') };
                        P.settings(values); opts.save(values); return false;
                    } catch (err) { error(err); return true; }
                }
            });
        } finally { opts.signal.removeEventListener('abort', abort); }
    }
    window.yavcPageSetup = Object.freeze({ open: open });
})();
