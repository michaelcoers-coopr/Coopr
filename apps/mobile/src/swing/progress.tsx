import { useState } from 'react';
import { limit, practiceSet, plan, summary, tempo, type Command, type Entry, type SimCarry } from './journal';
import type { Clip } from './metrics';

type Props = {
  entries: Entry[];
  act: (command: Command) => void;
  pending: boolean;
};
const day = (row: Entry) =>
  new Date(row.id).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const yards = (e: Entry) => (e.carry === null ? '—' : e.carry + ' yd');
const ratio = (e: Entry) => tempo(e).toFixed(2) + ' : 1';
const change = (a: number, b: number) => (a > b ? '+' : '') + (a - b).toFixed(2);

function Compare({ current, best }: { current: Entry; best: Entry }) {
  return (
    <div>
      <p>Your best · {day(best)}</p>
      <table>
        <thead>
          <tr>
            <th>Timing</th>
            <th>This swing</th>
            <th>Best</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Tempo</td>
            <td>{ratio(current)}</td>
            <td>{ratio(best)}</td>
          </tr>
          <tr>
            <td>Back</td>
            <td>{current.back.toFixed(2)} s</td>
            <td>{best.back.toFixed(2)} s</td>
          </tr>
          <tr>
            <td>Down</td>
            <td>{current.down.toFixed(2)} s</td>
            <td>{best.down.toFixed(2)} s</td>
          </tr>
          <tr>
            <td>Matched carry</td>
            <td>{yards(current)}</td>
            <td>{yards(best)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export function SaveReview({
  clip,
  id,
  shots,
  entries,
  act,
  pending,
  ready,
}: Props & { clip: Clip; id: number; shots: SimCarry[]; ready: boolean }) {
  const saved = entries.find((e) => e.id === id);
  const [match, pick] = useState(saved?.club === clip.club ? (saved.match ?? '') : '');
  const available = shots.filter(
    (s) => s.club === clip.club && !entries.some((e) => e.id !== id && e.match === s.id),
  );
  const shot = available.find((s) => s.id === match);
  const current = summary(clip, id, shot);
  const { best, focus, drills, cue, personal, carryNote } = plan(current, entries);
  const full = entries.length >= limit && !saved;
  const unchanged = saved && JSON.stringify({ ...current, favorite: saved.favorite }) === JSON.stringify(saved);
  return (
    <>
      <section className="box journal">
        <div className="eyebrow">YOUR SWING LOG</div>
        <h2>{clip.club || 'Choose a club to save'}</h2>
        {clip.club ? (
          <>
            {available.length > 0 ? (
              <label>
                Match a simulator shot
                <select value={shot?.id ?? ''} onChange={(e) => pick(e.target.value)}>
                  <option value="">No shot linked</option>
                  {available.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.source} · #{s.number} · {s.carry} yd
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <small>No unused simulator carries match this club. You can still save the timing.</small>
            )}
            {shot && (
              <small>
                Link only if this clip shows that shot. The number is its position in your local shot log. This
                link never changes your Bag.
              </small>
            )}
            {best && <Compare current={current} best={best} />}
            <small>
              Save this review date, club, timing, movement estimates and optional shot link on this device. No
              video, frames or joint coordinates are saved. Manage entries under Saved swings.
            </small>
            {full && <p>Log full. Delete one saved swing before adding another.</p>}
            <button
              disabled={!ready || pending || !!unchanged || full}
              onClick={() => act({ type: 'save', entry: current })}
            >
              {unchanged ? 'Saved on this device' : saved ? 'Update saved swing' : 'Save swing summary'}
            </button>
            {unchanged && (
              <button onClick={() => act({ type: 'favorite', id })} disabled={pending}>
                {saved.favorite ? 'Unmark personal best' : 'Mark as personal best'}
              </button>
            )}
          </>
        ) : (
          <p>Open Edit checkpoints and select a club. You can also review without saving.</p>
        )}
      </section>
      <div className="box journal">
        <div className="eyebrow">NEXT PRACTICE</div>
        <h2>{focus}</h2>
        <p>{cue}</p>
        {carryNote && <small>{carryNote}</small>}
        <ol>
          {drills.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ol>
        <small>
          {personal
            ? 'Your reference uses this club only. Check contact and ball flight before changing your rhythm.'
            : 'The full-swing tempo reference is a practice cue. Mark a saved swing as your best for a personal reference.'}
        </small>
      </div>
    </>
  );
}

function Trend({ rows }: { rows: Entry[] }) {
  const data = rows.slice(0, 10).reverse();
  const max = Math.max(...data.map(tempo));
  const min = Math.min(...data.map(tempo));
  const span = Math.max(0.5, max - min);
  const points = data.map((e, i) => ({
    x: 8 + (240 * i) / (data.length - 1),
    y: 36 - (50 * (tempo(e) - (max + min) / 2)) / span,
  }));
  return (
    <div>
      <svg
        role="img"
        aria-label={'Tempo ratios, oldest to newest, ' + data.map((e) => tempo(e).toFixed(2)).join(', ')}
        viewBox="0 0 256 72"
        style={{ width: '100%', display: 'block' }}
      >
        {points.map(({ x, y }, i) => (
          <line key={i} x1={x} x2={x} y1={y} y2={68} stroke="#37546e" />
        ))}
        <polyline
          fill="none"
          stroke="#c1fa53"
          strokeLinejoin="round"
          strokeWidth="2.5"
          points={points.map((p) => p.x + ',' + p.y).join(' ')}
        />
        {points.map(({ x, y }, i) => (
          <circle key={i} cx={x} cy={y} r={4} fill={i === data.length - 1 ? '#c1fa53' : '#fff'} />
        ))}
      </svg>
      <small>
        Last {data.length} · oldest to newest · {min.toFixed(2)} to {max.toFixed(2)}
      </small>
    </div>
  );
}

export function Journal({ entries, act, pending }: Props) {
  const [selected, select] = useState('');
  const [confirm, ask] = useState<number | 'all' | null>(null);
  const clubs = [...new Set(entries.map((e) => e.club))];
  const club = clubs.includes(selected) ? selected : clubs[0];
  const rows = entries.filter((e) => e.club === club);
  const recent = rows[0],
    first = rows[rows.length - 1],
    best = rows.find((e) => e.favorite);
  if (!recent || !first) return null;
  const session = practiceSet(entries, recent.club);
  return (
    <details className="journal">
      <summary>Saved swings · {entries.length}</summary>
      <label>
        Progress by club
        <select
          value={club}
          onChange={(e) => {
            select(e.target.value);
            ask(null);
          }}
        >
          {clubs.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <div className="box">
        <div className="eyebrow">LATEST TEMPO</div>
        <h2>{ratio(recent)}</h2>
        {rows.length > 1 ? (
          <p>
            {change(tempo(recent), tempo(first))} since {day(first)} · {rows.length} swings
          </p>
        ) : (
          <p>Save another swing with this club to see the change.</p>
        )}
        {rows.length >= 3 && <Trend rows={rows} />}
        {session && <section className="box">
          <div className="eyebrow">THREE-SWING CHECK</div>
          <h2>{session.hits} of 3 on rhythm</h2>
          <p>Your last three had a median tempo of {session.center.toFixed(2)} to 1.
            Practice goal · within 0.30 of your {session.reference} ({session.goal.toFixed(2)} to 1).</p>
          <strong>{session.cue}</strong>
          <p>Make five rehearsals. Record three more swings with {recent.club} and check again.</p>
        </section>}
        {best && best !== recent && <Compare current={recent} best={best} />}
        <small>Choose one personal best per club. The next review uses that tempo for your drills.</small>
      </div>
      {rows.map((e) => (
        <details key={e.id}>
          <summary>
            {e.favorite ? '★ ' : ''}
            {day(e)} · {ratio(e)}
          </summary>
          <p>
            {e.back.toFixed(2)} s back · {e.down.toFixed(2)} s down · Matched carry {yards(e)}
          </p>
          <small>
            Start to impact ·{' '}
            {(['sway', 'lift', 'head'] as const)
              .map(
                (k, i) =>
                  ['Hip sway', 'Chest lift', 'Head shift'][i] +
                  ' ' +
                  (e[k] === null ? '—' : e[k]!.toFixed(1) + e.unit),
              )
              .join(' · ')}
          </small>
          <button disabled={pending} onClick={() => act({ type: 'favorite', id: e.id })}>
            {e.favorite ? 'Unmark personal best' : 'Mark as personal best'}
          </button>
          <button disabled={pending} onClick={() => ask(e.id)}>
            Delete swing
          </button>
          {confirm === e.id && (
            <div className="row">
              <button onClick={() => ask(null)}>Cancel</button>
              <button
                disabled={pending}
                onClick={() => {
                  act({ type: 'delete', id: e.id });
                  ask(null);
                }}
              >
                Confirm delete
              </button>
            </div>
          )}
        </details>
      ))}
      <button onClick={() => ask('all')}>Clear saved swings</button>
      {confirm === 'all' && (
        <>
          <p>
            Remove all {entries.length} summaries across every club? Original shots and videos stay where they are.
          </p>
          <div className="row">
            <button onClick={() => ask(null)}>Cancel</button>
            <button
              disabled={pending}
              onClick={() => {
                act({ type: 'clear' });
                ask(null);
              }}
            >
              Delete all
            </button>
          </div>
        </>
      )}
    </details>
  );
}
