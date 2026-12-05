import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hasEligibleMeasuredSample } from '@coopr/engine';
import { projectAffinePx } from '../src/package/affine';
import { assembleSampleLinks } from '../src/package/assemble';
import { COMBINED_HASH_INPUTS, combinedBuildHash } from '../src/package/hash';
import { masterPath } from '../src/package/masters';
import { publishCourses } from '../src/package/publish';
import { reconcileDelivery } from '../src/package/persist';
import { stampVersion } from '../src/package/render-registry';
import { checkDeliveredFiles, plateRegistration, validateCourse, validateLibrary } from '../src/package/validate';
import type { CoursePackage, HolePackage } from '../src/package/types';

function load(id: string): CoursePackage {
  return JSON.parse(readFileSync(join(process.cwd(), 'courses', id, 'package.json'), 'utf8')) as CoursePackage;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

describe('course factory phase 1', () => {
  const auburn = load('auburn');
  const cedars = load('high-cedars');
  const sample = load('sample-links');

  it('keeps Auburn and High Cedars shippable and Sample Links private', () => {
    const auburnReport = validateCourse(auburn);
    const cedarsReport = validateCourse(cedars);
    const sampleReport = validateCourse(sample);
    expect(auburnReport.errors).toEqual([]);
    expect(cedarsReport.errors).toEqual([]);
    expect(sampleReport.errors).toEqual([]);
    expect(sample.synthetic).toBe(true);
    expect(sample.public).toBe(false);
    expect(sample.status).toBe('draft');
    expect(sampleReport.course.tactical).toBe(false);
    expect(sampleReport.course.gps).toBe(false);
    expect(auburnReport.course).toMatchObject({
      scorecard: true, cardYardage: true, manualDistance: true, cinematic: true, tactical: false,
      gps: false, geographicOverlays: false, playsLike: false, personalizedClub: false,
    });
    expect(cedarsReport.course).toMatchObject({
      scorecard: true, cardYardage: true, tactical: true, cinematic: false,
      gps: false, geographicOverlays: false, playsLike: false, personalizedClub: false,
    });
    expect(cedarsReport.warnings.some((item) => item.id === 'V03' && item.scope.includes('gold'))).toBe(true);
    expect(auburnReport.warnings.some((item) => item.id === 'L-quarantine')).toBe(true);
    expect(validateLibrary([auburn, cedars, sample]).filter((item) => item.severity === 'error')).toEqual([]);
  });

  it('does not bump a version when the package is rebuilt', () => {
    const first = stampVersion(assembleSampleLinks(), null);
    const second = stampVersion(assembleSampleLinks(), first);
    expect(second.contentHash).toBe(first.contentHash);
    expect(second.version).toBe(first.version);
    const changed = clone(assembleSampleLinks());
    changed.name = 'Sample Links revised';
    const bumped = stampVersion(changed, first);
    expect(bumped.contentHash).not.toBe(first.contentHash);
    expect(bumped.version).toBe('1.0.1');
  });

  it('turns overlays on only with four independent hold-outs bound to the delivered sha256', () => {
    const course = clone(cedars);
    const hole = course.holes[0]!;
    const image = hole.images.tactical!;
    hole.featuresVerified = true;
    hole.georef!.humanAlignment = true;
    hole.georef!.geographicApprovalSha256 = image.sha256;
    const geo = hole.georef!;
    // Synthetic independent observations exercise the gate, not real survey evidence.
    const holdouts = [[-0.001, -0.001], [-0.001, 0.001], [0.001, -0.001], [0.001, 0.001]].map(([lat, lng], i) => {
      const point = { name: `fixture-${i}`, lat: geo.center.lat + lat!, lng: geo.center.lng + lng!, independent: true, usedInFit: false };
      const projected = projectAffinePx(geo, point.lat, point.lng);
      return { ...point, expectedPx: [projected.x, projected.y] as [number, number] };
    });
    geo.controlPoints.push(...holdouts.slice(0, 3));
    expect(validateCourse(course).holes[0]!.geographicOverlays).toBe(false);
    geo.controlPoints.push({ ...holdouts[0]!, name: 'duplicate' });
    expect(validateCourse(course).holes[0]!.geographicOverlays).toBe(false);
    geo.controlPoints.push(holdouts[3]!);
    expect(validateCourse(course).holes[0]!.geographicOverlays).toBe(true);
    const singular = clone(course);
    singular.holes[0]!.georef!.matrix = { m00: 0, m01: 0, m10: 0, m11: 0 };
    const singularReport = validateCourse(singular);
    expect(singularReport.holes[0]!.geographicOverlays).toBe(false);
    expect(singularReport.errors.some((item) => item.id === 'A02')).toBe(true);
    const invalid = clone(course);
    invalid.holes[0]!.georef!.matrix.m00 = NaN;
    expect(validateCourse(invalid).holes[0]!.geographicOverlays).toBe(false);
    const fitReuse = clone(course);
    fitReuse.holes[0]!.georef!.controlPoints.push({ ...holdouts[3]!, name: 'fit-copy', usedInFit: true, independent: false });
    expect(validateCourse(fitReuse).holes[0]!.geographicOverlays).toBe(false);
    image.sha256 = '0'.repeat(64);
    const rejected = validateCourse(course);
    expect(rejected.holes[0]!.geographicOverlays).toBe(false);
    expect(rejected.errors.some((item) => item.id === 'A01')).toBe(true);
  });

  it('rejects a quarantined source, a cinematic measurement plate, a duplicate file, and an over-budget course', () => {
    const quarantined = clone(auburn);
    quarantined.holes[0]!.images.cinematic!.provenanceRef.push('google-earth-stills');
    expect(validateCourse(quarantined).errors.some((item) => item.id === 'L-quarantine')).toBe(true);
    // Legacy/tampered imports cannot hide ancestry solely in AI metadata.
    const hidden = clone(auburn);
    hidden.holes[0]!.images.cinematic!.ai = { tool: 'test', promptId: 'test', generatedOn: '2026-12-04', importedBy: 'test', termsRef: 'fixture', derivedFrom: ['google-earth-stills'] };
    expect(validateCourse(hidden).errors.some((item) => item.id === 'L-quarantine')).toBe(true);

    const cinematic = clone(cedars);
    const tactical = cinematic.holes[0]!.images.tactical!;
    cinematic.holes[0]!.images.cinematic = { ...tactical, view: 'cinematic' };
    cinematic.holes[0]!.georef!.bindsToImageSha256 = tactical.sha256;
    expect(validateCourse(cinematic).errors.some((item) => item.id === 'A07')).toBe(true);

    const reused = clone(auburn);
    reused.holes[1]!.images.cinematic!.sha256 = reused.holes[0]!.images.cinematic!.sha256;
    expect(validateCourse(reused).errors.some((item) => item.id === 'V07')).toBe(true);

    const heavy = clone(sample);
    heavy.holes[0]!.images.cinematic = {
      view: 'cinematic', file: 'missing.jpg', sha256: 'a'.repeat(64), bytes: 31 * 1024 * 1024,
      width: 1, height: 1, aiGenerated: false, captureDate: null, disclosure: 'Illustrative.',
      provenanceRef: ['sample-links-synthetic'], storage: heavy.provenance[0]!.storage,
    };
    expect(validateCourse(heavy).errors.some((item) => item.id === 'D-size')).toBe(true);
  });

  it('does not treat a bare coordinate or card yardage as GPS, plays-like, or a personal club', () => {
    const course = clone(sample);
    const hole: HolePackage = course.holes[0]!;
    hole.gps = { lat: 47.1, lng: -122.2, provenance: '', validated: false };
    expect(validateCourse(course).holes[0]!.gps).toBe(false);
    hole.gps = { lat: 47.1, lng: -122.2, provenance: 'surveyed tee', validated: true };
    hole.elevationFt = 120;
    hole.playsLikeInputs = { elevation: true, wind: true, temperature: true };
    hole.playerSampleSize = 4;
    expect(hasEligibleMeasuredSample(4)).toBe(false);
    expect(validateCourse(course).holes[0]!.personalizedClub).toBe(false);
    hole.playerSampleSize = 5;
    expect(hasEligibleMeasuredSample(5)).toBe(true);
    const ready = validateCourse(course).holes[0]!;
    expect(ready.gps).toBe(true);
    expect(ready.playsLike).toBe(true);
    expect(ready.personalizedClub).toBe(true);
    hole.playsLikeInputs.wind = false;
    hole.playerSampleSize = 0;
    const cardOnly = validateCourse(course).holes[0]!;
    expect(cardOnly.playsLike).toBe(false);
    expect(cardOnly.personalizedClub).toBe(false);
  });

  it('rejects a public synthetic or draft course', () => {
    const synthetic = clone(sample);
    synthetic.public = true;
    expect(validateCourse(synthetic).errors.some((item) => item.id === 'V-public')).toBe(true);
    const draft = clone(auburn);
    draft.status = 'draft';
    draft.public = true;
    expect(validateCourse(draft).errors.some((item) => item.id === 'V-public')).toBe(true);
  });

  it('voids approvals when the on-disk file does not match the recorded sha256', () => {
    const course = clone(cedars);
    const hole = course.holes[0]!;
    const image = hole.images.tactical!;
    const recorded = image.sha256;
    hole.georef!.visualApprovalSha256 = recorded;
    hole.georef!.geographicApprovalSha256 = recorded;
    course.approval.visual = { score: 90, approvedBy: 'review', date: '2026-12-04', assetSha256: recorded };
    const checked = checkDeliveredFiles(course, () => Buffer.from('not the jpeg'));
    expect(checked.issues.some((item) => item.id === 'V06')).toBe(true);
    expect(checked.course.holes[0]!.georef!.visualApprovalSha256).toBeNull();
    expect(checked.course.holes[0]!.georef!.geographicApprovalSha256).toBeNull();
    expect(checked.course.approval.visual?.assetSha256).toBeNull();
    expect(plateRegistration(checked.course.holes[0]!, false)).toBe('framing-only');
  });

  it('leaves the last published file untouched when validation errors block publication', () => {
    const dir = mkdtempSync(join(tmpdir(), 'coopr-publish-'));
    try {
      writeFileSync(join(dir, 'registry.json'), 'valid\n');
      const published = publishCourses(dir, [{ path: 'registry.json', body: 'dirty\n' }], [{ id: 'V07' }]);
      expect(published).toBe(false);
      expect(readFileSync(join(dir, 'registry.json'), 'utf8')).toBe('valid\n');
      expect(publishCourses(dir, [{ path: 'registry.json', body: 'next\n' }], [])).toBe(true);
      expect(readFileSync(join(dir, 'registry.json'), 'utf8')).toBe('next\n');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('keeps High Cedars registration at framing-only until the alignment gate passes', () => {
    expect(plateRegistration(cedars.holes[0]!, false)).toBe('framing-only');
    expect(cedars.holes.every((hole) => plateRegistration(hole, false) === 'framing-only')).toBe(true);
  });

  it('reproduces the combined build hash from the documented inputs', () => {
    const proof = JSON.parse(readFileSync(join(process.cwd(), 'courses/build-proof.json'), 'utf8')) as { hash: string; inputs: string[] };
    expect(proof.inputs).toEqual([...COMBINED_HASH_INPUTS]);
    const hash = combinedBuildHash(COMBINED_HASH_INPUTS.map((path) => ({ path, body: readFileSync(join(process.cwd(), path)) })));
    expect(hash).toBe(proof.hash);
    expect(hash.startsWith('44523452')).toBe(false);
  });

  it('declares vite-node at the lockfile version', () => {
    const pkg = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as { devDependencies: Record<string, string> };
    const lock = JSON.parse(readFileSync(join(process.cwd(), 'package-lock.json'), 'utf8')) as { packages: Record<string, { version?: string }> };
    expect(pkg.devDependencies['vite-node']).toBe('2.1.9');
    expect(lock.packages['node_modules/vite-node']?.version).toBe('2.1.9');
  });

  it('keeps an approval stamp across a rebuild when the file sha256 is unchanged', () => {
    const previous = clone(cedars);
    const sha = previous.holes[0]!.images.tactical!.sha256;
    previous.holes[0]!.georef!.visualApprovalSha256 = sha;
    previous.holes[0]!.georef!.humanAlignment = true;
    previous.holes[0]!.featuresVerified = true;
    previous.holes[0]!.georef!.controlPoints[0]!.independent = true;
    const fresh = clone(cedars);
    const stored = stampVersion(previous, null);
    const { course, issues } = reconcileDelivery(stored, fresh);
    expect(issues).toEqual([]);
    expect(course.holes[0]!.georef!.visualApprovalSha256).toBe(sha);
    expect(course.holes[0]!.georef!.humanAlignment).toBe(true);
    expect(course.holes[0]!.featuresVerified).toBe(true);
    expect(course.holes[0]!.georef!.controlPoints[0]!.independent).toBe(true);
    expect(course.holes[1]!.georef!.visualApprovalSha256).toBeNull();
    const stamped = stampVersion(course, stored);
    expect(stamped.contentHash).toBe(stored.contentHash);
    expect(stamped.version).toBe(stored.version);
  });

  it('voids only the approvals bound to a changed file and refuses publication', () => {
    const previous = clone(cedars);
    const sha1 = previous.holes[0]!.images.tactical!.sha256;
    const sha2 = previous.holes[1]!.images.tactical!.sha256;
    previous.holes[0]!.georef!.visualApprovalSha256 = sha1;
    previous.holes[1]!.georef!.geographicApprovalSha256 = sha2;
    const assembled = clone(previous);
    assembled.holes[0]!.images.tactical!.sha256 = 'b'.repeat(64);
    assembled.holes[0]!.georef!.bindsToImageSha256 = 'b'.repeat(64);
    assembled.holes[0]!.georef!.visualApprovalSha256 = sha1;
    assembled.holes[0]!.georef!.humanAlignment = true;
    const { course, issues } = reconcileDelivery(previous, assembled);
    expect(issues.filter((item) => item.id === 'V06')).toHaveLength(1);
    expect(issues[0]!.scope).toContain('hole 1');
    expect(course.holes[0]!.georef!.visualApprovalSha256).toBeNull();
    expect(course.holes[0]!.georef!.humanAlignment).toBe(false);
    expect(course.holes[1]!.georef!.geographicApprovalSha256).toBe(sha2);
    expect(course.holes[1]!.georef!.humanAlignment).toBe(false);
    const dir = mkdtempSync(join(tmpdir(), 'coopr-v06-'));
    try {
      writeFileSync(join(dir, 'registry.json'), 'valid\n');
      expect(publishCourses(dir, [{ path: 'registry.json', body: 'dirty\n' }], issues)).toBe(false);
      expect(readFileSync(join(dir, 'registry.json'), 'utf8')).toBe('valid\n');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('resolves a master under COOPR_MASTERS_DIR and refuses a path that escapes it', () => {
    expect(masterPath('auburn/google-earth-stills', '/masters')).toBe('/masters/auburn/google-earth-stills');
    expect(masterPath('../secret', '/masters')).toBeNull();
    expect(masterPath('auburn/google-earth-stills', undefined)).toBeNull();
  });
});
