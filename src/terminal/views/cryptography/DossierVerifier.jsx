// DossierVerifier.jsx — /CRYPTOGRAPHY → verify a dossier (scent-aether P4 rulings 11–12).
// Drop or pick a dossier (.html or .md). The crypto lives in lib/verifyDossier.js;
// this host only renders the payload it hands back, as React text — never the
// file's own HTML. A file over 4 MiB is refused before it is read.
import { useCallback, useState } from 'react';
import { verifyDossier as defaultVerify, VERIFY_LINES, MAX_DOSSIER_BYTES } from '../../lib/verifyDossier';
import { formatFingerprint } from '../../lib/identityVault';

const STATE_TONE = {
  verified: 'text-emerald-300/80',
  forged: 'text-rose-300/90',
};
const btn = 'px-2 py-1 border border-orange-500/30 text-orange-300/80 text-[9px] tracking-widest uppercase rounded-sm hover:bg-orange-950/40 cursor-pointer';

async function readText(file) {
  if (typeof file.text === 'function') return file.text();
  return new Response(file).text();
}

function PayloadView({ payload, verified }) {
  const b = payload.formula?.batches?.small ?? Object.values(payload.formula?.batches ?? {})[0];
  return (
    <div data-testid="dossier-payload-view" className="mt-3 border-l border-orange-900/30 pl-3 text-[10px] font-mono">
      <div className="text-[8px] tracking-[0.25em] uppercase text-orange-900/70 mb-1">
        {verified ? 'the verified payload' : 'the payload as written — NOT VERIFIED'}
      </div>
      <div className="text-orange-200/80 font-sans text-[12px]">{payload.name ?? 'an unnamed accord'}</div>
      <div className="text-orange-300/50">
        BUILD 0x{String(payload.build?.hash ?? '').slice(0, 8).toUpperCase()} · {payload.build?.verdict} · {payload.build?.element} · {payload.build?.compiledAt}
      </div>
      {b?.state === 'ok' && (
        <div className="mt-2">
          <div className="text-orange-900/70">{b.batch.grams.toFixed(2)} g · {b.batch.vialMl} ml</div>
          {b.rows.map((r) => (
            <div key={r.materialId} className="flex gap-2 text-orange-200/70">
              <span className="truncate min-w-0">{r.name}</span>
              <span className="ml-auto whitespace-nowrap">{r.grams.toFixed(2)} g</span>
            </div>
          ))}
          {typeof b.alcoholGrams === 'number' && <div className="text-orange-300/60">ethanol top-up {b.alcoholGrams.toFixed(2)} g</div>}
          {(b.log ?? []).map((l) => <div key={l} className="text-orange-300/40">{l}</div>)}
        </div>
      )}
    </div>
  );
}

export default function DossierVerifier({ verify = defaultVerify }) {
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);

  const check = useCallback(async (file) => {
    if (!file) return;
    if (file.size > MAX_DOSSIER_BYTES) { setResult({ state: 'too-large' }); return; }
    setBusy(true);
    try { setResult(await verify(await readText(file))); }
    catch (_) { setResult({ state: 'malformed' }); }
    finally { setBusy(false); }
  }, [verify]);

  const fp = result?.fp ?? result?.payload?.signer?.fp ?? null;

  return (
    <div data-testid="dossier-verifier" className="mt-8 font-mono">
      <div className="text-[10px] tracking-[0.3em] uppercase text-orange-400/80 mb-1">verify a dossier</div>
      <div className="text-[9px] text-orange-900/60 mb-3">
        ML-DSA-65 over the payload the dossier carries · the file&apos;s own page is never rendered here
      </div>
      <div
        data-testid="dossier-drop"
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); check(e.dataTransfer?.files?.[0]); }}
        className={`border border-dashed rounded-sm px-4 py-5 text-center text-[10px] ${over ? 'border-orange-400/60 text-orange-300/80' : 'border-orange-900/40 text-orange-900/70'}`}
      >
        drop a quintessence dossier (.html or .md) here, or{' '}
        <label className={btn}>
          pick a file
          <input type="file" accept=".html,.htm,.md,text/html,text/markdown" className="sr-only"
            onChange={(e) => { check(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
      </div>

      {busy && <div className="mt-3 text-[10px] text-orange-300/60">VERIFYING…</div>}
      {result && !busy && (
        <div role="status" className="mt-3 text-[10px]">
          <div className={`tracking-[0.12em] ${STATE_TONE[result.state] ?? 'text-orange-300/70'}`}>
            {VERIFY_LINES[result.state] ?? VERIFY_LINES.malformed}
          </div>
          {fp && <div className="text-orange-300/60 mt-1 break-all">signer FP {formatFingerprint(fp)}</div>}
          {result.state === 'verified' && (
            <div className="text-orange-300/60">
              {result.yours ? 'this is your identity' : 'not the identity held in this browser'}
            </div>
          )}
          {result.payload && <PayloadView payload={result.payload} verified={result.state === 'verified'} />}
        </div>
      )}
    </div>
  );
}
