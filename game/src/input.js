// input.js — keyboard + mouse capture for the twin-stick controls.
//
// Movement comes from WASD or the arrow keys. Aiming normally follows the
// mouse, but if the mouse has not moved recently the IJKL keys take over as
// a keyboard aim stick, so the game stays fully playable without a mouse.
// Firing is left mouse button or Space (held = continuous fire). Dash is
// Shift or right mouse button; bomb is B or E. Enter starts, P pauses and
// R restarts after game over. Edge-triggered presses are queued so the
// fixed-step simulation can consume them exactly once.

const GAME_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'KeyI', 'KeyJ', 'KeyK', 'KeyL',
  'Space', 'ShiftLeft', 'ShiftRight',
  'KeyB', 'KeyE', 'KeyP', 'KeyR', 'KeyM', 'Enter',
  'Digit1', 'Digit2', 'Digit3',
]);

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();       // currently held key codes
    this.pressed = new Set();    // edge-triggered, consumed by the sim
    this.mouse = { x: 640, y: 300, down: false, rightDown: false, movedAt: -10 };
    this.clickedAt = null;       // last left-click point (draft cards)
    this.time = 0;               // seconds, advanced by the game loop
    this.anyGesture = false;     // first interaction unlocks audio
    this._attach();
  }

  _attach() {
    const canvas = this.canvas;
    window.addEventListener('keydown', (ev) => {
      if (GAME_KEYS.has(ev.code)) ev.preventDefault();
      if (!ev.repeat) this.pressed.add(ev.code);
      this.keys.add(ev.code);
      this.anyGesture = true;
    });
    window.addEventListener('keyup', (ev) => {
      this.keys.delete(ev.code);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouse.down = false;
      this.mouse.rightDown = false;
    });
    canvas.addEventListener('mousemove', (ev) => {
      const rect = canvas.getBoundingClientRect();
      // Map CSS pixels back into the 1280×800 logical arena.
      this.mouse.x = ((ev.clientX - rect.left) / rect.width) * 1280;
      this.mouse.y = ((ev.clientY - rect.top) / rect.height) * 800;
      this.mouse.movedAt = this.time;
    });
    canvas.addEventListener('mousedown', (ev) => {
      this.anyGesture = true;
      if (ev.button === 0) {
        this.mouse.down = true;
        const rect = canvas.getBoundingClientRect();
        this.clickedAt = {
          x: ((ev.clientX - rect.left) / rect.width) * 1280,
          y: ((ev.clientY - rect.top) / rect.height) * 800,
        };
      }
      if (ev.button === 2) { this.mouse.rightDown = true; this.pressed.add('MouseRight'); }
    });
    window.addEventListener('mouseup', (ev) => {
      if (ev.button === 0) this.mouse.down = false;
      if (ev.button === 2) this.mouse.rightDown = false;
    });
    canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());
    // Touch fallback: drag to move, ship auto-fires toward nearest threat
    // (handled in main via the autopilot aim when touch is active).
    this.touch = null;
    canvas.addEventListener('touchstart', (ev) => {
      this.anyGesture = true;
      const t = ev.touches[0];
      const rect = canvas.getBoundingClientRect();
      this.touch = {
        x: ((t.clientX - rect.left) / rect.width) * 1280,
        y: ((t.clientY - rect.top) / rect.height) * 800,
      };
      // A tap also counts as a click so draft cards work on touch.
      this.clickedAt = { x: this.touch.x, y: this.touch.y };
      ev.preventDefault();
    }, { passive: false });
    canvas.addEventListener('touchmove', (ev) => {
      const t = ev.touches[0];
      const rect = canvas.getBoundingClientRect();
      this.touch = {
        x: ((t.clientX - rect.left) / rect.width) * 1280,
        y: ((t.clientY - rect.top) / rect.height) * 800,
      };
      ev.preventDefault();
    }, { passive: false });
    canvas.addEventListener('touchend', () => { this.touch = null; });
  }

  // Advance the input clock (called once per simulation step).
  tick(dt) {
    this.time += dt;
  }

  isDown(code) {
    return this.keys.has(code);
  }

  // True exactly once per physical press.
  wasPressed(code) {
    if (this.pressed.has(code)) {
      this.pressed.delete(code);
      return true;
    }
    return false;
  }

  clearPressed() {
    this.pressed.clear();
  }

  // Movement axis from WASD / arrows, normalised so diagonals are not
  // faster than straight lines.
  moveAxis() {
    let x = 0;
    let y = 0;
    if (this.isDown('KeyA') || this.isDown('ArrowLeft')) x -= 1;
    if (this.isDown('KeyD') || this.isDown('ArrowRight')) x += 1;
    if (this.isDown('KeyW') || this.isDown('ArrowUp')) y -= 1;
    if (this.isDown('KeyS') || this.isDown('ArrowDown')) y += 1;
    const len = Math.hypot(x, y);
    if (len > 0) { x /= len; y /= len; }
    return { x, y };
  }

  // Keyboard aim stick (IJKL). Returns null when no aim key is held.
  aimAxis() {
    let x = 0;
    let y = 0;
    if (this.isDown('KeyJ')) x -= 1;
    if (this.isDown('KeyL')) x += 1;
    if (this.isDown('KeyI')) y -= 1;
    if (this.isDown('KeyK')) y += 1;
    if (x === 0 && y === 0) return null;
    const len = Math.hypot(x, y);
    return { x: x / len, y: y / len };
  }

  // The mouse counts as the active aim device if it moved in the last
  // three seconds or its button is currently held.
  mouseIsAiming() {
    return this.mouse.down || (this.time - this.mouse.movedAt) < 3;
  }

  firing() {
    return this.mouse.down || this.isDown('Space') || this.touch !== null;
  }

  dashPressed() {
    return this.wasPressed('ShiftLeft') || this.wasPressed('ShiftRight') || this.wasPressed('MouseRight');
  }

  bombPressed() {
    return this.wasPressed('KeyB') || this.wasPressed('KeyE');
  }

  mutePressed() {
    return this.wasPressed('KeyM');
  }
}
