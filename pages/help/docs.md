# Docs Help

[Docs](/docs) writes and formats ordinary Markdown and `.docs.md` documents. Ordinary Markdown opens in Visual; `.docs.md` opens in Document. Both retain direct access to their backing source. File, New creates a `.docs.md` draft, and New Markdown creates an ordinary Markdown draft.

Docs and [Editor](/editor) have separate windows, settings and recovery. Editor edits general text and code. Each standalone subdomain retains its own browser-local files, while applets on one desktop use that desktop's file authority. Existing Editor drafts remain available in Editor as source until you save and open them in Docs.

## Files and tabs

File, Open opens one of your files or a page of the site, and File, New starts an untitled document. View, Show Files shows a pane of your files on the left, where a click opens one. The desktop normally opens each document in its own window. Hosts can choose tabbed editing instead, with tabs above the document area. The window title identifies the active document and its unsaved changes; closing it asks first. Save is Ctrl+S, and Save As asks where to put the file, starting in `~/Documents`. Unsaved changes survive a reload of the page.

File, New from Template offers Blank Document, Report, Letter, Manuscript and Meeting Notes. From a Markdown File lets you browse or upload your own starter. Create opens an independent unsaved copy and leaves the template unchanged. Relative references use the new document's saved location; use absolute virtual paths for shared assets. Templates are limited to 256 KiB. The preview omits pictures and embedded applications.

View, Customize Toolbar changes the common-command row below the topbar. Add or remove commands, move them up or down in the order, and add separators between groups. Apply saves the layout; Cancel discards the draft, and Restore Defaults restores the initial choices in the form. Show the Toolbar controls visibility, and Keep Visible with the Ribbon lets the row remain available beside any ribbon tab. Each Docs window uses the Docs toolbar preference. Editor has a separate preference. A localhost run keeps a separate session for each host.

A file of the site opens read-only, and Save As keeps an editable copy under `~`. A file named `something.slides.md` belongs to [Slides](/help/slides); Docs declines to open it as an ordinary document.

File, Properties edits a Markdown file's front matter, which is the block between two lines of three dashes at its top. It offers the title, author, subject, keywords, language and date, and any property of your own. Only the lines of the properties you change are rewritten, and front matter that is not valid YAML is reported and left as it is.

## Views

The site's View menu and the standard toolbar offer five views of a Markdown file.

- **Document** edits the document on physical pages with its paper size, margins and running headers/footers.

- **Text** shows the Markdown in a code editor with syntax colouring, line wrapping and the usual keys.
- **Visual** shows the page as it will look, and you edit it in place. A tip, a note, an expand section or a set of columns is a box on the page, edited inside as any text is; a bar at its top changes its title, removes the box or edits it as Markdown. A picture, a video, an applet or a code listing opens a form when clicked. A block the page cannot draw as rich text, such as a code block or a diagram, is drawn as it will show and edited as its Markdown in place.
- **Split** shows the Markdown and the page side by side, kept in step.
- **Preview** shows the page as it will look, read-only.

View, Open Markdown As chooses the view a Markdown file opens in, and each tab remembers the view you last chose for it. View, Wrap Lines turns line wrapping on and off in Text view.

## Formatting

Format, Document Theme previews Plain, Manuscript, Report and Letter without changing the document until Apply. The theme sets default fonts, size and spacing. Typography, shared stylesheets and document styles retain their overrides. Plain removes the theme override. Document paper stays independent of the application's light or dark appearance. Word retains the requested font names; PDF continues to use its bundled Roboto font.

The Format menu offers Bold (Ctrl+B), Italic (Ctrl+I), Underline (Ctrl+U), Strike Through, Code, Highlight (Ctrl+Shift+H), Superscript, Subscript, Text Color, Style, Bulleted List and Numbered List, and Paragraph Style, which is Paragraph (Ctrl+0) or Heading 1 to 6 (Ctrl+1 to Ctrl+6). Any of these commands can be added to the toolbar. In Text view a format wraps the selection in its Markdown or takes it off again, and a heading or a list marks each selected line. In Visual view the page is formatted directly.

Underline is written `<u>…</u>`, and Highlight, Superscript and Subscript are written `{{mark}}…{{/mark}}`, `{{sup}}…{{/sup}}` and `{{sub}}…{{/sub}}`. Superscript and Subscript replace each other, since words are raised or lowered and never both.

Text Color wraps the selected words in `{{color:…}}…{{/color}}` with one of the site's colours (ink, muted, accent, danger, warn or positive) or any CSS color. Style wraps them in `{{class:…}}…{{/class}}` with a class: one of those the site provides for every document (`center`, `right`, `justify`, `indent`, `small`, `lead` and `no-break`), one from a `{{style}}` block in the document, or any name. Both stay editable as rich text in Visual view.

