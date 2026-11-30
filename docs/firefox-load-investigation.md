# Firefox load investigation

This probe starts from d957391 and investigates the two navigation timeouts in the 30 November backlog item. It does not change the COOP header, release gates, set-aside lists or applet behavior. The probe changes need review before any merge.

## Earlier evidence

The 28 November investigation reported navigation responses arriving before the browsing-context-group switch stalled. Its retained artifact from run 46134024974, `round-0002/test-zz-load-a.cjs.log`, line 1, records a navigation request at 9 ms and response 200 at 17 ms, followed by no commit within ten seconds. A separate HTTP request completed in 8 ms. The header-removal comparison (46135461783) passed 51 rounds. Release Firefox driven through WebDriver did not reproduce the stall in 1216 loads (46143068434), but its context sharing, navigation wait and driver differed, so that is not a controlled attribution to the binary alone.

The current failure's original artifact from run 46393093094, `test-footnote-continuations.cjs.log`, lines 1 through 9, records a 30-second `goto` timeout at `/applet/docs`, waiting for `load`. Its server section only records startup. It cannot show whether a request was unfinished or whether the response failed to commit.

## Probe controls and evidence

`SITE_DIAGNOSTICS=1` opts the site runner into the server's new `-test-request-log` flag and a per-test diagnostics folder inside that round's retained logs. Neither is enabled by default. Request traces record arrival, selected status and handler finish, with ids, URLs, response-byte counts and elapsed time. Handler finish is not itself proof of delivery to Firefox; the browser network log must establish that part. No request bodies or cookies are recorded by the server trace.

The two tests record public Playwright request, response, request-finished, request-failed, frame-navigation, DOMContentLoaded, load and crash events, including outstanding requests at page closure. Firefox additionally receives the documented `MOZ_LOG` startup settings for HTTP, cache, socket and resolver logging, with timestamps, synchronous flushing and bounded rotation. Browser process diagnostics are retained too. Mozilla documents these controls at https://firefox-source-docs.mozilla.org/networking/http/logging.html. These are invented test fixtures; the native network logs may include their synthetic content.

The stress workflow's optional `diagnostics` input defaults to false. When enabled, failed rounds and the first passing comparison round are retained and uploaded, even if the stress run passes. Later successful rounds are removed as before.

## Hosted run plan

Run the named tests for 60 minutes in hosted Linux Firefox with two site jobs, each test using its own fresh server. An hour matches the repository's stress policy and samples many fresh browsers and page/context creations; a short passing rerun would not distinguish the earlier intermittent startup stall. The requested dispatch adds only the diagnostics switch:

```text
gh workflow run stress.yml --ref builder/firefox-load-probe -f tests="test-canvas-embed.cjs test-footnote-continuations.cjs" -f kind=site -f engine=firefox -f minutes=60 -f diagnostics=true
```

For each failing navigation, correlate its host and port with the server request id, Firefox transaction and channel completion, and the page's commit/load events. A crash is a different signature and must be reported separately. No proposed header or release-gate change is part of this probe.

## Instrumentation smoke result

The first headless Windows Firefox 155.0 smoke run, using Playwright 1.63.0, reproduced both load timeouts. Its first navigation in each test committed and all 78 recorded requests finished; neither target page emitted DOMContentLoaded or load through Playwright. The footnote log records the navigation response at `11:29:27.966Z`, request completion at `11:29:30.084Z` and main-frame navigation at `11:29:30.189Z`. Its server log records status 200 and handler finish after 330 ms. The diagnostics are retained in the temporary folder `yavc-firefox-load-smoke-15425`, with separate network logs for each test. This differs from the earlier no-commit signature and does not yet establish the cause. No unchanged rerun was made.

The hosted probe also takes a bounded DOM and Navigation Timing snapshot after a failed `goto`, before rethrowing its original error. This distinguishes an actually loading document from a lifecycle event missed by Playwright. Snapshot collection has a one-second deadline and does not replace or extend the navigation timeout.
