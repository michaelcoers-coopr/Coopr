import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { projectAffinePx } from '../src/package/affine';
import { recordPlateApproval, publishApprovedCandidates } from '../src/package/approvals';
import { sha256 } from '../src/package/hash';
import { assertMastersOutsideRepo, resolveDelivery } from '../src/package/masters';
import { playerCourse, reconcileDelivery } from '../src/package/persist';
import { applyOsmHazards, applyScorecard, addQuarantinedSource, importExternalPlate, initCourse, platesFromNames, registerControls, reviewPoints, writeMaster, type ControlInput, type ScorecardFile } from '../src/package/pipeline';
import { publishCourses } from '../src/package/publish';
import { renderImageModule, renderRegistryModule } from '../src/package/render-registry';
import { validateCourse } from '../src/package/validate';
import type { CoursePackage } from '../src/package/types';

const root = join(import.meta.dirname, '../../..');

function card(): ScorecardFile {
  const holes = Array.from({ length: 18 }, (_, index) => ({
    hole: index + 1,
    par: 4,
    strokeIndex: index + 1,
    yards: { white: 300 + index },
  }));
  return {
    name: 'Pipeline Sample',
    locality: 'Nowhere',
    region: 'XX',
    country: 'US',
    lat: 47.1,
    lng: -122.2,
    timezone: 'America/Los_Angeles',
    par: 72,
    tees: [{ key: 'white', name: 'White' }],
    holes,
  };
}

function jpeg(color: string): Buffer {
  const out = join(tmpdir(), `coopr-fixture-${color.replaceAll(',', '-')}.jpg`);
  execFileSync('python3', ['-c', `from PIL import Image\nImage.new('RGB', (64, 96), (${color})).save(${JSON.stringify(out)}, format='JPEG', quality=80, subsampling=2)\n`]);
  return readFileSync(out);
}

