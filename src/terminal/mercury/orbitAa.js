// Edge smoothing for the orbit line, the mercury thread and the node dots, ported from /LUNAR's
// limb (lunar/moonShader.js): coverage computed in the shader, a ramp ~1.25 device px wide centred
// on the true edge, alpha-blended. Independent of MSAA, which the phone canvas does not have.
// Widths stay in world units; under 1 px the shape is drawn 1 px wide and dimmed by its true width.
import * as THREE from 'three';

const VS = /* glsl */ `
attribute vec3 aOther;
attribute vec2 aCorner;
attribute float aSide;
attribute float aWidth;
uniform vec2 uRes;
uniform float uDot;
varying vec2 vPx;
varying float vHalf;
varying float vFade;

void main() {
  vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  float widthPx = aWidth * projectionMatrix[1][1] * uRes.y * 0.5 / clip.w;
  vHalf = max(widthPx, 1.0) * 0.5;
  vFade = min(widthPx, 1.0);
  float reach = vHalf + 1.0; // room for the outer half of the ramp
  vec2 offset;
  if (uDot > 0.5) {
    vPx = aCorner * reach;
    offset = vPx;
  } else {
    vec4 next = projectionMatrix * modelViewMatrix * vec4(aOther, 1.0);
    vec2 dir = (next.xy / next.w - clip.xy / clip.w) * uRes;
    dir = length(dir) > 1e-6 ? normalize(dir) : vec2(1.0, 0.0);
    vPx = vec2(aSide * reach, 0.0); // signed distance from the centre line
    offset = vec2(-dir.y, dir.x) * vPx.x;
  }
  clip.xy += offset * 2.0 / uRes * clip.w;
  gl_Position = clip;
}
`;

const FS = /* glsl */ `
uniform vec3 diffuse;
uniform float opacity;
varying vec2 vPx;
varying float vHalf;
varying float vFade;

void main() {
  float d = length(vPx);
  float edgeW = max(fwidth(d), 1e-5) * 1.25;
  float cover = 1.0 - smoothstep(vHalf - 0.5 * edgeW, vHalf + 0.5 * edgeW, d);
  if (cover <= 0.0) discard;
  gl_FragColor = vec4(diffuse, opacity * vFade * cover);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** resolution: a shared { value: Vector2 } holding the drawing-buffer size. */
export function createOrbitAaMaterial({ color, opacity = 1, resolution, dot = false }) {
  return new THREE.ShaderMaterial({
    vertexShader: VS,
    fragmentShader: FS,
    uniforms: {
      diffuse: { value: new THREE.Color(color) },
      opacity: { value: opacity },
      uRes: resolution,
      uDot: { value: dot ? 1 : 0 },
    },
    opacity,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
  });
}

/** The orbit ring's centre line: closed, in the XZ plane (seen edge-on). */
export function ringPoints(radius, segments) {
  return Array.from({ length: segments + 1 }, (_, i) => {
    const a = (i / segments) * Math.PI * 2;
    return [Math.cos(a) * radius, 0, Math.sin(a) * radius];
  });
}

function build(attributes, index) {
  const g = new THREE.BufferGeometry();
  for (const [name, [data, size]] of Object.entries(attributes)) {
    g.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  }
  g.setIndex(index);
  return g;
}

/** A polyline as a screen-width ribbon. widthAt(fraction along it) → world width. */
export function createRibbonGeometry(points, widthAt) {
  const position = [], aOther = [], aCorner = [], aSide = [], aWidth = [], index = [];
  const last = points.length - 1;
  points.forEach((p, i) => {
    const other = i < last ? points[i + 1] : p.map((v, k) => 2 * v - points[i - 1][k]);
    for (const side of [-1, 1]) {
      position.push(...p);
      aOther.push(...other);
      aCorner.push(0, 0);
      aSide.push(side);
      aWidth.push(widthAt(i / last));
    }
    if (i < last) {
      const a = 2 * i;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  });
  return build({ position: [position, 3], aOther: [aOther, 3], aCorner: [aCorner, 2], aSide: [aSide, 1], aWidth: [aWidth, 1] }, index);
}

/** A camera-facing disc of world diameter `width`. */
export function createDotGeometry(width) {
  const corners = [-1, -1, 1, -1, -1, 1, 1, 1];
  const zero = new Array(12).fill(0);
  return build({
    position: [zero, 3], aOther: [zero, 3], aCorner: [corners, 2], aSide: [[0, 0, 0, 0], 1], aWidth: [new Array(4).fill(width), 1],
  }, [0, 1, 2, 1, 3, 2]);
}
