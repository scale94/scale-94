// elementPress.js — what a press on an element node means (author ruling 2026-12-11):
// an unlit element lights and throws at once; a click on the lit one throws again and stays lit;
// holding the lit one returns to neutral, and throws nothing.
export const HOLD_MS = 500;

export function createElementPress() {
  let held = null; // the lit element under the pointer: its throw waits to see if this is a hold
  let timer = null;
  const cancel = () => {
    clearTimeout(timer);
    timer = null;
    held = null;
  };
  return {
    // light(phase) asks the phase machine for the element (asking for the lit one releases it); fire throws it.
    down(phase, lit, x, y, { light, fire }) {
      cancel();
      if (!lit) {
        light(phase);
        fire(phase, x, y);
        return;
      }
      held = () => fire(phase, x, y);
      timer = setTimeout(() => {
        held = null;
        light(phase);
      }, HOLD_MS);
    },
    up() {
      const throwIt = held;
      cancel();
      throwIt?.();
    },
    cancel,
  };
}
