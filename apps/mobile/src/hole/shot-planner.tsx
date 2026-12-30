import { usePanelLifetime } from './panel-lifetime';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Line, Polygon, Polyline, Path, Text as Label } from 'react-native-svg';
import { landingWindow, outlineCoverage } from './landing-window';
import { GreenSlope } from './green-slope';
import { CarryMenu, TargetAdvice, useCarryPlan } from './target-advice';
import {
  assessAim,
  carryBand,
  shotMap,
  yardsBetween,
  along,
  type CourseKey,
  type XY,
  type ShotMap,
} from '@coopr/course';

const lime = '#C3F65A',
  navy = '#0B1F3A',
  sand = '#FFD487',
  blue = '#73D4FF';
const zero = { x: 0, y: 0 },
  initial = { ...zero, z: 1 };
const clamp = (x: number, b: number) => Math.max(-b, Math.min(x, b));
type Props = {
  course: CourseKey;
  hole: number;
  tee: string;
  visible: boolean;
  close: () => void;
  onUseTeePlan?: (plan: import('@coopr/engine').TeePlan) => void;
};
export function ShotPlanner(props: Props) {
  const m = useMemo(() => shotMap(props.course, props.hole, props.tee), [props.course, props.hole, props.tee]);
  return m ? <Board {...props} m={m} /> : null;
}
function Button({
  title,
  action,
  active,
  label,
}: {
  title: string;
  action: () => void;
  active?: boolean;
  label?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      accessibilityState={{ selected: !!active }}
      onPress={action}
      style={[s.btn, active && { backgroundColor: lime }]}
    >
      <Text style={[s.text, active && { color: navy }]}>{title}</Text>
    </Pressable>
  );
}
function Board({ m, course, hole, tee, visible, close, onUseTeePlan }: Props & { m: ShotMap }) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight, fontScale } = useWindowDimensions();
  const compact = windowHeight < 525 || fontScale > 1.15;
  const [target, set] = useState(m.shot);
  const [list, show] = useState(false);
  const [compare, setCompare] = useState(false);
  const menu = usePanelLifetime(compare);
  const dismissMenu = () => {
    if (menu.finish()) setCompare(false);
  };
  const applyPlan = useCallback((pair: import('@coopr/engine').TeePlan) => {
    if (menu.finish()) onUseTeePlan?.(pair);
  }, [menu, onUseTeePlan]);
  const [focus, highlight] = useState<number | null>(null);
  const [size, resize] = useState({ width: 320, height: 400 });
  const [cam, move] = useState(initial);
  const gesture = useRef({ start: zero, cam: initial, span: 0, moved: false, drag: false });
  const { width: w, height: h } = size;
  const bounds = [...m.line, ...m.green, ...m.obstacles.map((o) => o.mark)];
  const xs = bounds.map((p) => p.x),
    ys = bounds.map((p) => p.y);
  const lo = Math.min(...xs),
    hi = Math.max(...xs),
    top = Math.min(...ys),
    bottom = Math.max(...ys);
  const base = Math.max(0.01, Math.min((w - 106) / Math.max(80, hi - lo), (h - 80) / (bottom - top)));
  const scale = base * cam.z;
  const origin = { x: (hi + lo) / 2, y: (top + bottom) / 2 };
  const screen = (p: XY) => ({
    x: w / 2 + cam.x + (p.x - origin.x) * scale,
    y: h / 2 + cam.y + (p.y - origin.y) * scale,
  });
  const world = (p: XY) => ({
    x: origin.x + (p.x - w / 2 - cam.x) / scale,
    y: origin.y + (p.y - h / 2 - cam.y) / scale,
  });
  const points = (line: XY[]) =>
    line
      .map((p) => {
        const q = screen(p);
        return q.x + ',' + q.y;
      })
      .join(' ');
  const t = screen(m.start),
    g = screen(m.center),
    a = target ? screen(target) : null;
  const from = target ? Math.round(yardsBetween(m.start, target)) : null,
    left = target ? Math.round(yardsBetween(target, m.center)) : null;
  const done = () => {
    show(false);
    close();
  };
  const change = (old: typeof cam, zoom: number, p: XY, q: XY) => {
    const z = Math.min(8, Math.max(1, zoom));
    move({
      z,
      x: clamp(q.x - w / 2 - ((p.x - w / 2 - old.x) * z) / old.z, ((z - 1) * w) / 2),
      y: clamp(q.y - h / 2 - ((p.y - h / 2 - old.y) * z) / old.z, ((z - 1) * h) / 2),
    });
  };
  const mid = { x: w / 2, y: h / 2 };
  const zoom = (k: number) =>
    change(
      cam,
      cam.z * k,
      k > 1 && a && Math.abs(a.x - mid.x) < mid.x && Math.abs(a.y - mid.y) < mid.y ? a : mid,
      mid,
    );
  function touch(e: GestureResponderEvent) {
    const [one, two] = e.nativeEvent.touches;
    const p = { x: e.nativeEvent.locationX, y: e.nativeEvent.locationY };
    if (!one || !two) return { p, span: 0 };
    const dx = two.pageX - one.pageX,
      dy = two.pageY - one.pageY;
    return { p: { x: p.x + dx / 2, y: p.y + dy / 2 }, span: Math.hypot(dx, dy) };
  }
  const choose = (p: XY | null) => {
    highlight(null);
    setCompare(false);
    set(p);
    move(initial);
    show(false);
  };
  const occupied: XY[] = [];
  const checks = useMemo(() => assessAim(m, target ?? m.center), [m, target]);
  const warning = checks.find((row) => row.caution);
  const selected = focus != null ? checks[focus] : null;
  const caution = selected ?? warning;
  const plan = useCarryPlan(m, target, !!warning, visible);
  const profile = plan.pick?.band ?? null;
  const band = target && !warning ? carryBand(m.start, target, profile) : null;
  const [inspect, setInspect] = useState(false);
  const landing = band && target && profile ? landingWindow(m, target, profile.low, profile.high) : null;
  const coverage = useMemo(() => outlineCoverage(m, target ?? m.center), [m, target]);
  const caption =
    target === m.layup && target
      ? 'Conservative'
      : target === m.aggressive && target
        ? 'Aggressive'
        : target === m.shot && target
          ? m.par === 3
            ? 'Green center'
            : 'Balanced'
          : 'Custom target';
  const [first, last] = band ? [screen(band.low), screen(band.high)] : [null, null];
  if (!plan.allowed) return null;
  if (compare && from != null)
    return (
      <Modal visible onRequestClose={dismissMenu}>
        <View style={[s.root, { paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 8) }]}>
          <CarryMenu
            onUseTeePlan={onUseTeePlan && applyPlan}
            plan={plan}
            yards={from}
            onSelect={(point) => { if (menu.finish()) choose(point); }}
            onClose={dismissMenu}
          />
        </View>
      </Modal>
    );
  return (
    <Modal visible animationType="fade" onRequestClose={list ? () => show(false) : done}>
      <View style={[s.root, { paddingTop: insets.top, paddingBottom: Math.max(8, insets.bottom) }]}>
        <View style={s.row}>
          <View style={{ flex: 1 }}>
            <Text style={s.small}>
              {course === 'auburn' ? 'AUBURN' : 'HIGH CEDARS'} / {tee.toUpperCase()} TEE
            </Text>
            <Text style={[s.text, { fontSize: 20 }]}>
              Hole {hole} · Par {m.par} · {m.card} yd
            </Text>
          </View>
          <Button title="Done" action={done} />
        </View>
        <View
          style={s.canvas}
          onLayout={(e) => {
            const { width, height } = e.nativeEvent.layout;
            if (width === w && height === h) return;
            resize({ width, height });
            if (width !== w) move(initial);
          }}
        >
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <Svg width={w} height={h}>
              {Array.from({ length: Math.ceil(w / 32) }, (_, i) => (
                <Line key={'x' + i} x1={i * 32} x2={i * 32} y1={0} y2={h} stroke="#214641" />
              ))}
              {Array.from({ length: Math.ceil(h / 32) }, (_, i) => (
                <Line key={'y' + i} y1={i * 32} y2={i * 32} x1={0} x2={w} stroke="#214641" />
              ))}
              {m.fairways.map((r, i) => (
                <Polygon key={i} points={points(r)} fill="#357356" stroke="#629679" />
              ))}
              <Polyline
                points={points(m.line)}
                stroke="#68AB7B"
                strokeWidth={32 * scale}
                opacity={0.19}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
              <Polyline
                points={points(m.line)}
                stroke="#8BBE9B"
                strokeWidth={1.5}
                strokeDasharray="3 5"
                fill="none"
              />
              <Polygon points={points(m.green)} fill="#71BB77" stroke="#BEED99" strokeWidth={2} />
              <GreenSlope course={course} hole={hole} screen={screen} green={m.green} />
              {m.obstacles.map((o, i) => {
                const p = screen(o.mark),
                  color = o.kind === 'bunker' ? sand : blue;
                return o.ring.length ? (
                  <Polygon key={i} points={points(o.ring)} fill={color} stroke="#FFF" strokeWidth={1} />
                ) : (
                  <Circle key={i} cx={p.x} cy={p.y} r={6} fill={color} stroke={navy} strokeWidth={1.5} />
                );
              })}
              {a && (
                <>
                  <Line x1={t.x} y1={t.y} x2={a.x} y2={a.y} stroke={lime} strokeWidth={2.5} />
                  <Line x1={a.x} y1={a.y} x2={g.x} y2={g.y} stroke="#FFF" strokeWidth={2} strokeDasharray="6 5" />
                </>
              )}
              {m.obstacles.map((o, i) => {
                const p = screen(o.mark),
                  side = o.side === 'left' ? -1 : 1,
                  x = p.x + side * 12;
                if (occupied.some((q) => Math.abs(q.y - p.y) < 15 && Math.abs(q.x - x) < 75)) return null;
                occupied.push({ x, y: p.y });
                const space = side === 1 ? w - x : x;
                const range = checks[i]!;
                const distance = range.onAim ? range.near : o.near;
                const caption =
                  space > 95 && !(side === 1 && p.y < 160)
                    ? (o.kind === 'bunker' ? 'Bunker' : 'Water') + ' · ' + distance
                    : (o.kind === 'bunker' ? 'B' : 'W') + (i + 1);
                return (
                  <Label
                    key={i}
                    x={x}
                    y={p.y + 4}
                    fontSize={12}
                    fontWeight="bold"
                    textAnchor={side === 1 ? 'start' : 'end'}
                    fill={o.kind === 'bunker' ? sand : blue}
                  >
                    {caption}
                  </Label>
                );
              })}
              <Circle cx={t.x} cy={t.y} r={6} fill="#fff" stroke={navy} strokeWidth={2} />
              <Label x={t.x} y={t.y + 23} textAnchor="middle" fontSize={12} fill="white" fontWeight="bold">
                TEE
              </Label>
              <Path d={`M${g.x},${g.y} v-25 l15,5 -15,6`} fill="#FF6B63" stroke="white" strokeWidth={1.5} />
              {Array.from({ length: Math.floor((m.card - 40) / 100) }, (_, i) => {
                const d = (i + 1) * 100,
                  p = screen(along(m.line, d));
                if (p.x < 105 || p.x > w || occupied.some((q) => q.x < p.x && Math.abs(q.y - p.y) < 18))
                  return null;
                return (
                  <Label
                    key={i}
                    x={p.x - 46}
                    y={p.y + 4}
                    textAnchor="end"
                    fill="#B0D2C3"
                    fontSize={12}
                    fontWeight="600"
                  >
                    {d} ┄┄
                  </Label>
                );
              })}
              {selected && (
                <Circle
                  cx={screen(selected.obstacle.mark).x}
                  cy={screen(selected.obstacle.mark).y}
                  r={16}
                  fill="none"
                  stroke="white"
                  strokeWidth={2}
                  strokeDasharray="4 3"
                />
              )}
              {band && first && last && (
                <>
                  {inspect && [first, last].map((point, i) => (
                    <Circle key={i} cx={point.x} cy={point.y} r={7} fill={navy} stroke={blue} strokeWidth={2} />
                  ))}
                </>
              )}
              {band && first && last && (
                <>
                  <Line
                    x1={first.x}
                    y1={first.y}
                    x2={last.x}
                    y2={last.y}
                    stroke={blue}
                    strokeOpacity={0.55}
                    strokeWidth={8}
                    strokeLinecap="round"
                  />
                  <Circle
                    cx={screen(band.median).x}
                    cy={screen(band.median).y}
                    r={5}
                    fill={blue}
                    stroke={navy}
                    strokeWidth={1}
                  />
                </>
              )}
              {a && (
                <>
                  <Circle
                    cx={a.x}
                    cy={a.y}
                    r={13}
                    stroke={lime}
                    strokeWidth={2.5}
                    fill="#0B1F3A"
                    fillOpacity={band?.median ? 0.2 : 0.66}
                  />
                  <Circle cx={a.x} cy={a.y} r={4} fill={lime} />
                </>
              )}
            </Svg>
          </View>
          <View
            style={[StyleSheet.absoluteFill, Platform.OS === 'web' && { touchAction: 'none' }]}
            pointerEvents={list ? 'none' : 'auto'}
            testID="shot-surface"
            onStartShouldSetResponder={() => true}
            onResponderGrant={(e) => {
              const { p, span } = touch(e);
              gesture.current = { start: p, cam, span, moved: !!span, drag: !!a && yardsBetween(p, a) < 30 };
            }}
            onResponderMove={(e) => {
              const { p, span } = touch(e),
                r = gesture.current;
              if (span && !r.span) {
                gesture.current = { start: p, cam, span, moved: true, drag: false };
                return;
              }
              if (r.span && !span) return;
              if (!span && yardsBetween(p, r.start) < 5 && !r.moved) return;
              r.moved = true;
              if (!span && (r.drag || cam.z === 1)) {
                if (p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h) {
                  highlight(null);
                  set(world(p));
                }
              } else change(r.cam, r.cam.z * (span ? span / r.span : 1), r.start, p);
            }}
            onResponderRelease={() => {
              const r = gesture.current;
              if (!r.moved) {
                highlight(null);
                set(world(r.start));
              }
            }}
          />
          <View style={{ position: 'absolute', top: 10, left: 10, display: list ? 'none' : 'flex' }}>
            <Button title={'Hazards · ' + m.obstacles.length} action={() => show(true)} />
          </View>
          <View style={{ position: 'absolute', top: 10, right: 10, gap: 5, display: list ? 'none' : 'flex' }}>
            <Button title="＋" label="Zoom in" action={() => zoom(1.6)} />
            <Button title="−" label="Zoom out" action={() => zoom(1 / 1.6)} />
            <Button title="Fit" action={() => move(initial)} />
          </View>
          <Text pointerEvents="none" style={[s.small, { position: 'absolute', bottom: 5, left: 7, fontSize: 10 }]}>
            © OpenStreetMap contributors
          </Text>
          {list && (
            <ScrollView
              style={[StyleSheet.absoluteFill, { backgroundColor: '#0B1F3AFB' }]}
              contentContainerStyle={{ padding: 16, gap: 12 }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={[s.text, { flex: 1, fontSize: 18 }]}>Reach &amp; carry</Text>
                <Button title="Map" action={() => show(false)} />
              </View>
              <Text style={s.note}>
                From the modeled tee. Aim uses your shot line. Route uses the course path. Nearby features may
                belong to another hole. Verify all carries on the course.
              </Text>
              <Text style={s.note}>
                {coverage.outlines} mapped outlines · {coverage.estimates} estimated markers.
                {' '}{coverage.outlines === 0 ? 'No hazard boundaries on file for this hole.' : 'Boundary coverage is partial.'}
              </Text>
              {coverage.crossings.map((hit, i) =>
                <Text style={[s.text, { color: sand }]} key={i}>
                  Aim crosses mapped {hit.kind} · {hit.near}–{hit.far} yd
                </Text>)}
              {!checks.length && <Text style={s.text}>No mapped hazards here. Coverage is incomplete.</Text>}
              {checks.map(({ obstacle: o, index: i, near, far, onAim, caution }) => (
                <Pressable
                  key={i}
                  accessibilityRole="button"
                  style={[s.row, { backgroundColor: '#213751', borderRadius: 12 }]}
                  onPress={() => {
                    highlight(i);
                    change(
                      initial,
                      2.5,
                      { x: w / 2 + (o.mark.x - origin.x) * base, y: h / 2 + (o.mark.y - origin.y) * base },
                      mid,
                    );
                    show(false);
                  }}
                >
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={[s.text, { color: o.kind === 'bunker' ? sand : blue }]}>
                      {(o.kind === 'bunker' ? 'B' : 'W') + (i + 1)} {o.kind} · {o.side}
                      {caution ? ' · Check' : ''}
                    </Text>
                    <Text style={s.note}>
                      {onAim ? 'Aim' : 'Route'} · Reach {near} · Carry {far} yd
                    </Text>
                  </View>
                  <Text style={s.text}>›</Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
        </View>
        <ScrollView
          style={{ flexGrow: 0, flexShrink: 1, maxHeight: compact ? '48%' : '60%' }}
          contentContainerStyle={{ paddingBottom: 3 }}
        >
          <View style={[s.row, { justifyContent: 'center', paddingVertical: 6, flexWrap: 'wrap' }]}>
            {m.layup && (
              <Button title="Lay up" active={!list && target === m.layup} action={() => choose(m.layup)} />
            )}
            {m.shot && (
              <Button
                title={m.par === 3 ? 'Green' : 'Balanced'}
                active={!list && target === m.shot}
                action={() => choose(m.shot)}
              />
            )}
            {m.aggressive && (
              <Button
                title="Attack"
                active={!list && target === m.aggressive}
                action={() => choose(m.aggressive)}
              />
            )}
          </View>
          <View style={{ flexDirection: 'row', paddingHorizontal: 14 }} accessibilityLiveRegion="polite">
            {['TEE TO TARGET', 'TO GREEN CENTER'].map((name, i) => (
              <View key={name} style={{ flex: 1, alignItems: 'center' }}>
                <Text style={s.small}>{name}</Text>
                <Text style={[s.text, { fontSize: 34, color: i ? 'white' : lime }]}>
                  {(i ? left : from) ?? '—'}
                  <Text style={{ fontSize: 17 }}> yd</Text>
                </Text>
              </View>
            ))}
          </View>
          {landing && plan.allowed && (
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: inspect }}
              onPress={() => setInspect(!inspect)} style={{ padding: 10, minHeight: 48, alignItems: 'center' }}>
              <Text style={[s.note, { color: blue }]}>{inspect ? 'Hide landing range' : 'Explore landing range'}</Text>
              {inspect && <Text style={[s.note, { textAlign: 'center' }]}>
                Short carry leaves {landing.nearLeave} yd to center. Long carry leaves {landing.farLeave} yd.
                {' '}Based on your middle 60% of carries along this line. Side miss and roll are unknown.
              </Text>}
            </Pressable>
          )}
          {target && from != null && (
            <TargetAdvice yards={from} hazardous={!!warning} plan={plan} onCompare={() => setCompare(true)} />
          )}
          <Text
            style={[
              s.note,
              { textAlign: 'center', marginHorizontal: 8, color: caution ? sand : band ? blue : 'white' },
            ]}
          >
            {caution
              ? (selected ? '' : 'Check ') +
                caution.obstacle.kind +
                ' · ' +
                (caution.onAim ? 'aim' : 'route') +
                ' ' +
                caution.near +
                '–' +
                caution.far +
                ' yd'
              : band && profile
                ? 'Blue · Carry spread ' + Math.round(profile.low) + '–' + Math.round(profile.high) + ' yd'
                : caption + ' · Tap or drag to aim'}
          </Text>
          <Text style={[s.note, { textAlign: 'center', marginHorizontal: 8, marginTop: 2 }]}>
            Tee estimate · Some hazards missing
          </Text>
        </ScrollView>
      </View>
    </Modal>
  );
}
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: navy },
  canvas: { flex: 1, backgroundColor: '#153B36', overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 9,
    minHeight: 46,
    gap: 7,
  },
  text: { fontSize: 17, fontWeight: '800', color: '#FFF' },
  small: { fontSize: 17, fontWeight: '800', color: '#BCD2DA', letterSpacing: 0 },
  note: { fontSize: 17, color: '#BCD2DA', lineHeight: 21 },
  btn: {
    backgroundColor: '#233F5A',
    borderRadius: 13,
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
