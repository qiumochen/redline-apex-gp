// Keyboard and mouse input. Keyboard: WASD / arrows, Space handbrake. Mouse: hold the left
// button for throttle, right button to brake, and aim left/right of centre to steer.

import { clamp } from './mathx.js';

const STEER_LEFT = ['ArrowLeft', 'KeyA'];
const STEER_RIGHT = ['ArrowRight', 'KeyD'];
const THROTTLE = ['ArrowUp', 'KeyW'];
const BRAKE = ['ArrowDown', 'KeyS'];
const HANDBRAKE = ['Space', 'ShiftLeft', 'ShiftRight'];
const BLOCK_DEFAULT = new Set([...STEER_LEFT, ...STEER_RIGHT, ...THROTTLE, ...BRAKE, 'Space']);

export class InputController {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.mouse = { x: 0, left: false, right: false, middle: false, active: false };
    this.handlers = new Map();
    this.controls = { steer: 0, throttle: 0, brake: 0, handbrake: false };
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
    window.addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('mousedown', (e) => this.onMouse(e, true));
    window.addEventListener('mouseup', (e) => this.onMouse(e, false));
    window.addEventListener('mousemove', (e) => {
      this.mouse.x = e.clientX / window.innerWidth;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** Registers a callback for a one-shot key press (e.g. 'KeyR'). */
  onPress(code, fn) {
    this.handlers.set(code, fn);
  }

  onKey(e, down) {
    if (BLOCK_DEFAULT.has(e.code) && e.target === document.body) e.preventDefault();
    if (down) {
      if (!this.keys.has(e.code)) this.handlers.get(e.code)?.(e);
      this.keys.add(e.code);
      if (!this.mouse.left && !this.mouse.right) this.mouse.active = false;
    } else {
      this.keys.delete(e.code);
    }
  }

  onMouse(e, down) {
    if (e.button === 0) this.mouse.left = down;
    if (e.button === 1) this.mouse.middle = down;
    if (e.button === 2) this.mouse.right = down;
    if (down) {
      this.mouse.active = true;
      this.mouse.x = e.clientX / window.innerWidth;
      this.handlers.get('PointerDown')?.(e);
    }
  }

  any(codes) {
    return codes.some((c) => this.keys.has(c));
  }

  /** Current driving controls, merged from keyboard and (when in use) the mouse. */
  read() {
    const c = this.controls;
    let steer = (this.any(STEER_RIGHT) ? 1 : 0) - (this.any(STEER_LEFT) ? 1 : 0);
    let throttle = this.any(THROTTLE) ? 1 : 0;
    let brake = this.any(BRAKE) ? 1 : 0;
    let handbrake = this.any(HANDBRAKE);
    if (this.mouse.active) {
      if (!steer) steer = clamp((this.mouse.x - 0.5) / 0.26, -1, 1);
      if (this.mouse.left) throttle = 1;
      if (this.mouse.right) brake = 1;
      if (this.mouse.middle) handbrake = true;
    }
    c.steer = steer;
    c.throttle = throttle;
    c.brake = brake;
    c.handbrake = handbrake;
    return c;
  }
}
