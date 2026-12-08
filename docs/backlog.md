# The team's backlog

This page lists the defects and gaps the yavc.app team has found and not yet fixed, so that they outlast the chat they were found in. The lead keeps it. An item is added when it is found, with where it came from, and removed by the pull request that fixes it. Larger designs and Paul's open questions live elsewhere: `docs/editor-follow-ups.md` and `docs/waiting-on-paul.md`.

## Docs and Editor, page view

- **Typing right-to-left text is not tested.** The right-to-left test reads a document and checks how it is drawn, printed and exported, and does not type Hebrew or Arabic into the page or the Text view. Left over from decision 155.
- **An undo in the page view sometimes takes back nothing.** In one of 60 WebKit runs of `test-docs-draft-notification.cjs` at 14 runs at once, after typing 12345678 into the page without a `take()` and pressing Ctrl+Z, the text still had 12345678. Not traced; it was seen once with the fix of decision 159 and before it was not told apart from the failures that fix removed. On 2026-11-14 I ran a copy of the test that read the text again two seconds after a result with nothing undone, 42 times in WebKit with 14 at once, on a build from before the settled-text read of #234, and it never showed the fault. The likeliest cause is that the first read came before the page's undo had reached the text, which #234 now waits for, so this stays open only until the test has run a few hundred times on main without it; if it shows again, the next step is to log the page's transactions and the Editor's history in the run that does it. Found by Yavc.App Builder on 2026-11-14.
- **In WebKit the Document view takes 19 to 24 seconds to settle on a long document with rows taller than a page.** With v0.2.89's Docs-only package in the one-page host, `test-document-settles.cjs` (merged into `test-document-layout-cycle.cjs` on 2026-11-29) settled Dinah's tall generator in 24 s and tall-box in 19 s in WebKit, against about 2 s in Chromium and Firefox and 2.3 s for ordinary rows in WebKit. It does reach a fixed point within the test's 60 s, so it is slow and not unsettled. Dinah and GK Companion run on Chromium (WebView2), so this is low priority, but it matters for Safari readers of the site. Found by Yavc.App Tester on 2026-11-14 (message 7623).

## Docs in another host's page


## Other applets


## Diagrams


## Firefox page loads that do not commit on the hosted runner (2026-11-28)

Cause found on 2026-11-28. On 2026-11-29 Paul chose to keep the header and leave the Firefox site job as a check that runs and does not gate (DESIGN.md decision 214), so nothing here waits on him now. The server sends `Cross-Origin-Opener-Policy: same-origin-allow-popups` (`internal/web/headers.go`), and Playwright's Firefox on the hosted runner sometimes stalls after the response arrives, at the point where that header makes a new page change browsing context group. In stress run 46134024974 every stalled navigation had sent its request and received status 200 within 35 ms, the server answered a second request in 8 ms, and nothing else held the port on the IPv6 loopback; 13 of 48 rounds failed. The same run with the header left out on a probe branch (run 46135461783) passed 51 of 51 rounds. The package tests are served without the header, which is why they never showed the fault. Whether Firefox as people install it stalls in the same way has not been tested. The choices are to keep the header and leave Firefox ungated, to leave the header out under a test flag, or to drop the header, and the header is a security promise, so the choice is Paul's. What follows is the record from before the cause was known. In Firefox on the hosted Linux runner about one page load in fifty does not commit within 30 seconds. It happens at every address tried (`localhost`, `docs.localhost`, `editor.localhost`, `diagrams.localhost`, `/applet/slides`), so a different site test fails in each run: four in run 46118294849 and two others in run 46125847628. Chromium and WebKit do not show it, and six loads of Docs in Firefox on Windows each fired their load event within 0.7 seconds. A stress run of 25 minutes on a probe branch (run 46127863568) reproduced it 14 times in loads that did nothing but open a page. The server writes no line for a request, so the logs do not say whether the request arrived. The next step is the same stress run with the server logging each request and Firefox's own network log switched on. Until the cause is fixed the Firefox site job runs and is not a gate (`.github/workflows/site-tests.yml`). The same stress run failed `test-vfs-consumers.cjs` in Firefox in every round, waiting for a load after the address became `?file=~/consumer.canvas`, which is a separate fault. Owner: Yavc.App Team Lead.

## Tests

