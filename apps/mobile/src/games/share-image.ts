// Android may return from the chooser before the receiving app opens its URI.
const GRACE_MS = 15 * 60 * 1000;
const active = new Set<string>();
const prefix = 'coopr-recap-';

export async function clearExpiredRecaps() {
  const { Paths, File } = await import('expo-file-system');
  for (const entry of Paths.cache.list()) {
    if (!(entry instanceof File) || active.has(entry.uri)) continue;
    const stamp = /^coopr-recap-(\d{13})\.png$/.exec(entry.name)?.[1];
    if (stamp && Date.now() - Number(stamp) >= GRACE_MS) entry.delete();
  }
}

export async function shareRecapImage(bytes: Uint8Array, platform: 'ios' | 'android') {
  const sharing = await import('expo-sharing');
  if (!bytes.length || !await sharing.isAvailableAsync()) throw new Error('Image sharing unavailable');
  const { File, Paths } = await import('expo-file-system');
  const file = new File(Paths.cache, prefix + Date.now() + '.png');
  file.create();
  active.add(file.uri);
  let handedOff = false;
  const remove = () => {
    // A failed cleanup is retried on the next visit to Games.
    try { if (file.exists) file.delete(); } catch { /* cache may already be purged */ }
  };
  try {
    await file.write(bytes);
    await sharing.shareAsync(file.uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: 'Share round recap' });
    handedOff = true;
  } finally {
    active.delete(file.uri);
    if (platform === 'android' && handedOff) setTimeout(remove, GRACE_MS);
    else remove();
  }
}
