// src/terminal/mercury/planet/clodSim.js — the soil clod's debris (spec 2026-12-11-mercury-soil-clod-design.md).
// Crumbs are little bodies: thrown, pulled back toward the planet, bouncing once or twice, then riding the spin where
// they stopped. Dust is lighter: it drags to a halt and fades. Fixed pools, oldest reused; nothing allocates per frame.

import { ROCK_R, DETACH_FADE_S, VISITOR_SLOTS } from './visitorSim';
import { qRotate, qRotateInv } from './breakupFamily';

export const CRUMB_MAX = 160;
export const DUST_MAX = 240;
export const CRUMB_FREE = 0, CRUMB_AIR = 1, CRUMB_REST = 2, CRUMB_FLUNG = 3;

export const CLOD_G = 1.2;                 // scene units/s²: an ejected crumb is back within about a second
export const CRUMB_BOUNCE = 0.35;          // share of the radial speed kept
export const CRUMB_FRICTION = 0.55;        // share of the sideways speed kept at each touch
export const CRUMB_SETTLE_V = 0.09;        // slower than this on touching, it stays
export const CRUMB_REST_LIFT = 0.55;       // × r: how high a settled crumb's centre sits
export const CRUMB_FLOAT_LIFT = 0.2;       // × r: on liquid it sits lower…
export const CRUMB_FADE_S = 0.8;           // …and every crumb shrinks away over its last moments
export const CRUMB_R_MIN = 0.09 * ROCK_R;
export const CRUMB_R_MAX = 0.36 * ROCK_R;
export const CHUNK_R_MIN = 0.4 * ROCK_R;   // the few big pieces a bursting clod breaks into
export const CHUNK_R_MAX = 0.55 * ROCK_R;
export const SHED_CRUMBS_S = 22;
export const SHED_DUST_S = 55;
export const DUST_DRAG = 2.2;              // 1/s

const MODES = Object.freeze({
  burst: { crumbs: 44, chunks: 4, dust: 70, up: [0.16, 0.6], side: [0.05, 0.45], life: [2.5, 4.5], floats: 0 },
  spray: { crumbs: 18, chunks: 0, dust: 24, up: [0.1, 0.35], side: [0.04, 0.25], life: [1.8, 3.2], floats: 0 },
  splash: { crumbs: 20, chunks: 0, dust: 10, up: [0.15, 0.45], side: [0.06, 0.3], life: [1.4, 2.4], floats: 1 },
});

export function createClod() {
  const f = (n) => new Float32Array(n);
  return {
    p: f(3 * CRUMB_MAX), v: f(3 * CRUMB_MAX), body: f(3 * CRUMB_MAX), axis: f(3 * CRUMB_MAX),
    ang: f(CRUMB_MAX), spin: f(CRUMB_MAX), r: f(CRUMB_MAX), age: f(CRUMB_MAX), life: f(CRUMB_MAX), flung: f(CRUMB_MAX),
    shade: f(CRUMB_MAX), state: new Uint8Array(CRUMB_MAX), floats: new Uint8Array(CRUMB_MAX), next: 0,
    dust: { p: f(3 * DUST_MAX), v: f(3 * DUST_MAX), age: f(DUST_MAX), life: f(DUST_MAX), size: f(DUST_MAX), next: 0 },
    shedC: f(VISITOR_SLOTS), shedD: f(VISITOR_SLOTS), rng: 0x5eed, busy: false,
  };
}