- `test-files-dialogs.cjs` failed in CI without a cause in the logs. Look again when a run keeps its logs. `test-editor-visual-defaults.cjs` is repaired (see review.md, "Waits that ran once"); the same fault is in nine more tests, listed there.
- `test-docs-key-selection.cjs` fails in Firefox on a clean build of main (2026-11-14): after Click, End, Shift+Enter and typing in the Document view, the text the test typed is still on the page at line 41, where it waits for it to go. It passed in Firefox on an earlier build and in Chromium throughout, so it is intermittent. It has not been diagnosed.
- A table row with a table or a code block in a cell is not cut inside, in a host's flowing block, so such a row taller than a page cannot be cut; the page and print say so (decisions 173, 183 and 184). A cell with a list, tight or loose, is cut between its items. `rowBands` refuses `table` and `pre` in a cell, and cutting between the rows of a nested table would need gaps between rows of a table inside a cell.
- Split (decision 174): a program that moves the page's selection within half a second after the mirror set it is not mapped to the text, since the page reports its selection a moment late and that window stops the two from chasing each other. A way to tell the mirror's own report from another without a clock would remove the limit.

- PUDL's toolbar (`pudlToolbar.enhance`) has no teardown: each instance that has Docs draw its toolbar leaves a MutationObserver and a ResizeObserver connected after it is disposed (pudl-toolbar.js, found by the Tester on the read-only instance). Ask PUDL for `release(root)` or for `enhance` to return a disconnect, and then call it from Docs' destroy, and remove the exception for an editable instance from "A read-only instance" in docs/editing-settings-contract.md. A read-only instance does not use PUDL's toolbar, so it is not affected.
- **WebKit lays out one table of the synthetic note in more than one way.** The same markup, styles and fonts gave 93,200,146,162, then 108,200,146,147, then 93,200,146,162 again as unrelated layouts ran (and 127,200,146,141 on a Linux runner). The page keeps one of them, so a table in WebKit can show columns that differ from the table alone by up to 35 pixels. `scripts/test-document-layout-cycle.cjs` gives each table an allowance of 3 pixels plus the spread its own samples show. A reduced case would tell whether it is a WebKit fault.
- **On WebKit on Linux, one table of the synthetic note is drawn with columns its own layouts never give.** On load its first column is 175 where five layouts of the table alone give 93 to 160, and in the late-font step it stays at 153,246,178,171 where the table alone is 111,246,178,171. It happens on the CI runner only, never on Windows. Paul made Windows the target for now (2026-11-16), so on WebKit on Linux `test-document-layout-cycle.cjs` logs a table's columns as known instead of failing; equal columns and blocks running into a gap still fail there. The same applies to the page count after an edit and its undo: on main on 2026-11-29 one such table moved a page break (88 pages on load, 87 after the undo), so a changed page count that comes with changed columns is logged as known there, and one with no changed columns still fails. Remove the exemption when Linux is taken up again, since GK Companion has Linux users.

- **test-docs-export-name.cjs intermittently misses Firefox's DOCX download.** During PR 262's 2026-11-17 full package run on c39fbcb, Firefox timed out after 30 seconds waiting for export-docx; the unchanged package passed the complete named test in Chromium, Firefox and WebKit on the confirmation run (13 seconds). The original log is at %TEMP%/yavc-pudl108-package-logs/test-docs-export-name.cjs.log. The cause is not established.
- **Five Firefox regression tests timed out during the form-spacing review on 2026-11-23.** The site tests were test-content-dialogs.cjs, test-dialog-overhaul.cjs and test-editor-productivity.cjs; their original run is retained in `%TEMP%/yavc-spacing-site-firefox/`, and the complete unchanged confirmation passed all three in `%TEMP%/yavc-spacing-site-firefox-confirmation/`. The package tests were test-portable-workspace.cjs and test-portable-diagrams.cjs; the original logs are in `%TEMP%/yavc-spacing-package-original/`, and the complete unchanged confirmation passed both in Chromium, Firefox and WebKit in `%TEMP%/yavc-spacing-package-confirmation/`. The site failures occurred during navigation, and the package failures occurred before the Firefox editor became available. Their cause remains unexplained. Owner: Yavc.App Builder.

## Firefox timeout in test-preview-wide-table.cjs during the table-layout correction (2026-11-26)

Unexplained. The first local Firefox run of the rewritten `test-preview-wide-table.cjs` on branch `tables-follow-content` timed out after 50 seconds; the rerun on unchanged inputs passed in 39 seconds, and Chromium and WebKit passed first time. The first run's log was overwritten by the rerun, so the step that waited is not known. Watch the test's Firefox time in CI. Owner: Yavc.App Builder.

## WebKit failure of test-docs-structure.cjs on Linux, left open for v0.2.120 by Paul's decision (2026-11-26, closed in v0.2.121)

