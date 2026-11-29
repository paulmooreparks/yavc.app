# PUDL 0.113.1 integration

The team lead took PUDL 0.113.1 on 2026-11-30, after Paul approved it for the release after v0.2.128 (Software Director, message 14821). Dinah and GK Companion already run it. Tag `v0.113.1` is the annotated tag object `4aa6b02bcbe7020f06adfa831ed9c845f68f9061`, which resolves to commit `473fedf364b282743de018e97ec080d526b59716`. The downloaded archive's SHA-256 is `da76018db72b4cdd1b4a1bc0d05967e8ed17c499ab2a0ff9b7eb8eea628bee8d` and the distribution manifest's is `b35eccde56169f22684092fecf1a5bac8ab4509eb9545e8ffd1cff4b3e3038f6`. Both match the digests GitHub reports for the release assets. Both attestations verify with `gh attestation verify` at that commit, checked with `--source-digest` because, as with 0.113.0, they were made by the run on `main`.

All 199 distribution paths match the manifest, and every file matched its byte count, SHA-256 and SHA-384 integrity value before replacement. The whole distribution replaces `web/pudl` together. Four files differ from 0.113.0: `pudl-windows.js` with its minified copy and source map, and `pudl.css`. No file was added or removed. `pudl-0.113.1.json` supplies provenance and file hashes to the distribution test and the release-record builder.

The one change reaches yavc.app as Table 1 describes.

**Table 1** *PUDL Changes Since 0.113.0 and What They Mean for yavc.app*

| PUDL change | Effect on yavc.app |
|---|---|
| Shared dock labels fold when the tab list overflows by even one pixel, before the scrolling fallback. `pudl-windows.js` now compares `scrollWidth` with `clientWidth` without the one-pixel allowance. | No change needed. The desktop's window bar folds its labels one pixel sooner. |

*Note.* The other difference in `pudl.css` is its version line. The Integrator reported a remaining one-frame flash on resize in Dinah, which PUDL tracks as its issue 72; nothing in yavc.app depends on it.

The local check was `bash scripts/check.sh --since HEAD`, the distribution test, and in Chromium `test-launcher`, `test-start` and `test-desktop-preferences`. The hosted run on the pull request is the gate, and the three-browser run on main comes before the tag.
