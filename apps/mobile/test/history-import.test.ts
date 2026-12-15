import { expect, it } from 'vitest';
import { previewHistory } from '../src/history-import';
const paired = { shot_number: 1, carry_yards: 162, total_yards: 180 };
const series = { club_id: 'PW', unit: 'yards', distance_type: 'total', shot_values: [90, 90], shot_count: 2 };
const data = {
  schema_version: 'coopr.founder_history_import.v1.1',
  club_inventory: [],
  trackman: {
    driver: { raw_visible_shots: [paired], reported_ten_shot_averages: paired },
    miura_56: { shots: [] },
    raw_total_distance_series: { PW: series },
    calibration_policy: { apply_offset_to_recommendations: true, outdoor_offset_yards: 12 },
  },
  rounds: [
    {
      hole_scores: Array(18).fill(4),
      gross_score: 72,
      club_use_confirmations: [paired],
      inferred_same_hole_position_transitions: [{ ...paired, safe_for_club_distance_calibration: true }],
    },
  ],
};
it('imports only direct simulator readings, retaining numbered repeats and ignoring offsets', () => {
  const p = previewHistory(JSON.stringify(data));
  expect(p.error).toBeNull();
  expect(p.shots.map((s) => [s.carry, s.total])).toEqual([
    [162, 180],
    [null, 90],
    [null, 90],
  ]);
  expect(p.warnings.join(' ')).toContain('Review only');
});
it('refuses unknown units, inconsistent counts, ambiguous identities and unsupported versions', () => {
  for (const edit of [{ unit: 'feet' }, { shot_count: 1 }, { distance_type: 'carry' }, { club_id: 'AW' }]) {
    expect(
      previewHistory(
        JSON.stringify({
          ...data,
          trackman: { ...data.trackman, raw_total_distance_series: { PW: { ...series, ...edit } } },
        }),
      ).shots,
    ).toEqual([]);
  }
  expect(previewHistory('{}').error).toBeTruthy();
  expect(
    previewHistory(
      JSON.stringify({ ...data, trackman: { ...data.trackman, driver: { raw_visible_shots: [paired, paired] } } }),
    ).shots,
  ).toEqual([]);
});
