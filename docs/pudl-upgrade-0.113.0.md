# PUDL 0.113.0 integration

The team lead took PUDL 0.113.0 on 2026-11-29, handed over by the PUDL Team Lead after the Software Director merged PUDL pull request 65. It brings the changes of 0.112.1 and 0.112.2 as well, since yavc.app last took 0.112.0. Tag `v0.113.0` is the annotated tag object `c2dfa5f0a8383f4dfc2f970d0bbac0d38b4d98c9`, which resolves to commit `922d8b06b172f329a6d57a4ab3e75bcf33623234`. The downloaded archive's SHA-256 is `d03165583acdc7f43c024a773b6643f9f92bbdba3cc05fb248f482740666e3cb` and the distribution manifest's is `212d30d42dcf36bb89509e4b08d1bcded8bd9c73d3cd88c3946cda22b5afd50c`, the values the PUDL Team Lead gave. Both attestations verify with `gh attestation verify` at that commit. They were made by the run on `main`, not on the tag, so they are checked with `--source-digest` and not `--source-ref`.

All 199 distribution paths match the manifest, and every file matched its byte count, SHA-256 and SHA-384 integrity value before replacement. The whole distribution replaces `web/pudl` together. Three files are new, `pudl-settle.js` with its minified copy and source map, and 30 others differ from 0.112.0 together with their minified copies and maps. No file was removed. `pudl-0.113.0.json` supplies provenance and file hashes to the distribution test and the release-record builder.

The changes that reach yavc.app are listed in Table 1.

**Table 1** *PUDL Changes Since 0.112.0 and What They Mean for yavc.app*

| PUDL change | Effect on yavc.app |
|---|---|
| Back and Forward no longer reload a page that has no regions (0.112.2) | `test-launcher.cjs` waited for that reload after closing About and after Back, and timed out. It now waits for the address and checks that the page was kept. start.js already restores the launcher in its `popstate` listener, as PUDL asks. |
| A background window is activated on pointer release, not press (0.112.2) | No change needed. |
| A skin is admitted only when its stylesheet loaded (0.112.2) | No change needed. yavc.app serves PUDL's own skin files from `pudl-skins.json` and compiles none of its own. |
| The optional settled signal, `pudl-settle.js` (0.112.2) | Not loaded yet. The tests could wait on it later in place of their own frame counting. |
| The launcher focuses the first enabled application when it opens (0.113.0) | No change needed. Typing a character moves to the search field, so the launcher's search still works from the keyboard. `test-launcher`, `test-start`, `test-late-focus` and `test-desktop-preferences` pass. |
| Dock strips fold their labels before scrolling (0.113.0) | No change needed. |

*Note.* PUDL's Firefox issues 43 and 44 and its issue 50 are closed, and PUDL's changelog says the Firefox adoption restriction no longer applies, so the warning carried by the release notes since `pudl-upgrade-0.110.0.md` is dropped.

The local check was `bash scripts/check.sh --since HEAD`, the distribution test, and in Chromium `test-launcher`, `test-start`, `test-desktop-preferences`, `test-docs-menu-startup`, `test-context-edit`, `test-selection-scroll`, `test-late-focus`, `test-command-toolbar` and `test-content-dialogs`, all of which pass. The hosted run on the pull request is the gate, and the three-browser run on main comes before the tag.
