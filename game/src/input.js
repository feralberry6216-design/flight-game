// input.js — keyboard (and pointer) state for SkyCourier.
// The game reads this module's live key set every frame; no input is ever
// read from anywhere else, so pausing and rebinding stay in one place.

export const keys = new Set();

const CODE_ALIASES = {
  ArrowUp: 'pitchDown',
  ArrowDown: 'pitchUp',
  ArrowLeft: 'rollLeft',
  ArrowRight: 'rollRight',
  KeyW: 'throttleUp',
  KeyS: 'throttleDown',
  Space: 'brake',
  KeyG: 'gear',
  KeyP: 'pause',
  KeyM: 'mute',
  KeyR: 'restart',
};

const pressed = new Set();
let onAction = null;

export function isDown(action) {
  return pressed.has(action);
}

export function installInput(actionHandler) {
  onAction = actionHandler;
  window.addEventListener('keydown', (event) => {
    const action = CODE_ALIASES[event.code];
    if (!action) return;
    if (event.code === 'Space' || event.code.startsWith('Arrow')) {
      event.preventDefault();
    }
    if (!event.repeat) {
      pressed.add(action);
      if (onAction) onAction(action, true);
    }
    keys.add(event.code);
  });
  window.addEventListener('keyup', (event) => {
    const action = CODE_ALIASES[event.code];
    if (action) pressed.delete(action);
    keys.delete(event.code);
  });
  window.addEventListener('blur', () => {
    pressed.clear();
    keys.clear();
  });
}

// Mouse: dragging left/right banks the plane, dragging up/down pitches it.
// The pointer only ever steers; buttons and menus stay keyboard-driven.
const pointer = { active: false, x: 0, y: 0, dx: 0, dy: 0 };

export function installPointer(canvas) {
  canvas.addEventListener('pointerdown', (event) => {
    pointer.active = true;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.dx = 0;
    pointer.dy = 0;
  });
  window.addEventListener('pointermove', (event) => {
    if (!pointer.active) return;
    pointer.dx = event.clientX - pointer.x;
    pointer.dy = event.clientY - pointer.y;
  });
  window.addEventListener('pointerup', () => {
    pointer.active = false;
    pointer.dx = 0;
    pointer.dy = 0;
  });
}

export function pointerSteer() {
  if (!pointer.active) return { roll: 0, pitch: 0 };
  return {
    roll: Math.max(-1, Math.min(1, pointer.dx / 120)),
    pitch: Math.max(-1, Math.min(1, pointer.dy / 120)),
  };
}
