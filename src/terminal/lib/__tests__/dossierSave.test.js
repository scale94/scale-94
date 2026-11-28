// final review M8: some Safari / older Firefox abort a download whose anchor is
// detached or whose object URL is revoked at once.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { saveFile } from '../dossierExport.js';

beforeEach(() => {
  vi.useFakeTimers();
  URL.createObjectURL = vi.fn(() => 'blob:dossier');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('saveFile', () => {
  it('clicks an anchor that is in the document, removes it after, and revokes the URL only later', () => {
    let connected = null;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click() { connected = this.isConnected; });
    saveFile({ filename: 'x.html', mime: 'text/html', text: 'x' });
    expect(connected).toBe(true);
    expect(document.querySelector('a[download="x.html"]')).toBeNull();
    vi.advanceTimersByTime(9_999);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:dossier');
  });
});
