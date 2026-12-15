import { useMemo } from 'react';
import { Path } from 'react-native-svg';
import type { CourseKey, XY } from '@coopr/course';
import { approvedGreens, slopeSamples } from './green-survey';
import { useActiveAdvicePolicy } from '../round-policy';
import { adviceMode } from '@coopr/engine';

type Props = { course: CourseKey; hole: number; screen: (p: XY) => XY; green: XY[] };
export function GreenSlope({ course, hole, screen, green }: Props) {
  const policy = useActiveAdvicePolicy();
  const survey = approvedGreens.find((s) => s.course === course && s.hole === hole);
  const samples = useMemo(
    () => (survey ? slopeSamples(survey, course, hole, green) : []),
    [survey, course, hole, green],
  );
  if (adviceMode(policy) !== 'practice' || !survey || !samples.length) return null;
  const scale = Math.abs(screen({ x: 1, y: 0 }).x - screen({ x: 0, y: 0 }).x);
  if (!Number.isFinite(scale) || scale < 4) return null;
  // Decimate the grid at lower zoom levels, preserving the measured vectors.
  const stride = Math.max(1, Math.ceil(16 / (scale * survey.stepYards)));
  return (
    <>
      {samples.map(({ location, downhill, percent }, i) => {
        if (
          Math.round((location.x - survey.origin.x) / survey.stepYards) % stride ||
          Math.round((location.y - survey.origin.y) / survey.stepYards) % stride
        )
          return null;
        const { x, y } = screen(location);
        const u = downhill.x,
          v = downhill.y;
        const tipX = x + 4 * u,
          tipY = y + 4 * v;
        const path = `M${x - 4 * u} ${y - 4 * v} L${tipX} ${tipY} M${x + u + 3 * v} ${y + v - 3 * u} L${tipX} ${tipY} L${x + u - 3 * v} ${y + v + 3 * u}`;
        return (
          <Path
            key={i}
            d={path}
            fill="none"
            stroke={percent >= 3 ? '#8C2218' : percent >= 1.5 ? '#6B4400' : '#0B3351'}
            strokeWidth={1.8}
            strokeLinecap="round"
          />
        );
      })}
    </>
  );
}
