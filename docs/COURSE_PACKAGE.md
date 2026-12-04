# Course package, schema `coopr.course/1`

Phase 1 wraps the courses that already ship. It does not ingest, generate, or optimize imagery, and it does not add a generic play screen.

## What V1 means

V1 means a new course does not need new gameplay code. It still needs an app rebuild. Delivery is `bundled-static-v1`: generated static imports of files already in the repo. Asset ids, sha256, and the storage URI are part of the schema so a later remote file, on-demand download, offline cache, or versioned update can be named without a breaking change. This phase does not build a cloud, a CDN, or a remote fetch.

Image work stays on the existing Python Pillow path. `sharp` is not a dependency.

## Where a package lives

`courses/<id>/course.json` is the course header. `courses/<id>/hole-NN/metadata.json` is one hole. `courses/<id>/package.json` is the assembled package the validator reads. `courses/<id>/manifest.json` lists delivery files. `courses/registry.json` and `apps/mobile/src/courses/generated/registry.ts` are generated. Re-running `npm run courses:build` keeps the version when the content hash is unchanged. A real content change bumps the patch. `courses/<id>/versions/` keeps the prior package so it can be restored.

Delivery JPEGs stay where the app already requires them. The package records that path and the sha256. Metro sees one file even though the generated image module and the existing aerial or illustration module both name it. Originals and full-resolution masters are not in git. Each source has a storage URI. Those URIs are provisional until the durable store is chosen.

## Capabilities

Capabilities are derived by `deriveCourseCapabilities`. A package cannot declare them. Scorecard, card yardage, manual distance, cinematic imagery, tactical imagery, GPS, geographic overlays, hazard intelligence, elevation, plays-like, strategy, and personalized club recommendations each have their own flag.

A coordinate in range is not verified GPS. It needs provenance and `validated: true`. Plays-like still needs elevation, wind, and temperature; elevation on the card is not enough. Personalized club recommendations still need measured player samples. Course flags and the player's runtime eligibility are separate. A tactical image can be shown as an overhead illustration while overlays stay off.

## Geographic gate

3 m residual and ±5° heading are initial engineering thresholds, not an accuracy guarantee. Overlays need at least four control points that were not used to fit the transform and were not taken from the image or from the transform under test. Tees, greens, bunkers, water, and fairways are checked separately. A nonuniform fit or a moved feature is rejected. Visual approval and geographic approval are bound to the delivered file's sha256, so a replaced image drops both. High Cedars keeps its stored affine so the existing framing is unchanged, and overlays stay off because those hold-out points are not established.

## Views

`resolveHoleImagery` returns the requested view. A missing plate is unavailable. It is never filled by the other view under the requested label. High Cedars has a tactical plate and no cinematic plate. Auburn has a cinematic plate and no tactical plate. The High Cedars play screen asks for tactical, which is the plate it draws.

## Rights

Each source records attribution, derivative limits, and commercial-use state. A quarantined source cannot be referenced by a shipped image. The Google Earth stills used as Auburn reference are quarantined: not for generation and not for distribution. Visual, geographic, and legal approval are separate. Commercial release stays subject to source rights. Sample Links is a synthetic draft. It is in the registry so the validator has a third course, it is not public, and it has no play route.

The first real course added after these two must carry both a cinematic plate and a tactical plate. That is a later requirement, not something this phase builds.
