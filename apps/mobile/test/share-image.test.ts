import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clearExpiredRecaps, shareRecapImage } from '../src/games/share-image';

const native = vi.hoisted(() => ({
  available: vi.fn(), send: vi.fn(), files: new Map<string, Uint8Array>(), write: vi.fn(),
}));
vi.mock('expo-sharing', () => ({ isAvailableAsync: native.available, shareAsync: native.send }));
vi.mock('expo-file-system', () => {
  class File {
    uri: string;
    constructor(_parent: unknown, public name: string) { this.uri = 'file:///cache/' + name; }
    get exists() { return native.files.has(this.name); }
    create() { native.files.set(this.name, new Uint8Array()); }
    async write(bytes: Uint8Array) { native.write(); native.files.set(this.name, bytes); }
    delete() { native.files.delete(this.name); }
  }
  return { File, Paths: { cache: { list: () => Array.from(native.files.keys(), name => new File(null, name)) } } };
});
const png = new Uint8Array([137, 80, 78, 71]);
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1800000000000);
  native.files.clear();
  vi.resetAllMocks();
  native.available.mockResolvedValue(true);
});
afterEach(() => vi.useRealTimers());

for (const os of ['ios', 'android'] as const) {
  it(os + ' hands off PNG bytes and cleans up after the receiver can read them', async () => {
    native.send.mockImplementation(async () => {
      expect(native.files.get('coopr-recap-1800000000000.png')).toEqual(png);
    });
    await shareRecapImage(png, os);
    expect(native.send).toHaveBeenCalledWith('file:///cache/coopr-recap-1800000000000.png',
      expect.objectContaining({ mimeType: 'image/png', UTI: 'public.png' }));
    expect(native.files.size).toBe(os === 'ios' ? 0 : 1);
    vi.advanceTimersByTime(15 * 60 * 1000);
    expect(native.files.size).toBe(0);
  });
  it(os + ' leaves no file when unavailable', async () => {
    native.available.mockResolvedValue(false);
    await expect(shareRecapImage(png, os)).rejects.toThrow();
    expect(native.files.size).toBe(0);
    expect(native.send).not.toHaveBeenCalled();
  });
  it(os + ' removes failed writes and rejected shares', async () => {
    native.write.mockImplementationOnce(() => { throw new Error('write'); });
    await expect(shareRecapImage(png, os)).rejects.toThrow('write');
    expect(native.files.size).toBe(0);
    native.send.mockRejectedValueOnce(new Error('share'));
    await expect(shareRecapImage(png, os)).rejects.toThrow('share');
    expect(native.files.size).toBe(0);
  });
}
it('clears only stale recap files, leaving fresh recaps and other cache entries intact', async () => {
  for (const name of ['coopr-recap-1799998000000.png','coopr-recap-1800000000000.png','another.png']) native.files.set(name,png);
  await clearExpiredRecaps();
  expect([...native.files.keys()]).toEqual(['coopr-recap-1800000000000.png','another.png']);
});
