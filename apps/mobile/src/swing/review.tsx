'use dom';
import { useEffect, useRef, useState } from 'react';
import type { DOMProps } from 'expo/dom';
import { measure, phases, notes, visible, joints, num, type Frame } from './metrics';
import { draw, seek, still } from './drawing';
import { Replay } from './replay';
import { steps, type ReviewClip, type Sample } from './motion';
import { Journal, SaveReview } from './progress';
import type { Ledger, Entry, Command, SimCarry } from './journal';
import { css } from './theme';

type Props = {
  bag: { label: string; carry: number | null }[];
  native: boolean;
  ledger: Ledger;
  shots: SimCarry[];
  share: (ext: string, chunk: string, first: boolean, last: boolean) => Promise<void>;
  dom?: DOMProps;
};
const blank = () => [null, null, null, null] as (Frame | null)[];
const err = (e: unknown) => (e instanceof Error ? e.message : 'Try another clip.');
export default function Review({ bag, native, share, ledger, shots }: Props) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState(false);
  const [saveIssue, reportIssue] = useState(false);
  const [rowId, setId] = useState(0);
  const [resetLog, askReset] = useState(false);
  async function act(command: Command) {
    setPending(true);
    try {
      const rows = await ledger(command);
      if (!rows) throw Error();
      setEntries(rows);
      reportIssue(false);
      setReady(true);
    } catch {
      reportIssue(true);
    } finally {
      setPending(false);
    }
  }
  useEffect(() => {
    void act({ type: 'load' });
  }, []);
  const video = useRef<HTMLVideoElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    cancel = useRef(false);
  const [url, setUrl] = useState(''),
    [size, setSize] = useState([] as number[]);
  const [time, setTime] = useState(0),
    [phase, setPhase] = useState(0),
    [joint, setJoint] = useState(17);
  const [frames, setFrames] = useState(blank),
    [stills, setStills] = useState<string[]>([]);
  const [samples, setSamples] = useState<Sample[]>([]);
  const [auto, setAuto] = useState(true);
  const [suggested, setSuggested] = useState(false);
  const scanToken = useRef(0);
  const loaded = useRef(false);
  const resumeTime = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(''),
    [msg, setMsg] = useState(''),
    [clip, setClip] = useState<ReviewClip | null>(null);
  const [club, setClub] = useState(''),
    [name, setName] = useState(''),
    [height, setHeight] = useState('');
  const [scale, setScale] = useState<number[]>([]),
    [history, setHistory] = useState<ReviewClip[]>([]);
  const [w = 0, h = 0, duration = 0] = size;
  const selected = frames[phase];
  const previous = history
    .slice()
    .reverse()
    .find((item) => item.club === club && !!club);
  const here = selected && Math.abs(selected.time - time) < 0.001;
  useEffect(
    () => () => {
      cancel.current = true;
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  useEffect(() => {
    const el = canvas.current;
    if (!el || !w) return;
    const ctx = el.getContext('2d')!;
    // Keep dots readable on high-resolution phone clips without allocating a 4K overlay.
    const scale = Math.min(1, 540 / Math.max(w, h));
    el.width = Math.round(w * scale);
    el.height = Math.round(h * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (here)
      draw(
        ctx,
        selected.points,
        frames.filter((s): s is Frame => !!s),
        time,
      );
  }, [frames, time, phase, w, h, here, selected, clip]);
  async function playback() {
    const v = video.current;
    if (!v) return;
    if (!v.paused) {
      v.pause();
      return;
    }
    if (v.currentTime >= duration - 0.05) v.currentTime = 0;
    v.playbackRate = 0.5;
    try {
      await v.play();
    } catch {
      setMsg('Use the timeline to move through this clip.');
    }
  }
  function reset() {
    scanToken.current++;
    loaded.current = false;
    setSuggested(false);
    setBusy('');
    video.current?.pause();
    setPlaying(false);
    setClip(null);
    setMsg('');
    setFrames(blank());
    setStills([]);
    setSamples([]);
    setPhase(0);
    setScale([]);
    setJoint(17);
    setTime(0);
    setSize([]);
    setUrl('');
  }
  function pick(f?: File) {
    if (!f) return;
    reset();
    if (f.size > 80000000 || !f.size || !/^video\//.test(f.type)) {
      setMsg('Choose a video up to 80 MB.');
      return;
    }
    setId(Date.now());
    setUrl(URL.createObjectURL(f));
  }
  function show(t: number) {
    const v = video.current;
    if (!v) return;
    v.pause();
    v.currentTime = t;
    setTime(t);
    setMsg('');
  }
  function update(frame: Frame) {
    setFrames((old) => old.map((s, i) => (i === phase ? frame : s)));
    const image = still(video.current!, frame);
    setStills((old) => {
      const out = old.slice();
      out[phase] = image;
      return out;
    });
  }
  function cancelScan() {
    scanToken.current++;
    show(resumeTime.current);
    setMsg('Scan canceled. Mark the checkpoints by hand or retry.');
    setBusy('');
  }
  async function autoScan() {
    const v = video.current!;
    v.pause();
    const token = ++scanToken.current;
    const cancelled = () => scanToken.current !== token || video.current !== v;
    setBusy('Scanning swing…');
    setMsg('');
    resumeTime.current = time;
    try {
      const { scan } = require('./scan') as typeof import('./scan');
      const result = await scan(v, cancelled, (text) => {
        if (!cancelled()) setBusy(text);
      });
      if (!result || cancelled()) return;
      setSamples(result.samples);
      if (result.found && !frames.some(Boolean)) {
        const { marks, finish } = result.found;
        setFrames([...marks, finish]);
        setStills(result.images);
        setSuggested(true);
        setPhase(0);
        show(marks[0]!.time);
      } else {
        show(time);
        setMsg(
          frames.some(Boolean)
            ? 'Motion captured. Your manual marks are unchanged.'
            : 'No clear swing found. Mark Start, Top and Impact by hand or try a steadier clip of one swing.',
        );
      }
    } catch {
      if (!cancelled()) {
        show(time);
        setMsg('Scan unavailable. Mark your checkpoints manually.');
      }
    } finally {
      if (!cancelled()) setBusy('');
    }
  }
  async function mark() {
    const v = video.current!;
    v.pause();
    setBusy('Finding joints on this device…');
    setMsg('');
    try {
      await seek(v, time);
      const { pose } = require('./pose') as typeof import('./pose');
      const points = await pose(v);
      update({ time, points });
      setMsg(
        points.filter(visible).length < 8
          ? 'Few joints visible. Correct the dots or use timing only.'
          : 'Check the lines. Tap the clubhead to add its position.',
      );
    } catch {
      if (v.readyState >= 2) {
        update({ time, points: [] });
        setMsg('Automatic tracking unavailable. Add points by hand or use timing only.');
      } else setMsg('Could not read this frame. Try another clip.');
    } finally {
      setBusy('');
    }
  }
  function annotate(e: React.MouseEvent<HTMLCanvasElement>) {
    if (busy || clip || playing || video.current?.seeking) return;
    const rect = e.currentTarget.getBoundingClientRect(),
      x = ((e.clientX - rect.left) * w) / rect.width,
      y = ((e.clientY - rect.top) * h) / rect.height;
    if (joint === 18) {
      setScale((prev) => (prev.length === 1 ? [prev[0]!, y] : [y]));
      setMsg(
        scale.length === 1
          ? 'Height reference set. Choose a joint to resume editing.'
          : 'Now tap the ground at your feet.',
      );
      return;
    }
    if (!selected || !here) {
      setMsg('Mark the frame before adding points.');
      return;
    }
    const points = selected.points.slice();
    points[joint] = { x, y, score: 1 };
    update({ ...selected, points });
    setMsg(joints[joint] + ' marked.');
  }
  function confirm() {
    video.current?.pause();
    if (frames[3] && frames[2] && frames[3].time <= frames[2].time) {
      setMsg('Place Finish after Impact or remove Finish.');
      return;
    }
    const c: ReviewClip = {
      samples,
      finish: frames[3] ?? null,
      club,
      marks: frames.slice(0, 3).filter((s): s is Frame => !!s),
      stills,
      width: w,
      heightPx: h,
      height: Number(height) || null,
      scale: scale.length === 2 ? Math.abs(scale[1]! - scale[0]!) : null,
      carry: bag.find((b) => b.label === club)?.carry ?? null,
    };
    try {
      measure(c);
      setClip(c);
      setMsg('');
      setJoint(17);
      video.current?.closest('.sr')?.scrollTo(0, 0);
    } catch (e) {
      setMsg(err(e));
    }
  }
  async function save(ext: 'pdf' | 'mp4') {
    if (!clip) return;
    setMsg('');
    setBusy('Preparing ' + ext.toUpperCase() + '…');
    cancel.current = false;
    try {
      const { report, movie } = require('./exports') as typeof import('./exports');
      const bytes =
        ext === 'pdf'
          ? await report(clip, [...history, clip], name)
          : await movie(video.current!, clip, setBusy, () => cancel.current);
      if (cancel.current) return;
      if (native) {
        const step = 192 * 1024;
        for (let i = 0; i < bytes.length; i += step) {
          if (cancel.current) return;
          let data = '';
          for (let j = i; j < Math.min(i + step, bytes.length); j += 8192)
            data += String.fromCharCode(...bytes.subarray(j, Math.min(j + 8192, i + step)));
          await share(ext, btoa(data), i === 0, i + step >= bytes.length);
        }
      } else {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(
          new Blob([new Uint8Array(bytes)], { type: ext === 'pdf' ? 'application/pdf' : 'video/mp4' }),
        );
        link.download = 'COOPR-swing.' + ext;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      }
      setMsg('Export prepared. Only share with permission.');
    } catch (e) {
      setMsg(err(e));
    } finally {
      if (video.current) video.current.currentTime = time;
      setBusy('');
    }
  }
  const m = clip ? measure(clip) : null,
    n = clip ? notes(clip) : null;
  return (
    <div className="sr" style={{ height: native ? '100dvh' : undefined }}>
      <style>{css + (native ? 'body{margin:0;background:#091a30}' : '')}</style>
      <main>
        <div className="eyebrow">COOPR &nbsp; / &nbsp; SWING LAB 2.1</div>
        {!url && (
          <>
            <div className="hero">
              <h1>
                See your swing.
                <br />
                Find your rhythm.
              </h1>
              <svg className="art" viewBox="0 0 320 145" aria-hidden="true">
                <path d="M10 128H310M45 14V128M160 14V128M275 14V128" stroke="#38536b" strokeDasharray="4 5" />
                <path d="M42 11 Q -12 124 153 125 T289 19" fill="none" stroke="#c1fa53" strokeWidth="2" />
                {[46, 160, 274].map((x, i) => (
                  <g
                    key={x}
                    transform={'translate(' + x + ',0)'}
                    stroke={i === 1 ? '#c1fa53' : '#a4bed5'}
                    strokeWidth="4"
                    strokeLinecap="round"
                    fill="none"
                  >
                    <circle cx="4" cy="38" r="8" />
                    <path d="M5 52 L-6 85 L-22 124 M-6 85 L15 101 L22 124 M-7 53L18 54" />
                    <path
                      d={
                        [
                          'M-7 53 L4 76 L18 54 M4 76 L33 122',
                          'M-7 53 L-27 27 L18 54 M-27 27 L18 8',
                          'M-7 53 L13 74 L18 54 M13 74 L4 122',
                        ][i]
                      }
                    />
                  </g>
                ))}
              </svg>
              <p>Replay your swing and compare it with your own timing. Check each estimate before reviewing.</p>
              <label className="autodetect">
                <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
                Auto-detect checkpoints
              </label>
              <small>
                {auto
                  ? 'Your clip is scanned on this device as soon as you choose it.'
                  : 'Mark frames yourself or run a scan later.'}
              </small>
              <label className="pick">
                Choose a swing video
                <input
                  type="file"
                  aria-label="Choose a swing video"
                  accept="video/*"
                  onChange={(e) => pick(e.target.files?.[0])}
                />
              </label>
            </div>
            <Journal entries={entries} act={act} pending={pending} />
            <h2>Film one full swing</h2>
            <p>
              Use a steady, level phone. Keep one golfer, both feet and the club in view. Include a moment before
              takeaway and after impact.
            </p>
            <small>
              Up to 12 seconds · 80 MB. Use normal playback speed. Clips clear when you leave. Only summaries you
              choose to save stay in your log.
            </small>
            <details>
              <summary>Technology &amp; licenses</summary>
              <small style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                {require('./notices.json').text}
              </small>
            </details>
            {history.length > 0 && (
              <>
                <p>{history.length} earlier reviews in this session.</p>
                <button
                  onClick={() => {
                    setHistory([]);
                    setName('');
                    setClub('');
                    setHeight('');
                  }}
                >
                  Clear session
                </button>
              </>
            )}
          </>
        )}
        {url && (
          <>
            <fieldset disabled={!!busy}>
              <div style={{ display: clip ? 'none' : 'block' }}>
                <div
                  className="stage"
                  style={{
                    width: w && h ? 'min(100%, ' + Math.round((43 * w) / h) + 'vh)' : '100%',
                    aspectRatio: w && h ? w + '/' + h : '4 / 3',
                  }}
                >
                  <video
                    ref={video}
                    onPlay={() => setPlaying(true)}
                    onPause={(e) => {
                      setPlaying(false);
                      setTime(e.currentTarget.currentTime);
                    }}
                    onTimeUpdate={(e) => {
                      if (!e.currentTarget.paused) setTime(e.currentTarget.currentTime);
                    }}
                    src={url}
                    playsInline
                    muted
                    preload="auto"
                    onLoadedMetadata={(e) => {
                      const v = e.currentTarget;
                      if (!(v.duration > 0.15 && v.duration <= 12.05 && v.videoWidth > 0 && v.videoHeight > 0)) {
                        reset();
                        setMsg('Trim the clip to one swing, up to 12 seconds.');
                        return;
                      }
                      if (loaded.current) return;
                      loaded.current = true;
                      setSize([v.videoWidth, v.videoHeight, v.duration]);
                      if (auto) void autoScan();
                    }}
                    onError={() => {
                      reset();
                      setMsg('Cannot read that clip. Try a standard MP4.');
                    }}
                  />
                  <canvas
                    aria-label="Correct a joint or mark clubhead"
                    ref={canvas}
                    width={1}
                    height={1}
                    onClick={annotate}
                  />
                </div>
              </div>
              {!clip && duration > 0 && (
                <>
                  {suggested && (
                    <div className="box">
                      <strong>Estimated checkpoints</strong>
                      <small>
                        Wrist motion suggests these frames. Check the actual contact in your video and use Replace
                        Impact to adjust.
                      </small>
                      <button
                        onClick={() => {
                          setFrames(blank());
                          setStills([]);
                          setPhase(0);
                          setJoint(17);
                          setSuggested(false);
                          show(0);
                        }}
                      >
                        Clear checkpoints
                      </button>
                    </div>
                  )}
                  {!samples.length && !busy && (
                    <button className="go" onClick={autoScan}>
                      {frames.some(Boolean) ? 'Scan motion only' : 'Find checkpoints'}
                    </button>
                  )}
                  <div className="lab">
                    <div className="row">
                      {steps.map((p, i) => (
                        <button
                          key={p}
                          aria-pressed={phase === i}
                          onClick={() => {
                            setPhase(i);
                            setJoint(17);
                            show(frames[i]?.time ?? time);
                          }}
                        >
                          {frames[i] ? '✓ ' : ''}
                          {p}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p>
                      {
                        [
                          'First movement away from the ball',
                          'Last frame before the club changes direction',
                          'Club meets the ball',
                          'Optional · End of follow-through',
                        ][phase]
                      }
                    </p>
                    <input
                      type="range"
                      aria-label="Swing timeline"
                      min="0"
                      max={duration - 0.001}
                      step=".001"
                      value={time}
                      onChange={(e) => show(+e.target.value)}
                    />
                    <div className="row">
                      <button onClick={() => show(Math.max(0, time - 1 / 60))}>− 1/60 s</button>
                      <span style={{ textAlign: 'center' }}>{time.toFixed(3)} s</span>
                      <button onClick={() => show(Math.min(duration - 0.001, time + 1 / 60))}>+ 1/60 s</button>
                    </div>
                  </div>
                  <div className="row">
                    <button onClick={playback}>{playing ? 'Pause' : 'Play ½×'}</button>
                    <button className="go" disabled={playing} onClick={mark}>
                      {selected ? 'Replace' : 'Mark'} {steps[phase]}
                    </button>
                  </div>
                  {phase === 3 && selected && (
                    <button
                      onClick={() => {
                        setFrames(frames.slice(0, 3).concat(null));
                        setStills(stills.slice(0, 3));
                      }}
                    >
                      Remove Finish
                    </button>
                  )}
                  {here && (
                    <>
                      <label>
                        Tap the image to mark or correct
                        <select value={joint} onChange={(e) => setJoint(Number(e.target.value))}>
                          {joints.map((j, i) =>
                            i > 0 && i < 5 ? null : (
                              <option key={j} value={i}>
                                {j}
                              </option>
                            ),
                          )}
                          <option value={18}>Standing height</option>
                        </select>
                      </label>
                      {joint !== 18 && visible(selected.points[joint]) && (
                        <button
                          onClick={() => {
                            const points = selected.points.slice();
                            points[joint] = { x: 0, y: 0, score: 0 };
                            update({ ...selected, points });
                            setMsg('Point removed.');
                          }}
                        >
                          Remove {joints[joint]?.toLowerCase()} point
                        </button>
                      )}
                    </>
                  )}
                  <details>
                    <summary>Optional height reference</summary>
                    <p>
                      Use a frame standing upright in the same plane. Enter height, then tap the crown and ground
                      at your feet. Keep the phone fixed.
                    </p>
                    <input
                      type="number"
                      min={30}
                      max={96}
                      aria-label="Height in inches"
                      placeholder="Height in inches"
                      value={height}
                      onChange={(e) => setHeight(e.target.value)}
                    />
                    <button
                      onClick={() => {
                        setJoint(18);
                        setScale([]);
                        setMsg('Tap the crown of your head.');
                      }}
                    >
                      Set scale on video
                    </button>
                    {scale.length === 2 && (
                      <p>Reference spans {Math.round(Math.abs(scale[1]! - scale[0]!))} pixels.</p>
                    )}
                  </details>
                  <label>
                    Club
                    <select value={club} onChange={(e) => setClub(e.target.value)}>
                      <option value="">Unspecified</option>
                      {[
                        ...new Set([
                          ...bag.map((b) => b.label),
                          ...['Driver', '3W', '5i', '6i', '7i', '8i', '9i', 'PW', 'SW'],
                        ]),
                      ].map((b) => (
                        <option key={b}>{b}</option>
                      ))}
                    </select>
                  </label>
                </>
              )}
              {!clip && !!stills.length && (
                <div className="row">
                  {steps.slice(0, frames[3] ? 4 : 3).map((p, i) => (
                    <figure key={p}>
                      {stills[i] && <img src={stills[i]} alt={p + ' checkpoint'} />}
                      <figcaption>{p}</figcaption>
                    </figure>
                  ))}
                </div>
              )}
              {!clip && frames.slice(0, 3).every(Boolean) && (
                <>
                  <p>Check the lines on each frame first. Missing joints will stay blank.</p>
                  <button className="go" onClick={confirm}>
                    Confirm frames & review
                  </button>
                </>
              )}
              {clip && m && n && (
                <>
                  <Replay clip={clip} history={history} />
                  <SaveReview
                    clip={clip}
                    id={rowId}
                    entries={entries}
                    act={act}
                    pending={pending}
                    ready={ready}
                    shots={shots}
                  />
                  <div className="box">
                    <div className="eyebrow">BACKSWING / DOWNSWING</div>
                    <div className="value">{m.tempo.toFixed(2)} : 1</div>
                    <p>
                      {m.back.toFixed(2)} s back · {m.down.toFixed(2)} s down
                    </p>
                    <p>{n.second}</p>
                    <small>Full-swing reference ≈ 3 : 1. Timing depends on your frame choices.</small>
                  </div>
                  <div>
                    <h2>Camera view</h2>
                    <table>
                      <thead>
                        <tr>
                          <th>Estimate</th>
                          {phases.map((p) => (
                            <th key={p}>{p}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {(['tilt', 'left', 'right'] as const).map((k, i) => (
                          <tr key={k}>
                            <td>{['Torso tilt', 'Left knee', 'Right knee'][i]}</td>
                            {m.poses.map((p, j) => (
                              <td key={j}>{num(p[k])}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p>
                    Start to impact · Nose shift <b>{num(m.shift, ' ' + m.unit)}</b>
                  </p>
                  {height && m.unit !== 'in' && (
                    <small>
                      Height reference missing or too small. Use an upright reference spanning at least a quarter
                      of the frame.
                    </small>
                  )}
                  <small>
                    Two-dimensional estimates. Tilt is measured from vertical, knee bend from straight. A single
                    camera cannot verify hip rotation or true travel. Blanks mean low visibility.
                  </small>
                  {clip.carry != null && (
                    <div className="box">
                      <strong>
                        {club} · {Math.round(clip.carry)} yd
                      </strong>
                      <p>Median simulator carry from Bag. This clip does not change your caddie distances.</p>
                    </div>
                  )}
                  {history.length > 0 && (
                    <div>
                      <h2>Session tempo</h2>
                      {previous && (
                        <p>
                          <b>{Math.abs(m.tempo - measure(previous).tempo).toFixed(2)}</b> change in ratio from the
                          last {club} swing.{' '}
                          {Math.abs(m.tempo - 3) < Math.abs(measure(previous).tempo - 3)
                            ? 'Closer to the practice reference.'
                            : 'Compare the two swings with your ball flight.'}
                        </p>
                      )}
                      {[...history, clip].map((x, i) => (
                        <p key={i}>
                          {i + 1} · {x.club || 'Swing'} · {measure(x).tempo.toFixed(2)} : 1
                        </p>
                      ))}
                    </div>
                  )}
                  <details>
                    <summary>Compare timing & sources</summary>
                    <p>You · {m.tempo.toFixed(2)} : 1</p>
                    <p>
                      Amateur study · about 3 : 1. Professional training reference · 3 : 1. These overlap. Tempo
                      alone does not tell us your skill level.
                    </p>
                    <small>
                      Garmin Tempo Training · Tour Tempo · Effect of slope change on kinematics of amateur golfers’
                      full swing, PMID 37066928. COOPR uses a ±0.3 practice guide around 3.0.
                    </small>
                  </details>
                  <label>
                    Optional name for PDF
                    <input maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
                  </label>
                  <button className="go" onClick={() => save('pdf')}>
                    Export one-page PDF
                  </button>
                  <button onClick={() => save('mp4')}>Export silent MP4</button>
                  <small>
                    Exports include images. MP4 uses sampled poses, with a dotted line between any clubhead marks.
                    Share only with permission.
                  </small>
                  <button
                    onClick={() => {
                      setClip(null);
                      show(time);
                    }}
                  >
                    Edit checkpoints
                  </button>
                  <button
                    onClick={() => {
                      setHistory([...history.slice(-4), clip]);
                      reset();
                    }}
                  >
                    Compare another swing
                  </button>
                </>
              )}
              <button onClick={reset}>Clear clip</button>
            </fieldset>
          </>
        )}
        {saveIssue && (
          <div className="box" role="alert">
            <p>Saved swings unavailable. You can still review a clip without saving.</p>
            <button disabled={pending} onClick={() => act({ type: 'load' })}>
              Reload saved swings
            </button>
            {!ready &&
              (!resetLog ? (
                <button onClick={() => askReset(true)}>Clear unreadable log</button>
              ) : (
                <>
                  <p>This removes all saved summaries across every club.</p>
                  <button onClick={() => askReset(false)}>Cancel</button>
                  <button
                    disabled={pending}
                    onClick={() => {
                      act({ type: 'clear' });
                      askReset(false);
                    }}
                  >
                    Delete all
                  </button>
                </>
              ))}
          </div>
        )}
        {(busy || msg) && (
          <div role="status" className="notice" style={{ position: 'sticky', bottom: 8 }}>
            {busy || msg}
            {busy.startsWith('Scanning') && <button onClick={cancelScan}>Cancel scan</button>}
            {busy.startsWith('Drawing') && (
              <button
                onClick={() => {
                  cancel.current = true;
                }}
              >
                Cancel export
              </button>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
