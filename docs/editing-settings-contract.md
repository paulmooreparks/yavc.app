# Settings a host gives the editing areas

Editor and Docs accept an optional `pudlHost.editing` capability, version 1. It is a yavc capability, in the same way as `pudlHost.contentWorkspace` and the snapshot service of [the recovery contract](content-recovery-contract.md), and PUDL does not publish it. A host that omits it, or gives a service whose `version` is not 1, leaves the applets as they were.

## What the host supplies

| Member | Contract |
| --- | --- |
| `version` | The number 1. |
| `documentName` | When it is `false`, Docs and Editor leave the document's name out of the status line, which a host that shows the name itself, or whose names are not for people, uses. The Text view also has the accessible name "Document text" when this setting is `false`. When it is the string `"resource"`, the status line shows the resource's ID and not its name, which a host whose IDs are addresses a person reads, as the yavc.app site's are, uses. Any other value shows the name the host gave the resource, and the ID only when the host gave none. The same name is what a document's tab shows when a person points at it, and a host that left the name out has no ID there either. |
| `fileCommands` | When it is `false`, Docs leaves out its own New, Open, Save As, Export, Print and Close Document commands entirely, so that there is no toolbar button, no menu item, no key and no tab close button for them, and the actions that do the same work as a person's command (`new@1`, `new-template@1`, `open-file@1` and `close@1`) refuse with a message that says the host has taken the file commands away. `export@1` and `print@1` stay callable, since they are the host's own controls: it asks for the file, or for the document to be printed, and no person's command is involved. Any other value leaves them. Save is not in this group; `save` says who saves. |
| `save` | `"docs"`, the default, shows Docs' own Save, which asks the host's `contentResources` to write. `"host"` shows no Save command at all, with no button, menu item or key, and leaves saving to the host, which reads the text with `yavc.docs/document@1` or from its snapshot. Any other value is `"docs"`. |
| `menus` | `"host"` leaves Docs' menus to the host's PUDL menu bar, as they always were. `"own"` has Docs draw its menus in its own area. Any other value, or none, is `"own"` when the page has no PUDL menu bar (no element with `data-menubar` when Docs starts) and `"host"` when it has one, so that Docs always has its menus. See "Where the menus are". |
| `nonce` | A string of the characters a Content-Security-Policy nonce has (letters, digits, `+`, `/`, `_`, `=` and `-`, from 8 to 200 of them). Docs puts it on every `<style>` element it makes and gives it to CodeMirror, so that a host whose policy is `style-src 'self' 'nonce-...'` with no `'unsafe-inline'` can run it. Any other value is no nonce. See "A nonce". |
| `spellcheck` | A boolean. When it is `false`, the applet sets the HTML `spellcheck` attribute to `false` on each area where a person types the text of a document. What a browser does with that attribute is the browser's business. Any other value, including `true`, a string or a missing member, changes nothing, so the setting can turn the attribute off and cannot turn anything on. |

## A host that saves for itself

When `pudlHost.editing.save` is `"host"`, the host reads the current document, writes it through its own service, then calls `yavc.docs/saved@1` with `{resource, revision, text}`. The resource and revision are the identifiers returned by the host's resource service after the save, and `text` is the exact text written. Docs reads the resource to verify that the revision and text match, without writing it. The host must publish the saved version through its resource reader before calling this action.

The `yavc.docs/document@1` action returns text with LF line endings. A host that must preserve the file's original line endings should save through Docs or restore the line endings itself before writing.

Docs updates the open document's recovery baseline to that revision. If the current text equals the saved text, it is clean; if the person typed more while the host was saving, the newer text stays dirty against the new baseline. The result is `{modified}`. Docs calls the snapshot service's `changed()` so the next recovery record uses the new baseline. The action leaves the editing history and current text intact.

The action refuses a different resource, a read-only document or instance, a host that does not save for itself, a revision or text that the resource service does not confirm, and text over the recovery limit of 10 Mi UTF-16 code units. A host with several instances must address the one that owns the document, as described under "Running an action on one instance" below.

## A read-only instance

A host that shows a document and does not let anyone change it, such as a page of notes beside a form, sets `data-docs-mode="read"` on the applet's root element before it starts the applet. The attribute is read once, when the applet starts, and it holds for the life of that instance. Several read-only instances can be on one page with an editable one, and each shares the page's code and engine and keeps its own view, selection, find and place. A key acts only on the instance that has the focus.

