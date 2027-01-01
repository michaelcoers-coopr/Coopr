import raw from './catalog.json';

export interface UncleDanClip {
  id: string;
  pool: string;
  text: string;
  spoken: string;
  kind: string;
  explicit: boolean;
  tags: string;
  slots: string;
  duration: number;
}

const loaded = raw as UncleDanClip[] | { default: UncleDanClip[] };
export const CLIPS: UncleDanClip[] = Array.isArray(loaded) ? loaded : loaded.default;

export const CLIP_BY_ID: ReadonlyMap<string, UncleDanClip> = new Map(CLIPS.map((clip) => [clip.id, clip]));

const POOLS = new Map<string, string[]>();
for (const clip of CLIPS) {
  const list = POOLS.get(clip.pool) ?? [];
  list.push(clip.id);
  POOLS.set(clip.pool, list);
}

export function clipOf(id: string): UncleDanClip | null {
  return CLIP_BY_ID.get(id) ?? null;
}

export function poolIds(pool: string): string[] {
  return POOLS.get(pool) ?? [];
}

export function poolCount(pool: string): number {
  return poolIds(pool).length;
}

export function hasClip(id: string): boolean {
  return CLIP_BY_ID.has(id);
}

export const CLIP_COUNT = CLIPS.length;