## Tables

Insert, Table (also under Format and in the right-click menu) opens a submenu. Insert Table adds a small table. While the cursor is in a table on the page, the same submenu also offers Insert Row Above and Below, Insert Column Before and After, Delete Row, Delete Column and Delete Table. Tab in the last cell adds a row. A Markdown table has one heading row and no merged cells, so the page does not offer them.

## Inserting

The Insert menu offers Link (Ctrl+K), and under Insert it lists headings, lists, a quote, a checklist, a table, a code block and the shortcodes. It also has Box, which wraps the selected paragraphs in a box, Insert Date and Time (Ctrl+;) and Update Last-Modified (Ctrl+Shift+;). On an empty line in Visual view, typing `/` opens a menu of the same things as Insert; typing more narrows it, and Enter inserts the one chosen.

Insert, Picture opens a dialog for a picture. It asks for the picture's address, with Browse for one already in your home folder or on the site and Upload for one from your computer, and for what it shows, its largest width and a caption. An uploaded picture is kept beside the document when the document is saved under `~`, and in `~/Pictures` otherwise; either way it lives in this browser, as your files do. In Visual view a click on a picture opens the same dialog to change it or remove it.

## Anchors and attributes

Braces at the end of a heading, or directly after a link or a picture, give it attributes. `## Techniques {#techniques}` gives the heading the anchor `techniques`, so that `[see below](#techniques)` goes to it. `[the repository](https://example.com){target="_blank" rel="noopener"}` opens the link in another tab. A block can hold an anchor (`#name`), classes (`.name`) and pairs (`name="value"`).

Visual view and Preview show the heading or the link without the braces, and saving writes them back as they were. To add or change a block, use Text view. Only some attributes are applied: the anchor and classes, `title` and `lang`, `target` and `rel` on a link, and `width` and `height` on a picture. Others stay in the file and do nothing. Braces anywhere else are ordinary words, and so are braces after a backslash, as in `\{#not-an-anchor}`.

## Shortcodes

A shortcode is written `{{name:args}}`, or `{{name}}` and `{{/name}}` around some content. The Docs draws shortcodes in Visual view and Preview as the site does. These are the ones most used.

- `{{figure:cat.png alt="What it shows" width=60% caption="…"}}` shows a picture beside the document, in your home folder (`~/Pictures/cat.png`), on the site (`/static/shots/desktop.jpg`) or on the web.
- `{{columns}}`, `{{column}}` and `{{/columns}}` set content side by side.
- `{{tip:A title}}` and `{{/tip}}` make a notice, and so do `note`, `info` and `warning`.
- `{{expand:The title}}` and `{{/expand}}` make a section that opens and closes.
- `{{video:https://youtu.be/…}}` shows a hosted video from YouTube or Vimeo.
- `{{applet:dice}}` puts one of the site's games or tools on the page.
- `{{code:~/bin/hello}}` shows a file as a listing.
- `{{style}}` and `{{/style}}` hold CSS for the document.
- `{{kbd:Ctrl+S}}`, `{{status:green Done}}`, `{{glyph:check}}`, `{{toc}}`, `{{page:author}}` and `{{anchor:name}}` draw keys, a status label, a glyph, the contents, a link to a page and a place to link to.

A shortcode written wrongly shows a marked problem in its place, and hovering over it gives the reason.

## Words

The status bar shows the number of words in a Markdown file, and for the text you have selected in Text view, as in "12 of 340 words". Pointing at it shows about how many minutes the document takes to read. The front matter, the shortcodes' own tags and the addresses of links and pictures are not counted.

## Finding and moving around

Edit offers Cut, Copy, Paste and Select All for the pane you were editing. Read-only files and Preview allow Copy and Select All. The browser may ask for clipboard access; if it refuses, use the normal keyboard shortcut. A delayed clipboard operation cannot remove or paste text after you switch documents or change the selection. Undo and Redo show whether history is available, and rich-view keyboard Undo uses the same document history as the menu.

Edit, Find and Replace (Ctrl+F) opens a bar with the two fields, Match Case, Whole Word and Regular Expression, and Replace and Replace All. It works on the Markdown in Text view and on the page in Visual view. Go, Go to Line (Ctrl+Alt+G) moves to a line by its number.

A right-click on the text or the page gives Undo, Redo, Find and the Format menu. On a tab it gives Close and Close the Others, and on a file in the pane it gives Open. On a diagram drawn from a file it also gives Edit Diagram, which opens the file in Diagrams; the document draws the diagram again when you save it there. The same command is a button in the diagram's form and is in the Format menu for the diagram the cursor is on. Shift+F10 and the Menu key open the same menus from the keyboard.

## Keys