Open defect. On pull request 282, CI's WebKit run on Linux failed `test-docs-structure.cjs` three times on head 396a82f with "createTreeWalker root must be Node", and the same test passes on master in the same CI. The table correction therefore causes it, though the part responsible is not yet known. The test passes on Windows in Chromium, Firefox and WebKit. Paul decided on 2026-11-26 to release v0.2.120 with this check open because the correction works on Windows, where GK Companion draws with Chromium through WebView2. WebKit is also the macOS engine, so until the cause is known the failure may affect Mac users as well as Linux. On head 7ca4c00 the test reported what the page held: after the table was filled in, Ctrl+End and typing "See the site for details." produced no new paragraph after the table, and the page ended with the table. The likely cause is the new rule that makes a too-wide table on a reading page its own scrolling box (`display:block; overflow-x:auto` on the table), which may change where WebKit puts the caret at the end of the document. A CI run on a probe branch without that rule passed the WebKit check, which confirms the cause. The fix for v0.2.121 keeps the scrolling box only on pages that cannot be edited (Preview and the reading page); in Visual a too-wide table scrolls the pane sideways and the paragraphs still wrap at the pane. Closed: CI passed WebKit on pull request 283, released as v0.2.121 on 2026-11-26. Owner: Yavc.App Team Lead.

## Firefox timeouts in three table tests during the v0.2.122 check (2026-11-26)

Unexplained. On branch `table-cell-minimum`, local Windows Firefox runs timed out once each in `test-docs-structure.cjs` (waiting for the editor), `test-visual-table-columns.cjs` (loading the workspace lab) and `test-preview-wide-table.cjs`; each passed its single rerun on unchanged inputs. The first two logs were in `%TEMP%/yavc-package-test-logs/` before the reruns replaced them, and the site test's first log was overwritten by the next engine's run before it was read, so its failure message was not kept. Keep each first log before rerunning. Owner: Yavc.App Builder.

## Chromium timeout in test-document-styles.cjs on Linux during the v0.2.124 check (2026-11-27)

Unexplained. On pull request 286 (PUDL 0.110.1), CI's Chromium site run failed `test-document-styles.cjs` with "page.goto: Timeout 30000ms exceeded" after 33 seconds; the other 110 site tests passed. The test does not touch the launcher or menu bar, which are the only scripts the change replaces, and it passed locally on Windows Chromium on the same head. The first run's failed-step log is kept in `%TEMP%/pr286-site-run1.log`, and the single CI rerun on unchanged inputs passed on run 46001755109 before v0.2.124 was released. A passing rerun does not establish the cause. Owner: Yavc.App Builder.

## The Firefox release build does not show the page loads that do not commit (2026-11-28)

The page loads that do not commit were not seen in the Firefox release build. A probe drove the Firefox that the hosted runner has installed through geckodriver, by the W3C WebDriver commands New Session, New Window, Navigate To and Close Window, and opened each page in a new tab of one browser as the Playwright probe does. Both probes ran side by side in stress run 46143068434, against the same server with its `Cross-Origin-Opener-Policy` header in place. In 76 rounds of 16 page loads each, Playwright's Firefox 155.0 had a load that did not commit in 27 rounds, and the release build had none in 1216 loads. The release probe differs in three ways: its tabs share one browser context where Playwright makes a new one for each page, it waits for the page to be interactive where the Playwright probe waits for the commit, and it is driven by Marionette. So the fault has been shown only in Playwright's build, and nothing yet says that a person's Firefox stalls. The header was left as it is. What to do with the Firefox site job is still Paul's choice. Owner: Yavc.App Team Lead.

## Firefox loses the Diagrams page on reload on the hosted runner (2026-11-28)

`test-vfs-consumers.cjs` fails in Firefox on the hosted runner because the browser loses the page. When the Diagrams page is reloaded, the content process of Playwright's Firefox 155.0 exits on signal 11. `page.reload` then reports "Page crashed", or the reload commits and never reaches its load event. A probe that opens Diagrams, saves a canvas and reloads failed 16 of 41 rounds (run 46142140273), and the browser's own output has the line "process exited on signal 11" each time the crash is reported. No request is unfinished at that moment, and the old-format home plays no part, because a plain reload fails in the same way; the page does not hold its own load. The Editor page reloaded in the same rounds without a crash. It does not happen in Firefox on Windows. Not yet known: what on the Diagrams page the browser trips over (it loads the D2 engine and a language worker), and whether the Firefox release build does the same. The test is set aside in Firefox with this cause. Owner: Yavc.App Team Lead.

## Tests that failed in WebKit while the hosted runner was busy (2026-11-28)

