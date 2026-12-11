import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Vector2 } from 'three';
import { createOrbitAaMaterial, createRibbonGeometry, createDotGeometry, ringPoints } from './orbitAa';
import { THREAD_VISIBLE_MIN, threadTargetOpacity, easeThread, threadPhase } from './threadMath';
import { Html } from '@react-three/drei';
import { ORBIT_NODES, ORBIT_RADIUS, orbitPrecessionAngle, nodePosition } from './orbitNodes';
import { useStageLayout } from './useStageCameraDist';
import { createElementPress } from './elementPress';

// Orbit ring, mercury thread and elemental handles. The planet is MercuryPlanet.

// Alchemical SVG symbol paths for each element
function ElementGlyph({ glyph, color, size = 26 }) {
  const s = size;
  const cx = s / 2, cy = s / 2;
  // Triangle points
  const up   = { x: cx, y: 2 };
  const bl   = { x: 2,  y: s - 2 };
  const br   = { x: s - 2, y: s - 2 };
  const down = { x: cx, y: s - 2 };
  const tl   = { x: 2,  y: 2 };
  const tr   = { x: s - 2, y: 2 };
  // Crossbar positions
  const barY  = cy + 4;  // on lower third of upward triangle
  const barY2 = cy - 4;  // on upper third of downward triangle
  const barX1 = cx - s * 0.28;
  const barX2 = cx + s * 0.28;
  // Water droplet (author 2026-10-08): same box (tip at y 2, base at s - 2) and stroke as the triangles
  const dr = s * 0.3;
  const dcy = s - 2 - dr;
  const drop = `M ${cx} 2 C ${cx} 2 ${cx + dr} ${dcy - dr * 0.7} ${cx + dr} ${dcy} A ${dr} ${dr} 0 0 1 ${cx - dr} ${dcy} C ${cx - dr} ${dcy - dr * 0.7} ${cx} 2 ${cx} 2 Z`;

  return (
    <svg width={s} height={s} viewBox={`0 0 ${s} ${s}`} style={{ display: 'block', overflow: 'visible' }}>
      {glyph === 'fire' && (
        <polygon points={`${up.x},${up.y} ${br.x},${br.y} ${bl.x},${bl.y}`}
          fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" />
      )}
      {glyph === 'water' && (
        <path d={drop} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" />
      )}
      {glyph === 'air' && (<>
        <polygon points={`${up.x},${up.y} ${br.x},${br.y} ${bl.x},${bl.y}`}
          fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" />
        <line x1={barX1} y1={barY} x2={barX2} y2={barY} stroke={color} strokeWidth={1.5} strokeLinecap="round" />
      </>)}
      {glyph === 'earth' && (<>
        <polygon points={`${down.x},${down.y} ${tl.x},${tl.y} ${tr.x},${tr.y}`}
          fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" />
        <line x1={barX1} y1={barY2} x2={barX2} y2={barY2} stroke={color} strokeWidth={1.5} strokeLinecap="round" />
      </>)}
    </svg>
  );
}

