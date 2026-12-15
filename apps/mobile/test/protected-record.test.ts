import { beforeEach, expect, it } from 'vitest';
import { vault } from './secure-store-mock';
import { protectedRecord } from '../src/protected-record.native';

beforeEach(() => vault.clear());
function fixture(initial: string | null) {
  let raw = initial;
  const store = { get: () => raw, set: (s: string) => { raw = s; } };
  return { store, record: protectedRecord('device', store, JSON.parse) };
}

it('migrates valid large records with fresh nonces, keeping only the key in the vault', () => {
  const text = JSON.stringify({ note: '⛳'.repeat(5000) });
  const { store, record } = fixture(text);
  expect(record.get()).toBe(text);
  const first = store.get();
  expect(first).not.toContain('⛳');
  expect([...vault.values()].map(s => s.length)).toEqual([64]);
  record.set(text);
  expect(store.get()).not.toBe(first);
  expect(record.get()).toBe(text);
});
it('fails closed on loss or tamper without replacing the original bytes', () => {
  const { store, record } = fixture(null);
  record.set('{}');
  const original = store.get()!;
  store.set(original.slice(0, -2) + (original.endsWith('00') ? '01' : '00'));
  expect(() => record.get()).toThrow();
  expect(() => record.set('{}')).toThrow();
  store.set(original);
  vault.clear();
  expect(() => record.get()).toThrow();
  expect(() => record.set('{}')).toThrow();
  expect(store.get()).toBe(original);
  expect(vault.size).toBe(0);
});
it('preserves invalid legacy rows and retries interrupted conversion', () => {
  const { store, record } = fixture('{');
  expect(() => record.get()).toThrow();
  expect(store.get()).toBe('{');
  store.set('{}');
  const write = store.set;
  store.set = () => { throw new Error('interrupted'); };
  expect(() => record.get()).toThrow();
  expect(store.get()).toBe('{}');
  store.set = write;
  expect(record.get()).toBe('{}');
  expect(store.get()).not.toBe('{}');
});
