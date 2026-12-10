// useClodField.js — the earth visitor's drawing: the clod itself, its crumbs (both instanced lumps) and its dust.
// visitorSim says where each clod is; clodSim owns the debris. MercuryPlanet calls update() in its own useFrame after
// stepVisitors, with this frame's impacts. Nothing allocates per frame.

import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { buildClodGeometry } from './planet/clodGeometry';
import { CLOD_VS, CLOD_FS, DUST_VS, DUST_FS } from './planet/clodShader';
import {
  createClod, shedClod, burstClod, stepClod, clearClod, crumbSize, CRUMB_MAX, DUST_MAX,
} from './planet/clodSim';
import { VISITOR_SLOTS, ROCK_R } from './planet/visitorSim';
import { rockAxis, seedFrac } from './planet/visitorFrame';
import { VISITOR_RENDER_ORDER } from './planet/visitorShader';

const BURST_MODE = Object.freeze({ rock: 'splash', sink: 'spray', crater: 'burst', ring: 'burst' });

const _m = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _spin = new THREE.Quaternion();
const _axis = new THREE.Vector3();
const _a = [0, 0, 0];
const X_AXIS = new THREE.Vector3(0.36, 0.48, 0.8);

// The clod is on show while it falls, floats, sinks or is flung off.
const isClod = (v) => v.live && v.phase === 'earth' && (v.state === 'flight' || v.kind === 'rock' || v.kind === 'sink');

function instanced(geometry, material, count) {
  const shade = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
  geometry.setAttribute('aShade', shade);
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = VISITOR_RENDER_ORDER - 0.5;
  mesh.count = 0;
  mesh.visible = false;
  return mesh;
}

export default function useClodField({ planetMaterial }) {
  const field = useMemo(() => {
    const u = planetMaterial.uniforms;
    const light = { uSunDir: u.uSunDir, uSunIrr: u.uSunIrr, uExposure: u.uExposure };
    // transparent with depth write: drawn after the planet, and the planet's depth hides what is behind or under it
    const soil = new THREE.ShaderMaterial({ vertexShader: CLOD_VS, fragmentShader: CLOD_FS, uniforms: light, transparent: true, depthWrite: true });
    const clods = instanced(buildClodGeometry(3, 14), soil, VISITOR_SLOTS);
    const crumbs = instanced(buildClodGeometry(11, 2), soil, CRUMB_MAX);

    const dustGeo = new THREE.BufferGeometry();
    const attr = (name, size) => {
      const a = new THREE.BufferAttribute(new Float32Array(DUST_MAX * size), size);
      a.setUsage(THREE.DynamicDrawUsage);
      dustGeo.setAttribute(name, a);
      return a;
    };
    attr('position', 3); attr('aSize', 1); attr('aAlpha', 1);
    const dustMat = new THREE.ShaderMaterial({
      vertexShader: DUST_VS, fragmentShader: DUST_FS,
      uniforms: { uHalfH: { value: 1 }, uSunIrr: u.uSunIrr, uExposure: u.uExposure },
      transparent: true, depthWrite: false,
    });
    const dust = new THREE.Points(dustGeo, dustMat);
    dust.frustumCulled = false;
    dust.renderOrder = VISITOR_RENDER_ORDER;
    dust.visible = false;

    return { sim: createClod(), clods, crumbs, dust, soil, dustMat };
  }, [planetMaterial]);

  useEffect(() => () => {
    for (const mesh of [field.clods, field.crumbs]) { mesh.geometry.dispose(); mesh.dispose(); }
    field.dust.geometry.dispose();
    field.soil.dispose();
    field.dustMat.dispose();
  }, [field]);

  const put = (mesh, i, x, y, z, sx, sy, sz, shade) => {
    _pos.set(x, y, z);
    _scale.set(sx, sy, sz);
    mesh.setMatrixAt(i, _m.compose(_pos, _quat, _scale));
    mesh.geometry.attributes.aShade.array[i] = shade;
  };
  const flush = (mesh, n) => {
    mesh.count = n;
    mesh.visible = n > 0;
    if (n === 0) return;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.geometry.attributes.aShade.needsUpdate = true;
  };

  // buf, out, ctx: visitorSim's own (ctx carries coreR, q, omega, detach, dt). rate: the quality tier's share of debris.
  const update = (buf, out, ctx, calm, rate, bufferH) => {
    const { sim, clods, crumbs, dust } = field;
    if (calm) clearClod(sim);
    else {
      for (let k = 0; k < out.nImpacts; k++) {
        const ev = out.impacts[k];
        if (ev.phase === 'earth') burstClod(sim, BURST_MODE[ev.kind], ev.dirWorld, ev.vel, ctx.coreR, rate);
      }
      for (let i = 0; i < VISITOR_SLOTS; i++) {
        const v = buf.v[i];
        if (v.live && v.phase === 'earth' && v.state === 'flight') shedClod(sim, i, v.pos, v.vel, ctx.dt, rate);
      }
      stepClod(sim, ctx.dt, ctx);
    }

    let n = 0;
    for (let i = 0; i < VISITOR_SLOTS; i++) {
      const v = buf.v[i];
      if (!isClod(v) || !(v.fade > 0)) continue;
      const seed = seedFrac(v.seed);
      rockAxis(v.seed, _a);
      _quat.setFromAxisAngle(X_AXIS, seed).premultiply(_spin.setFromAxisAngle(_axis.fromArray(_a), v.spin));
      const r = ROCK_R * v.fade;
      put(clods, n++, v.pos[0], v.pos[1], v.pos[2], r, r, r, (seed * 0.618) % 1);
    }
    flush(clods, n);

    n = 0;
    if (sim.busy) {
      for (let i = 0; i < CRUMB_MAX; i++) {
        const r = crumbSize(sim, i);
        if (!(r > 0)) continue;
        const o = 3 * i, shade = sim.shade[i];
        _quat.setFromAxisAngle(_axis.set(sim.axis[o], sim.axis[o + 1], sim.axis[o + 2]), sim.ang[i]);
        // no two pieces the same shape
        put(crumbs, n++, sim.p[o], sim.p[o + 1], sim.p[o + 2], r * (0.8 + 0.5 * shade), r * (1.2 - 0.4 * shade), r, shade);
      }
    }
    flush(crumbs, n);

    dust.visible = sim.busy;
    if (sim.busy) {
      const D = sim.dust, a = dust.geometry.attributes;
      a.position.array.set(D.p);
      a.aSize.array.set(D.size);
      for (let i = 0; i < DUST_MAX; i++) {
        const t = D.life[i] > 0 ? D.age[i] / D.life[i] : 1;
        a.aAlpha.array[i] = (1 - t) * Math.min(1, t * 8);
      }
      a.position.needsUpdate = true;
      a.aSize.needsUpdate = true;
      a.aAlpha.needsUpdate = true;
      field.dustMat.uniforms.uHalfH.value = bufferH / 2;
    }
  };

  return { objects: [field.clods, field.crumbs, field.dust], sim: field.sim, update };
}
