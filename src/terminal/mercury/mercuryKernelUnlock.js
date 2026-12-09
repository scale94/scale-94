// src/terminal/mercury/mercuryKernelUnlock.js — the systemless-root flag.
// Systemless: the flag lives in memory only. It survives walking between tabs
// and is gone on reload, so every visit starts hidden and the seven taps are
// earned again. (The old persisted key `mercury_kernel_v1` is no longer read.)
const EVENT = 'mercurykernel:change';
let unlocked = false;

export function isMercuryKernelUnlocked() {
  return unlocked;
}

export function unlockMercuryKernel() {
  unlocked = true;
  try { window.dispatchEvent(new CustomEvent(EVENT)); } catch { /* no window */ }
}

// Dev/QA and tests only — no UI surfaces this; a reload relocks.
export function relockMercuryKernel() {
  unlocked = false;
  try { window.dispatchEvent(new CustomEvent(EVENT)); } catch { /* no window */ }
}

export function subscribeMercuryKernel(fn) {
  const handler = () => fn();
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}
