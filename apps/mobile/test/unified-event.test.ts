import { afterEach, describe, expect, it, vi } from 'vitest';
import { auburnCourse, highCedarsCourse } from '@coopr/course';
import { createEventStore } from '../src/events/store';
import { serveEvent } from '../src/events/serve';
import { flushEventOutbox, localEventScores, outboxNote, queueEventScore, saveSession, sessionFromJoin, type StorageLike } from '../src/events/client';
import { AUBURN_PARS, HIGH_CEDARS_PARS, type EventFormat } from '../src/events/types';

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

function fixture(format: EventFormat = 'scramble') {
  const store = createEventStore();
  const made = store.create({
    name: 'Panthers Golf Classic', charityName: 'Example', date: '2027-05-23',
    format, startStyle: 'shotgun',
    groups: ['Red', 'Blue'].map(name => ({name, players: [
      { name: 'Jo', role: 'scorer' }, { name: 'Sky', role: 'viewer' },
    ]})),
  });
  if (!made.ok) throw new Error(made.error);
  const {code,groups} = made.event;
  const group = groups[1]!;
  const joined = store.join(code, {groupId:group.id, playerId:group.players[0]!.id});
  if (!joined.ok) throw new Error(joined.error);
  const values = new Map<string,string>();
  const disk: StorageLike = {getItem: k => values.get(k) ?? null, setItem: (k,v) => values.set(k,v)};
  saveSession(sessionFromJoin(code, joined)!,disk);
  vi.stubEnv('EXPO_PUBLIC_EVENT_ORIGIN','https://event.test');
  const post = (url: string, init: RequestInit) => serveEvent(new Request(url,init),store);
  return {store,code,group,disk,post,admin:made.organizerToken};
}

describe('unified event card', () => {
  it('matches the solo par on every hole at both courses', () => {
    expect(auburnCourse.holes.map(h => h.par)).toEqual(AUBURN_PARS);
    expect(highCedarsCourse.holes.map(h => h.par)).toEqual(HIGH_CEDARS_PARS);
  });
  it('assigns the second shotgun slot and rejects an edit that would bypass the team cap', () => {
    const {store,code,group,admin}=fixture();
    expect(group.startingHole).toBe(2);
    expect(store.update(code,admin,{startTime:'09:00',mulliganScope:'player',mulliganMax:5}).ok).toBe(false);
    expect(store.publicView(code)).toMatchObject({startTime:'',mulliganScope:'team',mulliganMax:4});
  });
  it('keeps a correction and the next hole when the first POST completes late', async () => {
    const {store,code,group,disk,post}=fixture();
    let release!: () => void;
    const barrier = new Promise<void>(resolve => {release=resolve;});
    vi.stubGlobal('fetch',async (url:string,init:RequestInit) => { await barrier; return post(url,init); });
    queueEventScore(2,4,disk, undefined, 0);
    const first=flushEventOutbox(disk);
    queueEventScore(2,3,disk, undefined, 0);
    queueEventScore(3,5,disk, undefined, 0);
    release();
    await first;
    expect(localEventScores(code,group.id,disk, undefined, 0).map(e=>e.strokes)).toEqual([3,5]);
    await flushEventOutbox(disk);
    expect(outboxNote(disk)).toBeNull();
    expect(store.publicView(code)?.rows.find(r=>r.groupId===group.id)?.gross).toBe(8);
  });
  it('queues two individual cards on the same hole and retries an invalid receipt', async () => {
    const {store,code,group,disk,post}=fixture('stroke');
    vi.stubGlobal('fetch',async () => Response.json({}));
    queueEventScore(2,3,disk,group.players[0]!.id, 0);
    queueEventScore(2,5,disk,group.players[1]!.id, 0);
    await flushEventOutbox(disk);
    expect(localEventScores(code,group.id,disk, undefined, 0)).toHaveLength(2);
    vi.stubGlobal('fetch',post);
    await flushEventOutbox(disk);
    expect(outboxNote(disk)).toBeNull();
    expect(store.publicView(code)?.rows.filter(r=>r.groupId===group.id).map(r=>r.gross).sort()).toEqual([3,5]);
  });
  it('applies the browser allowlist before creating or reading an event', async () => {
    const store=createEventStore();
    vi.stubEnv('COOPR_BROWSER_ORIGINS','https://event.test');
    const request=(origin:string,method:string)=>serveEvent(new Request('https://event.test/v1/events',{method,headers:{origin}}),store);
    expect((await request('https://unlisted.test','POST')).status).toBe(403);
    expect((await request('https://unlisted.test','OPTIONS')).status).toBe(403);
    const ok=await request('https://event.test','OPTIONS');
    expect(ok.headers.get('access-control-allow-origin')).toBe('https://event.test');
    expect((await request('https://event.test','GET')).status).toBe(404);
    expect(store.snapshot()).toHaveLength(0);
  });
});
