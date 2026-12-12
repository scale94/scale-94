// src/terminal/mercury/planet/prewarmPlanet.js — builds the planet's GL program in a throwaway context, early.
//
// Phone traces (OnePlus 9 Pro, 2026-12): after maps were fetched/decoded early and the planet hidden until warm, the
// planet still appeared ~2.3 s after mount because the first blocking GL call (the albedo upload) waited on
// ~2.15 s of queued GPU-process work — a readPixels sync before the upload held the whole 2151 ms, the upload itself
// took 17 ms. The phone has no KHR_parallel_shader_compile, so the heavy planet program builds serially there.
//
// MercuryCanvas is imported ~6 s before the planet mounts (boot sequence). Submitting the identical program to a
// scratch context then lets the GPU process build it during the boot; the real context's link is then a program-cache
// hit (the GPU process shares its program cache across contexts), so nothing queues behind the upload.
// renderer.compile() does not block the main thread here (planetProgramWarm measured 0-1 ms).
import * as THREE from 'three';
import { buildPlanetShader } from './mercuryPlanetShader';
import { calmOverride } from './planetQuality';
import { loadMark } from './loadMarks';

const HOLD_MS = 20000; // kept alive until the planet shows, or this long: disposing early could drop the pending build
let held = null;

export function prewarmPlanetProgram({ isMobile, tier, search }) {
  if (held || typeof document === 'undefined' || /jsdom/i.test(navigator.userAgent)) return;
  // ?mercuryNoPrewarm: the A/B switch for phone runs (the stall varies 0.4-2.1 s run to run, so one sample proves nothing).
  if (/[?&]mercuryNoPrewarm\b/.test(search)) { loadMark('prewarm-skipped'); return; }
  try {
    const calm = calmOverride(search) || !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    const { vs, fs } = buildPlanetShader({ tier, calm });
    const renderer = new THREE.WebGLRenderer({ canvas: document.createElement('canvas'), antialias: false, alpha: false, powerPreference: 'high-performance' });
    // The same program-defining options as MercuryPlanet's material (glslVersion, BLEND_RIM): the cache keys on the source.
    const material = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: vs,
      fragmentShader: fs,
      ...(isMobile ? { blending: THREE.CustomBlending, defines: { BLEND_RIM: 1 } } : { alphaToCoverage: true }),
      uniforms: {},
    });
    const geometry = new THREE.PlaneGeometry(2, 2);
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(geometry, material));
    renderer.compile(scene, new THREE.PerspectiveCamera());
    held = { renderer, material, geometry, timer: setTimeout(releasePrewarm, HOLD_MS) };
    loadMark('prewarm-submitted', calm ? 'calm' : 'full');
  } catch { /* no scratch context: the real context builds it as before */ }
}

export function releasePrewarm() {
  if (!held) return;
  const { renderer, material, geometry, timer } = held;
  held = null;
  clearTimeout(timer);
  try { material.dispose(); geometry.dispose(); renderer.dispose(); renderer.forceContextLoss(); } catch { /* already gone */ }
}
