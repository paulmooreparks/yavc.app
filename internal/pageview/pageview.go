// Copyright 2026 Paul Parks. SPDX-License-Identifier: Apache-2.0
// Lifted from Dinah Desktop (internal/preview and internal/pageview, Apache-2.0).

// Package pageview turns a Markdown document into the document the
// Editor's Page view edits, and back. The editor is ProseMirror, and its document is JSON: a tree of
// nodes with marks. ParseDocument and SerializeDocument (document.go) work on
// a whole document, block by block; this file reads and writes one block, a
// paragraph, a heading, a list or a table, as the preview marks it (see
// preview.Block).
//
// Markdown stays the stored form. Parse reads a block with the same parser
// the preview uses, and Serialize writes the editor's block back as
// Markdown. A block is rich text only when writing back what Parse read gives
// the block's own text, byte for byte apart from spaces Markdown does not
// show (see layout), so editing never changes how text the person did not
// touch is drawn; any other block is edited as its source.
package pageview

import (
	"errors"
	"fmt"
	"html"
	"reflect"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"unicode"
	"yavc.app/internal/attrblock"
	"yavc.app/internal/footnotes"
	"yavc.app/internal/preview"
	"yavc.app/internal/review"
	"yavc.app/internal/shortcodes"

	"github.com/yuin/goldmark"
	"github.com/yuin/goldmark/ast"
	"github.com/yuin/goldmark/extension"
	extast "github.com/yuin/goldmark/extension/ast"
	"github.com/yuin/goldmark/text"
)

// Node is a ProseMirror node in its JSON form.
type Node struct {
	Type    string         `json:"type"`
	Attrs   map[string]any `json:"attrs,omitempty"`
	Content []*Node        `json:"content,omitempty"`
	Text    string         `json:"text,omitempty"`
	Marks   []Mark         `json:"marks,omitempty"`
}

// Mark is a ProseMirror mark in its JSON form.
type Mark struct {
	Type  string         `json:"type"`
	Attrs map[string]any `json:"attrs,omitempty"`
}

// ErrNotEditable means a part cannot be edited as rich text without risking
// its other text, so it is edited as source.
var ErrNotEditable = errors.New("this part is edited as source")

var md = goldmark.New(goldmark.WithExtensions(extension.GFM, shortcodes.Extension, review.Rendering(func(body string) string { return preview.ReviewInlineHTML(body, nil) }, shortcodes.Extension), attrblock.Extension))

// Parse reads one part of a document as an editor's document. A part that
// would not be written back exactly as it is returns ErrNotEditable.
func Parse(part string) (*Node, error) {
	return ParseWithMacros(part, nil)
}

// ParseWithMacros retains custom invocations as inline atoms.
func ParseWithMacros(part string, registry *shortcodes.MacroRegistry) (*Node, error) {
	return parseWithNotes(part, registry, nil, false)
}

// relax admits a part whose only difference from what is written back is an
// opening bracket's escape (bracketsOnly), which the caller allows only for
// a document with no reference definitions.
func parseWithNotes(part string, registry *shortcodes.MacroRegistry, notes map[string]int, relax bool) (*Node, error) {
	part = strings.TrimRight(part, "\n")
	if strings.TrimSpace(part) == "" || strings.Contains(part, "\r") {
		return nil, ErrNotEditable
	}
	src := []byte(part)
	engine := md
	if registry != nil {
		syntax := shortcodes.WithMacros(registry)
		engine = goldmark.New(goldmark.WithExtensions(extension.GFM, syntax, review.Rendering(func(body string) string { return preview.ReviewInlineHTML(body, registry) }, syntax), attrblock.Extension))
	}
	if len(notes) > 0 {
		syntax := shortcodes.WithMacros(registry)
		extensions := []goldmark.Extender{extension.GFM, syntax, footnotes.Extension, review.Rendering(func(body string) string { return preview.ReviewInlineHTML(body, registry) }, syntax, footnotes.Extension), attrblock.Extension}
		engine = goldmark.New(goldmark.WithExtensions(extensions...))
		var labels []string
		for label := range notes {
			if footnotes.ValidLabel(label) {
				labels = append(labels, label)
			}
		}
		sort.Strings(labels)
		for _, label := range labels {
			src = append(src, []byte("\n\n[^"+label+"]: Note context.\n")...)
		}
	}
	root := engine.Parser().Parse(text.NewReader(src))
	p := parser{src: src, registry: registry, notes: notes}
	doc := &Node{Type: "doc"}
	for n := root.FirstChild(); n != nil; n = n.NextSibling() {
		if _, ok := n.(*extast.Footnote); ok {
			continue
		}
		block, err := p.block(n)
		if err != nil {
			return nil, err
		}
		doc.Content = append(doc.Content, block)
	}
	if len(doc.Content) == 0 {
		return nil, ErrNotEditable
	}
	back, err := Serialize(doc)
	if err != nil {
		return nil, ErrNotEditable
	}
	if layout(back) != layout(part) {
		// Quotes may use lazy continuation lines and tables may vary their
		// delimiter widths. Admit those spellings only when canonical output
		// parses to the same rich tree, and retain the original source.
		if len(doc.Content) != 1 || !(canonicalSource(doc.Content[0]) || relax && bracketsOnly(back, part)) {
			return nil, ErrNotEditable
		}
		check := &Node{Type: "doc"}
		other := parser{src: []byte(back), registry: registry}
		parsed := engine.Parser().Parse(text.NewReader(other.src))
		for n := parsed.FirstChild(); n != nil; n = n.NextSibling() {
			value, err := other.block(n)
			if err != nil {
				return nil, ErrNotEditable
			}
			check.Content = append(check.Content, value)
		}
		if !reflect.DeepEqual(doc, check) {
			return nil, ErrNotEditable
		}
		node := doc.Content[0]
		if node.Attrs == nil {
			node.Attrs = map[string]any{}
		}
		node.Attrs["canonical"], node.Attrs["src"] = back, part
	}
	return doc, nil
}

