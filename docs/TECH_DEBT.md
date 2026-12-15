# Technical debt

Lows recorded at Course Factory V1 close-out. L1–L8 are fixed and locally verified in the December 4, 2026 WS00 maintenance candidate. This is not merge or release approval. See [closeout evidence](WS00_CLOSEOUT_2026-12-04.md).

| ID | Finding | Intended stage |
| --- | --- | --- |
| L1 | Re-importing known master or delivered bytes preserves the existing state. | Fixed; CLI lifecycle test |
| L2 | Original-file prefixes resolve uniquely to delivered SHA; ambiguity is refused. | Fixed; resized PNG-to-JPEG lifecycle test |
| L3 | Every new import remains a candidate until visual approval and build. | Fixed; pending first-view build keeps the baseline version |
| L4 | Combined build hash includes all three shipped generated modules. | Fixed; deterministic rebuild and factory tests |
| L5 | Review text, including full SHA, wraps to measured width. | Fixed; rendered layout inspected |
| L6 | Generic Home Resume accessibility label uses the course name. | Fixed; source inspection |
| L7 | High Cedars provenance precedes lengthy caddie notes. | Fixed; visible at 320×568 without scrolling |
| L8 | Generic Finish clears Resume before recap; Undo persists. | Fixed; component remount test and six gold-course browser rounds |

## Carried, not scheduled here

- Selector placement stays in the top third. Mike excluded it from the final correction loop.
- A production web server still needs `EXPO_PUBLIC_FOUNDER_TOOLS=0` in the serving process. Without it, static rendering answers that founder tools are off. The exported production bundle itself is built with that flag.
- High Cedars hole 15's calculated bearing differs by about 0.000000000049 degrees between the accepted source artifact and this Mac runtime. Its first rebuild produces version 1.0.5; repeated local builds are identical. Cross-platform floating-point normalization remains a reproducibility follow-up, not a claim of surveyed accuracy.
- Native device QA, independent geographic hold-outs and source-rights review remain separate release/data gates. A third real course with both views is still a later onboarding demonstration; synthetic fixtures do not satisfy it.
