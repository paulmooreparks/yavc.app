/* Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0 */
/* Words for the content applets (Editor, Docs, Diagrams, Slides).

   Each applet keeps its catalog in a locales folder beside its applet.json:
   flat JSON maps of dotted keys to messages, with en.json holding every key
   in US English. An applet makes its translator once:

     var i18n = yavcI18n.create({ app: 'docs', dir: new URL('locales/', SELF_SRC).href });
     await i18n.ready;                       // the catalog has arrived
     label.textContent = i18n.t('menu.file.save');
     status.textContent = i18n.t('status.pages', { count: 3 });
     i18n.subscribe(function () { rebuildMenusAndToolbars(); });

   Where the host offers pudlHost.locale (Dinah, version 1), the catalog comes
   from it, merged along the window's fallback chain. Where it does not (the
   yavc.app site, an older Dinah), the applet's own en.json is fetched, so
   nothing changes for English. The applet's English file is also kept under
   whatever the host sends, so a key the host's catalog lacks still reads in
   English and t() never returns an empty string.

   A message is text with {name} placeholders. The ICU forms
   {n, plural, one {# page} other {# pages}} and {x, select, a {..} other {..}}
   are understood as well, because translators write them; # stands for the
   number inside a plural. A catalog is data: every value is used as plain
   text, and the caller escapes it where it goes into markup. */