func canonicalSource(node *Node) bool {
	if node.Type == "blockquote" || node.Type == "table" {
		return true
	}
	for _, child := range node.Content {
		if canonicalSource(child) {
			return true
		}
	}
	return false
}

// layout is a part's text without the spaces Markdown does not show: those at
// the end of a line, and the padding around a table's pipes. Two parts with
// the same layout are drawn the same.
func layout(s string) string {
	lines := strings.Split(s, "\n")
	for i, line := range lines {
		line = strings.TrimRight(line, " \t")
		if strings.HasPrefix(line, "|") {
			line = tableRow(line)
		}
		lines[i] = line
	}
	return strings.Join(lines, "\n")
}

// tableRow writes a table row's cells with one space either side, and a
// rule's cells as "---".
func tableRow(line string) string {
	var cells []string
	var cell strings.Builder
	for i := 1; i < len(line); i++ {
		switch {
		case line[i] == '\\' && i+1 < len(line):
			cell.WriteByte(line[i])
			i++
			cell.WriteByte(line[i])
		case line[i] == '|':
			cells = append(cells, strings.TrimSpace(cell.String()))
			cell.Reset()
		default:
			cell.WriteByte(line[i])
		}
	}
	if rest := strings.TrimSpace(cell.String()); rest != "" {
		cells = append(cells, rest)
	}
	for i, c := range cells {
		if c != "" && strings.Trim(c, "-") == "" {
			cells[i] = "---"
		}
	}
	return "| " + strings.Join(cells, " | ") + " |"
}

type parser struct {
	src      []byte
	registry *shortcodes.MacroRegistry
	notes    map[string]int
}

func (p parser) block(n ast.Node) (*Node, error) {
	switch node := n.(type) {
	case *ast.Paragraph, *ast.TextBlock:
		inline, err := p.inline(n)
		if err != nil {
			return nil, err
		}
		out := &Node{Type: "paragraph", Content: inline}
		if raw, ok := attrblock.Raw(n); ok {
			out.Attrs = map[string]any{"attributes": raw}
		}
		return out, nil
	case *ast.Heading:
		if !p.atx(node) {
			return nil, ErrNotEditable
		}
		inline, err := p.inline(n)
		if err != nil {
			return nil, err
		}
		attrs := map[string]any{"level": node.Level}
		if raw, ok := attrblock.Raw(node); ok {
			attrs["attributes"] = raw
		}
		return &Node{Type: "heading", Attrs: attrs, Content: inline}, nil
	case *ast.List:
		return p.list(node)
	case *extast.Table:
		return p.table(node)
	case *extast.Footnote:
		label := string(node.Ref)
		if !footnotes.ValidLabel(label) {
			return nil, ErrNotEditable
		}
		out := &Node{Type: "footnote", Attrs: map[string]any{"label": label, "number": p.notes[label], "tail": ""}}
		for child := node.FirstChild(); child != nil; child = child.NextSibling() {
			block, err := p.block(child)
			if err != nil {
				return nil, err
			}
			out.Content = append(out.Content, block)
		}
		if len(out.Content) == 0 {
			out.Content = []*Node{{Type: "paragraph"}}
		}
		return out, nil
	case *ast.Blockquote:
		out := &Node{Type: "blockquote"}
		for child := node.FirstChild(); child != nil; child = child.NextSibling() {
			block, err := p.block(child)
			if err != nil {
				return nil, err
			}
			out.Content = append(out.Content, block)
		}
		if len(out.Content) == 0 {
			out.Content = []*Node{{Type: "paragraph"}}
		}
		return out, nil
	}
	return nil, ErrNotEditable
}

// atx reports whether a heading is written with leading #s, the only form
// written back.
func (p parser) atx(h *ast.Heading) bool {
	if h.Lines().Len() == 0 {
		return false
	}
	start := h.Lines().At(0).Start
	line := start
	for line > 0 && p.src[line-1] != '\n' {
		line--
	}
	return atxPrefix.Match(p.src[line:start])
}

var atxPrefix = regexp.MustCompile(`(?:^|[> \t])#{1,6}[ \t]*$`)

func (p parser) list(l *ast.List) (*Node, error) {
	if l.IsOrdered() {
		if l.Marker != '.' {
			return nil, ErrNotEditable
		}
	}
	out := &Node{Type: "bullet_list", Attrs: map[string]any{"tight": l.IsTight}}
	if l.IsOrdered() {
		out.Type = "ordered_list"
		out.Attrs["order"] = l.Start
	} else if l.Marker != '-' {
		// A list written with * or + is written back with it.
		out.Attrs["marker"] = string(l.Marker)
	}
	for item := l.FirstChild(); item != nil; item = item.NextSibling() {
		li := &Node{Type: "list_item"}
		// A task item's box is the first inline of its first block (goldmark's
		// task list extension); the item keeps whether it is ticked, and the
		// box is left out of the paragraph's text (walk).
		if first := item.FirstChild(); first != nil {
			if box, ok := first.FirstChild().(*extast.TaskCheckBox); ok {
				li.Attrs = map[string]any{"checked": box.IsChecked}
			}
		}
		for ch := item.FirstChild(); ch != nil; ch = ch.NextSibling() {
			b, err := p.block(ch)
			if err != nil {
				return nil, err
			}
			li.Content = append(li.Content, b)
		}
		if len(li.Content) == 0 || li.Content[0].Type != "paragraph" {
			return nil, ErrNotEditable
		}
		out.Content = append(out.Content, li)
	}
	return out, nil
}

