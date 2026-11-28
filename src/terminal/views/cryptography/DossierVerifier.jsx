// DossierVerifier.jsx — /CRYPTOGRAPHY → verify a dossier (scent-aether P4 rulings 11–12).
// Drop or pick a dossier (.html or .md). The crypto lives in lib/verifyDossier.js;
// this host only renders the payload it hands back, as React text — never the
// file's own HTML. A file over 4 MiB is refused before it is read.
import { useCallback, useState } from 'react';
import { verifyDossier as defaultVerify, VERIFY_LINES, MAX_DOSSIER_BYTES } from '../../lib/verifyDossier';
import { formatFingerprint } from '../../lib/identityVault';
import { MATERIALS } from '../../scent/materials';

const STATE_TONE = {
  verified: 'text-emerald-300/80',
  forged: 'text-rose-300/90',
};
const btn = 'px-2 py-1 border border-orange-500/30 text-orange-300/80 text-[9px] tracking-widest uppercase rounded-sm hover:bg-orange-950/40 cursor-pointer';

async function readText(file) {
  if (typeof file.text === 'function') return file.text();
  return new Response(file).text();
}

// A dossier file is untrusted: every field is checked for its type before it is
// rendered, and anything that is not what a compiled formula holds is named,
// never guessed and never allowed to throw (final review I1).
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const txt = (v) => (typeof v === 'string' || num(v) ? String(v) : '');
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const stockText = (stock) => (stock === 1 ? 'neat' : num(stock) ? `${+(stock * 100).toFixed(4)}% stock` : 'stock ?');
const KIT_NAME = new Map(MATERIALS.map((m) => [m.id, m.name]));
const ifraName = (c, rows) => txt(c.standard)
  || txt(rows.find((r) => r.materialId === c.materialId)?.name)
  || txt(KIT_NAME.get(c.materialId))
  || txt(c.materialId);
const readable = (b) => isObj(b) && isObj(b.batch) && num(b.batch.grams) && num(b.batch.vialMl)
  && Array.isArray(b.rows) && b.rows.every((r) => isObj(r) && num(r.grams));

function BatchView({ b }) {
  if (!readable(b)) {
    return <div className="mt-2 text-rose-300/70">this batch could not be read — nothing here is shown as a weight</div>;
  }
  return (
    <div className="mt-2">
      <div className="text-orange-900/70">{b.batch.grams.toFixed(2)} g · {b.batch.vialMl} ml</div>
      {b.state !== 'ok' ? (
        <div className="text-rose-300/70">FORMULA INFEASIBLE — {txt(b.reason)}</div>
      ) : (
        <>
          {b.rows.map((r, i) => (
            <div key={i} className="mb-0.5">
              <div className="flex gap-2 text-orange-200/70">
                <span className="truncate min-w-0">{txt(r.name)}</span>
                <span className="ml-auto whitespace-nowrap">{r.grams.toFixed(2)} g</span>
              </div>
              <div className="text-[8px] text-orange-300/40">CAS {txt(r.cas)} · {stockText(r.stock)}</div>
            </div>
          ))}
          {num(b.alcoholGrams) && <div className="text-orange-300/60">ethanol top-up {b.alcoholGrams.toFixed(2)} g</div>}
          {Array.isArray(b.ifra) && b.ifra.filter((c) => isObj(c) && num(c.neatPct)).map((c, i) => (
            <div key={`ifra-${i}`} className={c.ok ? 'text-orange-300/60' : 'text-rose-300/80'}>
              {c.ok ? '✓' : '✗'} {ifraName(c, b.rows)} · {c.neatPct.toFixed(4)}% of {txt(c.limitPct)}%
            </div>
          ))}
        </>
      )}
      {Array.isArray(b.log) && b.log.map((l, i) => <div key={`log-${i}`} className="text-orange-300/40">{txt(l)}</div>)}
    </div>
  );
}

function PayloadView({ payload, verified }) {
  const batches = isObj(payload.formula?.batches) ? Object.entries(payload.formula.batches) : [];
  const build = isObj(payload.build) ? payload.build : {};
  return (
    <div data-testid="dossier-payload-view" className="mt-3 border-l border-orange-900/30 pl-3 text-[10px] font-mono">
      <div className="text-[8px] tracking-[0.25em] uppercase text-orange-900/70 mb-1">
        {verified ? 'the verified payload' : 'the payload as written — NOT VERIFIED'}
      </div>
      <div className="text-orange-200/80 font-sans text-[12px]">{txt(payload.name) || 'an unnamed accord'}</div>
      <div className="text-orange-300/50">
        BUILD 0x{txt(build.hash).slice(0, 8).toUpperCase()} · {txt(build.verdict)} · {txt(build.element)} · {txt(build.compiledAt)}
      </div>
      {batches.length === 0 && <div className="mt-2 text-rose-300/70">no batch could be read</div>}
      {batches.map(([k, b]) => <BatchView key={k} b={b} />)}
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