describe('course factory phase 2', () => {
  it('refuses quarantined or unknown ancestry before writing a master and retains permitted source IDs', () => {
    const dir = mkdtempSync(join(tmpdir(), 'coopr-source-gate-'));
    try {
      const course = addQuarantinedSource(applyScorecard(initCourse('custom', 'Custom'), card()), 'blocked', 'blocked.jpg', 'Not for generation.');
      const input = { mastersDir: dir, assetId: 'new.jpg', bytes: Buffer.from('fixture'), hole: 1, view: 'cinematic' as const, deliveryFile: 'courses/custom/delivery/new.jpg', meta: { tool: 'test', promptId: 'test', generatedOn: '2026-12-04', importedBy: 'test', termsRef: 'fixture', derivedFrom: ['blocked'] } };
      for (const ref of ['blocked', 'unknown']) {
        expect(() => importExternalPlate(course, { ...input, meta: { ...input.meta, derivedFrom: [ref] } })).toThrow(/quarantined|missing/);
        expect(existsSync(join(dir, 'new.jpg'))).toBe(false);
      }
      const permitted = importExternalPlate(course, { ...input, meta: { ...input.meta, derivedFrom: ['custom-scorecard'] } });
      expect(permitted.course.candidates[0]!.image.provenanceRef).toContain('custom-scorecard');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it('gives custom delivery paths distinct JPEG filenames for each master', () => {
    const dir = mkdtempSync(join(tmpdir(), 'coopr-custom-delivery-'));
    try {
      for (const suffix of ['.png', '', '.JPEG']) {
        const started = applyScorecard(initCourse('custom', 'Custom'), card());
        const options = { mastersDir: dir, hole: 1, view: 'cinematic' as const, deliveryFile: `courses/custom/delivery/plate${suffix}`, meta: { tool: 'fixture', promptId: 'custom', generatedOn: '2026-12-04', importedBy: 'test', termsRef: 'fixture', derivedFrom: [] } };
        const a = importExternalPlate(started, { ...options, assetId: 'a.jpg', bytes: Buffer.from('master A') });
        const b = importExternalPlate(a.course, { ...options, assetId: 'b.jpg', bytes: Buffer.from('master B') });
        const paths = b.course.candidates.map((item) => item.image.file);
        expect(new Set(paths).size).toBe(2);
        expect(paths).toEqual([a.masterSha256, b.masterSha256].map((hash) => `courses/custom/delivery/plate-${hash.slice(0, 12)}.jpg`));
      }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it('keeps a draft private and ingests an offline card and extract', () => {
    const started = initCourse('pipeline-sample', 'Pipeline Sample');
    expect(started.public).toBe(false);
    expect(started.status).toBe('draft');
    const scored = applyScorecard(started, card());
    const withHazards = applyOsmHazards(scored, {
      elements: [{
        type: 'way',
        id: 1,
        tags: { golf: 'bunker', ref: '1' },
        geometry: [{ lat: 47.11, lon: -122.23 }, { lat: 47.111, lon: -122.231 }, { lat: 47.112, lon: -122.229 }],
      }],
    });
    expect(withHazards.holes[0]!.hazards.some((hazard) => hazard.kind === 'bunker' && hazard.basis === 'osm')).toBe(true);
    expect(withHazards.holes[1]!.hazards).toEqual([]);
    const quarantined = addQuarantinedSource(withHazards, 'google-earth-stills', 'pipeline-sample/google-earth', 'Not for generation or distribution.');
    expect(quarantined.provenance.find((item) => item.id === 'google-earth-stills')?.rightsState).toBe('quarantined');
    expect(quarantined.holes.every((hole) => Object.values(hole.images).every((image) => !image?.provenanceRef.includes('google-earth-stills')))).toBe(true);
    expect(validateCourse(quarantined).errors).toEqual([]);
    expect(validateCourse(quarantined).course.geographicOverlays).toBe(false);
  });

  it('writes a master once and leaves it unchanged when a second body differs', () => {
    const dir = mkdtempSync(join(tmpdir(), 'coopr-masters-'));
    try {
      const first = writeMaster(dir, 'sample/original.jpg', Buffer.from('master-bytes-v1'));
      expect(first.written).toBe(true);
      const again = writeMaster(dir, 'sample/original.jpg', Buffer.from('master-bytes-v1'));
      expect(again.written).toBe(false);
      expect(() => writeMaster(dir, 'sample/original.jpg', Buffer.from('master-bytes-v2'))).toThrow(/immutable/);
      expect(sha256(readFileSync(first.path))).toBe(first.sha256);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('imports an external plate without approving overlays, even when control points are supplied', () => {
    const dir = mkdtempSync(join(tmpdir(), 'coopr-import-'));
    try {
      const bytes = jpeg('20, 40, 80');
      const imported = importExternalPlate(applyScorecard(initCourse('pipeline-sample', 'Pipeline Sample'), card()), {
        mastersDir: dir,
        assetId: 'pipeline-sample/hole-01-cinematic.jpg',
        bytes,
        hole: 1,
        view: 'cinematic',
        deliveryFile: 'courses/pipeline-sample/delivery/hole-01-cinematic.jpg',
        meta: { tool: 'ChatGPT', promptId: 'fixture', generatedOn: '2026-12-04', importedBy: 'pipeline-test', termsRef: 'fixture-terms', derivedFrom: [] },
      });
      const tactical = importExternalPlate(imported.course, {
        mastersDir: dir,
        assetId: 'pipeline-sample/hole-01-tactical.jpg',
        bytes: jpeg('180, 40, 40'),
        hole: 1,
        view: 'tactical',
        deliveryFile: 'courses/pipeline-sample/delivery/hole-01-tactical.jpg',
        meta: { tool: 'ChatGPT', promptId: 'fixture-tactical', generatedOn: '2026-12-04', importedBy: 'pipeline-test', termsRef: 'fixture-terms', derivedFrom: [] },
      });
      const controls: ControlInput[] = [
        { name: 'tee', lat: 47.12, lng: -122.24, expectedPx: [10, 80], usedInFit: true, independent: false, source: 'survey' },
        { name: 'green_center', lat: 47.121, lng: -122.241, expectedPx: [10, 20], usedInFit: true, independent: false, source: 'survey' },
        { name: 'bunker', lat: 47.1204, lng: -122.2404, expectedPx: [20, 40], usedInFit: false, independent: true, source: 'licensed-naip' },
        { name: 'water', lat: 47.1208, lng: -122.239, expectedPx: [30, 50], usedInFit: false, independent: true, source: 'licensed-naip' },
        { name: 'fairway', lat: 47.119, lng: -122.242, expectedPx: [8, 60], usedInFit: false, independent: true, source: 'survey' },
        { name: 'marker', lat: 47.122, lng: -122.238, expectedPx: [40, 30], usedInFit: false, independent: true, source: 'survey' },
      ];
      const approved = publishApprovedCandidates(recordPlateApproval(tactical.course, { hole: 1, view: 'tactical', gate: 'visual', by: 'fixture', date: '2026-12-04', note: 'test only' }));
      const hole = registerControls(approved.holes[0]!, tactical.masterSha256, controls, {
        widthPx: 64, heightPx: 96, center: { lat: 47.12, lng: -122.24 }, matrix: { m00: 1, m01: 0, m10: 0, m11: 1 },
      });
      expect(hole.georef?.humanAlignment).toBe(false);
      expect(hole.georef?.geographicApprovalSha256).toBeNull();
      expect(hole.georef?.controlPoints).toHaveLength(controls.length);
      const empty = registerControls(tactical.course.holes[0]!, tactical.masterSha256, [], null);
      expect(empty.georef).toBeNull();
      const packaged = JSON.parse(JSON.stringify(approved)) as typeof tactical.course;
      packaged.holes[0] = hole;
      const report = validateCourse(packaged);
      expect(report.holes[0]!.geographicOverlays).toBe(false);
      expect(report.holes[0]!.tactical).toBe(true);
      expect(packaged.public).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('regenerates only the derivative of a replaced master and refuses an oversized file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'coopr-opt-'));
    try {
      const masterA = join(dir, 'a.jpg');
      const masterB = join(dir, 'b.jpg');
      const masterC = join(dir, 'c.jpg');
      writeFileSync(masterA, jpeg('20, 40, 80'));
      writeFileSync(masterB, jpeg('180, 40, 40'));
      writeFileSync(masterC, jpeg('20, 80, 40'));
      const script = join(root, 'scripts/courses/pillow_opt.py');
      const run = (master: string, name: string) => {
        const delivery = join(dir, `${name}.jpg`);
        const thumb = join(dir, `${name}-thumb.jpg`);
        const report = join(dir, `${name}-report.json`);
        execFileSync('python3', [script, master, delivery, thumb, report, '500000']);
        return { delivery, report: JSON.parse(readFileSync(report, 'utf8')) as { regenerated: string[]; visualScore: null; visualThreshold: number; width: number; height: number } };
      };
      const firstA = run(masterA, 'hole-a');
      const firstB = run(masterB, 'hole-b');
      expect(firstA.report.visualScore).toBeNull();
      expect(firstA.report.visualThreshold).toBe(90);
      expect(firstA.report.width).toBe(64);
      expect(firstA.report.height).toBe(96);
      const shaA = sha256(readFileSync(firstA.delivery));
      const shaB = sha256(readFileSync(firstB.delivery));
      const secondA = run(masterA, 'hole-a');
      const secondB = run(masterB, 'hole-b');
      expect(secondA.report.regenerated).toEqual([]);
      expect(secondB.report.regenerated).toEqual([]);
      expect(sha256(readFileSync(firstA.delivery))).toBe(shaA);
      expect(sha256(readFileSync(firstB.delivery))).toBe(shaB);
      const replaced = run(masterC, 'hole-a');
      expect(replaced.report.regenerated.length).toBe(2);
      expect(sha256(readFileSync(firstB.delivery))).toBe(shaB);
      const masterBefore = sha256(readFileSync(masterA));
      expect(sha256(readFileSync(masterA))).toBe(masterBefore);
      const oversized = spawnSync('python3', [script, masterA, join(dir, 'big.jpg'), join(dir, 'big-thumb.jpg'), join(dir, 'big-report.json'), '10']);
      expect(oversized.status).toBe(2);
      writeFileSync(firstB.delivery, jpeg('90, 80, 70'));
      expect(() => run(masterB, 'hole-b')).toThrow(/checksum mismatch/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('does not publish a package that fails validation', () => {
    const dir = mkdtempSync(join(tmpdir(), 'coopr-block-'));
    try {
      writeFileSync(join(dir, 'registry.json'), 'valid\n');
      const blocked = validateCourse({ ...initCourse('pipeline-sample', 'Pipeline Sample'), public: true });
      expect(blocked.errors.some((item) => item.id === 'V-public')).toBe(true);
      expect(publishCourses(dir, [{ path: 'registry.json', body: 'dirty\n' }], blocked.errors)).toBe(false);
      expect(readFileSync(join(dir, 'registry.json'), 'utf8')).toBe('valid\n');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('carries an imported plate into the built package and the generated image map', () => {
    const dir = mkdtempSync(join(tmpdir(), 'coopr-carry-'));
    try {
      const assembled = JSON.parse(readFileSync(join(root, 'courses/high-cedars/package.json'), 'utf8')) as CoursePackage;
      const imported = importExternalPlate(assembled, {
        mastersDir: dir,
        assetId: 'high-cedars/masters/hole-01-cinematic.jpg',
        bytes: jpeg('20, 40, 80'),
        hole: 1,
        view: 'cinematic',
        deliveryFile: 'courses/high-cedars/delivery/hole-01-cinematic.jpg',
        meta: { tool: 'ChatGPT', promptId: 'fixture', generatedOn: '2026-12-04', importedBy: 'test', termsRef: 'fixture', derivedFrom: [] },
      });
      const { course, issues } = reconcileDelivery(imported.course, assembled);
      expect(issues.filter((item) => item.scope.includes('cinematic'))).toEqual([]);
      expect(course.candidates[0]!.image.aiGenerated).toBe(true);
      const report = validateCourse(course);
      expect(report.holes[0]!.geographicOverlays).toBe(false);
      expect(renderImageModule([course])).not.toContain('high-cedars:1:cinematic');
      expect(renderImageModule([playerCourse(course, assembled)])).not.toContain('high-cedars:1:cinematic');
      expect(renderRegistryModule([course])).toContain('"allowOverlays": false');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('keeps review points when a plate is imported again and names a folder of plates', () => {
    const dir = mkdtempSync(join(tmpdir(), 'coopr-keep-'));
    try {
      const started = applyScorecard(initCourse('pipeline-sample', 'Pipeline Sample'), card());
      const first = importExternalPlate(started, {
        mastersDir: dir,
        assetId: 'pipeline-sample/masters/hole-01-tactical.jpg',
        bytes: jpeg('180, 40, 40'),
        hole: 1,
        view: 'tactical',
        deliveryFile: 'courses/pipeline-sample/delivery/hole-01-tactical.jpg',
        meta: { tool: 'ChatGPT', promptId: 'fixture', generatedOn: '2026-12-04', importedBy: 'test', termsRef: 'fixture', derivedFrom: [] },
      });
      const marked = registerControls(first.course.holes[0]!, first.masterSha256, [
        { name: 'bunker', lat: 47.12, lng: -122.24, expectedPx: [32, 48], usedInFit: false, independent: true, source: 'survey' },
      ], { widthPx: 64, heightPx: 96, center: { lat: 47.12, lng: -122.24 }, matrix: { m00: 1, m01: 0, m10: 0, m11: 1 } });
      first.course.holes[0] = marked;
      const again = importExternalPlate(first.course, {
        mastersDir: dir,
        assetId: 'pipeline-sample/masters/hole-01-tactical-b.jpg',
        bytes: jpeg('20, 80, 40'),
        hole: 1,
        view: 'tactical',
        deliveryFile: 'courses/pipeline-sample/delivery/hole-01-tactical.jpg',
        meta: { tool: 'ChatGPT', promptId: 'fixture-2', generatedOn: '2026-12-04', importedBy: 'test', termsRef: 'fixture', derivedFrom: [] },
      });
      expect(again.course.holes[0]!.georef?.controlPoints.map((point) => point.name)).toEqual(['bunker']);
      expect(reviewPoints(again.course.holes[0]!).length).toBe(1);
      expect(platesFromNames(['hole-01-cinematic.jpg', 'notes.txt', 'hole-18-tactical.jpg'])).toEqual([
        { hole: 1, view: 'cinematic', file: 'hole-01-cinematic.jpg' },
        { hole: 18, view: 'tactical', file: 'hole-18-tactical.jpg' },
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('draws fit and hold-out markers with a pass or fail on the review sheet', () => {
    const dir = mkdtempSync(join(tmpdir(), 'coopr-sheet-'));
    try {
      const image = join(dir, 'plate.jpg');
      const meta = join(dir, 'sheet.json');
      const out = join(dir, 'review.png');
      execFileSync('python3', ['-c', `from PIL import Image\nImage.new('RGB', (80, 80), (240, 240, 240)).save(${JSON.stringify(image)}, format='JPEG', quality=90)\n`]);
      writeFileSync(meta, JSON.stringify({
        title: 'Marker check',
        points: [
          { name: 'tee', independent: false, usedInFit: true, source: 'fit', expectedPx: [10, 10], observedPx: [10, 10], residualPx: 0, pass: true },
          { name: 'bunker', independent: true, usedInFit: false, source: 'hold-out', expectedPx: [40, 40], observedPx: [60, 40], residualPx: 20, pass: false },
        ],
      }));
      execFileSync('python3', [join(root, 'scripts/courses/review_sheet.py'), image, out, meta]);
      const colors = execFileSync('python3', ['-c', `
from PIL import Image
im = Image.open(${JSON.stringify(out)}).convert('RGB')
print(im.size[1] > 80)
print(im.getpixel((40, 40)))
print(im.getpixel((60, 40)))
print(im.getpixel((10, 10)))
`], { encoding: 'utf8' });
      const [taller, fitExpected, holdObserved, fitObserved] = colors.trim().split('\n');
      expect(taller).toBe('True');
      expect(fitExpected).toBe('(11, 31, 58)');
      expect(holdObserved).toBe('(200, 16, 46)');
      expect(fitObserved).toBe('(138, 201, 38)');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('scales checkpoints onto a downscaled plate and does not give a cinematic sheet the tactical georef', () => {
    const frame = { widthPx: 200, heightPx: 100, center: { lat: 47.12, lng: -122.24 }, matrix: { m00: 1, m01: 0, m10: 0, m11: 1 } };
    const hit = projectAffinePx(frame, 47.12, -122.24);
    const hole = registerControls(applyScorecard(initCourse('pipeline-sample', 'Pipeline Sample'), card()).holes[0]!, 'a'.repeat(64), [
      { name: 'center', lat: 47.12, lng: -122.24, expectedPx: [hit.x, hit.y], usedInFit: true, independent: false, source: 'survey' },
    ], frame);
    const scaled = reviewPoints(hole, 'tactical', { width: 80, height: 40 });
    expect(hit.x).toBeGreaterThan(80);
    expect(scaled[0]!.expectedPx[0]).toBeCloseTo(hit.x * 80 / 200, 5);
    expect(scaled[0]!.expectedPx[0]).toBeLessThan(80);
    expect(scaled[0]!.residualPx).toBeCloseTo(0, 5);
    expect(reviewPoints(hole, 'cinematic', { width: 80, height: 40 })).toEqual([]);
    const dir = mkdtempSync(join(tmpdir(), 'coopr-downscale-'));
    try {
      const image = join(dir, 'plate.jpg');
      const meta = join(dir, 'sheet.json');
      const out = join(dir, 'review.png');
      execFileSync('python3', ['-c', `from PIL import Image\nImage.new('RGB', (80, 40), (240, 240, 240)).save(${JSON.stringify(image)}, format='JPEG', quality=95)\n`]);
      writeFileSync(meta, JSON.stringify({ title: 'Downscaled', points: scaled, note: 'Pixel space: rendered delivery 80x40.' }));
      execFileSync('python3', [join(root, 'scripts/courses/review_sheet.py'), image, out, meta]);
      const pixel = execFileSync('python3', ['-c', `from PIL import Image\nim=Image.open(${JSON.stringify(out)}).convert('RGB')\nprint(im.getpixel((round(${scaled[0]!.expectedPx[0]}), round(${scaled[0]!.expectedPx[1]}))))\n`], { encoding: 'utf8' }).trim();
      expect(pixel).toBe('(138, 201, 38)');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('fits cinematic delivery inside 1080 by 1920 without upscaling a plate that already fits', () => {
    const dir = mkdtempSync(join(tmpdir(), 'coopr-recipe-'));
    try {
      const script = join(root, 'scripts/courses/pillow_opt.py');
      const check = (size: string, name: string) => {
        const master = join(dir, `${name}-master.jpg`);
        execFileSync('python3', ['-c', `from PIL import Image\nImage.new('RGB', (${size}), (20, 40, 80)).save(${JSON.stringify(master)}, format='JPEG', quality=80)\n`]);
        const report = join(dir, `${name}.json`);
        execFileSync('python3', [script, master, join(dir, `${name}.jpg`), join(dir, `${name}-thumb.jpg`), report, '5000000']);
        const reportBody = JSON.parse(readFileSync(report, 'utf8')) as { width: number; height: number; recipe: string; masterSha256: string; deliverySha256: string };
        return reportBody;
      };
      const fitted = check('780, 1688', 'existing');
      const large = check('2160, 3840', 'large');
      expect(fitted.recipe).toBe('pillow-jpeg-q80-box1080x1920@2');
      expect(fitted.width).toBe(780);
      expect(fitted.height).toBe(1688);
      expect(fitted.deliverySha256).toBe(fitted.masterSha256);
      expect(large.deliverySha256).not.toBe(large.masterSha256);
      expect(large.width).toBeLessThanOrEqual(1080);
      expect(large.height).toBeLessThanOrEqual(1920);
      expect(large.width).toBeGreaterThan(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('keeps an absolute delivery path and refuses a masters directory inside the repo', () => {
    expect(resolveDelivery('/repo', '/tmp/plate.jpg')).toBe('/tmp/plate.jpg');
    expect(resolveDelivery('/repo', 'courses/x.jpg')).toBe('/repo/courses/x.jpg');
    expect(() => assertMastersOutsideRepo(root, root)).toThrow(/inside the repo/);
    expect(() => assertMastersOutsideRepo('/tmp/coopr-masters', root)).not.toThrow();
  });
});
