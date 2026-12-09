// veinLayer.js — draws the vein ribbons over the composite, in the ocean's own
// GL context (like particleLayer). Owns its program, VAO and buffer; never
// touches the host's quad VAO. Blend: SRC_ALPHA, ONE (light adds over the sea).

import { buildProgram } from '../../../gl/glHost';
import { VEIN_VS, VEIN_FS } from './veinShaders';
import { FLOATS_PER_VEIN_VERTEX } from '../veinGeometry';
import { PULSE } from '../veinPulse';

const HALO = 0.7; // look gate 2026-12-09: the halo carries the glow
const UNIFORMS = ['uCoreFrac', 'uHalo', 'uCarrierOn', 'uCrest', 'uAmp', 'uBase', 'uTail', 'uAaPx', 'uTint', 'uTintMix', 'uCrestWhite'];

export function createVeinLayer(gl) {
  const prog = buildProgram(gl, VEIN_VS, VEIN_FS, { label: 'ocean:veins' });
  const U = Object.fromEntries(UNIFORMS.map((n) => [n, gl.getUniformLocation(prog, n)]));
  const vao = gl.createVertexArray();
  const buf = gl.createBuffer();
  const stride = FLOATS_PER_VEIN_VERTEX * 4;
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 8);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 24);
  gl.bindVertexArray(null);
  return {
    upload(data) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    },
    // range: a buildVeins range. carrier: null, or { crest, amp, base, tint?, tintMix? }.
    draw(range, { carrier = null, aaPx = 1.5 } = {}) {
      if (!range || !(range.count >= 2)) return;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.uniform1f(U.uCoreFrac, range.coreFrac);
      gl.uniform1f(U.uHalo, HALO);
      gl.uniform1f(U.uCarrierOn, carrier ? 1 : 0);
      gl.uniform1f(U.uCrest, carrier ? carrier.crest : 0);
      gl.uniform1f(U.uAmp, carrier ? carrier.amp : 0);
      gl.uniform1f(U.uBase, carrier ? carrier.base : 1);
      gl.uniform1f(U.uTail, PULSE.tail);
      gl.uniform1f(U.uAaPx, aaPx);
      const tint = carrier?.tint ?? [1, 1, 1];
      gl.uniform3f(U.uTint, tint[0], tint[1], tint[2]);
      gl.uniform1f(U.uTintMix, carrier?.tintMix ?? 0);
      gl.uniform1f(U.uCrestWhite, carrier?.crestWhite ?? 0);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.drawArrays(gl.TRIANGLE_STRIP, range.first, range.count);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(null);
    },
    dispose() {
      gl.deleteBuffer(buf);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(prog);
    },
  };
}
