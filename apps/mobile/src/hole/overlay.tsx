import { StyleSheet } from 'react-native';
import Svg, { Circle, Path, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { colors } from '@coopr/tokens';
import type { PlanPoint, PlayLine } from '@coopr/course';

/** Overhead marks from the mapped line and green. No hazard ring is drawn: the extract has none. */
export function HoleOverlay({
  line,
  green,
  selected,
  centerYards,
  frontYards,
  backYards,
  windMph,
  windDegrees,
}: {
  line: readonly PlanPoint[];
  green: readonly PlanPoint[];
  selected: PlayLine | null;
  centerYards: number;
  frontYards: number | null;
  backYards: number | null;
  windMph: number | null;
  windDegrees: number;
}) {
  const tee = line[0];
  if (!tee || centerYards <= 0) return null;
  const fraction = selected ? Math.max(0, Math.min(1, selected.carryYards / centerYards)) : null;
  const aim = fraction == null ? null : pointAlong(line, fraction);
  const marks = [frontYards, centerYards, backYards]
    .filter((yards): yards is number => yards != null && yards > 0)
    .map((yards) => pointAlong(line, yards / centerYards))
    .filter((point): point is PlanPoint => point != null);
  return (
    <Svg pointerEvents="none" style={StyleSheet.absoluteFill} viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet">
      <Polyline points={line.map((point) => `${point.x + 0.7},${point.y + 0.8}`).join(' ')} fill="none" stroke="rgba(11,31,58,0.28)" strokeWidth={1.4} />
      <Polyline points={line.map((point) => `${point.x},${point.y}`).join(' ')} fill="none" stroke={colors.navy} strokeWidth={0.9} />
      <Path d={`M ${green.map((point) => `${point.x} ${point.y}`).join(' L ')} Z`} fill="rgba(138,201,38,0.28)" stroke={colors.navy} strokeWidth={0.7} />
      {marks.map((point, index) => (
        <Circle key={index} cx={point.x} cy={point.y} r={1.1} fill="none" stroke={colors.red} strokeWidth={0.6} />
      ))}
      {aim ? <Path d={arc(tee, aim)} fill="none" stroke="#8AC926" strokeWidth={1.4} /> : null}
      {windMph != null ? (
        <>
          <Rect x="8" y="40.4" width="18" height="5.4" rx="1.2" fill="rgba(255,255,255,0.9)" />
          <Path d="M 5 43 L 5 38" fill="none" stroke={colors.navy} strokeWidth={0.9} strokeLinecap="round" transform={`rotate(${windDegrees} 5 43)`} />
          <SvgText x="9.2" y="44.2" fill={colors.navy} fontSize="3.2" fontWeight="700">
            {`${Math.round(windMph)} mph`}
          </SvgText>
        </>
      ) : null}
    </Svg>
  );
}

function pointAlong(line: readonly PlanPoint[], fraction: number): PlanPoint | null {
  if (line.length < 2) return null;
  const lengths: number[] = [];
  let total = 0;
  for (let index = 1; index < line.length; index += 1) {
    const previous = line[index - 1];
    const current = line[index];
    if (!previous || !current) continue;
    const span = Math.hypot(current.x - previous.x, current.y - previous.y);
    lengths.push(span);
    total += span;
  }
  if (total <= 0) return line[0] ?? null;
  let left = total * Math.max(0, Math.min(1, fraction));
  for (let index = 1; index < line.length; index += 1) {
    const previous = line[index - 1];
    const current = line[index];
    const span = lengths[index - 1] ?? 0;
    if (!previous || !current) continue;
    if (left <= span || index === line.length - 1) {
      const t = span === 0 ? 0 : left / span;
      return { x: previous.x + (current.x - previous.x) * t, y: previous.y + (current.y - previous.y) * t };
    }
    left -= span;
  }
  return line[line.length - 1] ?? null;
}

function arc(from: PlanPoint, to: PlanPoint): string {
  const midX = (from.x + to.x) / 2;
  const midY = (from.y + to.y) / 2;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  const bend = 6;
  const cx = midX + (-dy / length) * bend;
  const cy = midY + (dx / length) * bend;
  return `M ${from.x} ${from.y} Q ${cx} ${cy} ${to.x} ${to.y}`;
}