- **How it is drawn.** It draws as Preview does, flowing to the width of its pane, down to 320 CSS pixels. When the root also has `data-docs-layout="pages"` it draws as Document view does, in pages of the document's page size. There is no other layout and no way for a person to change it.
- **What works.** Selecting, copying, links to a heading of the same note (which move that note and no other, leave the page's address alone and keep the keyboard in the instance), Find without Replace (a bar that selects each match in turn and does not change the page), the outline and links. Pictures come through the host's `contentResources`, as for any instance. The document is read as it is for an editable instance, and a document the host gives as not writable is read-only in the same way.
- **What is not there.** The view switch and every view in which text can be typed, the Replace field of Find, Save, Save As, New, Open, Close Document, Export, and the formatting, insert and review commands. They are not created, so there is no button, no menu item and no key for them. `yavc.docs/set-text@1` and every other action that changes text refuses with a message that says the instance is read-only, and `yavc.docs/view@1` refuses a view in which text can be typed. `yavc.docs/document@1`, `yavc.docs/export@1`, `yavc.docs/print@1` and `yavc.docs/position@1` work. Print is a command in a read-only instance, as in any other, and goes with the other file commands when `fileCommands` is `false`.
- **What it does not keep.** It does not join the snapshot service, so there is no draft, no `changed()` and no `take()`. It writes nothing through `contentResources`. It reads the `docs` key of `pudlHost.config` and never writes it, so a setting the person made in an editable instance applies and nothing the read-only instance does is stored.
- **A place in the text.** An opaque string says where the instance is in the document: the block at the top of the pane. Actions go to the instance that started last, so a host with several instances reads the place of one by dispatching a `yavc-docs-position` event on that instance's root, with a `detail` object, and the instance puts the string in `detail.position`; `yavc.docs/position@1` gives the same string for a host with one instance. A host gives it back as `data-docs-position` on the root at the next start, and the instance opens there when that text is still in the document, and at the top when it is not. The instance says which it was, so that a host can tell a reader that the note has changed since it was last read: `placeUsed` is `true` when the instance opened at the place, `false` when the text the place named is no longer in the document or the string could not be read, and `null` when no place was given or it has not been tried yet. A host reads it in the `placeUsed` field of the `yavc.docs/position@1` result, in `detail.placeUsed` of the `yavc-docs-position` event, or hears it once as a `yavc-docs-place` event on the root, whose `detail.used` is the `true` or `false` (the event is not sent when no place was given). The string means nothing outside Docs and may change between versions, and one that Docs cannot read is ignored.
- **Changing the note.** The documented route is to dispose the instance, which the host does by removing its root element as for any applet, and to start another on the new document. Disposing takes away what the instance drew, its listeners and its timers, and it leaves nothing stored. It also disconnects the observers the instance made. An editable instance also disconnects its toolbars through PUDL's documented `pudlToolbar.disconnect(root)` before taking them away.
## Printing under the host's control

A host that wants to decide when a document is printed sets `fileCommands` to `false`, so Docs shows no Print command, button or key, and puts its own Print button on its page that calls `yavc.docs/print@1`. The action resolves once Docs has opened the browser's print dialog for the document, and it rejects with the reason when nothing was opened, for example when the document cannot be laid out for print. A host that records printing records the dialog being opened.

Two limits come from the browser, and Docs cannot remove them. No browser tells a page whether the person then printed, saved a PDF or cancelled, so a resolved `print@1` means the dialog was opened and nothing more. The browser's own print command, such as Ctrl+P, prints the host's page and not Docs' document; it never reaches Docs, so a host that wants to control it does so on its own page.

## What a save from the page keeps

Saving from Visual or Document view writes back every block the person did not edit exactly as it was read, byte for byte. That covers the front matter, line endings (including CRLF and a missing final newline), the two trailing spaces of a hard break, soft line breaks, nested bulleted and numbered lists, check-box lists, and every character as it was stored, so a letter with an accent or tone mark such as ā, ǚ, ṭ or ḻ keeps its code points whether it was stored composed or decomposed. Docs does not normalize Unicode.

In a block the person edited, the words and characters they did not change stay as they were, and the change is what they typed. The Markdown punctuation of an edited block may be written in Docs' own form; for example, emphasis may be written with a different marker than the one first stored, with the same meaning. A host that needs a block's exact source unchanged leaves that block unedited.

`scripts/test-content-preservation-routing.cjs` checks this with three invented clinical notes that have front matter, composed and decomposed accented letters, hard and soft breaks, nested lists and check boxes, one of them with CRLF line endings. It inserts one word into a paragraph in Visual view, saves, and compares the stored bytes with the original plus that word.

## Inserting text

`yavc.docs/insert@1` takes `{text, format}`, where `format` is `"markdown"` (the default) or `"plain"`. A host that puts a passage into the document, such as a button that copies a selection from one note into another, uses it and not the system clipboard, which the action never touches.

- **`"plain"`.** The words go in as they are, in the page views and in the Text view, with no reading as Markdown. They replace a selection, or go in at the caret, and the caret ends after them. The insertion is one step of Undo. On the page they go inline into the paragraph the caret is in, with the marks the caret has, and a line break in them is a hard break and a blank line starts a new paragraph. In the Text view the stored text reads back as the same words: what would be taken for Markdown (`\`, `` ` ``, `*`, `_`, `[`, `]`, `<`, `>`, `|`, `~`, `&`, `{` and `}`, and at the start of a line `#`, `+`, `-`, `=` and a number with `.` or `)`) is escaped with a backslash, a line break is a backslash break, and a blank line is a blank line. If the caret is not in text, such as in a drawn host block, the action refuses and says so.
- **`"markdown"`.** The text is read as Markdown. In the Text view it replaces the selection as it is. On the page it is inserted as blocks after the block the caret is in, and, as the action's description has always said, it now replaces a selected passage of text, in the same step of Undo; before, it left the selection and went in after the block.
- **Both.** A document that is read-only refuses the action, a `format` other than these two is refused, and an action that finds the document or the selection changed while it worked refuses and says so.

## Where the menus are

Docs has File, Edit, Insert, Format, Review and View menus, and a first one for itself. Where they are drawn is the host's choice, by `pudlHost.editing.menus`:

- **In the host's menu bar.** The menus are given to PUDL's menu bar, which shows them beside the host's own, and the commands of View go into the host's View. This is the choice when the page has a PUDL menu bar and the host has not said otherwise, and it is `"host"`.
- **In Docs' own area.** Docs draws a bar of menu buttons at the top of its area, with the same menus and the same commands, and PUDL draws each menu as it opens. The View menu is Docs' own, with the views in it. This is the choice when the page has no PUDL menu bar and the host has not said otherwise, and it is `"own"`. The menu bar is a PUDL toolbar of menu buttons and not PUDL's menu bar, which is one to a page and takes its menus from the host.

Either way Docs has its menus somewhere, and the Markdown view is in a View menu on every page. In `"own"` the menus give the host's menu bar nothing. A read-only instance adds no menu to the host bar, using PUDL's documented `{ none: true }` result.

A hint on a button of Docs' own bars, its toolbar and its menu bar, is given to PUDL as `data-tooltip`, as well as the `title` that PUDL's commands put on the buttons they fill. PUDL documents what follows (its README, "Tooltips"): when the page has loaded PUDL's tooltip script, a `title` on a control that has a `data-tooltip` is moved into it, so that the browser shows no second hint, and the script shows the hint in PUDL's style; when the page has not, the `title` is the hint. So no glyph-only button is left without one, and Docs asks the page nothing about the script.

## A nonce

A host that sends `Content-Security-Policy: style-src 'self' 'nonce-X'` with a new `X` for each response, and no `'unsafe-inline'`, gives Docs the same `X` as `pudlHost.editing.nonce` before it starts the applet. It is read once, with the rest of `pudlHost.editing`. The host's own page and Docs' package then run with no violation of `style-src`:

- Every `<style>` element that Docs makes, for the document's own styles and for the print frame, carries the nonce. The print frame also gets it on the copies it makes of the page's style elements, since the browser hides a nonce from a copy.
- CodeMirror's own style element carries it, through CodeMirror's `EditorView.cspNonce` setting, in the Text view, in the stylesheet dialog and in the editor that Docs draws first.
- No markup of Docs' has a `style` attribute, which a nonce does not cover. A glyph is `<span class="glyph" data-glyph="name">`, and `yavc-util.js` gives it its picture with the style object (`yavcUtil.glyph(name)` makes the markup); the style object is not blocked by the policy. `scripts/check.mjs` fails on a style attribute in the code of the package.

A page that has no nonce is as it was. The host keeps `'unsafe-inline'` where it wants, such as for static mockups; only the page that has the nonce can drop it.

## Running an action on one instance

`pudlActions.run` hands an action of the Docs applet (`yavc.docs/...`) to the instance that started last, since PUDL keeps its handlers in the order they were attached. A host with several instances on a page, such as notes drawn beside the one a person writes in, which start again when a note changes, addresses one instance by an event on its root.

- **The event.** The host dispatches `yavc-docs-action` on the instance's root, with a `detail` object `{ref, input, grant}`: `ref` is the reference of a Docs action such as `"yavc.docs/insert@1"`, `input` is its input (`{}` when left out), and `grant` is what `pudlActions.run` takes as `grant`. The instance puts a promise in `detail.result`.
- **What runs.** That instance alone runs the action, through `pudlActions.run`, so the input is checked against the action's schema, the grants are checked as for any call, and the output has the action's output schema. The promise resolves with the output and rejects with the reason of a refusal, which is the action's own: a read-only instance refuses what changes the text, a host that took the file commands away refuses those, and a `ref` that is not a Docs action is refused.
- **What it covers.** Every action of the applet, including `document@1`, `export@1`, `print@1`, `insert@1` and `position@1`. The event `yavc-docs-position` (see "A read-only instance") keeps working as it does.
- **An instance that is gone.** A call for an instance that has been disposed rejects with a message that says so, and never reaches another one.

An action that is not addressed by an event still goes to the instance that started last, as before.

## Finding words

`yavc.docs/find@1` takes `{text, select}` and is for a host whose own search, such as one across several notes, should land on a match in a note: the instance opens its Find with the words and selects the first match. `text` is the words as they are, and capital letters do not matter. `select` is `"first"`, the only value. It resolves with `{matches, index}`, the number of matches and which one is selected, counted from 1, and it rejects with a reason when there is no match. It changes no text, so it works in a read-only instance, where Find is the small bar of that instance, and in every view of an editable one. Like every Docs action, a host with several instances runs it on one by the event of "Running an action on one instance".

`yavc.docs/reveal@1` takes `{text, occurrence}` and is for a host that needs to jump straight to a quote (such as a document comment) without opening a Find bar. `text` is required and matched as `find@1` matches, ignoring capital letters. `occurrence` is an optional 0-based index, defaulting to `0`. It searches the document model rather than the browser's drawn viewport, so words far off screen are found, selects that occurrence and scrolls it into view in page views, Text view and read-only instances, without changing any text. It resolves with `{occurrence, matches}` and rejects with a reason when there is no such occurrence. A host with several Docs instances calls it per instance through the `yavc-docs-action` event on that Docs root.

## When it is read

Each applet reads `pudlHost.editing` once, when it starts, and uses that value for every editing area it draws for as long as it lives. A host sets it before it starts the applet. Changing the object afterwards has no effect on a running applet, and there is no `onChange` in version 1, so that one window cannot hold tabs that are set differently.

## Where it applies

The setting applies to every place a person types document text.

- The Text view of Editor and Docs, which is CodeMirror's content element. The applet gives CodeMirror the attribute through `EditorView.contentAttributes`, since CodeMirror owns that element and can reset attributes put on it from outside. CodeMirror's own default is already `spellcheck="false"`, so this setting changes nothing there today and keeps the behaviour if that default changes.
- The page view of Docs, which is the editable element of the page. Paragraphs, headings, list items, table cells, footnote text and the words of a link are inside it and take the attribute from it, as the HTML standard says an element's spellcheck state is inherited from its ancestors.

It does not apply to the fields of dialogs, the Find field or the Markdown box of a source block, which already have spell check off and are not document text.

## The view a document opens in

This section needs no host capability. Docs opens a Markdown document in its rich view, the page a person types on with formatting shown, unless the person has chosen another view. A file whose name ends in `.docs.md` opens in Document view, the same page laid out as printed pages. The person's choice is kept as a setting through the host's `pudlHost.config` service (`content-workspace-contract.md`), so a host that keeps those settings keeps the choice, and a host that starts with empty settings gets these defaults. The person can always switch views from the View menu. The Markdown view is how a person reaches the blocks that the rich view shows as Markdown and the only view that shows exactly what is stored, so a host cannot remove it. A host whose toolbar leaves the switch off still leaves it in the View menu, which is in the host's menu bar or in Docs' own, as "Where the menus are" says, so the Markdown view is reachable by a menu on every page.

## Layout counters

Docs puts two numbers on the page element of a Document view, the element that has `data-page-count`, for a host and for a test to read. `data-layout-passes` counts the times the page measured its layout, and `data-layout-changes` the times it then drew a new arrangement of page gaps. Both only go up while the document is open, and a page that has settled makes no pass: a host that sees `data-layout-passes` change while nothing is being typed, scrolled or resized has found a layout that does not settle. When a layout repeats an arrangement it already drew since the last edit, change of width, picture or font, Docs keeps the arrangement it shows, stops measuring, and sets `data-layout-stopped` on the same element until the next such input. There is no event for any of these. The counters are read-only, and a host must not set them. `scripts/test-document-layout-cycle.cjs` checks that they are there, that they stay still while a document is idle, and that a layout that reverses itself stops.

## What is tested

`scripts/test-portable-spellcheck.cjs` runs against the built package in Chromium, Firefox and WebKit. With the setting on, and then with it absent, with a version 2 service and with a string for `spellcheck`, it types into Editor's text, a paragraph of Docs' page view, and in a document opened later a table cell, a header cell, a footnote and a link, and then into Docs' Text view. It reads the element's `spellcheck` property where the caret is, which is the state the browser acts on. The test fails without the change, because the page view's paragraphs are spell-checked by default.
