import { useEffect, useState } from 'react';
import { visible, posture, num } from './metrics';
import { movement, sampleAt, steps, type ReviewClip, type Sample } from './motion';

function Twin({ c, f }: { c: ReviewClip; f: Sample }) {
  const p = f.points;
  const r = Math.max(c.width, c.heightPx) / 72;
  const links = [
    [5, 6],
    [5, 7],
    [6, 8],
    [7, 9],
    [8, 10],
    [5, 11],
    [6, 12],
    [11, 12],
    [11, 13],
    [12, 14],
    [13, 15],
    [14, 16],
  ] as const;
  return (
    <svg role="img" aria-label="2D skeleton" viewBox={'0 0 ' + c.width + ' ' + c.heightPx}>
      {links.map(([a, b]) => {
        const u = p[a],
          v = p[b];
        return visible(u) && visible(v) ? (
          <line
            key={a + '-' + b}
            x1={u.x}
            y1={u.y}
            x2={v.x}
            y2={v.y}
            stroke={a % 2 ? '#c1fa53' : '#80d8ff'}
            strokeWidth={1.4 * r}
            strokeLinecap="round"
          />
        ) : null;
      })}
      {p.map((v, i) =>
        visible(v) && (i === 0 || (i >= 5 && i < 17)) ? (
          <circle key={i} cx={v.x} cy={v.y} r={i === 0 ? r * 3 : r} fill="white" />
        ) : null,
      )}
    </svg>
  );
}
function Readouts({ c, f }: { c: ReviewClip; f: Sample }) {
  const m = movement(c, f);
  function value(x: number | null) {
    return x == null ? '—' : (x >= 0.05 ? '+' : '') + x.toFixed(1) + m.unit;
  }
  return (
    <div className="readouts">
      <div>
        Hip sway<b>{value(m.sway)}</b>
      </div>
      <div>
        Chest lift<b>{value(m.lift)}</b>
      </div>
      <div>
        Head shift<b>{m.head == null ? '—' : m.head.toFixed(1) + m.unit}</b>
      </div>
      <div>
        Tilt<b>{num(posture(f.points).tilt)}</b>
      </div>
    </div>
  );
}
export function Replay({ clip, history }: { clip: ReviewClip; history: ReviewClip[] }) {
  const [position, set] = useState(1),
    [play, toggle] = useState(false),
    [index, select] = useState(-1);
  const [overlay, setOverlay] = useState(false);
  const ref = history[index];
  const max = clip.finish && (!ref || ref.finish) ? 3 : 2;
  const a = sampleAt(clip, position),
    b = ref ? sampleAt(ref, position) : null;
  useEffect(() => {
    if (!play) return;
    let id = 0,
      last = performance.now();
    function tick(now: number) {
      const step = (now - last) / 1500;
      last = now;
      set((p) => Math.min(max, p + step));
      id = requestAnimationFrame(tick);
    }
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [play, max]);
  useEffect(() => {
    if (position >= max) toggle(false);
  }, [position, max]);
  const jump = (p: number) => {
    toggle(false);
    set(p);
  };
  const views = steps.slice(0, max + 1);
  const sampled = clip.samples.length > 0 && (!ref || ref.samples.length > 0);
  return (
    <section className="lab">
      <div className="eyebrow">{ref ? 'SYNCED COMPARISON' : 'MOTION REPLAY'}</div>
      {history.length > 0 && (
        <select
          aria-label="Compare with"
          value={index}
          onChange={(e) => {
            jump(1);
            select(+e.target.value);
          }}
        >
          <option value={-1}>Show my skeleton</option>
          {history.map((c, i) => (
            <option value={i} key={i}>
              Compare with swing {i + 1} · {c.club || 'No club'}
            </option>
          ))}
        </select>
      )}
      <div className="pair">
        <figure>
          <div>
            <img src={a.image} alt="Current swing" />
            {overlay && <Twin c={clip} f={a} />}
          </div>
          <figcaption>Current · {a.time.toFixed(2)} s</figcaption>
        </figure>
        <figure>
          <div>{ref && b ? <>
            <img src={b.image} alt="Earlier swing" />
            {overlay && <Twin c={ref} f={b} />}
          </> : <Twin c={clip} f={a} />}</div>
          <figcaption>{b ? 'Swing ' + (index + 1) + ' · ' + b.time.toFixed(2) + ' s' : '2D skeleton'}</figcaption>
        </figure>
      </div>
      <button aria-pressed={overlay} onClick={() => setOverlay(!overlay)}>
        {overlay ? 'Hide joint lines' : 'Show joint lines'}
      </button>
      {(a.points.filter(visible).length < 8 || (b && b.points.filter(visible).length < 8)) && (
        <small>Limited tracking. Check the points in Edit checkpoints.</small>
      )}
      <div className="row">
        {views.map((v, i) => (
          <button key={v} aria-pressed={Math.round(position) === i} onClick={() => jump(i)}>
            {v}
          </button>
        ))}
      </div>
      {sampled && (
        <>
          <input
            type="range"
            aria-label="Replay position"
            min={0}
            max={max}
            step={0.001}
            value={position}
            onChange={(e) => jump(+e.target.value)}
          />
          <button
            onClick={() => {
              if (position >= max) set(0);
              toggle(!play);
            }}
          >
            {play ? 'Pause replay' : ref ? 'Play in sync' : 'Play motion'}
          </button>
        </>
      )}
      {ref && b && (ref.club && ref.club === clip.club ?
        <p>Time from start · {(a.time - clip.marks[0]!.time).toFixed(2)} s here,
          {' '}{(b.time - ref.marks[0]!.time).toFixed(2)} s earlier. Check the same camera angle before comparing.</p>
        : <p>Different or unknown clubs. Use these views for visual review only.</p>)}
      {ref && <strong>Current · {clip.club || 'Swing'}</strong>}
      <Readouts c={clip} f={a} />
      {ref && b && (
        <>
          <strong>
            Swing {index + 1} · {ref.club || 'Swing'}
          </strong>
          <Readouts c={ref} f={b} />
        </>
      )}
      <small>
        {sampled
          ? 'Sampled frames aligned by swing phase. Each phase plays at the same pace.'
          : 'Checkpoint view. Scan both clips for motion playback.'}{' '}
        Compare the same club and camera angle.
      </small>
      <small>
        2D estimates from Start. Positive sway moves right on screen. Lift uses shoulder height. Head shift tracks
        the nose. % uses frame height. Blanks mean low visibility.
      </small>
    </section>
  );
}
