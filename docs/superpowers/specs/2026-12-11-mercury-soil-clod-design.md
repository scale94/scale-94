# /MERCURY — the soil clod

2026-12-11, branch `tweak-and-seek`. A small change to the visitors (earth element) plus one size rule for all four.

## Why

The earth strike throws a flat, smooth-faceted rock that looks like an unshaded Blender primitive, about 9 px wide on a phone. The author wants a chunk of soil, with small chunks that each have their own physics. Reference: a Gemini render of a crumbling dark clod trailing crumbs and dust (its hex background and text are not wanted).

## Decided by the author

- A soil clod, not a rock. Small chunks with their own physics.
- All four visitors are **2×** their current size, on **both** phone and desktop. Earth: ≈ 18 px phone, ≈ 37 px at 1920×1080.

## Goals

- The clod reads as soil: ragged lumpy outline, uneven dark brown, grain, a few pale grit flecks.
- Crumbs differ in size (many small, few large), spin, path and landing.
- What a visitor leaves on the surface grows 2× with it (pit, frost, pools, quench rind, water film, jet dent, steam, plume).

## Non-goals

- No roots, hex pattern or labels.
- No new look for water, fire or air: size only.

## Anti-goals

- Confetti: identical bits moving in step.
- A visible frame-rate cost on the phone.

## Approaches

1. **Picked: a real 3D mesh.** One lumpy clod mesh; the crumbs are smaller instances of it; positions simulated on the CPU. One extra draw call plus one for dust. Trade-off: a new pass beside the visitor shader.
2. Bump up the existing per-pixel rock with noise. No new pass, but crumbs would share its 8 body slots and cost grows per pixel.
3. Shader-only particles on scripted arcs. Cheapest, but crumbs cannot bounce or settle.

## Behaviour

- **Flight:** the clod tumbles and sheds a few crumbs and fine dust behind it.
- **Hard crust (the resting planet) and frozen Hg:** it bursts. Crumbs scatter, fall back toward Mercury, bounce once or twice, settle, ride the planet's spin and fade within a few seconds. A short dust puff.
- **Soft crust:** the clod sinks as it does now, with a smaller spray of crumbs that settle.
- **Liquid:** the clod floats and bobs as it does now; the crumbs splash off, float briefly and sink.
- **Hard fling:** settled crumbs leave with the surface's velocity and fade.
- **Reduced motion:** no flying crumbs or dust.
- **Repeated taps:** a fixed crumb pool; the oldest are reused.

## Builder's calls

Crumb count (about 40 a burst, fewer on the lite tier), colours, timings, lighting (the planet's sun plus enough fill that the clod is not a black hole on the night side).

## Check

Unit tests for the crumb physics and the new sizes; look sheets at phone and desktop widths; the author's phone for frame rate.
