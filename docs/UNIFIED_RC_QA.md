# COOPR unified candidate · independent QA

**Source review only.** This draft stacks on #40 at `ff06053ffa8b69e811161ff0e33581a2440e6406`. Build 10 remains on hold. Its signed binary does not contain these changes.

## Provenance

| Input | Integration |
| --- | --- |
| Dec 17 Full Tools | SHA-256 `9fc071636c2ce2298678e9fe01ae416f183c1e78c325b42453d6b98855334ebf` |
| Dec 17 course weather | SHA-256 `0b6f2360caac1e9b0ac99828c8e789a7b9fc39be278270fb676af9dfef9bef0a` |
| #6 `64d1cc8` → #8 `2cd3214` | Port event routes, domain, server adapters, fixtures and tests. Keep event scoring independent of personal rounds. Use the current course policies and phone storage. Replace legacy overlay geometry assertions with dedicated card checks and browser hit tests. |
| #30 `a2ec58d`, #32 `05635f6`, #33 `9cef638` and #36 `6f09651` | Take the combined server controls from #36, which descends from the stage branch. Preserve #40's fingerprint policy. Retain the stage read-only PR workflow. No active weather limit. |
| #35 `2576efc` | Public imagery and report filtering with #40's additional founder-only route exclusions. |

## Local replay

Use a clean, disposable checkout with Node 22.14, npm, Python 3 with Pillow and jsonschema, Chrome and Playwright. Set PLAYWRIGHT_PATH to a local absolute Playwright package path if it is outside node resolution. Start with no production variables or dotenv files. Run the commands below from the repository root.

```sh
npm ci --ignore-scripts --no-audit --no-fund
bash scripts/qa/rc/run.sh
```

Inspect the printed temporary directory. The script generates unsigned local web exports and synthetic data. It sends no scores to a hosted service. The browser probes intercept traffic. The local server test calls exported handlers directly with a temporary JSON file. CI can skip the Chrome hit test without a static export. Require the full local matrix with COOPR_QA_DIST before approval.

## Review checklist

- [ ] Verify the exact PR head and parent. Run a redacted scan of the incoming range. Confirm no unrelated local work or personal data entered the diff.
- [ ] Run typecheck and tests under unset, 0 and 1. Verify public web and store profiles keep founder access off. Compare emitted image hashes against the 18 corrected High Cedars files. Inspect client bundles for NAIP references, server credentials and founder-only tools.
- [ ] Complete and archive solo rounds at 320, 390 and 430 px on both courses. Verify score correction, navigation, resume and unchanged personal scores after event play.
- [ ] Exercise Full Tools hide, resume and Home. Distance-only permits distance measurement only. A device ban permits no GPS. Both restrictions must make zero forecast, elevation, station and weather attempts. On Auburn and High Cedars, confirm opt-in practice, fallback, retry, stale completion and switching into each restriction.
- [ ] Use separate browsers for scorer, viewer and TV. Join two synthetic groups. Check a non-first start, wraparound, score edits, queue survival across reload during API loss, reconnect, duplicate receipts, locks and final results. Test the Panthers team cap of four. Verify two individual cards, manual starts, check-in and award locks. Repeat with a real TV and phone after approvals.
- [ ] Inspect CORS preflight, denied requests, extraction authentication, token-free clients and the inactive budget hook. Check role boundaries, first-claim risks, offline storage, stale board handling, public names, deletion and retention. Review [event operations](CHARITY_EVENTS.md).
- [ ] Return PASS, HOLD or BLOCKED with the tested head, counts, evidence and outstanding limitations. Keep any device and distribution decisions separate.

## Gates after source QA

- Mike approves merge, a new signed build and private TestFlight submission separately. Verify signing, runtime fingerprint, encryption declaration, physical GPS suspension, on-course observations, native offline recovery and Swing Lab video behavior.
- Confirm a trusted extraction caller, authorized event origin and browser allowlist, staging Neon concurrency, outage recovery, backup and abuse controls. S03 only provides a tested hook. Any new server limits or Upstash changes need separate approval.
- Obtain counsel review for privacy, terms, survey consent and retention, minors and photo rights, third-party processing, charity links and imagery. Founder-only aerials remain excluded from public output.
- Mike approves store copy, icon, screenshots, pricing, privacy disclosures and Apple agreements. Confirm event roster, sponsor artwork and permissions, contests, tees, starts, tiebreaks and scoring desk procedures with the organizer. Rehearse offline reconciliation and prepare a paper fallback.