func (p parser) table(t *extast.Table) (*Node, error) {
	out := &Node{Type: "table"}
	for row := t.FirstChild(); row != nil; row = row.NextSibling() {
		_, header := row.(*extast.TableHeader)
		r := &Node{Type: "table_row"}
		column := 0
		for cell := row.FirstChild(); cell != nil; cell = cell.NextSibling() {
			inline, err := p.inline(cell)
			if err != nil {
				return nil, err
			}
			typ := "table_cell"
			if header {
				typ = "table_header"
			}
			align := ""
			if column < len(t.Alignments) {
				switch t.Alignments[column] {
				case extast.AlignLeft:
					align = "left"
				case extast.AlignCenter:
					align = "center"
				case extast.AlignRight:
					align = "right"
				}
			}
			r.Content = append(r.Content, &Node{Type: typ, Attrs: map[string]any{"colspan": 1, "rowspan": 1, "colwidth": nil, "align": align}, Content: inline})
			column++
		}
		out.Content = append(out.Content, r)
	}
	return out, nil
}

// inline reads a block's inline content: text with its marks, and breaks.
func (p parser) inline(n ast.Node) ([]*Node, error) {
	var out []*Node
	shortcodes.MatchSpans(n)
	err := p.walk(n, nil, &out)
	return out, err
}

func (p parser) walk(n ast.Node, marks []Mark, out *[]*Node) error {
	// A mark opened inside this node by inline HTML (<u>) must close inside
	// it too, or it would not be written back where it was.
	depth := len(marks)
	var run strings.Builder
	flush := func() error {
		if run.Len() == 0 {
			return nil
		}
		nodes, err := p.textNodes(run.String(), &marks)
		if err != nil {
			return err
		}
		*out = append(*out, nodes...)
		run.Reset()
		return nil
	}
	for ch := n.FirstChild(); ch != nil; ch = ch.NextSibling() {
		switch node := ch.(type) {
		case *extast.TaskCheckBox:
			// Kept by its list item (list), not as text.
			if ch != n.FirstChild() {
				return ErrNotEditable
			}
		case *ast.Text:
			run.Write(node.Segment.Value(p.src))
			if node.HardLineBreak() {
				// A hard break keeps the form it was written in: a backslash,
				// which CommonMark defines and which survives an editor that
				// trims whitespace, or two spaces, which a file may already use.
				if err := flush(); err != nil {
					return err
				}
				br := &Node{Type: "hard_break", Marks: append([]Mark(nil), marks...)}
				if stop := node.Segment.Stop; stop >= len(p.src) || p.src[stop] != '\\' {
					br.Attrs = map[string]any{"form": "spaces"}
				}
				*out = append(*out, br)
			}
			if node.SoftLineBreak() {
				if err := flush(); err != nil {
					return err
				}
				*out = append(*out, &Node{Type: "soft_break"})
			}
		case *ast.String:
			run.Write(node.Value)
		case *ast.Emphasis:
			if err := flush(); err != nil {
				return err
			}
			mark := Mark{Type: "em"}
			if node.Level == 2 {
				mark.Type = "strong"
			}
			if !p.starred(node) {
				return ErrNotEditable
			}
			if err := p.walk(node, withMark(marks, mark), out); err != nil {
				return err
			}
		case *extast.Strikethrough:
			if err := flush(); err != nil {
				return err
			}
			if err := p.walk(node, withMark(marks, Mark{Type: "strike"}), out); err != nil {
				return err
			}
		case *ast.CodeSpan:
			if err := flush(); err != nil {
				return err
			}
			var code strings.Builder
			for c := node.FirstChild(); c != nil; c = c.NextSibling() {
				if t, ok := c.(*ast.Text); ok {
					code.Write(t.Segment.Value(p.src))
				}
			}
			*out = append(*out, &Node{Type: "text", Text: code.String(), Marks: withMark(marks, Mark{Type: "code"})})
		case *ast.Link:
			if err := flush(); err != nil {
				return err
			}
			if len(node.Title) > 0 {
				return ErrNotEditable
			}
			link := Mark{Type: "link", Attrs: map[string]any{"href": string(node.Destination), "title": nil}}
			if raw, ok := attrblock.Raw(node); ok {
				link.Attrs["attributes"] = raw
			}
			if err := p.walk(node, withMark(marks, link), out); err != nil {
				return err
			}
		case *extast.FootnoteLink:
			if err := flush(); err != nil {
				return err
			}
			value, _ := node.AttributeString("data-footnote-ref")
			label, ok := value.(string)
			if !ok || !footnotes.ValidLabel(label) {
				return ErrNotEditable
			}
			*out = append(*out, &Node{Type: "footnote_ref", Attrs: map[string]any{"label": label, "number": p.notes[label]}, Marks: marks})
		case *ast.RawHTML:
			// Underlining is the one piece of inline HTML the documents use, as
			// <u> and </u> around a run of text.
			var tag strings.Builder
			for i := 0; i < node.Segments.Len(); i++ {
				seg := node.Segments.At(i)
				tag.Write(seg.Value(p.src))
			}
			if err := flush(); err != nil {
				return err
			}
			switch tag.String() {
			case "<u>":
				marks = withMark(marks, Mark{Type: "underline"})
			case "</u>":
				if len(marks) == 0 || marks[len(marks)-1].Type != "underline" {
					return ErrNotEditable
				}
				marks = marks[:len(marks)-1]
			default:
				return ErrNotEditable
			}
		case *review.Inline:
			if err := flush(); err != nil {
				return err
			}
			*out = append(*out, &Node{Type: "critic", Attrs: map[string]any{"src": node.Mark.Raw, "kind": string(node.Mark.Kind), "html": node.HTML, "cellSafe": review.CellSafe(node.Mark.Raw)}, Marks: append([]Mark(nil), marks...)})
		case *shortcodes.Inline:
			// Supported paired spans become editable marks. Other shortcodes
			// retain their source or use their declared inline atom.
			if err := flush(); err != nil {
				return err
			}
			if hosted, ok := shortcodes.HostSpan(node); ok {
				// A span the host draws is a mark that keeps its opening
				// as written, so the words inside stay rich text.
				if node.Closing {
					if len(marks) == 0 || marks[len(marks)-1].Type != "host_span" || marks[len(marks)-1].Attrs["name"] != hosted {
						return ErrNotEditable
					}
					marks = marks[:len(marks)-1]
				} else {
					marks = withMark(marks, Mark{Type: "host_span", Attrs: map[string]any{"name": hosted, "open": node.Raw}})
				}
				continue
			}
			name, value, ok := shortcodes.Span(node)
			if !ok {
				// A shortcode that stands in the line on its own, keys or a
				// status label, is one piece of the line, written back as it
				// was and changed through its form.
				if shortcodes.IsInlineAtom(node) {
					*out = append(*out, &Node{Type: "shortcode", Attrs: map[string]any{"src": node.Raw, "html": shortcodes.InlineHTMLWithMacros(node.Raw, p.registry)}, Marks: append([]Mark(nil), marks...)})
					continue
				}
				return ErrNotEditable
			}
			markType := ""
			switch name {
			case "color", "colour":
				markType = "color"
			case "class":
				markType = "class"
			case "mark", "sup", "sub":
				markType = name
			case "no-export":
				markType = "no_export"
			default:
				return ErrNotEditable
			}
			if node.Closing {
				if len(marks) == 0 || marks[len(marks)-1].Type != markType {
					return ErrNotEditable
				}
				marks = marks[:len(marks)-1]
			} else if markType == "mark" || markType == "sup" || markType == "sub" || markType == "no_export" {
				// These take no arguments, so there is no spelling to keep.
				marks = withMark(marks, Mark{Type: markType})
			} else {
				// The spelling used is kept, so the text writes back as it was.
				marks = withMark(marks, Mark{Type: markType, Attrs: map[string]any{"value": value, "name": name}})
			}
		case *ast.AutoLink:
			if err := flush(); err != nil {
				return err
			}
			// A bare address, a www. one or an email address, which GitHub's
			// Markdown makes a link, is written back as its text; Parse's
			// check that the part writes back as it was turns away one
			// written between < and >.
			url := string(node.URL(p.src))
			label := string(node.Label(p.src))
			if node.AutoLinkType == ast.AutoLinkEmail && !strings.HasPrefix(url, "mailto:") {
				url = "mailto:" + url
			}
			link := Mark{Type: "link", Attrs: map[string]any{"href": url, "title": nil, "auto": true}}
			*out = append(*out, &Node{Type: "text", Text: label, Marks: withMark(marks, link)})
		default:
			return ErrNotEditable
		}
	}
	if err := flush(); err != nil {
		return err
	}
	if len(marks) != depth {
		return ErrNotEditable
	}
	return nil
}

