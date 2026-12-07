// Small, failure-tolerant wrappers around the Fullscreen API.
export const fullscreenAvailable = () => typeof document !== 'undefined' && !!document.fullscreenEnabled && typeof document.documentElement.requestFullscreen === 'function';
export const isFullscreen = () => typeof document !== 'undefined' && !!document.fullscreenElement;

/** Must be called inside a user gesture. Resolves false when unavailable or denied; never throws. */
export async function requestAppFullscreen(): Promise<boolean> {
  if (!fullscreenAvailable() || isFullscreen()) return isFullscreen();
  try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); return true; } catch { return false; }
}

export function exitAppFullscreen(): void {
  if (!isFullscreen()) return;
  document.exitFullscreen().catch(() => { /* already left */ });
}
