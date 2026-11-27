export type HapticKind = 'perfect' | 'good' | 'miss' | 'tick';

export function triggerHaptic(kind: HapticKind, enabled: boolean): void {
  if (!enabled) return;
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;

  try {
    if (kind === 'perfect') {
      navigator.vibrate(12);
    } else if (kind === 'good') {
      navigator.vibrate(8);
    } else if (kind === 'miss') {
      navigator.vibrate([18, 26, 18]);
    } else {
      navigator.vibrate(6);
    }
  } catch {
    // Ignore unsupported vibration calls
  }
}
