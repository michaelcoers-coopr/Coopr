import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { listPlateApprovals, publishApprovedCandidates, recordPlateApproval, rejectPlateCandidate, resolvePlateSha, revokePlateApproval } from '../src/package/approvals';
import { assembleAuburn, withBaselineApprovals, type AssetFact } from '../src/package/assemble';
import { playerCourse, plateVisuallyApproved, reconcileDelivery } from '../src/package/persist';
import { deliveryRecord } from '../src/package/render-registry';
import { sha256, stableStringify } from '../src/package/hash';
import { importExternalPlate } from '../src/package/pipeline';
import { renderRegistryModule } from '../src/package/render-registry';
import { checkDeliveredFiles, validateCourse } from '../src/package/validate';
import type { CoursePackage } from '../src/package/types';

const facts: Record<number, AssetFact> = Object.fromEntries(Array.from({ length: 18 }, (_, index) => [index + 1, { file: `plate-${index + 1}.jpg`, sha256: 'a'.repeat(64), bytes: 10, width: 100, height: 100 }]));

describe('plate approvals', () => {
  it('does not restore baseline registration onto a replacement tactical plate', () => {
    const baseline = JSON.parse(readFileSync(join(process.cwd(), 'courses/high-cedars/package.json'), 'utf8')) as CoursePackage;
    const previous = JSON.parse(JSON.stringify(baseline)) as CoursePackage;
    previous.holes[0]!.images.tactical = { ...previous.holes[0]!.images.tactical!, aiGenerated: true, sha256: 'b'.repeat(64) };
    previous.holes[0]!.georef = null;
    previous.holes[0]!.featuresVerified = false;
    const rebuilt = reconcileDelivery(previous, baseline).course;
    expect(rebuilt.holes[0]!.images.tactical!.sha256).toBe('b'.repeat(64));
    expect(rebuilt.holes[0]!.georef).toBeNull();
    expect(rebuilt.holes[0]!.featuresVerified).toBe(false);
  });
  it('keeps baseline revocation effective after rebuild for AI and photographic plates', () => {
    const baseline = withBaselineApprovals(assembleAuburn(facts), 'cinematic', 'fixture');
    baseline.holes[0]!.images.cinematic!.aiGenerated = false;
    const revoked = revokePlateApproval(baseline, { hole: 1, view: 'cinematic', gate: 'visual', sha256: 'a'.repeat(64) });
    const rebuilt = reconcileDelivery(revoked, baseline).course;
    expect(plateVisuallyApproved(rebuilt, 1, 'cinematic', 'a'.repeat(64))).toBe(false);
    expect(playerCourse(rebuilt, baseline).holes[0]!.images.cinematic).toBeUndefined();
    expect(playerCourse(rebuilt, baseline).holes[1]!.images.cinematic).toBeDefined();
  });

  it('voids the per-plate ledger when delivered bytes change', () => {
    const baseline = withBaselineApprovals(assembleAuburn(facts), 'cinematic', 'fixture');
    const checked = checkDeliveredFiles(baseline, () => Buffer.from('tampered'));
    expect(checked.issues.length).toBeGreaterThan(0);
    expect(checked.course.plateApprovals).toEqual([]);
    expect(baseline.plateApprovals).toHaveLength(18);
  });

  it('resolves a master prefix to the delivered asset and refuses ambiguity', () => {
    const baseline = withBaselineApprovals(assembleAuburn(facts), 'cinematic', 'fixture');
    baseline.holes[0]!.images.cinematic!.derivedFromSha256 = 'b'.repeat(64);
    expect(resolvePlateSha(baseline, 1, 'cinematic', 'bbbbbbbbbbbb')).toBe('a'.repeat(64));
    baseline.plateApprovals.push({ ...baseline.plateApprovals[0]!, sha256: 'b'.repeat(64) });
    expect(() => resolvePlateSha(baseline, 1, 'cinematic', 'bbbbbbbbbbbb')).toThrow(/matches 2 plates/);
  });

  it('refuses malformed approval metadata', () => {
    const baseline = withBaselineApprovals(assembleAuburn(facts), 'cinematic', 'fixture');
    const input = { hole: 1, view: 'cinematic' as const, gate: 'visual' as const, by: 'reviewer', date: '2026-12-04', note: 'fixture' };
    for (const score of [NaN, -1, 101]) expect(() => recordPlateApproval(baseline, { ...input, score })).toThrow(/score/);
    expect(() => recordPlateApproval(baseline, { ...input, by: ' ' })).toThrow(/reviewer/);
    for (const date of ['2026-02-30', '2026-13-01', 'not-a-date']) expect(() => recordPlateApproval(baseline, { ...input, date })).toThrow(/date/);
  });
  it('records a shipped baseline and voids it when that file changes', () => {
    const assembled = withBaselineApprovals(assembleAuburn(facts), 'cinematic', 'Shipped Auburn illustration. Approved baseline.');
    expect(plateVisuallyApproved(assembled, 1, 'cinematic', 'a'.repeat(64))).toBe(true);
    const changed = JSON.parse(JSON.stringify(assembled)) as CoursePackage;
    changed.holes[0]!.images.cinematic!.sha256 = 'b'.repeat(64);
    const next = reconcileDelivery(assembled, changed).course;
    expect(plateVisuallyApproved(next, 1, 'cinematic', 'a'.repeat(64))).toBe(false);
    expect(next.plateApprovals.some((item) => item.sha256 === 'b'.repeat(64) && item.baseline)).toBe(false);
  });

  it('keeps an unapproved import out of the player package and warns', () => {
    const assembled = withBaselineApprovals(assembleAuburn(facts), 'cinematic', 'Shipped Auburn illustration. Approved baseline.');
    const stored = JSON.parse(JSON.stringify(assembled)) as CoursePackage;
    stored.holes[0]!.images.cinematic = {
      ...stored.holes[0]!.images.cinematic!,
      sha256: 'c'.repeat(64),
      aiGenerated: true,
      ai: { tool: 'ChatGPT', promptId: 'p', generatedOn: '2026-12-04', importedBy: 'test', termsRef: 't', derivedFrom: [] },
    };
    const players = playerCourse(stored, assembled);
    expect(players.holes[0]!.images.cinematic!.sha256).toBe('a'.repeat(64));
    expect(validateCourse(stored).warnings.some((item) => item.id === 'V-unapproved')).toBe(true);
    stored.plateApprovals.push({ hole: 1, view: 'cinematic', sha256: 'c'.repeat(64), gate: 'visual', score: 90, by: 'mike', date: '2026-12-04', note: 'accepted', baseline: false });
    expect(playerCourse(stored, assembled).holes[0]!.images.cinematic!.sha256).toBe('c'.repeat(64));
  });
});