On 28 November about a hundred jobs were queued at once, and four tests each failed once in WebKit on a pull request whose change they do not touch. Table 1 lists them. Each line is a first sighting with its log, and none has had a stress run yet.

**Table 1** *WebKit Failures Seen Once Under Load*

| Test | Pull request | Failure | Cause as far as known |
|---|---|---|---|
| `test-editor-view-toolbar.cjs` | 301 | Line 37: the View selector is still on the toolbar after a reload | Likely the reload comes before the asynchronous write of the setting (`config.js`, `save`); read from the code, with no log to show it |
| `test-custom-shortcodes.cjs` | 303 | Line 83: the changed shared definition is not drawn within 15 s | The open item above, "Unexplained WebKit shared-definition refresh timeout" |
| `test-document-furniture.cjs` | 303 | An assertion in the zoom phase | Not looked at |
| `test-document-layout-cycle.cjs` | 302 | Package test: a table's columns differ after an edit and its undo | The open item above, "WebKit lays out one table of the synthetic note in more than one way" |

*Note.* `test-document-typing-stability.cjs` failed in the same runs and is repaired by pull request 303.

## Chromium failure of test-content-dialogs.cjs, a Diagrams click that selected nothing (2026-11-29, test repaired in pull request 320)

A local Chromium run on Windows failed in the `shape-rename` step, and the hosted run of pull request 320 (run 46269287576) failed in `shape-move-into`. In both, no dialog opened within 20 s, and the local screenshot shows nothing selected, so the command had nothing to act on. The test clicked the first shape's hit rectangle with `force: true` straight after its dialog review, which changes the window size and the colour mode. A mode change makes d2.js draw the picture again after 50 ms: the place is `aria-busy` while the engine compiles, then its children are replaced, and canvas.js puts its hit layer back from a MutationObserver. With `force` Playwright skipped its check that the shape was the element under the pointer, so the cause was never shown.

A first repair clicked again when a click did not select, which the Software Director refused in review, since it accepts a lost click. The test now waits until the drawing in view is idle (not `aria-busy`, its layer in the page, shown and lying over the picture), clicks once without `force`, and requires that click to select. A connection drawn straight up and down has a box of zero width, which Playwright counts as not visible, so a connection is clicked at the middle of its path after the test checks that its hit path is the topmost element there. If the failure comes back, Playwright's own check or that assertion now says what covered the item.

Product question, for later: can a person's click on a Diagrams drawing be lost while the drawing is drawn again after a mode, colour theme or skin change, or after a resize? Reading the code, the old picture and its hit layer stay in place while the engine compiles, the layer is out of the page only between the swap and the MutationObserver's callback, and canvas.js follows the pointer on the place, so a press already under way is kept. That reading says a person should not meet it, but nothing has measured it, and the cause of the two test failures was not found.

## WebKit failure of test-document-layout-cycle.cjs, an edit not counted as a layout pass (2026-11-29, closed after a stress run)

