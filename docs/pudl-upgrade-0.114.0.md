# PUDL 0.114.0 integration

The team lead took PUDL 0.114.0 on 2026-11-30. Paul approved a yavc.app release that bundles it (Software Director, message 15275), because Dinah takes a new PUDL minor version only together with a yavc.app release built against it. Tag `v0.114.0` is the annotated tag object `153f7c1f67d4e5b178d468f50b7d533c189c9389`, which resolves to commit `54431da33bba8c481c81d8e3ef669c6cfbfa21d2`. The downloaded archive's SHA-256 is `593e0d98f32f63022d8e4f6a78cfe322e5f5edb35ecd73afb55503fe96b84c6d` and the distribution manifest's is `ab560d33712f8ddf707836e2825bf8781f20d04fb511d667e4a6100c5737390d`. Both match the digests the PUDL lead reported. Both attestations verify with `gh attestation verify` at that commit, checked with `--source-digest`.

All 199 distribution paths match the manifest, and every file matched its byte count, SHA-256 and SHA-384 integrity value before replacement. The whole distribution replaces `web/pudl` together. Thirteen files differ from 0.113.1: `pudl-windows.js`, `pudl-applets.js`, `pudl-actions.js` and `pudl-menubar.js`, each with its minified copy and source map, and `pudl.css`. No file was added or removed. `pudl-0.114.0.json` supplies provenance and file hashes to the distribution test and the release-record builder.

Before the release, the PUDL lead asked each consumer to review its restore lifecycle code against the new order. The review of yavc.app at `f4d8989` found no listener for `pudl:window-open`, no read of `data-win-restoring`, and no read of a window's state, top or placement during a restore. The one code that depends on timing is the host's focus of the active window's applet when it starts (`internal/web/static/host.js`, the `pudl:applet-start` listener). PUDL confirmed that a restore commits and announces its windows in the same task, before any applet starts, so that focus is unchanged. Table 1 lists what each change means for yavc.app.

**Table 1** *PUDL Changes Since 0.113.1 and What They Mean for yavc.app*

| PUDL change | Effect on yavc.app |
|---|---|
| A host can fill a new window synchronously through `pudlWindows.prepare` before PUDL registers it, for script opening, direct links, Back and revival. A failed preparation during revival closes the window that could not be prepared. | None. yavc.app does not register `prepare`, so no preparation runs and none can fail. |
| A restore prepares every target before it applies the arrangement, keeps the whole previous surface if any preparation fails, and sends `pudl:window-open` only after the whole arrangement is committed. | No change needed. yavc.app has no `pudl:window-open` listener. The snapshot code learns which windows are open from `pudl:windows-change` and `pudlWindows.state()`, and its scroll restore polls until each window is shown. |
| Link decoration waits for a missing window to revive when a nested close listener leaves its key in the arrangement. | None. yavc.app closes no window from inside a close listener. |
| Menus, applet requests and action requests check that each window function exists before calling it, for a host that registers preparation before the window script loads. | None. yavc.app loads the whole window script before these run, so every function exists and the menus and requests behave as before. |

*Note.* The other difference in `pudl.css` is its version line. Launcher focus, pointer activation and the one-pixel dock fold of 0.113.1 are unchanged.

The local check was `bash scripts/check.sh --since HEAD`, the distribution test, and in Chromium the tests of desktop restore, document windows and focus listed in the pull request. The hosted run on the pull request is the gate, and the three-browser run on main comes before the tag.