function jpeg(color: string): Buffer {
  const out = join(tmpdir(), `coopr-approval-${color.replaceAll(',', '-')}.jpg`);
  execFileSync('python3', ['-c', `from PIL import Image\nImage.new('RGB', (64, 96), (${color})).save(${JSON.stringify(out)}, format='JPEG', quality=80, subsampling=2)\n`]);
  return readFileSync(out);
}

const meta = { tool: 'ChatGPT', promptId: 'fixture', generatedOn: '2026-12-04', importedBy: 'test', termsRef: 'fixture', derivedFrom: [] as string[] };

describe('approval lifecycle', () => {
  it('consumes competing approvals once while retaining pending, rejected, and approval history', () => {
    let course = withBaselineApprovals(assembleAuburn(facts), 'cinematic', 'fixture');
    course.candidates = ['b', 'c', 'd', 'e'].map((id) => ({
      hole: 1, view: 'cinematic', sha256: id.repeat(64), state: id === 'e' ? 'rejected' : 'pending',
      image: { ...course.holes[0]!.images.cinematic!, sha256: id.repeat(64), file: `${id}.jpg` },
    }));
    for (const id of ['b', 'c', 'e']) course.plateApprovals.push({
      ...course.plateApprovals[0]!, sha256: id.repeat(64), baseline: false,
    });
    const published = publishApprovedCandidates(course);
    expect(published.holes[0]!.images.cinematic!.sha256).toBe('c'.repeat(64));
    expect(published.candidates.map((item) => item.sha256)).toEqual(['d'.repeat(64), 'e'.repeat(64)]);
    expect(published.plateApprovals).toEqual(course.plateApprovals);
    expect(publishApprovedCandidates(publishApprovedCandidates(published))).toEqual(published);
    // A still-unreviewed candidate can intentionally be approved and published later.
    const approvedLater = recordPlateApproval(published, { hole: 1, view: 'cinematic', gate: 'visual', sha256: 'd'.repeat(64), by: 'test', note: 'later selection', date: '2026-12-04' });
    expect(publishApprovedCandidates(approvedLater).holes[0]!.images.cinematic!.sha256).toBe('d'.repeat(64));
  });

  it('keeps an approved plate live through a pending import, a rejection, and a published replacement', () => {
    const masters = mkdtempSync(join(tmpdir(), 'coopr-approval-masters-'));
    const started = withBaselineApprovals(assembleAuburn(facts), 'cinematic', 'Shipped Auburn illustration. Approved baseline.');
    const live = started.holes[0]!.images.cinematic!.sha256;
    const first = importExternalPlate(started, { mastersDir: masters, assetId: 'auburn/masters/b.jpg', bytes: jpeg('10, 20, 30'), hole: 1, view: 'cinematic', deliveryFile: 'courses/auburn/delivery/hole-01-cinematic.jpg', meta });
    expect(first.course.holes[0]!.images.cinematic!.sha256).toBe(live);
    expect(first.course.candidates[0]!.state).toBe('pending');
    const secondHole = importExternalPlate(first.course, { mastersDir: masters, assetId: 'auburn/masters/h2.jpg', bytes: jpeg('30, 40, 50'), hole: 2, view: 'cinematic', deliveryFile: 'courses/auburn/delivery/hole-02-cinematic.jpg', meta });
    const approvedSecond = recordPlateApproval(secondHole.course, { hole: 2, view: 'cinematic', gate: 'visual', by: 'mike', note: 'second plate', date: '2026-12-04' });
    const rejected = rejectPlateCandidate(approvedSecond, { hole: 1, view: 'cinematic' });
    expect(rejected.holes[0]!.images.cinematic!.sha256).toBe(live);
    expect(rejected.candidates.find((item) => item.hole === 1)!.state).toBe('rejected');
    const replacement = importExternalPlate(rejected, { mastersDir: masters, assetId: 'auburn/masters/c.jpg', bytes: jpeg('70, 80, 90'), hole: 1, view: 'cinematic', deliveryFile: 'courses/auburn/delivery/hole-01-cinematic.jpg', meta });
    expect(replacement.course.holes[0]!.images.cinematic!.sha256).toBe(live);
    const stamped = recordPlateApproval(replacement.course, { hole: 1, view: 'cinematic', gate: 'visual', by: 'mike', note: 'replacement', date: '2026-12-04' });
    const geographic = recordPlateApproval(stamped, { hole: 1, view: 'cinematic', gate: 'geographic', by: 'mike', note: 'geo does not enable overlays', date: '2026-12-04' });
    const pendingSha = replacement.course.candidates.find((item) => item.hole === 1 && item.state === 'pending')!.sha256;
    expect(geographic.plateApprovals.filter((item) => item.hole === 1 && item.view === 'cinematic' && item.gate === 'visual').map((item) => item.sha256).sort()).toEqual([live, pendingSha].sort());
    const published = publishApprovedCandidates(geographic);
    const replacementSha = published.holes[0]!.images.cinematic!.sha256;
    expect(replacementSha).not.toBe(live);
    expect(plateVisuallyApproved(published, 1, 'cinematic', live)).toBe(true);
    expect(playerCourse(published, started).holes[0]!.images.cinematic!.sha256).toBe(replacementSha);
    const registry = renderRegistryModule([playerCourse(published, started)]);
    expect(registry).toContain('Illustration: AI-generated (ChatGPT)');
    expect(registry).toContain('"allowOverlays": false');
    expect(registry).not.toContain('"allowOverlays": true');
    const revoked = revokePlateApproval(published, { hole: 2, view: 'cinematic', gate: 'visual', sha256: published.holes[1]!.images.cinematic!.sha256 });
    expect(plateVisuallyApproved(revoked, 1, 'cinematic', replacementSha)).toBe(true);
    rmSync(masters, { recursive: true, force: true });
  });

  it('inspects and revokes through the CLI', () => {
    const root = mkdtempSync(join(tmpdir(), 'coopr-approval-cli-'));
    const courses = join(root, 'courses');
    const repo = process.cwd();
    try {
      mkdirSync(join(courses, 'auburn'), { recursive: true });
      const course = recordPlateApproval(withBaselineApprovals(assembleAuburn(facts), 'cinematic', 'Shipped Auburn illustration. Approved baseline.'), { hole: 1, view: 'cinematic', gate: 'geographic', by: 'mike', note: 'inspect me', date: '2026-12-04' });
      writeFileSync(join(courses, 'auburn/package.json'), JSON.stringify(course));
      const listed = execFileSync('npx', ['vite-node', 'scripts/courses/approvals.ts', 'auburn', '--root', courses], { cwd: repo, encoding: 'utf8' });
      const body = JSON.parse(listed) as ReturnType<typeof listPlateApprovals>;
      expect(body.approvals.some((item) => item.gate === 'geographic' && item.by === 'mike')).toBe(true);
      const sha = course.holes[0]!.images.cinematic!.sha256;
      execFileSync('npx', ['vite-node', 'scripts/courses/revoke.ts', 'auburn', '--root', courses, '--hole', '1', '--view', 'cinematic', '--geographic', '--sha', sha], { cwd: repo, encoding: 'utf8' });
      const after = JSON.parse(readFileSync(join(courses, 'auburn/package.json'), 'utf8')) as CoursePackage;
      expect(after.plateApprovals.some((item) => item.gate === 'geographic')).toBe(false);
      expect(after.plateApprovals.some((item) => item.gate === 'visual' && item.sha256 === sha)).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('approval messages', () => {
  it('rejects a rejected sha in words and accepts a unique prefix', () => {
    const masters = mkdtempSync(join(tmpdir(), 'coopr-prefix-'));
    const started = withBaselineApprovals(assembleAuburn(facts), 'cinematic', 'Shipped Auburn illustration. Approved baseline.');
    const imported = importExternalPlate(started, { mastersDir: masters, assetId: 'auburn/masters/pending.jpg', bytes: jpeg('1, 2, 3'), hole: 1, view: 'cinematic', deliveryFile: 'courses/auburn/delivery/hole-01-cinematic.jpg', meta });
    const rejected = rejectPlateCandidate(imported.course, { hole: 1, view: 'cinematic' });
    const sha = rejected.candidates[0]!.sha256;
    expect(resolvePlateSha(rejected, 1, 'cinematic', sha.slice(0, 8))).toBe(sha);
    expect(() => recordPlateApproval(rejected, { hole: 1, view: 'cinematic', gate: 'visual', by: 'mike', note: 'again', date: '2026-12-04', sha256: sha.slice(0, 8) })).toThrow(/is rejected/);
    const hashed = sha256(stableStringify(deliveryRecord(started)));
    expect(sha256(stableStringify(deliveryRecord(rejected)))).toBe(hashed);
    rmSync(masters, { recursive: true, force: true });
  });

  it('leaves an unapproved data-only plate out of the player package', () => {
    const course = assembleSample();
    const players = playerCourse(course, null);
    expect(players.holes[0]!.images.cinematic).toBeUndefined();
  });
});

function assembleSample(): CoursePackage {
  const course = withBaselineApprovals(assembleAuburn(facts), 'cinematic', 'Shipped Auburn illustration. Approved baseline.');
  course.holes[0]!.images.cinematic = {
    ...course.holes[0]!.images.cinematic!,
    sha256: 'd'.repeat(64),
    aiGenerated: true,
    ai: meta,
  };
  return course;
}

describe('data-only registration', () => {
  it('builds a course that has no adapter', () => {
    const root = mkdtempSync(join(tmpdir(), 'coopr-data-'));
    const courses = join(root, 'courses');
    const repo = process.cwd();
    try {
      execFileSync('npx', ['vite-node', 'scripts/courses/pipeline-cli.ts', 'init', 'ridge-test', '--root', courses, '--masters', join(root, 'masters')], { cwd: repo, encoding: 'utf8' });
      const card = {
        name: 'Ridge Test', locality: 'Test', region: 'WA', country: 'US', lat: 47.1, lng: -122.1, timezone: 'America/Los_Angeles', par: 72,
        status: 'review', synthetic: true,
        tees: [{ key: 'white', name: 'White', totalYards: 1800 }],
        holes: Array.from({ length: 18 }, (_, index) => ({ hole: index + 1, par: 4, strokeIndex: index + 1, yards: { white: 100 } })),
      };
      const cardPath = join(root, 'card.json');
      writeFileSync(cardPath, JSON.stringify(card));
      execFileSync('npx', ['vite-node', 'scripts/courses/pipeline-cli.ts', 'ingest-geo', 'ridge-test', '--root', courses, '--card', cardPath], { cwd: repo, encoding: 'utf8' });
      const course = JSON.parse(readFileSync(join(courses, 'ridge-test/package.json'), 'utf8')) as CoursePackage;
      expect(course.status).toBe('review');
      const draft = JSON.parse(JSON.stringify(course)) as CoursePackage;
      draft.id = 'draft-only';
      draft.status = 'draft';
      mkdirSync(join(courses, 'draft-only'));
      writeFileSync(join(courses, 'draft-only/package.json'), JSON.stringify(draft));
      execFileSync('npx', ['vite-node', 'scripts/courses/build.ts', '--root', courses], { cwd: repo, encoding: 'utf8' });
      const registry = readFileSync(join(root, 'apps/mobile/src/courses/generated/registry.ts'), 'utf8');
      const cards = readFileSync(join(root, 'apps/mobile/src/courses/generated/scorecards.ts'), 'utf8');
      expect(registry).toContain('ridge-test');
      expect(cards).toContain('ridge-test');
      expect(registry).not.toContain('draft-only');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 180000);
});
