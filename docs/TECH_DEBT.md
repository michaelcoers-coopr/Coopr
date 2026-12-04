# Technical debt

Lows recorded at Course Factory V1 close-out. None of these block acceptance. The intended stage is when the item should be picked up, not a commitment to do it now.

| ID | Finding | Intended stage |
| --- | --- | --- |
| L1 | Re-importing the live plate's exact bytes adds a redundant pending candidate. | Next Course Factory maintenance |
| L2 | The plate id is the delivered sha256, but file names use the original sha256. A filename prefix of a resized plate returns "no plate matches". | Next Course Factory maintenance |
| L3 | An unapproved import into a view that has no approved plate still bumps the package version. | Next Course Factory maintenance |
| L4 | The combined build hash does not cover `*.shipped.ts`. | Next Course Factory maintenance |
| L5 | The review-sheet hash line is clipped. | Next Course Factory maintenance |
| L6 | The Home Resume accessibility label says "Resume sample-links" instead of the course name. | Next Course Factory maintenance |
| L7 | At 320 px the High Cedars source credit sits below the fold in Notes. | Next Course Factory maintenance |
| L8 | Closing the app on the recap without Exit leaves a hole-18 Resume card. Found by reading the code. | Next Course Factory maintenance |

## Carried, not scheduled here

- Selector placement stays in the top third. Mike excluded it from the final correction loop.
- A production web server still needs `EXPO_PUBLIC_FOUNDER_TOOLS=0` in the serving process. Without it, static rendering answers that founder tools are off. The exported production bundle itself is built with that flag.
