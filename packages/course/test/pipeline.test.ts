import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sha256 } from '../src/package/hash';
import { applyOsmHazards, applyScorecard, addQuarantinedSource, importExternalPlate, initCourse, registerControls, writeMaster, type ControlInput, type ScorecardFile } from '../src/package/pipeline';
import { publishCourses } from '../src/package/publish';
import { validateCourse } from '../src/package/validate';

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
      const hole = registerControls(tactical.course.holes[0]!, tactical.masterSha256, controls, {
        widthPx: 64, heightPx: 96, center: { lat: 47.12, lng: -122.24 }, matrix: { m00: 1, m01: 0, m10: 0, m11: 1 },
      });
      expect(hole.georef?.humanAlignment).toBe(false);
      expect(hole.georef?.geographicApprovalSha256).toBeNull();
      expect(hole.georef?.controlPoints).toHaveLength(controls.length);
      const empty = registerControls(tactical.course.holes[0]!, tactical.masterSha256, [], null);
      expect(empty.georef).toBeNull();
      const packaged = JSON.parse(JSON.stringify(tactical.course)) as typeof tactical.course;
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
        return { delivery, report: JSON.parse(readFileSync(report, 'utf8')) as { regenerated: string[]; visualScore: null; visualThreshold: number } };
      };
      const firstA = run(masterA, 'hole-a');
      const firstB = run(masterB, 'hole-b');
      expect(firstA.report.visualScore).toBeNull();
      expect(firstA.report.visualThreshold).toBe(90);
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
});