(function (global) {
    'use strict';

    function isMap(value) { return value && typeof value === 'object' && !Array.isArray(value); }

    /* ---- Message formatting ------------------------------------------- */
    function closing(text, open) {
        for (var depth = 0, i = open; i < text.length; i++) {
            if (text[i] === '{') depth++;
            else if (text[i] === '}' && --depth === 0) return i;
        }
        return -1;
    }
    function branches(body) {
        var out = {}, i = 0;
        while (i < body.length) {
            while (i < body.length && /\s/.test(body[i])) i++;
            var start = i;
            while (i < body.length && !/[\s{]/.test(body[i])) i++;
            var name = body.slice(start, i);
            while (i < body.length && /\s/.test(body[i])) i++;
            if (!name || body[i] !== '{') return null;
            var end = closing(body, i);
            if (end < 0) return null;
            out[name] = body.slice(i + 1, end);
            i = end + 1;
        }
        return out;
    }
    function format(message, vars, tag, depth, hash) {
        vars = vars || {};
        if (depth > 8) return message;
        var out = '', i = 0;
        while (i < message.length) {
            var c = message[i];
            if (c === '#' && hash !== undefined) { out += hash; i++; continue; }
            if (c !== '{') { out += c; i++; continue; }
            var end = closing(message, i);
            if (end < 0) { out += message.slice(i); break; }
            var inner = message.slice(i + 1, end), comma = inner.indexOf(','), name = (comma < 0 ? inner : inner.slice(0, comma)).trim();
            var value = Object.prototype.hasOwnProperty.call(vars, name) ? vars[name] : undefined;
            if (comma < 0) {
                out += value === undefined || value === null ? message.slice(i, end + 1) : String(value);
            } else {
                var rest = inner.slice(comma + 1), comma2 = rest.indexOf(','), kind = (comma2 < 0 ? rest : rest.slice(0, comma2)).trim();
                var table = comma2 < 0 ? null : branches(rest.slice(comma2 + 1));
                if (!table || value === undefined || value === null) out += message.slice(i, end + 1);
                else if (kind === 'plural' || kind === 'selectordinal') {
                    var n = Number(value), category = 'other';
                    try { category = new Intl.PluralRules(tag, kind === 'selectordinal' ? { type: 'ordinal' } : undefined).select(n); } catch (e) { /* keep other */ }
                    var chosen = table['=' + n] !== undefined ? table['=' + n] : table[category] !== undefined ? table[category] : table.other;
                    out += chosen === undefined ? '' : format(chosen, vars, tag, depth + 1, String(n));
                } else if (kind === 'select') {
                    var picked = table[String(value)] !== undefined ? table[String(value)] : table.other;
                    out += picked === undefined ? '' : format(picked, vars, tag, depth + 1, hash);
                } else out += message.slice(i, end + 1);
            }
            i = end + 1;
        }
        return out;
    }

    /* ---- Translators -------------------------------------------------- */
    var live = [];
    function create(options) {
        options = options || {};
        var app = String(options.app || ''), dir = options.dir ? String(options.dir).replace(/\/?$/, '/') : '';
        var fetcher = options.fetch || (typeof fetch === 'function' ? fetch.bind(global) : null);
        var host = options.locale !== undefined ? options.locale : (global && global.pudlHost && global.pudlHost.locale) || null;
        if (host && (host.version !== 1 || typeof host.catalog !== 'function' || typeof host.current !== 'function')) host = null;
        var english = {}, overlay = {}, tag = 'en-US', listeners = [], stop = null, generation = 0;

        function readEnglish() {
            if (!dir || !fetcher) return Promise.resolve({});
            return Promise.resolve().then(function () { return fetcher(dir + 'en.json', { credentials: 'same-origin' }); })
                .then(function (r) { return r && r.ok ? r.json() : {}; })
                .then(function (map) { return isMap(map) ? map : {}; }, function () { return {}; });
        }
        function readHost() {
            if (!host) return Promise.resolve({ map: {}, tag: 'en-US' });
            return Promise.resolve().then(function () { return host.catalog(app); }).then(function (map) {
                var now = host.current() || {};
                return { map: isMap(map) ? map : {}, tag: String(now.locale || 'en-US') };
            }, function () { return { map: {}, tag: 'en-US' }; });
        }
        var englishLoad = null;
        function load() {
            var mine = ++generation;
            englishLoad = englishLoad || readEnglish().then(function (map) { english = map; });
            return Promise.all([englishLoad, readHost()]).then(function (parts) {
                if (mine !== generation) return false;
                overlay = parts[1].map; tag = parts[1].tag;
                return true;
            });
        }
        var self = {
            app: app,
            ready: load().then(function () { return self; }),
            /* The message for key with vars filled in. A key in no catalog
               reads as the key, so a gap shows up as a word and not as a hole. */
            t: function (key, vars) {
                var raw = Object.prototype.hasOwnProperty.call(overlay, key) && typeof overlay[key] === 'string' && overlay[key] !== '' ? overlay[key]
                    : Object.prototype.hasOwnProperty.call(english, key) && typeof english[key] === 'string' && english[key] !== '' ? english[key] : String(key);
                return format(raw, vars, tag, 0);
            },
            /* Every message whose key starts with prefix, as a plain map of key to message with its {placeholders} left in,
               for a shared module (the dialogs, the command toolbar) that fills them itself. */
            section: function (prefix) {
                var out = {};
                [english, overlay].forEach(function (map) { Object.keys(map).forEach(function (k) { if (k.indexOf(prefix) === 0 && typeof map[k] === 'string' && map[k] !== '') out[k] = map[k]; }); });
                return out;
            },
            has: function (key) { return Object.prototype.hasOwnProperty.call(overlay, key) || Object.prototype.hasOwnProperty.call(english, key); },
            /* The window's language tag, and the tag dates and numbers use. */
            locale: function () { return tag; },
            format: function () { var now = host ? host.current() : null; return now && now.format || tag; },
            /* fn() runs after the catalog for a new language has arrived; the
               applet rebuilds its menus, toolbars and labels there. Returns the
               function that stops it. */
            subscribe: function (fn) {
                if (typeof fn !== 'function') throw new TypeError('subscribe takes a function');
                listeners.push(fn);
                return function () { var at = listeners.indexOf(fn); if (at >= 0) listeners.splice(at, 1); };
            },
            /* Stops following the host; call it when the applet is destroyed. */
            dispose: function () { if (stop) { stop(); stop = null; } listeners = []; var at = live.indexOf(self); if (at >= 0) live.splice(at, 1); }
        };
        /* A translator follows the host from the start, so its words are right
           whether or not anyone subscribed. */
        if (host && typeof host.subscribe === 'function') stop = host.subscribe(function () {
            load().then(function (current) {
                if (!current) return;
                listeners.slice().forEach(function (f) { try { f(self); } catch (e) { if (global && global.console) global.console.warn('i18n listener: ' + (e && e.message)); } });
            });
        });
        live.push(self);
        return self;
    }

    /* The shared kit (apps/md-editor) is used by Editor, Docs and Slides and
       has no catalog of its own; each of those applets carries the kit's keys
       in its own catalog, and the kit reads them through t(), which asks the
       newest translator still alive. */
    function shared(key, vars) { return live.length ? live[live.length - 1].t(key, vars) : String(key); }
    var api = Object.freeze({ create: create, t: shared, any: function () { return live.length > 0; }, format: function (message, vars, tag) { return format(String(message), vars, tag || 'en-US', 0); } });
    if (typeof module === 'object' && module.exports) module.exports = api;
    else global.yavcI18n = api;
})(typeof window === 'undefined' ? globalThis : window);
