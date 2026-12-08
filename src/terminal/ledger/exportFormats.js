import { WITNESS_LABEL, WITNESS_SIGN_LINES } from './verdictPayload';
import { VERDICT_VERIFY_LINES } from './verifyVerdict';
import { formatFingerprint } from '../lib/identityVault';
import { HASH_V } from './verdictModel';

// The witness as every export states it (spec §4): signed → label + key
// fingerprint (+ the exact signed payload in JSON-LD); otherwise the line saying why not.
function witnessOf(verdict) {
  if (!(verdict.hashV >= HASH_V)) return { signed: false, line: VERDICT_VERIFY_LINES.legacy };
  const sig = verdict.signature;
  if (sig?.state === 'signed') return { signed: true, fp: sig.fp, sig: sig.sig };
  return { signed: false, line: WITNESS_SIGN_LINES[sig?.reason] ?? WITNESS_SIGN_LINES.error };
}

const shortFp = (fp) => `${formatFingerprint(fp).split(' ').slice(0, 4).join(' ')}…`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function witnessProperties(verdict) {
  const w = witnessOf(verdict);
  const prop = (name, value) => ({ '@type': 'PropertyValue', name, value });
  if (!w.signed) return [prop('witness', w.line)];
  return [
    prop('hashV', verdict.hashV),
    prop('witnessLabel', WITNESS_LABEL),
    prop('witnessFingerprint', w.fp),
    prop('signedPayload', verdict.payload),
    prop('mldsa65Signature', w.sig),
  ];
}

export function generateJsonLd(verdict) {
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    name: `Thermodynamic Audit Verdict: ${verdict.status}`,
    description: verdict.ruling,
    identifier: verdict.hash,
    dateCreated: verdict.timestamp,
    creator: {
      '@type': 'SoftwareApplication',
      name: 'scale94.com — The Open Ledger',
      url: 'https://scale94.com',
    },
    spatialCoverage: {
      '@type': 'Place',
      geo: {
        '@type': 'GeoCoordinates',
        latitude: verdict.coordinates.lat,
        longitude: verdict.coordinates.lon,
      },
    },
    variableMeasured: Object.entries(verdict.input || {})
      .filter(([k]) => ['temp', 'do', 'bod', 'dt', 'epi', 'nitrate', 'flow'].includes(k))
      .map(([k, v]) => ({ '@type': 'PropertyValue', name: k, value: v })),
    additionalProperty: [
      { '@type': 'PropertyValue', name: 'verdictStatus', value: verdict.status },
      { '@type': 'PropertyValue', name: 'dependency', value: verdict.dependency },
      { '@type': 'PropertyValue', name: 'kernelId', value: verdict.kernelId },
      { '@type': 'PropertyValue', name: 'sha256', value: verdict.hash },
      ...witnessProperties(verdict),
    ],
  };
  return JSON.stringify(ld, null, 2);
}

function embedWitness(verdict) {
  const w = witnessOf(verdict);
  return w.signed ? `${esc(WITNESS_LABEL)} · WITNESSED BY ${esc(shortFp(w.fp))}` : esc(w.line);
}

export function generateEmbedHtml(verdict) {
  return `<div style="font-family:monospace;background:#0a0a0f;color:#cbd5e1;border:1px solid rgba(20,184,166,0.3);padding:16px;border-radius:4px;max-width:480px;">
  <div style="font-size:10px;text-transform:uppercase;letter-spacing:2px;color:#0d9488;margin-bottom:8px;">SCALE94 THERMODYNAMIC VERDICT</div>
  <div style="font-size:16px;font-weight:bold;color:${verdict.status === 'APPROVED' ? '#22c55e' : verdict.status === 'CONDITIONAL' ? '#eab308' : '#ef4444'};margin-bottom:8px;">${verdict.status}</div>
  <div style="font-size:11px;color:#64748b;margin-bottom:4px;">coordinates: ${verdict.coordinates.lat.toFixed(4)}, ${verdict.coordinates.lon.toFixed(4)}</div>
  <div style="font-size:11px;color:#64748b;margin-bottom:4px;">dependency: ${verdict.dependency}</div>
  <div style="font-size:10px;color:#475569;margin-bottom:8px;">hash: ${verdict.hash?.slice(0, 12)}...${verdict.hash?.slice(-8)}</div>
  <div style="font-size:10px;color:#0d9488;margin-bottom:8px;">${embedWitness(verdict)}</div>
  <div style="font-size:11px;color:#94a3b8;border-top:1px solid rgba(20,184,166,0.15);padding-top:8px;">${verdict.ruling?.slice(0, 200)}${(verdict.ruling?.length ?? 0) > 200 ? '...' : ''}</div>
  <div style="font-size:9px;color:#334155;margin-top:8px;"><a href="https://scale94.com" style="color:#0d9488;">scale94.com</a> · The Open Ledger · ${verdict.timestamp?.slice(0, 10)}</div>
</div>`;
}

function pdfWitnessLines(verdict) {
  const w = witnessOf(verdict);
  if (!w.signed) return [`Witness: ${w.line}`];
  return [
    `Witness: ${WITNESS_LABEL}`,
    `Witness key: ${formatFingerprint(w.fp)}`,
    'Signature: ML-DSA-65 — full signed payload and signature in the JSON-LD export',
  ];
}

export async function generatePdf(verdict) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const m = 20;
  let y = m;

  doc.setFont('courier', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(13, 148, 136);
  doc.text('SCALE94.COM — THE OPEN LEDGER', m, y);
  y += 6;
  doc.text('THERMODYNAMIC AUDIT VERDICT', m, y);
  y += 10;

  doc.setFontSize(18);
  doc.setTextColor(verdict.status === 'APPROVED' ? 34 : 239, verdict.status === 'APPROVED' ? 197 : 68, verdict.status === 'APPROVED' ? 94 : 68);
  doc.text(verdict.status, m, y);
  y += 10;

  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  const lines = [
    `Hash: ${verdict.hash}`,
    `Timestamp: ${verdict.timestamp}`,
    `Coordinates: ${verdict.coordinates.lat.toFixed(4)}, ${verdict.coordinates.lon.toFixed(4)}`,
    `Dependency: ${verdict.dependency}`,
    `Kernel: ${verdict.kernelId}`,
    ...pdfWitnessLines(verdict),
    '',
    'INPUT PARAMETERS:',
    ...Object.entries(verdict.input || {})
      .filter(([k]) => ['temp', 'do', 'bod', 'dt', 'epi', 'nitrate', 'flow'].includes(k))
      .map(([k, v]) => `  ${k}: ${v}`),
    '',
    'RULING:',
    ...(verdict.ruling || '').split('\n'),
  ];

  for (const line of lines) {
    if (y > 270) { doc.addPage(); y = m; }
    doc.text(line, m, y);
    y += 4.5;
  }

  doc.setFontSize(7);
  doc.setTextColor(51, 65, 85);
  doc.text(witnessOf(verdict).signed
    ? 'Generated by scale94.com — The Open Ledger. This verdict is SHA-256 hashed and witnessed by an ML-DSA-65 key.'
    : 'Generated by scale94.com — The Open Ledger. This verdict is SHA-256 hashed and immutable.', m, 285);

  doc.save(`verdict-${verdict.hash?.slice(0, 12)}.pdf`);
}
