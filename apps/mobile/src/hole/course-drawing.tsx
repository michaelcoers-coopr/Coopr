import { useMemo } from 'react';
import { View, Text } from 'react-native';
import Svg, { Circle, Polygon, Polyline, Path, Defs, Pattern, Rect } from 'react-native-svg';
import { shotMap, type CourseKey, type XY } from '@coopr/course';
import { s } from '../clubhouse';

// Only polygons supplied by the course package are filled. A line is a route, never a fairway boundary.
export function CourseDrawing({ course, hole, tee }: { course: CourseKey; hole: number; tee: string }) {
  const m = useMemo(() => shotMap(course, hole, tee), [course, hole, tee]);
  if (!m) return <Text style={s.body}>Map unavailable</Text>;
  const rings = course === 'auburn' ? m.outlines : m.obstacles.filter((o) => o.ring.length >= 3);
  const all = [...m.line, ...m.green, ...m.fairways.flat(), ...rings.flatMap((o) => o.ring)];
  const xs = all.map((p) => p.x),
    ys = all.map((p) => p.y);
  const left = Math.min(...xs),
    top = Math.min(...ys);
  const h = Math.max(...ys) - top,
    w = Math.max(...xs) - left;
  const r = Math.max(h, w) / 38;
  const list = (a: XY[]) => a.map((p) => p.x + ',' + p.y).join(' ');
  const green = m.center;
  const bands = [50, 100, 150, 200, 250, 300, 350, 400, 450, 500].filter((d) => d < m.card - 35);
  const guides = bands.filter((d) => m.card < 300 || d % 100 === 0);

  return (
    <View
      accessibilityLabel={'Hole ' + hole + ' map, estimated tee to green'}
      style={{ flex: 1, backgroundColor: '#123E39' }}
    >
      <Svg width="100%" height="100%" viewBox={[left - 3 * r, top - 5 * r, w + 6 * r, h + 8 * r].join(' ')}>
        <Defs>
          <Pattern id="mesh" width={4 * r} height={4 * r} patternUnits="userSpaceOnUse">
            <Path d={`M0 0h${4 * r}v${4 * r}`} fill="none" stroke="#22544C" strokeWidth={r * 0.09} />
          </Pattern>
          <Pattern
            id="cut"
            patternUnits="userSpaceOnUse"
            width={r * 2}
            height={r * 2}
            patternTransform="rotate(35)"
          >
            <Rect width={r * 2} height={r * 2} fill="#519663" />
            <Rect width={r} height={r * 2} fill="#69AB74" />
          </Pattern>
        </Defs>
        <Rect x={left - 1200} y={top - 1200} width={w + 2400} height={h + 2400} fill="url(#mesh)" />
        {guides.map((d) => (
          <Circle
            key={d}
            cx={m.start.x}
            cy={m.start.y}
            r={d}
            fill="none"
            stroke="#659386"
            strokeWidth={r * 0.12}
          />
        ))}
        {m.fairways.map((ring, i) => (
          <Polygon key={i} points={list(ring)} fill="url(#cut)" stroke="#9DCC88" strokeWidth={r * 0.15} />
        ))}
        {rings.map((o, i) => (
          <Polygon
            key={i}
            points={list(o.ring)}
            fill={o.kind === 'water' ? '#61BCFF' : '#FFE6A4'}
            stroke="#102F32"
            strokeWidth={r * 0.2}
          />
        ))}
        {m.green.length >= 3 && (
          <Polygon points={list(m.green)} fill="#B4DF71" stroke="#EDFFCE" strokeWidth={r * 0.3} />
        )}
        <Polyline
          points={list(m.line)}
          stroke="white"
          strokeWidth={r * 0.27}
          strokeDasharray={[r * 0.85, r * 0.63]}
          fill="none"
        />
        <Circle cx={m.start.x} cy={m.start.y} r={r * 0.85} fill="#fff" stroke="#123E39" strokeWidth={r * 0.3} />
        <Path
          d={`M${green.x} ${green.y}v${-3.4 * r}l${2.6 * r} ${0.8 * r}l${-2.6 * r} ${0.8 * r}`}
          fill="#FF5750"
          stroke="white"
          strokeWidth={r * 0.2}
        />
      </Svg>
      <Text
        style={[
          s.body,
          { position: 'absolute', left: 7, top: 7, backgroundColor: '#071B30', padding: 5, borderRadius: 8 },
        ]}
      >
        {guides.length ? 'From tee\n' + (m.card < 300 ? '50' : '100') + ' yd rings' : 'From tee'}
      </Text>
    </View>
  );
}