// starred reports whether emphasis is written with asterisks, the only form
// written back.
func (p parser) starred(e *ast.Emphasis) bool {
	first := e.FirstChild()
	if first == nil {
		return false
	}
	t, ok := first.(*ast.Text)
	if !ok {
		off, ok2 := firstText(e)
		if !ok2 {
			// Emphasis around a shortcode alone has no text to find its
			// delimiter by; Parse's check that the part writes back as it
			// was read turns away anything not written with asterisks.
			return true
		}
		// Code-span text starts after the opening backticks and may also
		// omit one padding space. Find the emphasis delimiter before them.
		leading := first
		for {
			if _, nested := leading.(*ast.Emphasis); !nested {
				break
			}
			leading = leading.FirstChild()
		}
		if _, code := leading.(*ast.CodeSpan); code {
			if off > 0 && p.src[off-1] == ' ' {
				off--
			}
			for off > 0 && p.src[off-1] == '`' {
				off--
			}
		}
		return off >= e.Level && p.src[off-1] == '*'
	}
	off := t.Segment.Start
	return off >= e.Level && p.src[off-1] == '*'
}

func firstText(n ast.Node) (int, bool) {
	for ch := n.FirstChild(); ch != nil; ch = ch.NextSibling() {
		if t, ok := ch.(*ast.Text); ok {
			return t.Segment.Start, true
		}
		if off, ok := firstText(ch); ok {
			return off, true
		}
	}
	return 0, false
}

func withMark(marks []Mark, m Mark) []Mark {
	out := append([]Mark(nil), marks...)
	return append(out, m)
}

// textNodes reads a run of source text as a text node. The text is shown
// as the page shows it, without its Markdown escapes and with its entity
// references read; Serialize puts back the escapes it needs.
func (p parser) textNodes(raw string, marks *[]Mark) ([]*Node, error) {
	return []*Node{{Type: "text", Text: unescape(raw), Marks: *marks}}, nil
}

// entityRe is an HTML entity or numeric character reference as CommonMark
// reads one in text: a name, or a decimal or hexadecimal number, between
// & and ;.
var entityRe = regexp.MustCompile(`^&(?:#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6}|[A-Za-z][A-Za-z0-9]{1,31});`)

// unescape removes the backslash from a Markdown escape and reads each
// entity reference as the character it stands for. A name HTML does not
// know is left as written, as CommonMark leaves it.
func unescape(s string) string {
	if !strings.ContainsAny(s, `\&`) {
		return s
	}
	var b strings.Builder
	for i := 0; i < len(s); i++ {
		if s[i] == '\\' && i+1 < len(s) && isEscapable(s[i+1]) {
			i++
		} else if s[i] == '&' {
			if ref := entityRe.FindString(s[i:]); ref != "" {
				if ch := html.UnescapeString(ref); ch != ref {
					b.WriteString(ch)
					i += len(ref) - 1
					continue
				}
			}
		}
		b.WriteByte(s[i])
	}
	return b.String()
}

// isEscapable says whether a backslash before c is an escape: CommonMark
// lets any ASCII punctuation character be escaped.
func isEscapable(c byte) bool {
	return strings.IndexByte("!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~", c) >= 0
}

// Serialize writes an editor's document as Markdown: ATX headings,
// "-" bullets, "1." numbering, ** and * emphasis, ~~ strikethrough, and
// tables with "| --- |" rules.
func Serialize(doc *Node) (string, error) {
	if doc == nil || doc.Type != "doc" {
		return "", errors.New("not an editor's document")
	}
	var parts []string
	for _, b := range doc.Content {
		if b == nil {
			continue
		}
		s, err := blockText(b)
		if err != nil {
			return "", err
		}
		parts = append(parts, s)
	}
	return strings.Join(parts, "\n\n"), nil
}

