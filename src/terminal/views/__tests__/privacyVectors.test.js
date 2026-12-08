// The privacy page states what this browser keeps. A per-visitor signing key
// exists (identityVault, used by /SCENT, /LEDGER, /MERCURY, /CRYPTOGRAPHY), so
// the copy must say so, and must name the /LEDGER verdict archive.
import { describe, it, expect } from 'vitest';
import { VECTORS } from '../privacyVectors.js';

const local = () => VECTORS.find((v) => v.id === 'COOKIE_STATUS').detail;

describe('privacy copy — client enclave', () => {
  it('no longer claims that no persistent identity is constructed', () => {
    expect(local()).not.toMatch(/No persistent client-side identity/);
  });

  it('names the signing key, where it lives, and that it links what it signs', () => {
    expect(local()).toMatch(/ML-DSA-65/);
    expect(local()).toMatch(/IndexedDB/);
    expect(local()).toMatch(/\/LEDGER/);
    expect(local()).toMatch(/a key, not a name/);
  });

  it('names the /LEDGER verdict archive kept on this device', () => {
    expect(local()).toMatch(/verdict archive/);
  });
});