function rand(s) {
  s.rng = (s.rng + 0x6d2b79f5) >>> 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const range = (s, a, b) => a + (b - a) * rand(s);

const _p = [0, 0, 0], _v = [0, 0, 0], _d = [0, 0, 0], _t = [0, 0, 0];

// A random unit vector into out.
function randUnit(s, out) {
  const z = 2 * rand(s) - 1, a = 2 * Math.PI * rand(s), k = Math.sqrt(1 - z * z);
  out[0] = k * Math.cos(a); out[1] = k * Math.sin(a); out[2] = z;
  return out;
}

function addCrumb(s, pos, vel, r, life, floats) {
  const i = s.next;
  s.next = (i + 1) % CRUMB_MAX;
  const o = 3 * i;
  randUnit(s, _t);
  for (let k = 0; k < 3; k++) { s.p[o + k] = pos[k]; s.v[o + k] = vel[k]; s.axis[o + k] = _t[k]; }
  s.ang[i] = range(s, 0, 2 * Math.PI);
  // small pieces whirl, big ones roll
  s.spin[i] = range(s, 3, 9) * Math.sqrt(CRUMB_R_MAX / r) * (rand(s) < 0.5 ? -1 : 1);
  s.r[i] = r; s.age[i] = 0; s.life[i] = life; s.flung[i] = 0;
  s.shade[i] = rand(s); s.floats[i] = floats; s.state[i] = CRUMB_AIR;
  s.busy = true;
}

function addDust(s, pos, vel, size, life) {
  const D = s.dust, i = D.next;
  D.next = (i + 1) % DUST_MAX;
  const o = 3 * i;
  for (let k = 0; k < 3; k++) { D.p[o + k] = pos[k]; D.v[o + k] = vel[k]; }
  D.age[i] = 0; D.life[i] = life; D.size[i] = size;
  s.busy = true;
}

// many small, few large
const crumbRadius = (s) => CRUMB_R_MIN + (CRUMB_R_MAX - CRUMB_R_MIN) * rand(s) ** 3;

// The falling clod loses bits behind it; fractions carry over, so the rate holds at any frame rate.
export function shedClod(s, slot, pos, vel, dt, rate) {
  s.shedC[slot] += SHED_CRUMBS_S * rate * dt;
  s.shedD[slot] += SHED_DUST_S * rate * dt;
  while (s.shedC[slot] >= 1 || s.shedD[slot] >= 1) {
    const crumb = s.shedC[slot] >= 1;
    randUnit(s, _t);
    for (let k = 0; k < 3; k++) {
      _p[k] = pos[k] + _t[k] * ROCK_R * range(s, 0.5, 0.95);
      _v[k] = vel[k] * range(s, 0.1, 0.45) + _t[k] * 0.12;
    }
    if (crumb) { s.shedC[slot] -= 1; addCrumb(s, _p, _v, crumbRadius(s), range(s, 0.5, 1.2), 0); }
    else { s.shedD[slot] -= 1; addDust(s, _p, _v, ROCK_R * range(s, 0.15, 0.45), range(s, 0.35, 0.8)); }
  }
}

// The clod meets the surface at dirWorld, arriving with vel: 'burst' breaks it up, 'spray' chips it, 'splash' is on liquid.
export function burstClod(s, mode, dirWorld, vel, coreR, rate) {
  const m = MODES[mode];
  const along = vel[0] * dirWorld[0] + vel[1] * dirWorld[1] + vel[2] * dirWorld[2];
  const throwOne = (r, slow, dusty) => {
    randUnit(s, _t);
    const k0 = _t[0] * dirWorld[0] + _t[1] * dirWorld[1] + _t[2] * dirWorld[2];
    for (let k = 0; k < 3; k++) _d[k] = _t[k] - dirWorld[k] * k0;
    const l = Math.hypot(_d[0], _d[1], _d[2]) || 1;
    const up = range(s, m.up[0], m.up[1]) * slow, side = range(s, m.side[0], m.side[1]) * slow;
    const off = ROCK_R * range(s, 0.2, 1);
    for (let k = 0; k < 3; k++) {
      const t = _d[k] / l;
      _p[k] = dirWorld[k] * (coreR + r + ROCK_R * 0.3 * rand(s)) + t * off;
      _v[k] = dirWorld[k] * up + t * side + (vel[k] - dirWorld[k] * along) * 0.12;
    }
    if (dusty) addDust(s, _p, _v, ROCK_R * range(s, 0.25, 0.75), range(s, 0.5, 1.3));
    else addCrumb(s, _p, _v, r, range(s, m.life[0], m.life[1]), m.floats);
  };
  const n = (count) => (count > 0 ? Math.max(1, Math.round(count * rate)) : 0);
  for (let i = n(m.dust); i > 0; i--) throwOne(0, 1.1, true);
  for (let i = n(m.crumbs); i > 0; i--) throwOne(crumbRadius(s), 1, false);
  for (let i = n(m.chunks); i > 0; i--) throwOne(range(s, CHUNK_R_MIN, CHUNK_R_MAX), 0.55, false);
}

// The drawn radius: whole until it goes, then shrinking (an opaque mesh has no alpha to fade).
export function crumbSize(s, i) {
  if (s.state[i] === CRUMB_FREE) return 0;
  const left = s.state[i] === CRUMB_FLUNG ? 1 - s.flung[i] / DETACH_FADE_S : Math.min(1, (s.life[i] - s.age[i]) / CRUMB_FADE_S);
  return s.r[i] * Math.max(0, Math.min(1, left));
}

function settle(s, i, ctx) {
  const o = 3 * i;
  const l = Math.hypot(s.p[o], s.p[o + 1], s.p[o + 2]) || 1;
  _d[0] = s.p[o] / l; _d[1] = s.p[o + 1] / l; _d[2] = s.p[o + 2] / l;
  qRotateInv(ctx.q, _d, _t);
  s.body[o] = _t[0]; s.body[o + 1] = _t[1]; s.body[o + 2] = _t[2];
  s.state[i] = CRUMB_REST;
  rest(s, i, ctx);
}

function rest(s, i, ctx) {
  const o = 3 * i;
  _d[0] = s.body[o]; _d[1] = s.body[o + 1]; _d[2] = s.body[o + 2];
  qRotate(ctx.q, _d, _t);
  // a floating crumb goes under over its last moments
  const sunk = s.floats[i] ? 1 - Math.min(1, (s.life[i] - s.age[i]) / CRUMB_FADE_S) : 0;
  const h = ctx.coreR + s.r[i] * (s.floats[i] ? CRUMB_FLOAT_LIFT - sunk : CRUMB_REST_LIFT);
  s.p[o] = _t[0] * h; s.p[o + 1] = _t[1] * h; s.p[o + 2] = _t[2] * h;
}

function fly(s, i, dt, ctx) {
  const o = 3 * i, p = s.p, v = s.v;
  const d = Math.hypot(p[o], p[o + 1], p[o + 2]) || 1;
  for (let k = 0; k < 3; k++) { v[o + k] -= (p[o + k] / d) * CLOD_G * dt; p[o + k] += v[o + k] * dt; }
  s.ang[i] += s.spin[i] * dt;
  const r = Math.hypot(p[o], p[o + 1], p[o + 2]) || 1;
  const floor = ctx.coreR + s.r[i] * (s.floats[i] ? CRUMB_FLOAT_LIFT : CRUMB_REST_LIFT);
  if (r > floor) return;
  const nx = p[o] / r, ny = p[o + 1] / r, nz = p[o + 2] / r;
  p[o] = nx * floor; p[o + 1] = ny * floor; p[o + 2] = nz * floor;
  const radial = v[o] * nx + v[o + 1] * ny + v[o + 2] * nz;
  const out = -radial * CRUMB_BOUNCE;
  if (s.floats[i] || out < CRUMB_SETTLE_V) { settle(s, i, ctx); return; }
  v[o] = (v[o] - radial * nx) * CRUMB_FRICTION + nx * out;
  v[o + 1] = (v[o + 1] - radial * ny) * CRUMB_FRICTION + ny * out;
  v[o + 2] = (v[o + 2] - radial * nz) * CRUMB_FRICTION + nz * out;
  s.spin[i] *= CRUMB_FRICTION;
}

// ctx: { coreR, q (planet orientation), omega (rad/s, world), detach (a hard release this frame) }
export function stepClod(s, dt, ctx) {
  if (!s.busy) return;
  let busy = false;
  const w = ctx.omega;
  for (let i = 0; i < CRUMB_MAX; i++) {
    if (s.state[i] === CRUMB_FREE) continue;
    const o = 3 * i;
    s.age[i] += dt;
    if (s.state[i] === CRUMB_REST && ctx.detach) {
      s.state[i] = CRUMB_FLUNG;
      s.v[o] = w[1] * s.p[o + 2] - w[2] * s.p[o + 1];
      s.v[o + 1] = w[2] * s.p[o] - w[0] * s.p[o + 2];
      s.v[o + 2] = w[0] * s.p[o + 1] - w[1] * s.p[o];
    }
    if (s.state[i] === CRUMB_FLUNG) {
      s.flung[i] += dt;
      if (s.flung[i] >= DETACH_FADE_S) { s.state[i] = CRUMB_FREE; continue; }
      for (let k = 0; k < 3; k++) s.p[o + k] += s.v[o + k] * dt;
      s.ang[i] += s.spin[i] * dt;
    } else {
      if (s.age[i] >= s.life[i]) { s.state[i] = CRUMB_FREE; continue; }
      if (s.state[i] === CRUMB_REST) rest(s, i, ctx);
      else fly(s, i, dt, ctx);
    }
    busy = true;
  }
  const D = s.dust, damp = Math.exp(-DUST_DRAG * dt);
  for (let i = 0; i < DUST_MAX; i++) {
    if (D.life[i] === 0) continue;
    D.age[i] += dt;
    if (D.age[i] >= D.life[i]) { D.life[i] = 0; continue; }
    const o = 3 * i;
    const d = Math.hypot(D.p[o], D.p[o + 1], D.p[o + 2]) || 1;
    for (let k = 0; k < 3; k++) {
      D.v[o + k] = D.v[o + k] * damp - (D.p[o + k] / d) * 0.25 * CLOD_G * dt;
      D.p[o + k] += D.v[o + k] * dt;
    }
    const r = Math.hypot(D.p[o], D.p[o + 1], D.p[o + 2]) || 1;
    if (r < ctx.coreR) for (let k = 0; k < 3; k++) D.p[o + k] *= ctx.coreR / r;
    busy = true;
  }
  s.busy = busy;
}

export function clearClod(s) {
  s.state.fill(CRUMB_FREE);
  s.dust.life.fill(0);
  s.shedC.fill(0); s.shedD.fill(0);
  s.busy = false;
}
