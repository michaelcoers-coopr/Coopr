# Course package, schema `coopr.course/1`

Phase 1 wraps the courses that already ship. Phase 2 adds an offline ingest and import pipeline. It does not generate imagery and it does not add a generic play screen.

## What V1 means

V1 means a new course does not need new gameplay code. It still needs an app rebuild. Delivery is `bundled-static-v1`: generated static imports of files already in the repo. Asset ids, sha256, and the storage URI are part of the schema so a later remote file, on-demand download, offline cache, or versioned update can be named without a breaking change. This phase does not build a cloud, a CDN, or a remote fetch.

Image work stays on the existing Python Pillow path. `sharp` is not a dependency.

## Where a package lives

`courses/<id>/course.json` is the course header. `courses/<id>/hole-NN/metadata.json` is one hole. `courses/<id>/package.json` is the assembled package the validator reads. `courses/<id>/manifest.json` lists delivery files. `courses/registry.json` and `apps/mobile/src/courses/generated/registry.ts` are generated. Re-running `npm run courses:build` keeps the version when the content hash is unchanged. A real content change bumps the patch. `courses/<id>/versions/` keeps the prior package so it can be restored.

Delivery JPEGs stay where the app already requires them. The package records that path and the sha256. Metro sees one file even though the generated image module and the existing aerial or illustration module both name it. Originals and full-resolution masters are not in git and not in the app bundle. Set `COOPR_MASTERS_DIR` to the backed-up local directory. A package stores a relative asset id, source ref, version, and sha256. The locator is `coopr-master://file/<assetId>` or, later, `coopr-master://r2/<assetId>` for Cloudflare R2. The build does not read the directory and does not open a network connection. `npm run courses:hash` prints the combined sha256 defined in `packages/course/src/package/hash.ts`.

## Capabilities

Capabilities are derived by `deriveCourseCapabilities`. A package cannot declare them. Scorecard, card yardage, manual distance, cinematic imagery, tactical imagery, GPS, geographic overlays, hazard intelligence, elevation, plays-like, strategy, and personalized club recommendations each have their own flag.

A coordinate in range is not verified GPS. It needs provenance and `validated: true`. Plays-like still needs elevation, wind, and temperature; elevation on the card is not enough. Personalized club recommendations use the engine's `hasEligibleMeasuredSample` (five measured samples). Course flags and the player's runtime eligibility are separate. A tactical image can be shown as an overhead illustration while overlays stay off.

## Geographic gate

3 m residual and ±5° heading are initial engineering thresholds, not an accuracy guarantee. Overlays and a `validated` registration need at least four spatially distributed control points that were not used to fit the transform and were not taken from the image or from the transform under test, a passing residual and heading check, a recorded feature-fidelity review, and a bind to the delivered sha256. Tees, greens, bunkers, water, and fairways are checked separately. A stored matrix that has not passed that gate is `framing-only`. A broken bind is `unvalidated`. Both keep overlays off. High Cedars is `framing-only`. The existing aerial crop is unchanged. `courses:validate` re-hashes delivery files. A mismatch is an error and voids approvals bound to the recorded sha256. `courses:build` writes to a staging directory and renames into place only when there are no errors. A failed build leaves the last published files untouched and exits non-zero.

## Views

`resolveHoleImagery` returns the requested view. A missing plate is unavailable. It is never filled by the other view under the requested label. High Cedars has a tactical plate and no cinematic plate. Auburn has a cinematic plate and no tactical plate. The High Cedars play screen asks for tactical, which is the plate it draws.

## Rights

Each source records attribution, derivative limits, and commercial-use state. A quarantined source cannot be referenced by a shipped image. The Google Earth stills used as Auburn reference are quarantined: not for generation and not for distribution. Visual, geographic, and legal approval are separate. Commercial release stays subject to source rights. Sample Links is a synthetic draft. It is in the registry so the validator has a third course, it is not public, and it has no play route.

The first real course added after these two must carry both a cinematic plate and a tactical plate. That is a later requirement.

## Approvals survive a rebuild

`courses:build` reads the last published package and copies visual, geographic, and alignment stamps when the delivery sha256 is unchanged. If a delivery file's sha256 changes, the build raises V06, voids only the stamps bound to the old sha256, and does not publish.

## Pipeline

Commands, from the repo root. Masters go to `COOPR_MASTERS_DIR` or `--masters`, never into git and never into the app bundle. A master is written once.

- `npm run courses:init -- <id>`
- `npm run courses:ingest-geo -- <id> --card card.json [--osm overpass.json]`
- `npm run courses:ingest-imagery -- <id> --source file.jpg --asset <id>/originals/file.jpg [--quarantine google-earth-stills]`
- `npm run courses:import-ai -- <id> --hole 1 --view cinematic --file plate.jpg --meta ai.json`
- `npm run courses:import-ai -- <id> --manifest plates.json`
- `npm run courses:import-ai -- <id> --dir ./plates --meta ai.json`

`plates.json` is `{ "meta": { "tool", "promptId", "generatedOn", "importedBy", "termsRef", "derivedFrom" }, "plates": [{ "hole": 1, "view": "cinematic", "file": "hole-01-cinematic.jpg" }] }`. A folder uses names like `hole-01-cinematic.jpg`. Import runs optimize immediately. An imported view is kept on the next `courses:build`. Overlays stay off. `COOPR_MASTERS_DIR` inside this repo is refused.
- `npm run courses:register -- <id> --hole 1 --controls controls.json`
- `npm run courses:optimize -- <id>`
- `npm run courses:validate`
- `npm run courses:build`
- `npm run courses:hash`

`courses:optimize` shells out to Python Pillow (`scripts/courses/pillow_opt.py`). A second run with the same master sha256 and recipe writes nothing. Replacing one master regenerates only that derivative. The visual score stays empty. The 90/100 threshold is a human gate. Pillow does not approve an image, and a fitted affine does not turn overlays on.

`courses/pipeline-sample` is a synthetic draft produced by `scripts/courses/build-sample.ts`. It is not public and it is not in the mobile registry. Its review sheet is `courses/pipeline-sample/review/hole-01-tactical.png`.