Docs, Key Bindings opens the shortcut preferences dialog. Search existing shortcuts, choose a command or Disabled, or add a shortcut using names such as `Mod-Shift-k`. Default restores one shortcut; Restore Defaults resets the draft. Apply saves through the host settings service, and Cancel discards the draft. Changes apply immediately to text and rich editing without opening a settings file as a document.

## Document styles

`{{no-export}}words{{/no-export}}` excludes those words from Word/PDF output without leaving their space behind. A multiline `no-export` block excludes its whole body, including headings and page breaks. Both forms remain visible and directly editable while authoring. The underline and Not Exported label identify content that will be omitted; they do not make it read-only.

The page uses the same paper colors in light and dark application appearance, including tables, rules, code blocks and shortcode colors. Editor's Markdown previews use the same defaults. A document stylesheet can override `--doc-page`, `--doc-ink`, `--doc-muted`, `--doc-accent`, `--doc-rule`, `--doc-code`, `--doc-warning`, `--doc-danger` and `--doc-positive`. Changing application appearance does not change those authored colors.

Format, Document Stylesheet opens the CSS editor for this document. Ctrl+Shift+B (Command+Shift+B on a Mac) opens it too. Choose an existing style block or New Style Block, edit its CSS, then Apply Styles or press Ctrl+S. The change enters the document's Undo history. Cancel leaves the source unchanged. A warning explains CSS that the preview cannot apply; the source keeps what you wrote.

For example, a style block can define a class:

```markdown
{{style}}
.callout { border-left: 4px solid var(--doc-accent); padding: 0.75rem; }
{{/style}}
```

Format, Style lists the document's classes beside the stock classes. Apply one to selected words or use `{{class:callout}}` around blocks. Names may contain letters, digits, underscores and hyphens and start with a letter or underscore.

The stylesheet editor's Shared Stylesheet field links a local CSS file, such as `~/Styles/document.css` or `../Styles/document.css` relative to the document. Its styles apply before the document's blocks. Format, Edit Shared Stylesheet opens that file for editing; a missing home-folder file can be created there. Shared-file saves take effect in documents using it at this browser address. Each document still has its own style scope. Remote CSS files and resource-loading CSS are not supported. Fonts use those already available on your machine or in the site.

To set document paper and ink colors, put the variables directly at the top level of Format, Document Stylesheet, or use a style block in the source:

```markdown
{{style}}
--doc-page: #ffffff;
--doc-ink: #202124;
{{/style}}
```

These are document colors, independent of the surrounding application theme. Exports retain the resolved paper color. Word/PDF export currently requires opaque paper and text colors.

## Custom shortcodes

Format, Custom Shortcodes opens the definitions in this document. Choose New Definition, give it a lowercase name such as `card`, and enter a Markdown template. Each `param` line declares a field; `arg` inserts that field as literal text, and `content` inserts the body of a container shortcode.

```markdown
{{define:card}}
{{param:title default="A heading" help="Card heading"}}
## {{arg:title}}

{{content}}
{{/define}}

{{card:title="My card"}}
This body can contain **rich text**.
{{/card}}
```

The Insert menu lists the document's valid custom shortcodes and asks for their parameters. The Text view completes their names and parameters. In Visual and Split views, a container with `content` on its own template line has an editable rich body and a Parameters button. A template that puts `content` inside a line stays editable as source. Definitions remain in the Markdown and are hidden in the drawn page. Apply Definitions is one document edit covered by Undo; Cancel keeps the source unchanged.

Shared Definitions File links a local `.md` file, either under `~/` or relative to the document. That file holds ordinary definition blocks and can be edited in Docs. A document's definition overrides a shared definition with the same name. Duplicate names within one file, reserved names and dependency cycles are refused. Expansion stops at eight levels and a cumulative 256 KiB per rendering request. No custom shortcode executes code or reads a remote definitions file.

Insert, Glyph shows a searchable list of symbols beside their names. Use Tab or the arrow keys to reach a choice, press Space or Enter to select it, then choose Insert.

## Outline and section movement

View, Outline opens the active document's heading tree inside its workspace, below the document tabs. Files remains a separate outer pane. Click a heading to go to it in Text, Visual, Split or Preview. Arrow keys navigate the tree; its disclosure buttons collapse subsections. Ctrl+Alt+O switches the Outline pane, and Back to Document closes navigation on a narrow screen.

Go, Move Section Up or Move Section Down moves the selected heading and all its subordinate sections together. Alt+Shift+Up and Alt+Shift+Down do the same. You can also drag a heading before or after a sibling in Outline. A section can move among headings of the same level under the same parent. One Undo restores the complete move. Headings inside quotes, code and shortcode templates are excluded from the document outline.

## Quotes and table alignment