export default function MercurySphere({
  activePhase,
  activeFade = 0,
  transitionState = 'idle',
  onNodeTap,
  onElementFired = null,
  isMobile = false,
}) {
  const ringRef = useRef();
  const threadMeshRef = useRef();
  const lastLitRef = useRef(null);
  // a portrait phone puts the triggers in the canvas corners (planet/phoneLayout.js): no ring, no precession there
  const { layout } = useStageLayout(isMobile);
  const corners = !!layout;

  // Click burst state for handle animation
  const [pressedPhase, setPressedPhase] = useState(null);
  const [press] = useState(createElementPress);
  useEffect(() => press.cancel, [press]);

  const litPhase = activePhase; // null in neutral: no node lit
  if (litPhase) lastLitRef.current = litPhase;

  // Orbit geometry with /LUNAR's edge smoothing (orbitAa.js); one drawing-buffer size for all of it.
  const aa = useMemo(() => {
    const resolution = { value: new Vector2(1, 1) };
    return {
      resolution,
      ring: createRibbonGeometry(ringPoints(ORBIT_RADIUS, 80), () => 0.008),
      ringMat: createOrbitAaMaterial({ color: '#ffffff', opacity: 0.12, resolution }),
      threadMat: createOrbitAaMaterial({ color: '#d0d0d0', opacity: 0, resolution }),
      dot: createDotGeometry(0.028),
      dotMats: Object.fromEntries(ORBIT_NODES.map(({ phase, color }) => [phase, createOrbitAaMaterial({ color, resolution, dot: true })])),
    };
  }, []);
  useEffect(() => () => {
    for (const o of [aa.ring, aa.ringMat, aa.threadMat, aa.dot, ...Object.values(aa.dotMats)]) o.dispose();
  }, [aa]);
  for (const [phase, mat] of Object.entries(aa.dotMats)) mat.uniforms.opacity.value = phase === litPhase ? 1.0 : 0.45;

  // The thread runs planet → lit node, around its own midpoint, wider at the node.
  const litThread = threadPhase(litPhase, lastLitRef.current);
  const thread = useMemo(() => {
    const litNode = ORBIT_NODES.find(n => n.phase === litThread);
    if (!litNode) return null;
    // the group's own rotation is the precession (0 in corners), so the ring end is the unprecessed node
    const [endX, endY] = nodePosition(litNode, 0, layout);
    const points = Array.from({ length: 9 }, (_, i) => [endX * (i / 8 - 0.5), endY * (i / 8 - 0.5), 0]);
    return { mid: [endX / 2, endY / 2, 0], geometry: createRibbonGeometry(points, (f) => 0.004 + 0.012 * f) };
  }, [litThread, layout]);
  useEffect(() => () => thread?.geometry.dispose(), [thread]);

  // The planet itself is MercuryPlanet (raw shader, real Sun). This component
  // keeps the orbit ring, the mercury thread and the element handles.
  // The thread rests at 35 % and is full strength only while its element spins up; it eases there so nothing pops.
  const threadTarget = threadTargetOpacity(activeFade, transitionState);
  useFrame(({ clock, gl }, delta) => {
    gl.getDrawingBufferSize(aa.resolution.value);
    if (ringRef.current) {
      ringRef.current.rotation.z = corners ? 0 : orbitPrecessionAngle(clock.elapsedTime);
    }
    const mat = aa.threadMat;
    if (threadMeshRef.current) {
      mat.opacity = easeThread(mat.opacity, threadTarget, delta);
      mat.uniforms.opacity.value = mat.opacity;
      threadMeshRef.current.visible = mat.opacity > THREAD_VISIBLE_MIN;
    }
  });

  return (
    <group>

      {/* Orbit ring — precesses via rotation.z in useFrame */}
      <group ref={ringRef}>
        {/* Thin ring (not in the corner layout: the triggers are off it). No depth write: seen edge-on its near half
            crosses the planet, and a written depth there punched a dark line through the planet and clipped the
            visitors drawn after it */}
        {!corners && (
          <mesh geometry={aa.ring} material={aa.ringMat} frustumCulled={false} />
        )}

        {/* Mercury thread — to the lit node, fading with its element. No depth write, like the ring: a written depth
            made the later gas fog fail along it, so the thread showed the black background as a dark bar. */}
        {thread && (
          <mesh ref={threadMeshRef} visible={false} position={thread.mid} geometry={thread.geometry} material={aa.threadMat} frustumCulled={false} />
        )}

        {/* Orbit nodes */}
        {ORBIT_NODES.map(({ phase, angle, color, element, glyph }) => {
          const [x, y] = nodePosition({ phase, angle }, 0, layout);
          const isLit  = phase === litPhase;

          const isPressed = pressedPhase === phase;
          const hitSize   = isMobile ? 104 : 92;

          return (
            <group key={phase} position={[x, y, 0]}>
              {/* 3D anchor: a pin-point on the orbit, not a disc behind the glyph (author 2026-10-08: no enclosures) */}
              <mesh geometry={aa.dot} material={aa.dotMats[phase]} frustumCulled={false} />
              {/* Elemental handle */}
              <Html center>
                <div
                  style={{
                    width:  hitSize,
                    height: hitSize,
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                    position: 'relative',
                    // corners: a ROUND hit area (hit testing follows the border radius), the circle phoneLayout keeps
                    // FLICK_GAP_PX clear of the sphere; a square's corner would point at it
                    borderRadius: corners ? '50%' : undefined,
                    userSelect: 'none',
                    WebkitTouchCallout: 'none',
                    // Press-burst: scale up + spring back
                    transform: isPressed ? 'scale(1.38)' : 'scale(1)',
                    transition: isPressed
                      ? 'transform 0.08s cubic-bezier(0.16, 1, 0.3, 1)'
                      : 'transform 0.45s cubic-bezier(0.16, 1, 0.3, 1)',
                  }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    // A click lights and throws; holding the lit node returns to neutral (elementPress).
                    setPressedPhase(phase);
                    press.down(phase, isLit, e.clientX, e.clientY, { light: onNodeTap, fire: (...a) => onElementFired?.(...a) });
                    setTimeout(() => setPressedPhase(null), 380);
                  }}
                  onPointerUp={press.up}
                  onPointerLeave={press.cancel}
                  onPointerCancel={press.cancel}
                  onContextMenu={(e) => e.preventDefault()} // a long press must not open the phone's menu
                  onClick={(e) => { if (e.detail === 0) onNodeTap(phase); }} // detail 0 = assistive-tech/keyboard click; a real pointer click (detail >= 1) already tapped on pointerdown
                  aria-label={isLit ? `${element} — release ${phase}, return to neutral` : `${element} — switch to ${phase} phase`}
                >
                  {/* No resting ring (author 2026-10-08: every node is its bare glyph); a ring only bursts on press */}
                  <div style={{
                    position: 'absolute',
                    inset: 0,
                    borderRadius: '50%',
                    border: `1.5px solid ${color}${isPressed ? 'dd' : '00'}`,
                    boxShadow: isPressed ? `0 0 18px ${color}99, 0 0 40px ${color}55, inset 0 0 16px ${color}33` : 'none',
                    transition: 'box-shadow 0.15s ease, border-color 0.15s ease',
                    pointerEvents: 'none',
                  }} />
                  {/* Alchemical glyph — the lit node glows from the stroke itself */}
                  <div style={{
                    pointerEvents: 'none',
                    opacity: isLit || isPressed ? 1 : 0.45,
                    filter: isLit ? `drop-shadow(0 0 4px ${color}aa) drop-shadow(0 0 10px ${color}55)` : 'none',
                    transition: 'opacity 0.4s ease, filter 0.4s ease',
                  }}>
                    <ElementGlyph glyph={glyph} color={color} size={28} />
                  </div>
                  {/* Element name */}
                  <span style={{
                    fontSize: 7,
                    fontFamily: "'Geist Mono', ui-monospace, monospace",
                    fontWeight: 700,
                    letterSpacing: '0.14em',
                    color: color,
                    opacity: isLit || isPressed ? 0.9 : 0.35,
                    pointerEvents: 'none',
                    userSelect: 'none',
                    transition: 'opacity 0.4s ease',
                    lineHeight: 1,
                  }}>
                    {element}
                  </span>
                </div>
              </Html>
            </group>
          );
        })}
      </group>
    </group>
  );
}
