import { previewTrackManCsv } from '@coopr/engine';

type Row = Record<string, unknown>;
function obj(value: unknown): Row {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error();
  return value as Row;
}
function list(value: unknown): unknown[] {
  if (!Array.isArray(value) || value.length > 10000) throw Error();
  return value;
}
function yards(value: unknown) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 500) throw Error();
  return value;
}

/** Only the named raw simulator series can become shots. No traversal of GPS, estimates or summaries. */
export function previewHistory(text: string) {
  try {
    if (text.length > 1_000_000) throw Error();
    const data = obj(JSON.parse(text.replace(/^\uFEFF/, '')));
    if (data.schema_version !== 'coopr.founder_history_import.v1.1') throw Error();
    const track = obj(data.trackman);
    const inventory = list(data.club_inventory).map(obj);
    const table = ['Club,Carry (yd),Total (yd),Shot'];
    function pairs(label: string, values: unknown) {
      const seen = new Set<number>();
      for (const row of list(values).map(obj)) {
        const id = row.shot_number;
        if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 1 || seen.has(id)) throw Error();
        seen.add(id);
        table.push([label, yards(row.carry_yards), yards(row.total_yards), id].join(','));
      }
    }
    pairs('Driver', obj(track.driver).raw_visible_shots);
    const wedge = obj(track.miura_56);
    const brand = inventory.find((c) => c.club_id === wedge.club_id)?.brand;
    pairs(
      typeof brand === 'string' && /^[a-z0-9 .-]{1,32}$/i.test(brand) ? brand.trim() + ' 56' : '56° wedge',
      wedge.shots,
    );
    for (const [id, value] of Object.entries(obj(track.raw_total_distance_series))) {
      const series = obj(value);
      if (
        !/^(?:[2-9]i|PW|AW|SW|LW)$/.test(id) ||
        series.club_id !== id ||
        series.distance_type !== 'total' ||
        series.unit !== 'yards'
      )
        throw Error();
      const readings = list(series.shot_values);
      if (readings.length !== series.shot_count || table.length + readings.length > 10001) throw Error();
      const loft = inventory.find((c) => c.club_id === id)?.loft_degrees;
      const name =
        id === 'AW' && typeof loft === 'number' && Number.isInteger(loft) && loft >= 40 && loft <= 60
          ? id + loft
          : id;
      readings.forEach((n, i) => table.push([name, '', yards(n), i + 1].join(',')));
    }
    const preview = previewTrackManCsv(table.join('\n'));
    if (preview.error || preview.skipped || preview.shots.length !== table.length - 1) throw Error();
    const warnings = [
      'Transcribed simulator readings only. No outdoor adjustment. Averages and GPS are excluded.',
    ];
    for (const round of list(data.rounds).slice(0, 5).map(obj)) {
      const scores = list(round.hole_scores);
      if (
        scores.length !== 18 ||
        !scores.every((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 99) ||
        scores.reduce((a, b) => a + b, 0) !== round.gross_score
      ) {
        warnings.push('Round totals could not be verified. Round excluded.');
        continue;
      }
      const uses = list(round.club_use_confirmations).length;
      const transitions = list(round.inferred_same_hole_position_transitions).length;
      warnings.push(
        `Review only · ${round.gross_score} strokes over 18 holes, ${uses} club selections and ${transitions} inferred movements. These are not saved as shots or rounds.`,
      );
    }
    return { ...preview, warnings };
  } catch {
    return {
      shots: [],
      warnings: [],
      needsUnit: false,
      skipped: 0,
      duplicates: 0,
      error: 'Cannot verify this COOPR history. Use an unchanged v1.1 JSON or a shot CSV.',
    };
  }
}