func serializeBlock(n *Node, indent string) (string, error) {
	switch n.Type {
	case "paragraph":
		spaces := map[int]bool{}
		s, err := serializeInline(n.Content, false, spaces)
		if err != nil {
			return "", err
		}
		lines := strings.Split(s, "\n")
		for i, line := range lines {
			// A break written as two spaces keeps them, which escapeLineStart
			// would take off the end of a line.
			if spaces[i] {
				lines[i] = escapeLineStart(line) + "  "
			} else {
				lines[i] = escapeLineStart(line)
			}
		}
		// A paragraph that starts as a link reference definition, whose
		// label may run over several lines, would be taken out of the text.
		if s := strings.Join(lines, "\n"); definitionStart.MatchString(s) {
			lines[0] = `\` + lines[0]
		}
		last := len(lines) - 1
		if at, _, looks := attrblock.TrailingDirection(lines[last]); looks {
			brace := at + strings.Index(lines[last][at:], "{")
			lines[last] = lines[last][:brace] + `\` + lines[last][brace:]
		}
		if raw := blockAttr(n.Attrs); raw != "" {
			if _, ok := attrblock.Direction(raw); ok {
				lines[last] = strings.TrimLeft(lines[last]+" {"+raw+"}", " ")
			}
		}
		return strings.Join(lines, "\n"+indent), nil
	case "heading":
		level := intAttr(n, "level", 1)
		if level < 1 || level > 6 {
			return "", fmt.Errorf("a heading's level is 1 to 6, not %d", level)
		}
		s, err := serializeInline(n.Content, false, nil)
		if err != nil {
			return "", err
		}
		title := escapeHeading(strings.ReplaceAll(s, "\n", " "))
		if at, _, looks := attrblock.Trailing(title); looks {
			brace := at + strings.Index(title[at:], "{")
			title = title[:brace] + `\` + title[brace:]
		}
		if raw := blockAttr(n.Attrs); raw != "" {
			title = strings.TrimLeft(title+" {"+raw+"}", " ")
		}
		return strings.Repeat("#", level) + " " + title, nil
	case "bullet_list", "ordered_list":
		return serializeList(n, indent)
	case "table":
		return serializeTable(n)
	case "footnote":
		return footnoteText(n)
	case "blockquote":
		var blocks []string
		for _, child := range n.Content {
			value, err := serializeBlock(child, "")
			if err != nil {
				return "", err
			}
			blocks = append(blocks, value)
		}
		lines := strings.Split(strings.Join(blocks, "\n\n"), "\n")
		for i, line := range lines {
			if line == "" {
				lines[i] = ">"
			} else {
				lines[i] = "> " + line
			}
		}
		return strings.Join(lines, "\n"+indent), nil
	}
	return "", fmt.Errorf("a %s cannot be written as Markdown here", n.Type)
}

func serializeList(n *Node, indent string) (string, error) {
	tight, _ := n.Attrs["tight"].(bool)
	order := intAttr(n, "order", 1)
	var items []string
	bullet := "-"
	if m, _ := n.Attrs["marker"].(string); m == "*" || m == "+" {
		bullet = m
	}
	i := -1
	for _, item := range n.Content {
		if item == nil {
			continue
		}
		i++
		marker := bullet + " "
		if n.Type == "ordered_list" {
			marker = strconv.Itoa(order+i) + ". "
		}
		inner := indent + strings.Repeat(" ", len(marker))
		// A task item's box goes before its first block's text.
		box := ""
		if checked, ok := item.Attrs["checked"].(bool); ok {
			box = "[ ] "
			if checked {
				box = "[x] "
			}
		}
		var blocks []string
		for _, b := range item.Content {
			if b == nil {
				continue
			}
			s, err := serializeBlock(b, inner)
			if err != nil {
				return "", err
			}
			if len(blocks) == 0 {
				// An item whose text starts "[ ] " or "[x] " is a checklist
				// item, as it is when typed in the source, so its bracket is
				// not escaped.
				if box == "" && b.Type == "paragraph" && taskStart.MatchString(s) {
					s = s[1:]
				}
				blocks = append(blocks, indent+marker+box+s)
			} else {
				blocks = append(blocks, inner+strings.TrimLeft(s, " "))
			}
		}
		sep := "\n"
		if !tight {
			sep = "\n\n"
		}
		items = append(items, strings.Join(blocks, sep))
	}
	if tight {
		return strings.Join(items, "\n"), nil
	}
	return strings.Join(items, "\n\n"), nil
}

func serializeTable(n *Node) (string, error) {
	var lines []string
	var alignment []string
	for _, row := range n.Content {
		if row == nil {
			continue
		}
		var line strings.Builder
		cells := 0
		for _, cell := range row.Content {
			if cell == nil {
				continue
			}
			cells++
			if intAttr(cell, "colspan", 1) != 1 || intAttr(cell, "rowspan", 1) != 1 {
				return "", fmt.Errorf("GFM tables cannot contain merged cells")
			}
			align, _ := cell.Attrs["align"].(string)
			if align != "" && align != "left" && align != "center" && align != "right" {
				return "", fmt.Errorf("invalid table column alignment %q", align)
			}
			if len(lines) == 0 {
				alignment = append(alignment, align)
			} else if cells > len(alignment) || alignment[cells-1] != align {
				return "", fmt.Errorf("table column alignment must agree across rows")
			}
			s, err := serializeInline(cell.Content, true, nil)
			if err != nil {
				return "", err
			}
			// An empty cell is written "| |".
			line.WriteString("| ")
			if s != "" {
				line.WriteString(s)
				line.WriteString(" ")
			}
		}
		line.WriteString("|")
		if cells != len(alignment) {
			return "", fmt.Errorf("GFM table rows must have the same number of cells")
		}
		first := len(lines) == 0
		lines = append(lines, line.String())
		if first {
			var rule strings.Builder
			for _, align := range alignment {
				value := "---"
				switch align {
				case "left":
					value = ":---"
				case "center":
					value = ":---:"
				case "right":
					value = "---:"
				}
				rule.WriteString("| " + value + " ")
			}
			rule.WriteString("|")
			lines = append(lines, rule.String())
		}
	}
	return strings.Join(lines, "\n"), nil
}

func intAttr(n *Node, key string, def int) int {
	switch v := n.Attrs[key].(type) {
	case int:
		return v
	case float64:
		return int(v)
	}
	return def
}

// markOrder is the order marks are opened in, outermost first.
var markOrder = []string{"no_export", "host_span", "class", "color", "mark", "sup", "sub", "link", "strong", "em", "underline", "strike", "code"}

func delimiters(m Mark) (string, string) {
	switch m.Type {
	case "strong":
		return "**", "**"
	case "em":
		return "*", "*"
	case "underline":
		return "<u>", "</u>"
	case "color":
		v, _ := m.Attrs["value"].(string)
		name, _ := m.Attrs["name"].(string)
		if name != "colour" {
			name = "color"
		}
		return "{{" + name + ":" + strings.ReplaceAll(strings.TrimSpace(v), "}", "") + "}}", "{{/" + name + "}}"
	case "class":
		v, _ := m.Attrs["value"].(string)
		return "{{class:" + strings.ReplaceAll(strings.TrimSpace(v), "}", "") + "}}", "{{/class}}"
	case "mark", "sup", "sub":
		return "{{" + m.Type + "}}", "{{/" + m.Type + "}}"
	case "no_export":
		return "{{no-export}}", "{{/no-export}}"
	case "host_span":
		name, _ := m.Attrs["name"].(string)
		written, _ := m.Attrs["open"].(string)
		open, ok := shortcodes.HostSpanOpen(name, written)
		if !ok {
			return "", ""
		}
		return open, "{{/" + name + "}}"
	case "strike":
		return "~~", "~~"
	case "link":
		if isAuto(m) {
			return "", ""
		}
		href, _ := m.Attrs["href"].(string)
		if raw := blockAttr(m.Attrs); raw != "" {
			return "[", "](" + href + "){" + raw + "}"
		}
		return "[", "](" + href + ")"
	}
	return "", ""
}

// blockAttr returns the attribute block a heading or a link keeps, as the
// text between its braces, or nothing when it has none or the text is not a
// block. An editor could send any text here, and only a block is written.
func blockAttr(attrs map[string]any) string {
	raw, _ := attrs["attributes"].(string)
	if _, ok := attrblock.Parse(raw); !ok || strings.ContainsAny(raw, "{}\r\n") {
		return ""
	}
	return raw
}

// isAuto reports whether a link is a bare URL, written as the URL itself.
func isAuto(m Mark) bool {
	auto, _ := m.Attrs["auto"].(bool)
	return m.Type == "link" && auto
}

// serializeInline writes inline content, opening and closing marks around
// runs of nodes that share them.
// A hard break read as two spaces is written as two spaces. When spaces is not nil, the number of each line that ends in one is
// put in it, so that the paragraph's writer, which trims the end of every line, can give those lines their spaces back. Nothing
// in the text is used to mark them.
func serializeInline(nodes []*Node, cell bool, spaces map[int]bool) (string, error) {
	var b strings.Builder
	var open []Mark
	has := func(marks []Mark, m Mark) bool {
		for _, x := range marks {
			if sameMark(x, m) {
				return true
			}
		}
		return false
	}
	pending := ""
	// afterLink says the last thing written closed a link, so braces
	// written next would be read as its attribute block.
	afterLink := false
	flush := func() {
		if pending != "" {
			afterLink = false
		}
		b.WriteString(pending)
		pending = ""
	}
	closeTo := func(keep int) {
		for len(open) > keep {
			// Whitespace inside an exclusion must stay excluded. Moving it
			// past this delimiter would introduce spaces into exported text.
			if open[len(open)-1].Type == "no_export" {
				flush()
			}
			_, end := delimiters(open[len(open)-1])
			b.WriteString(end)
			afterLink = open[len(open)-1].Type == "link" && !isAuto(open[len(open)-1])
			open = open[:len(open)-1]
		}
	}
	// Markdown does not read "** bold**" or "**bold **" as emphasis: a
	// delimiter run with a space on its inner side neither opens nor
	// closes. So spaces at the start of text that opens marks are written
	// before the marks open, and spaces at the end of text are held in
	// pending until it is known whether marks close after them, and then
	// written after the closing delimiters.
	for at, n := range nodes {
		// A text node with no text is not one ProseMirror makes, and would
		// write a pair of delimiters around nothing.
		if n == nil || (n.Type == "text" && n.Text == "") {
			continue
		}
		marks := sortedMarks(n.Marks)
		var code, auto bool
		var outer []Mark
		for _, m := range marks {
			if m.Type == "code" {
				code = true
			} else {
				auto = auto || isAuto(m)
				outer = append(outer, m)
			}
		}
		// Keep the open marks this node shares, from the outside in.
		keep := 0
		for keep < len(open) && keep < len(outer) && sameMark(open[keep], outer[keep]) {
			keep++
		}
		closeTo(keep)
		flush()
		if len(outer) > 0 && outer[0].Type == "no_export" && !has(open, outer[0]) {
			start, _ := delimiters(outer[0])
			b.WriteString(start)
			open = append(open, outer[0])
		}
		// Plain text is escaped whole, so each character is escaped for
		// what really stands beside it, and its spaces are then split off.
		var body string
		if n.Type == "text" && !code && !auto {
			esc := escapeText(n.Text, cell, neighbour(nodes, at, at-1), neighbour(nodes, at, at+1))
			if _, _, looks := attrblock.Leading(esc); afterLink && looks {
				esc = `\` + esc
			}
			afterLink = false
			body = strings.TrimLeft(esc, " \t")
			b.WriteString(esc[:len(esc)-len(body)])
			if body == "" {
				// Only spaces: nothing for marks to hold, so none open.
				continue
			}
		}
		afterLink = false
		for _, m := range outer[keep:] {
			if has(open, m) {
				continue
			}
			start, _ := delimiters(m)
			b.WriteString(start)
			open = append(open, m)
		}
		switch n.Type {
		case "text":
			if code {
				b.WriteString(codeSpan(n.Text))
			} else if auto {
				b.WriteString(n.Text)
			} else {
				trimmed := strings.TrimRight(body, " \t")
				// A backslash left last would escape a closing delimiter
				// written after it, so its space stays where it is.
				if strings.HasSuffix(trimmed, `\`) {
					trimmed = body
				}
				b.WriteString(trimmed)
				pending = body[len(trimmed):]
			}
		case "soft_break":
			if cell {
				b.WriteString(" ")
			} else {
				b.WriteString("\n")
			}
		case "hard_break":
			if cell {
				b.WriteString(" ")
			} else if stringAttr(n, "form") == "spaces" {
				if spaces != nil {
					spaces[strings.Count(b.String(), "\n")] = true
				}
				b.WriteString("  \n")
			} else {
				b.WriteString("\\\n")
			}
		case "shortcode":
			b.WriteString(stringAttr(n, "src"))
		case "critic":
			raw := stringAttr(n, "src")
			if cell && !review.CellSafe(raw) {
				return "", fmt.Errorf("a review mark with an unescaped pipe cannot be written in a table cell")
			}
			catalog, err := review.Scan(raw, 0)
			if err != nil || strings.ContainsAny(raw, "\r\n") || len(catalog.Marks) != 1 || len(catalog.Problems) != 0 || catalog.Marks[0].From != 0 || catalog.Marks[0].To != len(raw) {
				return "", fmt.Errorf("invalid inline review mark")
			}
			b.WriteString(raw)
		case "footnote_ref":
			label := stringAttr(n, "label")
			if !footnotes.ValidLabel(label) {
				return "", fmt.Errorf("invalid footnote label")
			}
			b.WriteString("[^" + label + "]")
		default:
			return "", fmt.Errorf("a %s cannot be written inline", n.Type)
		}
	}
	closeTo(0)
	flush()
	return b.String(), nil
}

func sameMark(a, b Mark) bool {
	if a.Type != b.Type {
		return false
	}
	switch a.Type {
	case "link":
		return a.Attrs["href"] == b.Attrs["href"] && isAuto(a) == isAuto(b) && blockAttr(a.Attrs) == blockAttr(b.Attrs)
	case "color", "class":
		return a.Attrs["value"] == b.Attrs["value"] && a.Attrs["name"] == b.Attrs["name"]
	case "host_span":
		return a.Attrs["open"] == b.Attrs["open"] && a.Attrs["name"] == b.Attrs["name"]
	}
	return true
}

func sortedMarks(marks []Mark) []Mark {
	var out []Mark
	for _, t := range markOrder {
		for _, m := range marks {
			if m.Type == t {
				out = append(out, m)
			}
		}
	}
	return out
}

// codeSpan writes code in a fence of backticks longer than any run inside
// it. A line end in the code is written as a space, which is how Markdown
// draws one inside a code span. Markdown takes one space off each end of
// code that starts and ends with one, so such code, and code that starts
// or ends with a backtick, is padded with a space at each end.
func codeSpan(s string) string {
	s = strings.NewReplacer("\r\n", " ", "\n", " ", "\r", " ").Replace(s)
	fence := "`"
	for strings.Contains(s, fence) {
		fence += "`"
	}
	spaced := strings.HasPrefix(s, " ") && strings.HasSuffix(s, " ") && strings.Trim(s, " ") != ""
	if strings.HasPrefix(s, "`") || strings.HasSuffix(s, "`") || spaced {
		return fence + " " + s + " " + fence
	}
	return fence + s + fence
}

// escapeText escapes the characters in text that Markdown would otherwise
// read as markup, so what a person types in Page view is what the page
// shows: a backslash before punctuation or at the end of the text (where
// what follows it is not known), asterisks, backticks and tildes, an
// underscore at a word's edge, a bracket that would close a link, a < that
// would open a tag, an & that would start an entity reference, the first
// brace of {{ (shortcodes are inserted through the menus and forms, never
// by typing), and in a table cell the pipe. A line end inside the text is
// written as a space, since ProseMirror keeps line breaks as nodes of
// their own. before and after are the characters written next to the text
// with no markup between (neighbour), or 0.
func escapeText(s string, cell bool, before, after rune) string {
	var b strings.Builder
	rs := []rune(s)
	for i, r := range rs {
		switch r {
		case '\n', '\r':
			b.WriteRune(' ')
			continue
		case '\\':
			if i+1 == len(rs) || rs[i+1] < 128 && isEscapable(byte(rs[i+1])) {
				b.WriteString(`\\`)
				continue
			}
		case '*', '`', '~':
			b.WriteRune('\\')
		case '{':
			critic := i+2 < len(rs) && (rs[i+1] == '+' && rs[i+2] == '+' || rs[i+1] == '-' && rs[i+2] == '-' || rs[i+1] == '~' && rs[i+2] == '~' || rs[i+1] == '>' && rs[i+2] == '>' || rs[i+1] == '=' && rs[i+2] == '=')
			if critic || i+1 < len(rs) && rs[i+1] == '{' || i+1 == len(rs) && strings.ContainsRune("{+-~>=", after) {
				b.WriteRune('\\')
			}
		case '&':
			if entityRe.MatchString(string(rs[i:min(len(rs), i+42)])) {
				b.WriteRune('\\')
			}
		case '[':
			// "[x]" would be a link wherever the document defines x, which
			// this text cannot see, so an opening bracket with a closing one
			// after it is escaped.
			if strings.ContainsRune(string(rs[i+1:]), ']') {
				b.WriteRune('\\')
			}
		case ']':
			// A bracket is plain text unless "](" or "][" would close a link.
			if i+1 < len(rs) && (rs[i+1] == '(' || rs[i+1] == '[') {
				b.WriteRune('\\')
			}
		case '_':
			wordBefore := i > 0 && isWord(rs[i-1]) || i == 0 && isWord(before)
			wordAfter := i+1 < len(rs) && isWord(rs[i+1]) || i+1 == len(rs) && isWord(after)
			if !(wordBefore && wordAfter) {
				b.WriteRune('\\')
			}
		case '<':
			if i+1 < len(rs) && (unicode.IsLetter(rs[i+1]) || rs[i+1] == '/' || rs[i+1] == '!' || rs[i+1] == '?') || autolinkAhead(rs[i+1:]) {
				b.WriteRune('\\')
			}
		case '|':
			if cell {
				b.WriteRune('\\')
			}
		}
		b.WriteRune(r)
	}
	return b.String()
}

// neighbour is the character of nodes[other] written beside nodes[at],
// its last before it or its first after it, when the two are text with the
// same marks but a bare address's link, which writes no delimiters, so
// nothing comes between them; otherwise 0.
func neighbour(nodes []*Node, at, other int) rune {
	if other < 0 || other >= len(nodes) || nodes[other] == nil || nodes[other].Type != "text" || nodes[other].Text == "" {
		return 0
	}
	plain := func(marks []Mark) []Mark {
		var out []Mark
		for _, m := range marks {
			if !isAuto(m) {
				out = append(out, m)
			}
		}
		return out
	}
	a, b := plain(nodes[at].Marks), plain(nodes[other].Marks)
	if len(a) != len(b) {
		return 0
	}
	for _, m := range a {
		found := false
		for _, n := range b {
			found = found || sameMark(m, n)
		}
		if !found || m.Type == "code" {
			return 0
		}
	}
	rs := []rune(nodes[other].Text)
	if other < at {
		return rs[len(rs)-1]
	}
	return rs[0]
}

// autolinkAhead says whether the text after a < could close an autolink:
// a > comes before any space, line end or other <.
func autolinkAhead(rs []rune) bool {
	for _, r := range rs {
		switch {
		case r == '>':
			return true
		case r == '<' || unicode.IsSpace(r):
			return false
		}
	}
	return false
}

func isWord(r rune) bool { return unicode.IsLetter(r) || unicode.IsDigit(r) }

var (
	// atxStart is the start of a line Markdown reads as a heading.
	atxStart = regexp.MustCompile(`^#{1,6}(?:[ \t]|$)`)
	// listStart is the start of a line Markdown reads as a list item: a
	// bullet, or a number of up to nine digits with . or ), then a space, a
	// tab or the line's end.
	listStart = regexp.MustCompile(`^(?:[-+*]|[0-9]{1,9}[.)])(?:[ \t]|$)`)
	// ruleLine is a line of only the characters that make a thematic break,
	// a setext heading's underline or a table's delimiter row.
	ruleLine = regexp.MustCompile(`^[-=+*_:|\\ \t]+$`)
	// definitionStart is the start of a link reference definition, which
	// Markdown takes out of the text.
	definitionStart = regexp.MustCompile(`^\[(?:[^\]\\]|\\.)*\]:`)
	// taskStart is a list item's escaped text that starts as a checklist
	// box: "\[ ] ", "\[x] " or "\[X] ", or the box alone.
	taskStart = regexp.MustCompile(`^\\\[[ xX]\](?: |$)`)
)

// escapeLineStart escapes one line of a paragraph, its first or one after
// a break, where it would be read as structure: a heading, a list item, a
// quote, a thematic break, a setext underline or a table's delimiter row.
// (A link reference definition is found on the whole paragraph, since it
// may only start one.) Spaces or a tab at the start, which Markdown would
// drop or read as an indented code block, are kept by writing the first as
// a character reference; those at the end are taken off (trimEnd).
func escapeLineStart(s string) string {
	s = trimEnd(s)
	if s == "" {
		return s
	}
	if s[0] == ' ' || s[0] == '\t' {
		return whitespaceRef(s[0]) + s[1:]
	}
	switch {
	case atxStart.MatchString(s), s[0] == '>':
		return `\` + s
	case listStart.MatchString(s):
		if s[0] == '-' || s[0] == '+' || s[0] == '*' {
			return `\` + s
		}
		i := strings.IndexAny(s, ".)")
		return s[:i] + `\` + s[i:]
	case ruleLine.MatchString(s) && strings.IndexByte("-=+:|", s[0]) >= 0:
		return `\` + s
	}
	return s
}

// trimEnd takes the spaces and tabs off the end of a line, which Markdown
// does not show and of which two or more would make a hard break. They
// are not written as character references, because a bare web address
// before them would take the reference into the address. A literal
// backslash left at the end, which would make a hard break, is escaped.
func trimEnd(s string) string {
	trimmed := strings.TrimRight(s, " \t")
	if len(trimmed) == len(s) {
		return s
	}
	if slashes := len(trimmed) - len(strings.TrimRight(trimmed, `\`)); slashes%2 == 1 {
		trimmed += `\`
	}
	return trimmed
}

// whitespaceRef is a space or a tab as a numeric character reference.
func whitespaceRef(c byte) string {
	if c == '\t' {
		return "&#9;"
	}
	return "&#32;"
}

// escapeHeading escapes a heading's text: spaces at its start, which the
// heading would drop, as a paragraph's line has them (escapeLineStart),
// and a run of # at its end after a space, which Markdown reads as the
// heading's closing sequence. Spaces at its end are taken off (trimEnd).
func escapeHeading(s string) string {
	s = trimEnd(s)
	if s == "" {
		return s
	}
	if s[0] == ' ' || s[0] == '\t' {
		s = whitespaceRef(s[0]) + s[1:]
	}
	run := len(s) - len(strings.TrimRight(s, "#"))
	if run > 0 {
		at := len(s) - run
		if at == 0 || s[at-1] == ' ' || s[at-1] == '\t' {
			s = s[:at] + `\` + s[at:]
		}
	}
	return s
}