The three-browser run on main at a2dc08b ([run 46272645533](https://github.com/paulmooreparks/yavc.app/actions/runs/46272645533)) failed in the WebKit package job, shard 2. In the document of rows taller than a page and long blocks (342 pages, first settled in 5582 ms), the test typed at the start of the document and waited 8 s for the layout pass counter to go up, and it did not. The page settled afterwards. pages.js raises the counter at the start of the pass that runs in the next animation frame after a change, so an edit that reached the document should be counted within a frame or two. The two likely explanations are that the typed text never reached the document or that the frame was held up for more than 8 s, and the log cannot tell them apart.

A one-hour WebKit stress run of the test on main ([run 46274138972](https://github.com/paulmooreparks/yavc.app/actions/runs/46274138972)) passed 11 of 11 rounds, so the failure was not reproduced and the item is closed under the rule for failures nobody can reproduce. The package tests have no set-aside list, so the test was not set aside. The failure message now says whether the typed text is in the document, the pass count before and after, and whether the cycle guard stopped the layout, so a repeat can be diagnosed from its log.

## WebKit failure of test-document-layout-cycle.cjs repeated, an edit not counted within 8 s (2026-11-30, fixed in the test)

The three-browser run on main at 88794b5 ([run 46383849922](https://github.com/paulmooreparks/yavc.app/actions/runs/46383849922)) failed in the WebKit package job, shard 2, in the same place as the item of 29 November above. The evidence added to the failure message after that item settles the cause. In the document of rows taller than a page and long blocks (342 pages), the typed text was in the document, the cycle guard had not stopped the layout, and the pass counter had gone from 3 to 15 by the time the 8 s wait gave up. The edit was laid out again, and the page then settled within the test's 60 s limit. The passes for so long a document kept WebKit busy past the fixed 8 s, so the wait could not see the counter in time.

The defect was in the test, which raced a fixed time. It now reads the counter after the page settles and fails if the edit was never counted, with the same evidence in its message. A true cycle still fails: settling needs 120 frames in a row with one arrangement, so a layout that keeps changing does not settle within 60 s, and a cycle that the guard stops fails on the guard's mark after the edit.

## Layout passes per edit on large documents in WebKit (2026-11-30, open)

In the run above, one 16-character edit at the start of a 342-page document took the pass counter from 3 to 15 in WebKit, and those passes kept the page busy for more than 8 s. That is not a cycle, since the page settled, but it may be a cost a person feels while typing in a long document. Measure layout passes and time per edit on the large documents of `test-document-layout-cycle.cjs` in each browser, and decide whether passes for consecutive keystrokes should be merged. The Software Director asked for this item and said it is not for the release of 30 November.

## Firefox site job: a page that never fires its load event (2026-11-30, closed after a stress run)

The Firefox site job failed in each of the last three three-browser runs on main, and each failure is a `page.goto` that timed out after 30 s waiting for the page's load event. Table 2 lists them. Because two different tests fail with the same timeout, the cause is more likely in the job, the runner's Firefox or the way the server answers Firefox than in either test. The Firefox site job does not gate a release, so no release waited for it.

**Table 2** *Firefox Site Failures in the Three-Browser Runs on Main*

| Run | For | Test | Page that did not load |
|---|---|---|---|
| [46314999902](https://github.com/paulmooreparks/yavc.app/actions/runs/46314999902) | v0.2.128 | `test-canvas-embed.cjs` | `http://editor.localhost/`, the second page in the context |
| [46383849922](https://github.com/paulmooreparks/yavc.app/actions/runs/46383849922) | first run for v0.2.129 | `test-canvas-embed.cjs` | `http://docs.localhost/`, the second page in the context |
| [46393093094](https://github.com/paulmooreparks/yavc.app/actions/runs/46393093094) | v0.2.129 | `test-footnote-continuations.cjs` | `http://localhost/applet/docs`, the first page of the test |

*Note.* The ports are left out. Each test runs against its own fresh server.

The one-hour Firefox stress run of both tests ([run 46410287521](https://github.com/paulmooreparks/yavc.app/actions/runs/46410287521)) passed 209 of 209 rounds without reproducing the hosted timeout. The item is closed under the one-hour stress rule. The cause remains unknown, and this closure makes no repair claim.

In two Windows timeouts using Firefox 155.0 with Playwright 1.63.0, the first page of a fresh context committed, all 78 recorded requests finished, and neither DOMContentLoaded nor load was reported. These observations have not been tied to the hosted failures or to the 28 November COOP fault; the comparison and its limits are recorded in the [PR 328 evidence comment](https://github.com/paulmooreparks/yavc.app/pull/328#issuecomment-7333773442).

## Chromium failure of test-hard-break.cjs on main (2026-11-15, closed 2026-12-08 after hosted passes)

On 15 November `test-hard-break.cjs` failed in Chromium on main at the step "an edit beside a two-space break keeps its form" (line 28). The 25 s default timeout ended the wait for a paragraph that contains "Gamma", so the Document view did not show it. It failed the same way on 8c93e32 and on f9a7b55 (v0.2.98), in two runs on each build, and it was never traced. The test stayed on the site list, and the hosted three-browser runs on main now pass it in every browser (Table 3). The fault was most likely removed by a later change to the Document view, but nobody has found which one. If the step fails again, this record and the two builds above are where to start.

**Table 3** *Hosted Three-Browser Runs on Main That Passed test-hard-break.cjs*

| Run | Started by | Commit | Chromium | Firefox | WebKit |
|---|---|---|---|---|---|
| [47658831754](https://github.com/paulmooreparks/yavc.app/actions/runs/47658831754) | hand, 2026-12-06 | be682e0 | 7 s | 11 s | 10 s |
| [47718916478](https://github.com/paulmooreparks/yavc.app/actions/runs/47718916478) | nightly, 2026-12-06 | be682e0 | 7 s | 9 s | 9 s |
| [47987314267](https://github.com/paulmooreparks/yavc.app/actions/runs/47987314267) | hand, 2026-12-08 | 838378b | 8 s | 10 s | 9 s |

*Note.* The times are each browser's run of the test as the job log reports it.
