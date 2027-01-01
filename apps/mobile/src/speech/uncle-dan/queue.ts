export interface ClipSpeakRequest {
  clipIds: string[];
  fallbackText: string;
}

let pending: ClipSpeakRequest | null = null;

export function queueClipUtterance(request: ClipSpeakRequest | null): void {
  pending = request;
}

export function takeClipUtterance(): ClipSpeakRequest | null {
  const next = pending;
  pending = null;
  return next;
}

export function clearClipUtterance(): void {
  pending = null;
}
