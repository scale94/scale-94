import { DOMAIN_HUES_RAW } from './domainHues.generated.js';

// ── Hue wheel ────────────────────────────────────────────────────────────────
// A domain's colour is not hand-picked: it is the angle of its feature vector
// in the principal plane of all 81 domains, frozen by scripts/gen-domain-hues.mjs
// (collider/domainHueWheel.js documents the method). This is the ONE place the
// wheel is rotated: change HUE_WHEEL_OFFSET_DEG to dial in every colour at once.
export const HUE_WHEEL_OFFSET_DEG = 0;
const wrap360 = (d) => ((d % 360) + 360) % 360;
export const domainHue = (id, offsetDeg = HUE_WHEEL_OFFSET_DEG) => wrap360(DOMAIN_HUES_RAW[id] + offsetDeg);
const withHue = (list) => list.map((d) => ({ ...d, hue: domainHue(d.id) }));

// ── Domain library (mirrors the 16 domains in latent_collider.rs) ────────────
const RAW_DOMAINS = [
  { id: 0,  name: 'Post-Quantum Cryptography',   short: 'PQC' },
  { id: 1,  name: 'Benthic Biocenosis',           short: 'BENTH' },
  { id: 2,  name: 'Bouligand Helicoidal Armor',   short: 'BOULG' },
  { id: 3,  name: 'Feigenbaum Universality',       short: 'FEIGEN' },
  { id: 4,  name: 'Mycelial Network Topology',     short: 'MYCEL' },
  { id: 5,  name: 'Transformer Attention Heads',   short: 'ATTN' },
  { id: 6,  name: 'Thermodynamic Free Energy',     short: 'THERMO' },
  { id: 7,  name: 'Surveillance Percolation',      short: 'PANOPT' },
  { id: 8,  name: 'Twisted Bilayer Graphene',      short: 'GRAPHN' },
  { id: 9,  name: 'Ostrom Commons Governance',     short: 'OSTROM' },
  { id: 10, name: 'Kuramoto Synchronization',      short: 'KURAM' },
  { id: 11, name: 'Baudrillard Simulacra',         short: 'BAUDRL' },
  { id: 12, name: 'Plasma Confinement Fusion',     short: 'PLASMA' },
  { id: 13, name: 'Semiotic Code Collapse',         short: 'SEMIO' },
  { id: 14, name: 'Evolutionary Game Theory',       short: 'EVOL' },
  { id: 15, name: 'Metabolic Rift Ecology',         short: 'RIFT' },
];

// ── Block II: Elemental Domains (v1.2.0) — 21st-century periodic table ───────
const RAW_ELEM_DOMAINS = [
  { id: 16, name: 'Radon Infiltration Dynamics',      short: 'Rn' },
  { id: 17, name: 'Lithium Extraction Ecology',       short: 'Li' },
  { id: 18, name: 'Silicon Gate Logic',               short: 'Si' },
  { id: 19, name: 'Carbon Allotropic Collapse',       short: 'C' },
  { id: 20, name: 'Cobalt Supply Chain Conflict',     short: 'Co' },
  { id: 21, name: 'Phosphorus Depletion Crisis',      short: 'P' },
  { id: 22, name: 'Uranium Critical Mass',            short: 'U' },
  { id: 23, name: 'Gallium Arsenide Photonics',       short: 'GaAs' },
  { id: 24, name: 'Neodymium Magnetic Monopoly',      short: 'Nd' },
  { id: 25, name: 'Helium-3 Scarcity Horizon',        short: 'He³' },
  { id: 26, name: 'Mercury Phase Boundary',           short: 'Hg' },
  { id: 27, name: 'Plutonium Proliferation Geometry',  short: 'Pu' },
  { id: 28, name: 'Copper Electrification Bottleneck', short: 'Cu' },
  { id: 29, name: 'Nitrogen Fixation Collapse',       short: 'N' },
  { id: 30, name: 'Tungsten Densification Regime',    short: 'W' },
  { id: 31, name: 'Iodine Thyroid Cascade',           short: 'I' },
];

// ── Block III: Philosophy & Mathematics (Scale 16.16) ────────────────────────
const RAW_PHIL_MATH_DOMAINS = [
  { id: 32, name: 'Phenomenology of the Witness',  short: 'PHENOM' },
  { id: 33, name: 'Hegelian Dialectic Synthesis',     short: 'HEGEL' },
  { id: 34, name: 'Phenomenological Qualia Binding',  short: 'QUALIA' },
  { id: 35, name: 'Deleuze Rhizomatic Ontology',      short: 'RHZM' },
  { id: 36, name: 'Hyperbolic Horizon Geometry',         short: 'HYPERB' },
  { id: 37, name: 'Gödel Incompleteness Barrier',      short: 'GÖDEL' },
  { id: 38, name: 'Lattice Sieve Hardness',          short: 'LSIEVE' },
  { id: 39, name: 'Ergodic Ocean Mixing',           short: 'ERGOD' },
];

