import type { SimulationInput } from "./types";
import { EMPTY_INPUT } from "./simulation";

const LOOK_RADIANS_PER_PIXEL = 0.0022;
const PREVENT_KEYS = new Set([
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "KeyC",
  "KeyR",
  "KeyQ",
  "KeyF",
  "KeyT",
  "KeyV",
  "KeyX",
  "KeyB",
  "Space",
  "ShiftLeft",
  "ShiftRight",
  "Digit1",
  "Digit2",
]);

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

/**
 * Owns keyboard and mouse capture for the arena.
 * Mouse look and firing only work while the arena canvas holds pointer lock.
 */
export class InputController {
  private readonly canvas: HTMLCanvasElement;
  private readonly keys = new Set<string>();
  private sensitivity = 1;
  private enabled = false;

  private locked = false;
  private lockAcquiredAt = 0;
  private ignoreMouseUntil = 0;

  private mouseLeft = false;
  private mouseRight = false;

  private pendingJump = false;
  private pendingCrouch = false;
  private pendingReload = false;
  private pendingAbility = false;
  private pendingUseItem = false;
  private pendingTaunt = false;
  /** Taunt wheel (T): toggle, number/click picks, mouse gesture, right-click/Esc/move close. */
  private wheelOpen = false;
  private pendingWheelToggle = false;
  private pendingWheelClose = false;
  private pendingWheelPick: number | null = null;
  private pendingWheelClick = false;
  private wheelDX = 0;
  private wheelDY = 0;
  private pendingMelee = false;
  private pendingSpecial = false;
  private pendingViewToggle = false;
  private pendingFire = false;
  private pendingSlot: 0 | 1 | null = null;
  private lookDX = 0;
  private lookDY = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    window.addEventListener("keydown", this.onKeyDown, { passive: false });
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("mousedown", this.onMouseDown);
    window.addEventListener("mouseup", this.onMouseUp);
    window.addEventListener("mousemove", this.onMouseMove);
    window.addEventListener("blur", this.onWindowBlur);
    document.addEventListener("visibilitychange", this.onVisibilityChange);
    window.addEventListener("contextmenu", this.onContextMenu);
  }

  dispose(): void {
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("mousedown", this.onMouseDown);
    window.removeEventListener("mouseup", this.onMouseUp);
    window.removeEventListener("mousemove", this.onMouseMove);
    window.removeEventListener("blur", this.onWindowBlur);
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
    window.removeEventListener("contextmenu", this.onContextMenu);
  }

  setSensitivity(value: number): void {
    this.sensitivity = Math.min(2.5, Math.max(0.3, value));
  }

  setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    if (!enabled) {
      this.clearHeld();
      this.clearPending();
    }
  }

  onPointerLockChange(locked: boolean): void {
    this.locked = locked;
    if (locked) {
      this.lockAcquiredAt = performance.now();
      // A click that acquires or recaptures the lock must never fire a shot.
      this.ignoreMouseUntil = this.lockAcquiredAt + 160;
      this.clearHeld();
      this.clearPending();
      this.lookDX = 0;
      this.lookDY = 0;
    } else {
      this.clearHeld();
      this.clearPending();
      this.lookDX = 0;
      this.lookDY = 0;
    }
  }

  isLocked(): boolean {
    return this.locked;
  }

  private clearHeld(): void {
    this.keys.clear();
    this.mouseLeft = false;
    this.mouseRight = false;
  }

  private clearPending(): void {
    this.pendingJump = false;
    this.pendingCrouch = false;
    this.pendingReload = false;
    this.pendingAbility = false;
    this.pendingUseItem = false;
    this.pendingTaunt = false;
    this.pendingWheelToggle = false;
    this.pendingWheelClose = false;
    this.pendingWheelPick = null;
    this.pendingWheelClick = false;
    this.wheelDX = 0;
    this.wheelDY = 0;
    this.pendingMelee = false;
    this.pendingSpecial = false;
    this.pendingViewToggle = false;
    this.pendingFire = false;
    this.pendingSlot = null;
  }

  /** One-shot camera toggle (B). The engine applies it and syncs sim.aimFromEye; it is not part of SimulationInput. */
  consumeViewToggle(): boolean {
    const pending = this.pendingViewToggle;
    this.pendingViewToggle = false;
    return pending;
  }

  /** Engine tells the input layer whether the taunt wheel is open (digits and clicks are picks then). */
  setWheelOpen(open: boolean): void {
    if (this.wheelOpen === open) return;
    this.wheelOpen = open;
    this.pendingWheelPick = null;
    this.pendingWheelClick = false;
    this.pendingWheelClose = false;
    this.wheelDX = 0;
    this.wheelDY = 0;
    if (open) {
      // Opening the wheel never fires a shot or leaks a queued slot press.
      this.pendingFire = false;
      this.mouseLeft = false;
      this.pendingSlot = null;
    }
  }

  isWheelOpen(): boolean {
    return this.wheelOpen;
  }

  consumeWheelToggle(): boolean {
    const pending = this.pendingWheelToggle;
    this.pendingWheelToggle = false;
    return pending;
  }

  consumeWheelPick(): { slot: number | null; click: boolean; close: boolean } {
    const result = { slot: this.pendingWheelPick, click: this.pendingWheelClick, close: this.pendingWheelClose };
    this.pendingWheelPick = null;
    this.pendingWheelClick = false;
    this.pendingWheelClose = false;
    return result;
  }

  consumeWheelMotion(): { dx: number; dy: number } {
    const result = { dx: this.wheelDX, dy: this.wheelDY };
    this.wheelDX = 0;
    this.wheelDY = 0;
    return result;
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (!this.enabled) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (isEditableTarget(event.target)) return;
    if (PREVENT_KEYS.has(event.code)) event.preventDefault();
    if (event.repeat) return;

    this.keys.add(event.code);
    if (this.wheelOpen) {
      if (event.code === "Escape") {
        event.preventDefault();
        this.pendingWheelClose = true;
        return;
      }
      const digit = /^Digit([1-8])$/.exec(event.code);
      if (digit) {
        this.pendingWheelPick = Number(digit[1]);
        return;
      }
      if (event.code === "KeyT") {
        this.pendingWheelToggle = true;
        return;
      }
      if (
        event.code === "KeyW" ||
        event.code === "KeyA" ||
        event.code === "KeyS" ||
        event.code === "KeyD" ||
        event.code === "Space" ||
        event.code === "ShiftLeft" ||
        event.code === "ShiftRight"
      ) {
        // Moving closes the wheel and plays on with the normal input below.
        this.pendingWheelClose = true;
      }
    }
    switch (event.code) {
      case "Space":
        this.pendingJump = true;
        break;
      case "KeyC":
        this.pendingCrouch = true;
        break;
      case "KeyR":
        this.pendingReload = true;
        break;
      case "KeyQ":
        this.pendingAbility = true;
        break;
      case "KeyF":
        this.pendingUseItem = true;
        break;
      case "KeyT":
        this.pendingWheelToggle = true;
        break;
      case "KeyV":
        this.pendingMelee = true;
        break;
      case "KeyX":
        this.pendingSpecial = true;
        break;
      case "KeyB":
        this.pendingViewToggle = true;
        break;
      case "Digit1":
        this.pendingSlot = 0;
        break;
      case "Digit2":
        this.pendingSlot = 1;
        break;
      default:
        break;
    }
  };

  private onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  private onMouseDown = (event: MouseEvent): void => {
    if (!this.enabled || !this.locked) return;
    if (event.target !== this.canvas && document.pointerLockElement !== this.canvas) return;
    if (performance.now() < this.ignoreMouseUntil) return;
    if (performance.now() - this.lockAcquiredAt < 160) return;

    if (this.wheelOpen) {
      // Wheel open: left click picks the highlighted wedge, right click closes. Never fires.
      event.preventDefault();
      if (event.button === 0) this.pendingWheelClick = true;
      else if (event.button === 2) this.pendingWheelClose = true;
      return;
    }
    if (event.button === 0) {
      event.preventDefault();
      this.mouseLeft = true;
      this.pendingFire = true;
    } else if (event.button === 2) {
      event.preventDefault();
      this.mouseRight = true;
    } else if (event.button === 3) {
      // Mouse side button (back): same as V.
      event.preventDefault();
      this.pendingMelee = true;
    }
  };

  private onMouseUp = (event: MouseEvent): void => {
    if (event.button === 0) this.mouseLeft = false;
    if (event.button === 2) this.mouseRight = false;
  };

  private onMouseMove = (event: MouseEvent): void => {
    if (!this.enabled || !this.locked) return;
    if (performance.now() < this.ignoreMouseUntil) return;
    const mx = Math.max(-140, Math.min(140, event.movementX || 0));
    const my = Math.max(-140, Math.min(140, event.movementY || 0));
    if (this.wheelOpen) {
      // Wheel open: mouse movement sweeps the highlight instead of the camera.
      this.wheelDX += mx;
      this.wheelDY += my;
      return;
    }
    this.lookDX += mx * LOOK_RADIANS_PER_PIXEL * this.sensitivity;
    this.lookDY += my * LOOK_RADIANS_PER_PIXEL * this.sensitivity;
  };

  private onContextMenu = (event: MouseEvent): void => {
    if (this.locked || event.target === this.canvas) event.preventDefault();
  };

  private onWindowBlur = (): void => {
    this.clearHeld();
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) this.clearHeld();
  };

  /** Snapshot for one fixed simulation step. Presses and look deltas are consumed once. */
  buildStepInput(): SimulationInput {
    if (!this.enabled) return { ...EMPTY_INPUT, slotPressed: null };
    const input: SimulationInput = {
      moveX: (this.keys.has("KeyD") ? 1 : 0) - (this.keys.has("KeyA") ? 1 : 0),
      moveZ: (this.keys.has("KeyW") ? 1 : 0) - (this.keys.has("KeyS") ? 1 : 0),
      sprint: this.keys.has("ShiftLeft") || this.keys.has("ShiftRight"),
      jumpHeld: this.keys.has("Space"),
      crouchHeld: this.keys.has("KeyC"),
      aimHeld: this.mouseRight,
      fireHeld: this.mouseLeft,
      jumpPressed: this.pendingJump,
      crouchPressed: this.pendingCrouch,
      reloadPressed: this.pendingReload,
      firePressed: this.pendingFire,
      slotPressed: this.pendingSlot,
      abilityPressed: this.pendingAbility,
      useItemPressed: this.pendingUseItem,
      // T opens the taunt wheel now (picks arrive as emotePressed from the engine), so the old
      // cycling taunt never fires from real input.
      tauntPressed: this.pendingTaunt,
      emotePressed: null,
      meleePressed: this.pendingMelee,
      specialPressed: this.pendingSpecial,
      lookDX: this.lookDX,
      lookDY: this.lookDY,
    };
    this.pendingJump = false;
    this.pendingCrouch = false;
    this.pendingReload = false;
    this.pendingAbility = false;
    this.pendingUseItem = false;
    this.pendingTaunt = false;
    this.pendingMelee = false;
    this.pendingSpecial = false;
    this.pendingFire = false;
    this.pendingSlot = null;
    this.lookDX = 0;
    this.lookDY = 0;
    return input;
  }
}
