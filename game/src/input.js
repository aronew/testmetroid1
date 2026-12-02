// Keyboard + gamepad input with press buffering.
const KEYMAP = {
  left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'],
  jump: ['KeyZ', 'Space'], attack: ['KeyX', 'KeyJ'], dash: ['KeyC', 'ShiftLeft', 'KeyK'],
  cast: ['KeyV', 'KeyL'], bow: ['KeyF', 'KeyI'], grapple: ['KeyE', 'KeyG'], heal: ['KeyQ', 'KeyR'],
  interact: ['ArrowUp', 'KeyW', 'Enter'], map: ['Tab', 'KeyM'], pause: ['Escape', 'KeyP'], confirm: ['Enter', 'KeyZ', 'Space'],
};
const PADMAP = { jump: 0, attack: 2, dash: 7, cast: 1, bow: 3, grapple: 5, heal: 4, map: 8, pause: 9, confirm: 0 };

export class Input {
  constructor() {
    this.keys = new Set(); this.down = {}; this.pressed = {}; this.released = {}; this._prev = {};
    this.pressTime = {}; this.time = 0; this.virtual = {}; this.anyPressed = false;
    addEventListener('keydown', e => { if (e.code === 'Tab' || e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault(); this.keys.add(e.code); this._any = true; });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    // a click (or tap) counts as 'any key' and gives the page keyboard focus, which an embedded frame needs
    addEventListener('pointerdown', () => { this._any = true; try { window.focus(); } catch (e) { } });
  }
  // called once per rendered frame before the fixed steps
  poll(dt) {
    this.time += dt;
    const pad = navigator.getGamepads ? [...navigator.getGamepads()].find(p => p) : null;
    const now = {};
    for (const a in KEYMAP) now[a] = KEYMAP[a].some(k => this.keys.has(k)) || !!this.virtual[a];
    if (pad) {
      const ax = pad.axes[0] || 0, ay = pad.axes[1] || 0, b = i => pad.buttons[i] && pad.buttons[i].pressed;
      if (ax < -0.4 || b(14)) now.left = true; if (ax > 0.4 || b(15)) now.right = true;
      if (ay < -0.5 || b(12)) { now.up = true; now.interact = true; } if (ay > 0.5 || b(13)) now.down = true;
      for (const a in PADMAP) if (b(PADMAP[a])) now[a] = true;
    }
    this.anyPressed = !!this._any; this._any = false;
    for (const a in now) {
      this.pressed[a] = now[a] && !this._prev[a]; this.released[a] = !now[a] && this._prev[a];
      if (this.pressed[a]) { this.pressTime[a] = this.time; this.anyPressed = true; }
      this.down[a] = now[a]; this._prev[a] = now[a];
    }
  }
  // buffered press: true if pressed within `window` seconds and not yet consumed
  buffered(a, window = 0.11) { return this.pressTime[a] !== undefined && this.time - this.pressTime[a] <= window; }
  consume(a) { this.pressTime[a] = undefined; this.pressed[a] = false; }
  get axisX() { return (this.down.right ? 1 : 0) - (this.down.left ? 1 : 0); }
  get axisY() { return (this.down.up ? 1 : 0) - (this.down.down ? 1 : 0); }
}