// ── Block IV: Chemistry, Biology & Humanities ────────────────────────────────
const RAW_LIFE_HUM_DOMAINS = [
  { id: 40, name: 'Molecular Chirality Recognition',   short: 'CHIRAL' },
  { id: 41, name: 'Terpene Scaffold Architecture',      short: 'TERPN' },
  { id: 42, name: 'Olfactory Receptor Binding',         short: 'OR' },
  { id: 43, name: 'Volatility Ladder',        short: 'VOLAT' },
  { id: 44, name: 'Photochemical Rest Drift',       short: 'PHOTO' },
  { id: 45, name: 'Olfactory Bulb Combinatorics',       short: 'BULB' },
  { id: 46, name: 'Braudel Longue Durée',               short: 'DURÉE' },
  { id: 47, name: 'Fragrance Cultural History',          short: 'PARFUM' },
];

// ── Block V: Cognitive, Aesthetic & Synthetic Integration ────────────────────
const RAW_COGN_SYNTH_DOMAINS = [
  { id: 48, name: 'Predictive Coding Architecture',    short: 'PRED' },
  { id: 49, name: 'Piriform Cortex Encoding',           short: 'PIRFM' },
  { id: 50, name: 'Proustian Memory Cascade',            short: 'PROUST' },
  { id: 51, name: 'Kantian Sublime Aesthetics',          short: 'SUBLM' },
  { id: 52, name: 'Fragrance Accord Theory',              short: 'ACCRD' },
  { id: 53, name: 'Negative Space Composition',             short: 'NEGSP' },
  { id: 54, name: 'Drydown Arc',              short: 'DRYDN' },
  { id: 55, name: 'Autopoietic Self-Organization',        short: 'AUTO' },
  { id: 56, name: 'Chimera Forge Synthesis',               short: 'FORGE' },
  { id: 57, name: 'Fragrance Intelligence',            short: 'JNSQ' },
];

// ── Block VI: Fish Scale Doctrine ─────────────────────────────────────────────
const RAW_FSK_DOMAINS = [
  { id: 58, name: 'Pirarucu Biological Armor',      short: 'PIRAR' },
  { id: 59, name: 'Bouligand Helicoidal Defense',      short: 'BOULG²' },
  { id: 60, name: 'Narcos · Plata o Plomo',           short: 'NARCOS' },
  { id: 61, name: 'Fermion-Boson Shell Theory',         short: 'SHELL' },
  { id: 62, name: 'Scalar Sovereignty Invariance',      short: 'SCLR' },
  { id: 63, name: 'Eco Aesthetics Dialectic',            short: 'ECO·A' },
  { id: 64, name: 'Eco Semiotics Axiom of Lie',          short: 'ECO·S' },
  { id: 65, name: 'Sokushinbutsu Entropic Stasis',        short: 'SOKU' },
  { id: 66, name: 'Tyler Monarch Fight Club',             short: 'TYLER' },
  { id: 67, name: 'Levamisole Cut Exploit',               short: 'LEVAM' },
  { id: 68, name: 'Purity-Corruption Paradox',             short: 'PURITY' },
  { id: 69, name: '1995 Rave Legacy Substrate',            short: 'RAVE' },
];

// ── Block VII: Planet System ──────────────────────────────────────────────────
const RAW_PLANET_DOMAINS = [
  { id: 70, name: 'Sol Chromosphere Sovereignty',     short: '☉' },
  { id: 71, name: 'Mercury Messenger Precession',     short: '☿' },
  { id: 72, name: 'Venus Greenhouse Seduction',       short: '♀' },
  { id: 73, name: 'Terra Biosphere Accord',           short: '⊕' },
  { id: 74, name: 'Luna Tidal Synchrony',             short: '☽' },
  { id: 75, name: 'Mars Iron War Geology',            short: '♂' },
  { id: 76, name: 'Jupiter Storm Kingship',           short: '♃' },
  { id: 77, name: 'Saturn Ring Time Compression',     short: '♄' },
  { id: 78, name: 'Uranus Obliquity Doctrine',        short: '⛢' },
  { id: 79, name: 'Neptune Deep Current Sovereignty', short: '♆' },
  { id: 80, name: 'Pluto Underworld Threshold',       short: '♇' },
];

export const DOMAINS = withHue(RAW_DOMAINS);
export const ELEM_DOMAINS = withHue(RAW_ELEM_DOMAINS);
export const PHIL_MATH_DOMAINS = withHue(RAW_PHIL_MATH_DOMAINS);
export const LIFE_HUM_DOMAINS = withHue(RAW_LIFE_HUM_DOMAINS);
export const COGN_SYNTH_DOMAINS = withHue(RAW_COGN_SYNTH_DOMAINS);
export const FSK_DOMAINS = withHue(RAW_FSK_DOMAINS);
export const PLANET_DOMAINS = withHue(RAW_PLANET_DOMAINS);

// Unified lookup by id — keeps DOMAINS array untouched for animation code
export const ALL_DOMAINS = [...DOMAINS, ...ELEM_DOMAINS, ...PHIL_MATH_DOMAINS, ...LIFE_HUM_DOMAINS, ...COGN_SYNTH_DOMAINS, ...FSK_DOMAINS, ...PLANET_DOMAINS];
export const domainById = (id) => ALL_DOMAINS.find(d => d.id === id);
/** The two collided domains by full name — how a sealed kernel identifies its collision. */
export const domainPair = (a, b) => `${domainById(a).name} × ${domainById(b).name}`;
