// palette.js — composite exposure, tuned by eye with the user (Task 8).
// ref: concentration at which a channel's log exposure reaches ln 2 × gain.
// Channels: ΔT (°C), BOD, NO₃, deficit (mg/L). Measured after ~450 sim days:
// ΔT lives ~1 cell around a mouth (e-folds in 3 d), 3.5e-4..1.3e-2 there, so
// its ref sits far below BOD's to make the heat core read crimson.
export const OCEAN_EXPOSURE = {
  ref: [3e-5, 1e-3, 2e-3, 0.01],
  gain: [0.95, 0.38, 0.35, 0.7],
  rim: 1.4,
  aberration: 0.35,
};

// River-stage parcel colours: the composite's crimson / amber / green (the
// legend swatches, spec §1). ref: concentration at which a channel reaches
// 1 − 1/e of its colour — river concentrations are ~1e3× the ocean's, so these
// are not OCEAN_EXPOSURE's refs. deficitDim: brightness a fully deoxygenated
// parcel loses (deficit is absence of light). minAlpha: a clean parcel stays
// faintly visible.
export const RIVER_PALETTE = {
  crimson: [1, 0.09, 0.2],
  amber: [1, 0.62, 0],
  green: [0.22, 1, 0.08],
  ref: [2, 10, 10],
  deficitDim: 0.8,
  minAlpha: 0.25,
};

// Composite flow texture (river veins spec §2.4): value noise advected by the
// current over spanDays, two phases crossfaded. gain: emission swing about 1
// (mean-preserving, so exposure is unchanged on average). scale: noise
// frequency per grid cell.
export const OCEAN_FLOW = { spanDays: 12, gain: 0.55, scale: 0.35 };

// Plume isolation (author ruling 2026-12-09): while a river is lit, its own
// plume (the tracer) stays at full strength and every other plume, the rest
// of the void rim and the other verdict markers keep `dim` of their light.
// rampMs: wall-clock fade in/out. spinUpDays: how far the tracer is run ahead
// from zero when the lit river changes (3 × the 60-day nitrate e-fold);
// spinUpStepsPerFrame: its per-frame step budget (halved under load).
export const OCEAN_ISOLATE = { dim: 0.18, rampMs: 350, spinUpDays: 180, spinUpStepsPerFrame: 24 };
