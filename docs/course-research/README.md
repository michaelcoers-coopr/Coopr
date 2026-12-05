# COOPR course research dossier

Lightweight, machine-readable research inventory for one golf course. Approved as documentation and schema validation only (P3 loop 2, section B). It is not application runtime, not a dashboard, and not a reason to delay the Phase 3 acceptance gate.

**Disclaimer (required, exact wording in every dossier):**

> Structural validity does not establish factual accuracy, geographic approval, or commercial-use rights.

A dossier that passes `validate_dossier.py` has consistent structure and source references. It does not mean the facts are true, that imagery is geographically approved, or that a source may be used commercially.

## Files

- `course-dossier.schema.json` — JSON Schema 2020-12
- `TEMPLATE.course-dossier.json` — empty skeleton (replace every stub before use)
- `validate_dossier.py` — schema + semantic checks (Python 3, `jsonschema`)
- `auburn.dossier.json` — Auburn (registry id `auburn`; renamed from auburn-golf-course.dossier.json in v1.1.0), seeded from the 2026-12-04 research audit and a read-only read of repo commit `abfc675`
- `high-cedars.dossier.json` — High Cedars (registry id `high-cedars`; renamed from high-cedars-golf-club.dossier.json in v1.1.0), same basis. v1.1.0 adds `acquired_file` sources for the 2026-12-04 NAIP 2023 and 3DEP 1 m clips (masters outside git; off-machine backup confirmed below). `acquired_and_validated` means checked against the acquired file only — not geographic, factual, visual or legal approval.
- `examples/` — deliberately invalid copies used to prove the validator fails

## How to fill a dossier

Work one course at a time. Copy the template, then move evidence through three stages. Do not skip ahead to “validated” without a hashed file, and do not mark a field `primary_source_checked` if the only evidence is an AI summary.

### 1. Discover with Perplexity (optional, not authoritative)

Use Perplexity only to find candidates: agency catalogs, scorecard pages, dataset ids, licence documents.

Record that work as a source with:

- `kind`: `ai_research_summary`
- `tool`: for example `perplexity_ask` or `perplexity_search`
- `date`: the ISO date of the call
- `url` or `notes`: the query and what was returned

Point factual fields at that source if needed, and leave `verificationStatus` as `unverified`. An `ai_research_summary` cannot be the *sole* source for any field marked `primary_source_checked` or `acquired_and_validated`. The validator will reject that combination.

### 2. Verify at the primary source

Open the agency page, STAC or TNM record, club scorecard, or licence document yourself (or via a logged fetch). Add a source with:

- `kind`: `primary_document` (a page, PDF, or terms) or `primary_dataset` (a catalog, API, or STAC item)
- `url`, `retrieved` (ISO date), and `datasetId` when one exists
- For claims that come from the COOPR repo, use `repoPath` plus `commit` (full hash)

Then set the field’s `verificationStatus` to `primary_source_checked` and include that primary source in `sourceRefs`.

If two primary sources disagree, record both values, set status to `conflicting`, and add an entry under `conflicts`. If a fact is missing, add it under `missing` rather than inventing a value.

### 3. Acquire the file (when you actually keep a local copy)

Download the image, DEM, card PDF, or extract. Store it outside the app repo if that is the project rule. Add a source with:

- `kind`: `acquired_file`
- `localPath`
- `sha256` (64 hex characters)
- `retrieved` or `date`

Only then may a field that depends on that file be marked `acquired_and_validated`. Catalog identity (a STAC id or TNM tile name) is not the same as an acquired file.

### 4. Validate

```bash
python3 validate_dossier.py path/to/course.dossier.json
```

The script needs Python 3.9+ and the development-only `jsonschema` package. Install it in your Python environment (`python3 -m pip install jsonschema`); Pillow is also required by existing course image tools. Neither is an application runtime dependency. Run repository tests with that environment on PATH. It checks the schema plus:

- every `sourceRef` resolves to a `sources[].id`
- no factual field (`value` + `sourceRefs`) is missing a source
- an `ai_research_summary` is not the sole source for `primary_source_checked` or higher
- `acquired_and_validated` has at least one `acquired_file` source
- dates are ISO 8601 (`YYYY-MM-DD` or a full date-time)
- numeric and string placeholders such as `9999` or `TODO` are rejected

Exit status is 0 on success and non-zero on failure. Failure messages name the field path and the rule.

## AI-summary versus acquired-file

| Kind | What it is | What it is not | Typical status |
| --- | --- | --- | --- |
| `ai_research_summary` | A dated note from Perplexity or similar, useful for discovery | Not geographic evidence, not a licence determination, not enough by itself to mark a field checked | `unverified` |
| `primary_document` / `primary_dataset` | A source you actually opened or queried | Not proof you hold a redistributable copy | `primary_source_checked` |
| `acquired_file` | A local file you can hash and reopen | Not created by quoting a URL or a STAC id | `acquired_and_validated` |
| `secondary` | A synthesis such as the research audit | Not a substitute for the primary page or dataset | Usually `unverified` unless it is only documenting that the audit recorded a lead |

The v1.1.0 dossiers include acquired-file evidence for five clipped NAIP/3DEP masters. Historical local paths describe the acquisition environment. The off-machine backup is confirmed in Drive: [source masters archive](https://drive.google.com/file/d/1rpVpJoY-SwRxytdM_Q6SpatmzioraOst/view), 58,797,828 bytes, SHA-256 `feb01be19da9da73c2a18371b6e85ccfdeb33594cbc364c66f480bef43f93b92`. This confirms preservation, not geographic or commercial approval.

This comprehensive checkpoint contract replaces the former thin `dossier.schema.json` as decided at final Phase 3 acceptance. Dataset facts and historical evidence are preserved; no approval status was promoted during adoption.

## Verification status

- `unverified` — recorded, but not confirmed at a primary source (or confirmed only as a package claim that still needs an official source, where noted)
- `primary_source_checked` — the cited primary document, dataset, or repo file was actually read
- `acquired_and_validated` — a hashed local file supports the field
- `conflicting` — cited sources disagree

Repo paths at commit `abfc675` are treated as primary documents *for what the package currently claims*, not as proof of official ratings or of a named DEM product.

## What these seed dossiers do not do

They do not change the repository, acquire imagery or lidar, clear commercial-use rights, or implement golf-math changes. Official NCRDB ratings, named 3DEP provenance for Auburn elevations, High Cedars elevations, and independent hold-out points remain listed under `missing`.
