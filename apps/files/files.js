/* Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0 */
/* Files: a graphical view of the same sandbox the terminal sees
   (Architecture/files-editor-design.md). The browsing itself, the folder
   tree, the path bar and the list, is js/filebrowser.js, which the Editor
   shares; Files adds the toolbar, the Actions menu, the detail line, its
   dialogs and uploads, and decides what opening an entry means. The
   reader's own home directory, ~, and on the edit origin /wwwroot, can be
   changed here the way the terminal changes them. Everything goes through
   js/sitefs.js. */
(function () {
    'use strict';

    var SELF_SRC = document.currentScript && document.currentScript.src;
    function beside(file) { return SELF_SRC ? SELF_SRC.replace(/files\.js/, file) : '/applets/files/' + file; }
    /* The site's shared scripts load through static/yavc-util.js, each once. */
    var loadScript = window.yavcUtil.loadScript;
    function loadSiteFs() { return window.yavcUtil.loadGlobal(window.pcSiteFsSrc, 'pcSiteFs'); }
    /* Files' one setting, whether names starting with a dot show, lives in
       ~/.config/files.json (js/config.js) and is toggled from its menu. */
    function loadConfig() { return window.yavcUtil.loadGlobal(window.pcConfigSrc, 'pcConfig'); }

    function loadBrowser() { return window.yavcUtil.loadGlobal(window.pcFileBrowserSrc, 'pcFileBrowser'); }

    var esc = window.yavcUtil.esc;

    function init(root, opts) {
        opts = opts || {};
        root.classList.add('pc-files');
        if (opts.fit === 'fill') { root.classList.add('pc-files-fill'); }
        /* The toolbar's place first: PUDL draws the toolbar from the command
           table as the applet starts (PUDL 0.68.0), before the files have
           loaded and the rest is built. */
        root.innerHTML = '<div class="fm-toolbar-slot" data-toolbar-slot></div><div class="fm-shell" data-role="shell"><p class="fm-loading">Loading…</p></div>';
        var shell = root.querySelector('[data-role="shell"]');
        function commandsChanged() { if (opts.commandsChanged) { opts.commandsChanged(); } if (window.pudlMenubar) { window.pudlMenubar.refresh(); } }

        var F = null, FB = null, b = null, el = null, destroyed = false,lifetime=new AbortController();
        /* A folder handed over or in the address comes first; then, after
           a reload, the folder the snapshot was taken in (js/snapshot.js),
           since a window's address doesn't keep it. */
        var snap = window.pcSnapshot ? window.pcSnapshot.join(root, function () { return b ? b.snapshot() : null; }) : null;
        var startPath = pathFrom(opts.state) || (opts.ownsUrl ? pathFrom(location.search) : null) ||
            (snap && snap.kept && typeof snap.kept.cwd === 'string' ? snap.kept.cwd : null) || '/site';

        function pathFrom(s) {
            if (!s) { return null; }
            var v = new URLSearchParams(String(s).replace(/^\?/, '')).get('path');
            return v && (v[0] === '/' || v[0] === '~') ? v : null;
        }

        function build() {
            shell.innerHTML =
                '<div class="fm-pathrow">' + FB.markup.pathBar() + '</div>' +
                FB.markup.body({ drop: true, hint: 'Drop files here to upload them' }) +
                '<div class="fm-detail" data-role="detail" aria-live="polite"></div>' +
                '<p class="fm-status" data-role="status" role="status" aria-live="polite"></p>' +
                '<input type="file" multiple hidden data-role="file-input" />';
            var q = function (sel) { return root.querySelector(sel); };
            el = {
                detail: q('[data-role="detail"]'), status: q('[data-role="status"]'), list: q('.fm-pathrow').nextElementSibling,
                fileInput: q('[data-role="file-input"]'), main: q('[data-fb="main"]')
            };
        }

        /* === State ====================================================== */

        function cwd() { return b.cwd(); }
        function stateString() { return 'path=' + encodeURIComponent(F.pathOf(cwd())).replace(/%2F/g, '/'); }
        function announce() {
            if (opts.ownsUrl) {
                var qs = new URLSearchParams(location.search);
                qs.set('path', F.pathOf(cwd()));
                history.replaceState(history.state, '', location.pathname + '?' + qs.toString().replace(/%2F/g, '/') + location.hash);
            }
            if (opts.changed) { opts.changed(stateString()); }
        }

        /* Passing messages use the status line. A failed operation is a lasting PUDL notice at the top of Files' area, above the list, since a
           command or a drop has no control of its own to sit beside; it stays until it is dismissed or the next failure replaces it (PUDL: an error
           the reader must act on is a notice, never a toast; DESIGN.md decision 224). The status line keeps whatever did succeed. */
        function say(msg, isError) {
            if (!el) { return; }
            if (isError && msg) { window.yavcUtil.notice(el.list, msg, 'danger'); return; }
            /* An empty message is the browser going to another folder (filebrowser.js, go), where an error about the last one no longer applies. A
               refresh keeps the status and says nothing, so it leaves the notice. */
            if (!msg) { window.yavcUtil.notice(el.list, ''); }
            el.status.textContent = msg || '';
        }

        function inHome(node) { var r = F.realOf(node); return !!r.home; }
        function linkFor(node) { return (opts.pageUrl || '/page/files') + '?path=' + encodeURIComponent(F.pathOf(node)).replace(/%2F/g, '/'); }

        /* The address an entry has of its own, which its row's link names:
           a page or an applet on its page, a link where it points. A file
           has none, so its row opens through the browser's onOpen. */
        function addressOf(c) {
            var r = F.realOf(c), kind = F.kindOf(c);
            if (kind === 'page' || kind === 'app') { return F.mounted ? F.publicUrl(r) : '/page/' + encodeURIComponent(r.name); }
            if (kind === 'link') { return r.url; }
            return null;
        }

        /* === Around the browser ========================================= */

        /* The browser's first drawing comes before create() returns; the
           call after it covers that one. */
        function afterRender() {
            if (!b) { return; }
            el.main.classList.toggle('fm-can-drop', inHome(cwd()));
            renderDetail();
            commandsChanged();
        }

        async function renderDetail() {
            var c = b.selected(), dir = cwd();
            if (!c) {
                var count = (dir.children || []).length;
                el.detail.innerHTML = '<span class="fm-d-title">' + esc(F.displayPath(dir)) + '</span><span class="fm-d-meta">' + count + (count === 1 ? ' item' : ' items') +
                    (inHome(dir) ? (F.realOf(dir).server ? ' · on the server' : ' · your own files, kept in this browser') : ' · read-only') + '</span>';
                return;
            }
            var r = F.realOf(c), kind = F.kindOf(c), bits = [];
            var date = r.home ? r.mtime : r.date;
            if (date) { bits.push(FB.fmtDate(date)); }
            if (F.size(c) != null) { bits.push(FB.fmtSize(F.size(c))); }
            if (kind === 'dir') { bits.push((r.children || []).length + ' items'); }
            var desc = kind === 'script' ? F.scriptSummary(c.name, await F.scriptSource(c).catch(function(){return '';})) : r.description;
            if(b.selected()!==c||!root.isConnected)return;
            if (kind === 'link') { desc = (desc ? desc + ' · ' : '') + r.url; }
            el.detail.innerHTML =
                '<span class="fm-d-title">' + FB.glyph(kind) + esc(r.title && !r.home ? r.title : c.name) + '</span>' +
                '<span class="fm-d-meta">' + esc(FB.kindName(kind)) + (bits.length ? ' · ' + esc(bits.join(' · ')) : '') + ' · <code>' + esc(F.displayPath(c)) + '</code></span>' +
                (desc ? '<span class="fm-d-desc">' + esc(desc) + '</span>' : '') +
                (r.tags && r.tags.length ? '<span class="fm-d-tags">' + r.tags.map(function (t) { return '<span class="chip">' + esc(t) + '</span>'; }).join(' ') + '</span>' : '');
        }

        /* === The command table and the toolbar (PUDL 0.68.0) ===============
           Every command the toolbar, the menus and an agent reach, once. A
           command offers itself only where it applies, as the Actions menu
           did: changing ~ is not on offer outside it, and what acts on the
           selection waits for one. Delete and F2 stay with the list's own
           keys (onKey), so a key typed in a dialog never deletes a file. */
        function sel() {
            var c = b && F ? b.selected() : null, kind = c ? F.kindOf(c) : null, r = c ? F.realOf(c) : null;
            /* A picture or another file of bytes is not the Editor's to open. */
            return { c: c, kind: kind, r: r, editable: !!c && canOpen('open', kind) && !(r && !r.children && !F.isText(r)) };
        }
        function here() { return !!(b && F) && inHome(cwd()); }
        function commandTable() {
            var ready = function () { return !!(b && F); };
            function cmd(id, label, glyph, more) {
                return Object.assign({ id: id, label: label, glyph: glyph || undefined,
                    disabled: function () { return !ready(); }, run: function () { if (b) { return act(id); } } }, more || {});
            }
            function owned() { var s = sel(); return !!s.c && s.r.home && !s.r.special; }
            return [
                cmd('up', 'Up One Folder', 'arrow-up', { disabled: function () { return !ready() || !cwd().parent; } }),
                cmd('home', 'Home', 'home'),
                cmd('new-file', 'New File…', 'file', { hidden: function () { return !here(); } }),
                cmd('new-folder', 'New Folder…', 'folder', { hidden: function () { return !here(); } }),
                cmd('upload', 'Upload…', 'upload', { hidden: function () { return !here(); } }),
                cmd('open', 'Open', 'open', {
                    label: function () { var s = sel(); return !s.c ? 'Open' : s.kind === 'dir' ? 'Open Folder' : s.kind === 'app' ? 'Launch' : s.kind === 'link' ? 'Open Link in a New Tab' : (s.kind === 'file' || s.kind === 'script') && s.editable ? 'Open in the Editor' : 'Open'; },
                    hidden: function () { return !sel().c; } }),
                cmd('edit', 'Edit', 'pencil', {
                    label: function () { var s = sel(); return s.r&&s.r.bin?'Open as Text…':s.r && !s.r.home ? 'View in the Editor' : 'Edit'; },
                    hidden: function () { var s = sel(); return !(s.c && s.kind !== 'dir' && s.kind !== 'link' && s.kind !== 'app' && (s.editable||s.r.home&&!s.r.server&&s.r.bin&&canOpen('open',s.kind))); } }),
                cmd('run', 'Run in the Terminal', 'terminal', { hidden: function () { var s = sel(); return !(s.c && (s.kind === 'script' || s.kind === 'app') && canOpen('shell')); } }),
                cmd('download', 'Download', 'download', { hidden: function () { var s = sel(); return !(s.c && s.kind !== 'dir'); } }),
                cmd('copy', 'Copy to ~', 'copy', { hidden: function () { var s = sel(); return !(s.c && !s.r.home && s.kind === 'page'); } }),
                cmd('rename', 'Rename…', 'yavc-rename', { hidden: function () { return !owned(); } }),
                cmd('move', 'Move To…', 'move', { hidden: function () { return !owned(); } }),
                cmd('delete', 'Delete…', 'yavc-bin', { danger: true, hidden: function () { return !owned(); } }),
                cmd('terminal', 'New Terminal Window Here', 'terminal', { hidden: function () { return !canOpen('shell'); } }),
                cmd('hidden', 'Show Hidden Files', 'eye', { checked: function () { return showHidden; } })
            ];
        }

        /* Going places first; making things where things can be made; what
           acts on the selection, which folds first; and the view at the end. */
        function toolbars() {
            /* ribbon: 'hide' (PUDL 0.80.1): every command here is in a
               menu, so the ribbon has them while it shows. */
            return [{ label: 'Files', ribbon: 'hide', groups: [
                { label: 'Go', glyph: 'home', priority: 4, items: ['up', 'home'] },
                { label: 'New', glyph: 'plus', priority: 2, items: ['new-file', 'new-folder', 'upload'] },
                { label: 'Selected', glyph: 'file', priority: 1, items: ['open', 'edit', 'run', 'download', 'copy', 'rename', 'move', 'delete'] },
                { label: 'View', glyph: 'eye', priority: 3, end: true, items: ['hidden', 'terminal'] }
            ] }];
        }

        /* === Opening things ============================================== */

        var inWindows = function () { return opts.host === 'window' && window.pudlWindows; };

        /* Files and shells are asked for through PUDL's requests
           (pudlApplets.request): whichever applet serves the request
           answers, and an action with nothing to serve it is not offered. */
        function canOpen(verb, kind) { return window.pudlApplets.can(verb, kind); }
        function request(verb, req) { return window.pudlApplets.request(verb, req, root); }

        function openInEditor(node, applet) {
            if(window.pudlHost && window.pudlHost.fileResolution && window.pudlHost.fileResolution.open){return window.pudlHost.fileResolution.open({resource:F.displayPath(F.realOf(node)),applet:applet},{host:root,signal:lifetime.signal}).catch(function (error) {if(!destroyed)say(error.message,true);});}
            /* A deck (a file named .slides.md) opens in Slides, where the site has it. */
            if (/\.slides\.md$/i.test(node.name) && window.pudlApplets.can && window.pudlApplets.can('present') && request('present', { path: F.displayPath(F.realOf(node)) })) { return; }
            /* A diagram (.d2, .mmd, .mermaid or .canvas) opens in Diagrams, where the site has it (docs/diagrams-design.md, decision 1). */
            if (/\.(d2|mmd|mermaid|canvas)$/i.test(node.name) && window.pudlApplets.can && window.pudlApplets.can('diagram') && request('diagram', { path: F.displayPath(F.realOf(node)) })) { return; }
            if (!request('open', { path: F.displayPath(F.realOf(node)), kind: F.kindOf(node) })) { say('Nothing on this site opens ' + node.name + '.', true); }
        }

        async function openEntry(c) {
            if(destroyed)return;
            var r = F.realOf(c), kind = F.kindOf(c);
            if (kind === 'dir') { b.go(c); b.focusList(); return; }
            if (kind === 'link') { window.open(r.url, '_blank', 'noopener'); return; }
            /* A built-in command, from /bin, is explained in a terminal. */
            if (kind === 'command') { openTerminal('man ' + r.name); return; }
            /* A picture or any other file an editor can't show: under
               /wwwroot it opens as the public site serves it; a picture of
               the home folder opens in a tab of its own; anything else
               downloads. */
            if ((kind === 'file' || kind === 'script') && !F.isText(r)) {
                if(r.home&&!r.server&&window.pudlHost&&window.pudlHost.fileResolution&&window.pudlHost.fileResolution.open){try{await window.pudlHost.fileResolution.open({resource:F.displayPath(r)},{host:root,signal:lifetime.signal});return;}catch(error){if(destroyed)return;/* Binary viewing remains available when strict text decoding or handler selection refuses. */}}
                var seen = F.publicUrl(r);
                if (seen) { window.open(seen, '_blank', 'noopener'); }
                /* Only a picture the browser cannot run script in opens in a tab: a blob
                   address is this site's origin, so an SVG opened that way would run
                   its script as yavc.app (security review, 2026-11-03). An SVG downloads. */
                else if (r.home && /^image\/(png|jpeg|gif|webp|avif|bmp)$/.test(F.typeOf ? F.typeOf(r) : '')) { showPicture(r); }
                else { download(c); }
                return;
            }
            if (kind === 'file' || kind === 'script') { openInEditor(c); return; }
            if (F.mounted) { var url = F.publicUrl(r); if (url) { window.open(url, '_blank', 'noopener'); } return; }
            if (inWindows()) { window.pudlWindows.open(r.name); return; }
            location.assign('/page/' + encodeURIComponent(r.name));
        }

        function openTerminal(run) {
            if (!request('shell', { path: F.pathOf(cwd()), run: run })) { say('Nothing on this site opens a terminal.', true); }
        }

        /* === Dialogs ====================================================== */

        function nameCheck(v) {
            if (!v) { return 'Give it a name.'; }
            if (!F.validName(v)) { return 'A name can\'t contain / or be . or ..'; }
            if (F.childNamed(cwd(), v)) { return 'Something called ' + v + ' is already here.'; }
            return null;
        }

        /* === Actions ====================================================== */

        async function act(action) {
            var c = b.selected(), dir = cwd();
            switch (action) {
                case 'up': b.up(); return;
                case 'home': b.go(F.home()); return;
                case 'open': if (c) { return openEntry(c); } return;
                case 'edit': if (c) { openInEditor(c, 'editor'); } return;
                case 'run': if (c) { openTerminal(c.name); } return;
                case 'terminal': openTerminal(null); return;
                case 'hidden':
                    setHidden(!showHidden);
                    loadConfig().then(function (cfg) { return cfg.set('files', { hidden: showHidden }); }).catch(function () { });
                    return;
                case 'download': if (c) { download(c); } return;
                case 'copy': if (c) { await copyHome(c); } return;
                case 'new-file': {
                    var name = await window.yavcDialog.askText('New File', 'Name', '', { signal:lifetime.signal,text: 'In ' + F.displayPath(dir), okLabel: 'Create', validate: nameCheck });
                    if (name == null || destroyed) { return; }
                    if (!F.realOf(dir).server && !F.realOf(dir).settings && typeof F.importFile !== 'function') { say('Reload this page before creating a file.', true); return; }
                    var res = (F.realOf(dir).server || F.realOf(dir).settings) ? await F.write(dir, name, '', false,undefined,{signal:lifetime.signal}) : await F.importFile(dir,new File([],name,{type:'text/plain'}),{signal:lifetime.signal});
                    if (res.error) { say(res.error, true); return; }
                    b.refresh(); b.select(name); say('Made ' + name + '.');
                    return;
                }
                case 'new-folder': {
                    var dname = await window.yavcDialog.askText('New Folder', 'Name', '', { signal:lifetime.signal,text: 'In ' + F.displayPath(dir), okLabel: 'Create', validate: nameCheck });
                    if (dname == null || destroyed) { return; }
                    var e1 = await F.mkdir(dir, dname, false,{signal:lifetime.signal});
                    if (e1) { say(e1, true); return; }
                    b.refresh(); b.select(dname); say('Made ' + dname + '/.');
                    return;
                }
                case 'upload': el.fileInput.value = ''; el.fileInput.click(); return;
                case 'rename': {
                    if (!c) { return; }
                    var nn = await window.yavcDialog.askText('Rename', 'New Name for ' + c.name, c.name, { signal:lifetime.signal,okLabel: 'Rename', validate: function (v) { return v === c.name ? null : nameCheck(v); } });
                    if (nn == null || nn === c.name || destroyed) { return; }
                    var e2 = await F.move(dir, c, nn,undefined,{signal:lifetime.signal});
                    if (e2) { say(e2, true); return; }
                    b.refresh(); b.select(nn); say('Renamed to ' + nn + '.');
                    return;
                }
                case 'move': {
                    if (!c) { return; }
                    var dest = await window.yavcDialog.askText('Move ' + c.name, 'To the Folder', F.displayPath(dir), { signal:lifetime.signal,browse:'folder',help: 'For example ~/notes', okLabel: 'Move', validate: function (v) {
                        var d = F.resolve(dir, v);
                        if (!d || !d.children) { return 'There\'s no folder at ' + v + '.'; }
                        if (!d.home) { return 'Only folders in your home directory (~)' + (F.mounted ? ' or under /wwwroot' : '') + ' can take it.'; }
                        return null;
                    } });
                    if (dest == null || destroyed) { return; }
                    var e3 = await F.move(dir, c, dest,undefined,{signal:lifetime.signal});
                    if (e3) { say(e3, true); return; }
                    b.refresh(); say('Moved ' + c.name + ' to ' + dest + '.');
                    return;
                }
                case 'delete': {
                    if (!c) { return; }
                    var many = c.children ? ' and everything in it (' + c.children.length + (c.children.length === 1 ? ' item' : ' items') + ')' : '';
                    var where = F.realOf(c).server ? '. A copy is kept in the history for 30 days.' : ' from this browser. It can\'t be undone.';
                    var ok = await window.yavcDialog.confirm('Delete ' + c.name + '?', 'This deletes ' + F.displayPath(c) + many + where, { signal:lifetime.signal,okLabel: 'Delete', danger: true });
                    if (!ok || destroyed) { return; }
                    var e4 = await F.remove(c, true,undefined,{signal:lifetime.signal});
                    if (e4) { say(e4, true); return; }
                    b.select(null, false); b.refresh(); say('Deleted ' + c.name + '.');
                    return;
                }
            }
        }

        async function showPicture(r) {
            try {
                var url = URL.createObjectURL(new Blob([await F.readBytes(r)], { type: F.typeOf(r) }));
                var w = window.open(url, '_blank', 'noopener');
                if (!w) { say('The browser blocked the picture\'s tab.', true); }
                setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
            } catch (err) { say(err.message, true); }
        }
        async function download(c) {
            var r = F.realOf(c), blob;
            /* A file of bytes downloads byte for byte; anything else as its text. */
            try {
                blob = r.server || !F.isText(r) ? new Blob([await F.readBytes(r)], { type: (F.typeOf && F.typeOf(r)) || 'application/octet-stream' })
                    : new Blob([await F.read(r)], { type: 'text/plain;charset=utf-8' });
            } catch (err) { say(err.message, true); return; }
            var name = r.home ? r.name : r.name + '.txt';
            window.yavcUtil.download(name, blob);
            say('Downloaded ' + name + '.');
        }

        async function copyHome(c) {
            var res = await F.copy(F.home(), c, '~/');
            if (res.error) { say(res.error, true); return; }
            say('Copied to ~/' + F.realOf(c).name + '.');
        }

        /* The first name like name (2).ext that is free in dir and not already taken by this upload. */
        function freeName(dir, name, taken) {
            var dot = name.lastIndexOf('.'), stem = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '';
            for (var n = 2; ; n++) { var next = stem + ' (' + n + ')' + ext; if (!F.childNamed(dir, next) && !taken.has(next)) { return next; } }
        }
        /* Uploading a name that is already a file in the folder asks first, once for the whole upload: Replace overwrites, Keep Both gives each new file
           the first free number, and Cancel uploads nothing (DESIGN.md decision 223; the mockup approved on 2026-12-08). A folder of the same name is
           still refused by the upload itself. */
        function askCollisions(dir, names, others) {
            var esc = window.yavcUtil.esc, where = F.displayPath(dir).replace(/\/$/, ''), one = names.length === 1;
            var listed = names.slice(0, 8).map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + (names.length > 8 ? '<li>and ' + (names.length - 8) + ' more</li>' : '');
            var body = one
                ? '<p>' + esc('A file named ' + names[0] + ' is already in ' + where + '. Replace overwrites it with the one you are uploading. Keep Both uploads yours as ' + freeName(dir, names[0], new Set()) + '.') + '</p>'
                : '<p>' + esc('These files are already in ' + where + ':') + '</p><ul class="fm-collisions">' + listed + '</ul><p>' +
                    esc('Your choice applies to all ' + names.length + '. Keep Both gives each new file a number, as ' + freeName(dir, names[0], new Set()) + '.' + (others ? ' Your other ' + others + (others === 1 ? ' file uploads' : ' files upload') + ' either way.' : '')) + '</p>';
            return window.yavcDialog.open({ title: one ? 'Replace ' + names[0] + '?' : 'Replace ' + names.length + ' files?', body: body, warn: true, signal: lifetime.signal,
                buttons: [{ id: 'cancel', label: 'Cancel' }, { id: 'replace', label: one ? 'Replace' : 'Replace All', danger: true, submit: false }, { id: 'keep', label: 'Keep Both', primary: true }]
            }).then(function (r) { return r.value === 'replace' || r.value === 'keep' ? r.value : null; });
        }
        async function uploadFiles(files) {
            var dir = cwd();
            if (!inHome(dir)) { say('Files can only go into your home directory (~)' + (F.mounted ? ' or under /wwwroot.' : '.'), true); return; }
            var clashing = files.filter(function (f) { var there = F.childNamed(dir, f.name); return there && !there.children; }), choice = null;
            if (clashing.length) {
                choice = await askCollisions(dir, clashing.map(function (f) { return f.name; }), files.length - clashing.length);
                if (!choice || cwd() !== dir) { say('Nothing was uploaded.'); return; }
            }
            var done = 0, replaced = 0, kept = [], errors = [], taken = new Set();
            for (var i = 0; i < files.length; i++) {
                var file = files[i];
                if (clashing.indexOf(file) >= 0) {
                    if (choice === 'keep') { var name = freeName(dir, file.name, taken); taken.add(name); file = new File([file], name, { type: file.type, lastModified: file.lastModified }); kept.push(name); }
                    else { replaced++; }
                }
                var res = await F.upload(dir, file);
                if (res.error) { errors.push(res.error); if (choice === 'keep' && file !== files[i]) { kept.pop(); } else if (clashing.indexOf(files[i]) >= 0) { replaced--; } } else { done++; }
            }
            b.refresh();
            say(done ? 'Uploaded ' + done + (done === 1 ? ' file' : ' files') + (replaced ? ', replacing ' + replaced : '') + (kept.length ? '; ' + (kept.length === 1 ? '1 kept as ' + kept[0] : kept.length + ' kept with a number') : '') + '.' : '');
            /* What failed is a notice of its own, so it outlasts the status line's count of what went in. */
            if (errors.length) { say(errors.join('; '), true); }
        }

        /* === Wiring ====================================================== */

        /* The file manager's own keys, beside the browser's. */
        function onKey(e, c) {
            if (!c || !inHome(c) || F.realOf(c).special) { return false; }
            if (e.key === 'Delete') { act('delete'); return true; }
            if (e.key === 'F2') { act('rename'); return true; }
            return false;
        }

        /* === Start ======================================================== */

        var showHidden = false, unConfig = null;

        /* The menus list the toolbar's commands by id, which PUDL (0.68.1)
           looks up in the command table. The Folder title holds every
           command the toolbar has, because the toolbar hides while the menu
           bar shows as a ribbon (PUDL 0.80.1) and the Folder tab must then
           offer all of them. Folder holds Files navigation, while View
           holds display preferences. Files' help is a page of the site,
           /help/files, which the site's Help menu links to (DESIGN.md,
           decision 19). */
        function menus() {
            return { titles: [{ label: 'Files', items: window.pcAppletIdentity(root) },
                { id: 'file', label: 'File', items: ['new-file', 'new-folder', 'upload', '-', 'open', 'edit', 'run', 'download', 'terminal', '-', 'rename', 'move', 'copy', '-', 'delete'] },
                { id: 'folder', label: 'Folder', glyph:'folder',items:['up','home'] }],
                into: { view: ['hidden'] } };
        }

        function setHidden(on) { showHidden = !!on; if (b) { b.showHidden(showHidden); commandsChanged(); } }

        var boot = Promise.all([loadSiteFs().then(function (api) { F = api; return F.load(); }), loadBrowser()]).then(async function (got) {
            if (destroyed) { return; }
            FB = got[1];
            var cfg = await loadConfig().catch(function () { return null; }), treeWidth = null;
            if (cfg) {
                var fset = await cfg.load('files', { hidden: false, treeWidth: null }).catch(function () { return {}; });
                showHidden = !!fset.hidden;
                treeWidth = typeof fset.treeWidth === 'number' ? fset.treeWidth : null;
                unConfig = cfg.onChange('files', function (s) {
                    if (!!s.hidden !== showHidden) { setHidden(s.hidden); }
                    if (b) { b.treeWidth(typeof s.treeWidth === 'number' ? s.treeWidth : null); }
                });
            }
            if (destroyed) { return; }
            build();
        /* A right-click (PUDL's pudl:contextmenu) on a row gives the row's
           commands, on a folder in the tree the way there, and on the list
           itself the folder's. The commands are the table's own, by id. */
        root.addEventListener('pudl:contextmenu', function (e) {
            if (!b || !F) { return; }
            var own = function (ids) { return window.pudlCommands ? window.pudlCommands.menuRows(ids, root) : ids; };
            var t = e.detail.target, row = t.closest && t.closest('tr.fm-row'), node = t.closest && t.closest('.fm-tree a[data-path]');
            if (row) {
                b.select(row.getAttribute('data-name'), false);
                e.detail.mark(row);
                e.detail.add(own(['open', 'edit', 'run', 'download', '-', 'rename', 'move', 'copy', 'delete', '-', 'new-file', 'new-folder', 'upload']));
                return;
            }
            if (node) {
                var target = F.resolve(null, node.getAttribute('data-path'));
                if (!target) { return; }
                e.detail.mark(node);
                e.detail.add([{ label: 'Open', glyph: 'folder', run: function () { b.go(target); } }, '-'].concat(own(['new-file', 'new-folder', 'upload'])));
                return;
            }
            if (t.closest && t.closest('.fm-list, .fm-rows, table')) {
                e.detail.add(own(['new-file', 'new-folder', 'upload', '-', 'hidden', 'terminal']));
            }
        });
            el.fileInput.addEventListener('change', function () { if (el.fileInput.files && el.fileInput.files.length) { uploadFiles(Array.prototype.slice.call(el.fileInput.files)); } });
            b = FB.create(root, F, {
                start: F.upgradePath(startPath),
                linkFor: linkFor,
                addressOf: addressOf,
                draggable: true,
                onUpload: uploadFiles,
                onOpen:function(c){openEntry(c).catch(function(error){if(!destroyed)say(error.message,true);});},
                onSelect: function () { renderDetail(); commandsChanged(); },
                onNavigate: announce,
                onRender: afterRender,
                onKey: onKey,
                say: say,
                showHidden: showHidden,
                treeWidth: treeWidth,
                onResize: function (w) { if (cfg) { cfg.set('files', { treeWidth: w }); } },
                emptyText: function (dir) { return inHome(dir) ? 'Create a file or a folder, or drop files here to upload them.' : ''; }
            });
            /* A reload brings back the selection, the open folders and the
               scroll (js/snapshot.js). */
            if (snap) {
                if (snap.kept) { b.restore(snap.kept); }
                b.onChange(snap.changed);
            }
            afterRender();
            announce();
            if ((snap && snap.focused) || opts.ownsUrl || root.closest('.win.active')) { b.focusList(); }
        }).catch(function (err) {
            if (destroyed) { return; }
            root.innerHTML = '<p class="fm-failed">Files could not start: ' + esc(err.message) + '.</p>';
        });

        return {
            state: function () { return b && F ? stateString() : null; },
            /* A folder handed over, by a browse request or a preset. */
            setState: function (s) { var p = pathFrom(s); if (b && p) { Promise.resolve(b.goPath(F.upgradePath(p))).then(function (went) { if (went) { b.focusList(); } }); } },
            commandTable: commandTable,
            toolbars: toolbars,
            menus: menus,
            destroy: function () {
                destroyed = true;
                lifetime.abort();
                if (snap) { snap.leave(); }
                if (unConfig) { unConfig(); }
                if (b) { b.destroy(); }
            },
            ready: boot
        };
    }

    window.pudlApplets.register('files', { init: init });
})();