Format, Quote wraps the selected blocks or removes their enclosing quote. Lists within a quote retain their structure when you remove the quote. Text view adds or removes one explicit quote marker on the selected lines. Quotes containing unsupported rich content remain editable as source.

Select a table cell in Visual or Split view, then use Format, Table to align its column left, center or right, or restore default alignment. A selection spanning several columns changes them together. Alignment is stored in ordinary GFM table delimiters. Unchanged quote and table source keeps its original spelling.

## Word and PDF exports

File, Download as Word creates an editable `.docx` file. File, Download as PDF creates a PDF with selectable text. Both exports run in your browser and leave the original Markdown unchanged. They support headings, text marks, links, ordinary lists, quotes, rectangular tables, local or embedded raster pictures and explicit `{{page-break}}` markers. Page settings come from the `page`, `orientation` and `margins` properties, which you can set through File, Properties. The page sizes are `a4`, `letter` and `legal`; orientation is `portrait` or `landscape`; margins contain one to four lengths such as `1in` or `20mm`.

The exporters map typography and alignment from accepted document styles. They do not reproduce every browser layout or embed custom fonts. PDF uses Roboto and refuses characters the bundled font cannot display. Export to Word when you need other fonts or characters. Diagrams, embedded applets, SVG pictures, remote pictures, external code listings and complex layouts produce an export error in this first version. Picture files have a 16 MiB input limit, decoded images have a 24-megapixel limit, and exports have a combined picture budget. Markdown exports are limited to 1 MiB.

Wrap working text in the document body in `{{no-export}}` and `{{/no-export}}`, either within a paragraph or on separate lines around whole blocks. The editing preview marks it as Not exported. Export removes it before generating contents, resolving pictures or laying out pages. Removed blocks leave no empty paragraph or page break; spaces you wrote outside an inline exclusion remain subject to normal Markdown whitespace handling. A `{{draft-note}}` block is also excluded. Tags in code examples or YAML properties are literal text. The original `.md` file still contains these words, so sharing or saving the Markdown shares them too.

## Where your files live

Your files are kept in this browser. Settings are shared by every address of the site, but files are kept per address, so a file saved on the desktop is not seen at `docs.yavc.app`, and the other way round. Download a file to keep a copy anywhere else. [Files Help](/help/files) says more about storage and its limits.

## Agents

An AI agent paired in [Settings](/help/settings) can open, read, change, search, save and close documents here through the site's MCP endpoint, as you would. The page [For Agents](/agents) has the details.

Your home folder has a sample document, `~/Howto/Editor.md`, which uses many of the things above and is there to open and change.

## Document pages

Format, Header and Footer sets left, center and right running text. Use `{page}` and `{pages}` for page numbers, or `{title}`, `{author}` and `{date}` for document properties. You can hide the first page's header. Each position accepts a short line of text with emphasis, code or a link. Headers and footers appear in Document, printing, Word and PDF, and need at least 30pt in the relevant page margin. Shorten any text that exceeds its alignment slot.

Format, Typography changes the body font, heading font, size, line spacing and paragraph spacing. Default beside a field restores its stylesheet value; Use Stylesheet Defaults resets the whole dialog. Font and spacing choices appear in the preview before Apply. Fonts come from your computer; PDF uses its bundled font and reports that substitution. View, Document Zoom offers Fit Width, Fit Page, 100% and a custom percentage. Zoom changes your viewing preference without changing the document or exported pages.

Document view displays physical pages. Visual, Split and Preview wrap to the pane width for both `.docs.md` and ordinary Markdown files. Text shows the Markdown source. Switching back to Document restores the saved paper size and margins without reopening the file. Document is the default for `.docs.md`; ordinary Markdown defaults to Visual unless you have chosen another applicable view. Narrow windows scroll horizontally across physical pages. Page gaps never enter your source, and you can edit, select and undo across them.

Format, Page Setup changes the paper, orientation and margins as one undoable edit. Search the grouped standard sizes, or choose Custom Size and enter Width and Height. Editing either dimension also selects Custom Size. Units can be inches, millimeters, centimeters or points, and changing units preserves the measurements. Choose a margin preset, enter a single margin with Use the Same Margin on All Sides, or turn that off and edit Top, Bottom, Left and Right separately. These settings also apply to Word and PDF exports. The source still accepts one to four margin lengths in top, right, bottom, left order, including `px` lengths.

File, Print measures the export content after removing excluded notes and opens the browser print dialog. Select matching paper, use 100% scaling and turn off the browser's headers and footers. Browser Save as PDF uses this page layout; Download as PDF uses the existing PDF writer and can wrap lines differently. Print supports the same bounded content and local pictures as Office export. Whole lists, tables and boxes stay together. If a block is taller than a page, shorten it or enlarge the page before printing. Line-level pagination is not available yet.
