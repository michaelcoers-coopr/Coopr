/** Missing optional fields may receive defaults; existing data may never be dropped. */
function preservesStoredFields(stored: unknown, parsed: unknown): boolean {
  if (stored === null || typeof stored !== 'object') return stored === parsed;
  if (Array.isArray(stored)) {
    return Array.isArray(parsed) && stored.length === parsed.length
      && stored.every((value, index) => preservesStoredFields(value, parsed[index]));
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
  return Object.entries(stored).every(([key, value]) =>
    value === undefined || (Object.hasOwn(parsed, key) && preservesStoredFields(value, (parsed as Record<string, unknown>)[key])));
}

/** Validate before using tolerant legacy parsers at a durable-storage boundary. */
export function safeSavedRead<T>(raw: string | null, parse: (raw: string | null) => T): T {
  if (raw === null) return parse(null);
  const stored: unknown = JSON.parse(raw);
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)
    || (stored as { version?: unknown }).version !== 1) throw new Error('Saved data has an unsupported format.');
  const parsed = parse(raw);
  if (!preservesStoredFields(stored, parsed)) throw new Error('Saved data could not be read completely.');
  return parsed;
}

/** An unsupported in-memory edit must not poison a previously readable save. */
export function safeSavedWrite<T>(value: T, parse: (raw: string | null) => T): string {
  const raw = JSON.stringify(value);
  const parsed = safeSavedRead(raw, parse);
  if (!preservesStoredFields(value, parsed)) throw new Error('Current data cannot be saved completely.');
  return raw;
}
