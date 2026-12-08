import { AudioEngine } from './audioEngine.ts';
import { BackgroundRenderer } from './backgroundRenderer.ts';
import { drawAngel } from './characterRenderer.ts';
import { PHYSICS } from './physicsConfig.ts';
import { getStageTheme } from './stages.ts';
import type {
  AngelAnimState,
  DevilReaction,
  InputState,
  LevelData,
  MovingPlatform,
  SolidBlock,
  SpikeHazard,
  StageTheme,
} from './types.ts';

interface RuntimeSolid {
  def: SolidBlock;
  x: number;
  y: number;
  w: number;
  h: number;
  state: 'intact' | 'shaking' | 'falling' | 'broken';
  timer: number;
  vy: number;
  solidNow: boolean;
  alpha: number;
}

interface RuntimeMovingPlat {
  def: MovingPlatform;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  w: number;
  h: number;
}

interface RuntimeSpike {
  def: SpikeHazard;
  x: number;
  y: number;
  w: number;
  h: number;
  triggered: boolean;
  delayTimer: number;
  popProgress: number; // 0 hidden -> 1 extended
}

interface RuntimeMovingHazard {
  kind: 'saw' | 'fireball' | 'skull' | 'spike_bar';
  baseX: number;
  baseY: number;
  x: number;
  y: number;
  radius: number;
  dx: number;
  dy: number;
  speed: number;
  phase: number;
}

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

export interface EngineCallbacks {
  onDeath: (cause: string) => void;
  onWin: () => void;
  onDevilReaction: (reaction: DevilReaction, speech?: string) => void;
}

function rectsOverlap(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number
): boolean {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private audio: AudioEngine;
  private callbacks: EngineCallbacks;
  private bgRenderer = new BackgroundRenderer();

  private level: LevelData | null = null;
  private theme: StageTheme = getStageTheme(1);

  private solids: RuntimeSolid[] = [];
  private movingPlats: RuntimeMovingPlat[] = [];
  private spikes: RuntimeSpike[] = [];
  private hazards: RuntimeMovingHazard[] = [];
  private particles: BurstParticle[] = [];

  // Player state
  private px = 0;
  private py = 0;
  private vx = 0;
  private vy = 0;
  private facing: 1 | -1 = 1;
  private onGround = false;
  private wasOnGround = false;
  private coyoteTimer = 0;
  private landAnimTimer = 0;
  private animState: AngelAnimState = 'idle';
  private ridingPlat: RuntimeMovingPlat | null = null;

  // Goal state (with optional troll shift)
  private goalX = 0;
  private goalY = 0;
  private goalShifted = false;
  private goalShiftProgress = 0;

  // Camera & Time
  private camX = 0;
  private camY = 0;
  private viewW = 854;
  private viewH: number = PHYSICS.BASE_VIEW_HEIGHT;
  private simTime = 0;
  private levelTime = 0;
  private accumulator = 0;
  private lastRafMs = 0;
  private rafId = 0;

  // Flow guards
  private running = false;
  private paused = false;
  private frozen = false;
  private completedLock = false;
  private deathFreezeTimer = 0;

  // Devil reaction throttling
  private devilReactionTimer = 0;
  private currentDevilReaction: DevilReaction = 'idle';

  private input: InputState = {
    left: false,
    right: false,
    jumpHeld: false,
    jumpPressedBuffer: 0,
  };

  constructor(canvas: HTMLCanvasElement, audio: AudioEngine, callbacks: EngineCallbacks) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not acquire 2D canvas context');
    this.ctx = context;
    this.audio = audio;
    this.callbacks = callbacks;
    this.handleResize();
  }

  handleResize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
    const cssW = Math.max(320, rect.width || window.innerWidth);
    const cssH = Math.max(200, rect.height || window.innerHeight);

    this.canvas.width = Math.round(cssW * dpr);
    this.canvas.height = Math.round(cssH * dpr);

    // Virtual height clamped so camera never shows outside level bounds
    const aspect = cssW / cssH;
    this.viewH = Math.min(PHYSICS.BASE_VIEW_HEIGHT, PHYSICS.LEVEL_HEIGHT);
    this.viewW = Math.round(this.viewH * aspect);
    if (this.level && this.viewW > this.level.width) {
      this.viewW = this.level.width;
      this.viewH = Math.round(this.viewW / aspect);
    }
    this.clampCamera();
  }

  setInput(partial: Partial<InputState>): void {
    if (partial.left !== undefined) this.input.left = partial.left;
    if (partial.right !== undefined) this.input.right = partial.right;
    if (partial.jumpHeld !== undefined) {
      if (partial.jumpHeld && !this.input.jumpHeld) {
        this.input.jumpPressedBuffer = PHYSICS.JUMP_BUFFER;
      }
      this.input.jumpHeld = partial.jumpHeld;
    }
  }

  triggerJumpPress(): void {
    this.input.jumpPressedBuffer = PHYSICS.JUMP_BUFFER;
    this.input.jumpHeld = true;
  }

  releaseJump(): void {
    this.input.jumpHeld = false;
  }

  loadLevel(level: LevelData): void {
    this.level = level;
    this.theme = getStageTheme(level.stageId);
    this.resetLevelState();
    this.handleResize();
    this.audio.startStageMusic(this.theme);
    this.startLoop();
  }

  restartLevel(): void {
    if (!this.level) return;
    this.resetLevelState();
  }

  private resetLevelState(): void {
    if (!this.level) return;
    const lv = this.level;
    this.px = lv.spawn.x;
    this.py = lv.spawn.y;
    this.vx = 0;
    this.vy = 0;
    this.facing = 1;
    this.onGround = false;
    this.wasOnGround = false;
    this.coyoteTimer = 0;
    this.landAnimTimer = 0;
    this.animState = 'idle';
    this.ridingPlat = null;
    this.levelTime = 0;
    this.frozen = false;
    this.paused = false;
    this.completedLock = false;
    this.deathFreezeTimer = 0;
    this.particles = [];
    this.input.jumpPressedBuffer = 0;

    this.goalX = lv.goal.x;
    this.goalY = lv.goal.y;
    this.goalShifted = false;
    this.goalShiftProgress = 0;

    this.solids = lv.solids.map((def) => ({
      def,
      x: def.x,
      y: def.y,
      w: def.w,
      h: def.h,
      state: 'intact',
      timer: 0,
      vy: 0,
      solidNow: true,
      alpha: 1,
    }));

    this.movingPlats = lv.movingPlatforms.map((def) => ({
      def,
      x: def.x,
      y: def.y,
      prevX: def.x,
      prevY: def.y,
      w: def.w,
      h: def.h,
    }));

    this.spikes = lv.spikes.map((def) => ({
      def,
      x: def.x,
      y: def.y,
      w: def.w,
      h: def.h,
      triggered: !def.hidden,
      delayTimer: 0,
      popProgress: def.hidden ? 0 : 1,
    }));

    this.hazards = lv.movingHazards.map((h) => ({
      kind: h.kind,
      baseX: h.x,
      baseY: h.y,
      x: h.x,
      y: h.y,
      radius: h.radius,
      dx: h.dx,
      dy: h.dy,
      speed: h.speed,
      phase: h.phase ?? 0,
    }));

    this.camX = 0;
    this.camY = Math.max(0, lv.spawn.y - this.viewH * 0.58);
    this.clampCamera();
    this.setDevilReaction('idle', lv.devilHint);
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused) {
      this.lastRafMs = performance.now();
    }
  }

  stop(): void {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.audio.stopMusic();
  }

  getPlayerWorldPos(): { x: number; y: number } {
    return { x: this.px + PHYSICS.PLAYER_W / 2, y: this.py + PHYSICS.PLAYER_H / 2 };
  }

  getCameraInfo(): { camX: number; camY: number; viewW: number; viewH: number } {
    return { camX: this.camX, camY: this.camY, viewW: this.viewW, viewH: this.viewH };
  }

  private setDevilReaction(reaction: DevilReaction, speech?: string, holdSec = 1.6): void {
    this.currentDevilReaction = reaction;
    this.devilReactionTimer = holdSec;
    this.callbacks.onDevilReaction(reaction, speech);
  }

  private startLoop(): void {
    if (this.running) return;
    this.running = true;
    this.lastRafMs = performance.now();
    const frame = (now: number) => {
      if (!this.running) return;
      const rawDt = Math.min(0.05, Math.max(0, (now - this.lastRafMs) / 1000));
      this.lastRafMs = now;

      this.simTime += rawDt;

      if (!this.paused) {
        if (!this.frozen) {
          this.accumulator += rawDt;
          while (this.accumulator >= PHYSICS.FIXED_DT) {
            this.fixedUpdate(PHYSICS.FIXED_DT);
            this.accumulator -= PHYSICS.FIXED_DT;
            if (this.frozen) {
              this.accumulator = 0;
              break;
            }
          }
        } else if (this.deathFreezeTimer > 0) {
          this.deathFreezeTimer = Math.max(0, this.deathFreezeTimer - rawDt);
        }
        this.bgRenderer.update(rawDt, this.theme, this.viewW, this.viewH);
        this.updateParticles(rawDt);
      }

      this.render();
      this.rafId = requestAnimationFrame(frame);
    };
    this.rafId = requestAnimationFrame(frame);
  }

  private fixedUpdate(dt: number): void {
    if (!this.level) return;
    this.levelTime += dt;

    if (this.devilReactionTimer > 0) {
      this.devilReactionTimer -= dt;
      if (this.devilReactionTimer <= 0 && this.currentDevilReaction !== 'idle') {
        this.currentDevilReaction = 'idle';
        this.callbacks.onDevilReaction('idle');
      }
    }

    // 1. Update Moving Platforms
    for (const mp of this.movingPlats) {
      mp.prevX = mp.x;
      mp.prevY = mp.y;
      const wave = 0.5 * (1 + Math.sin(this.levelTime * mp.def.speed + (mp.def.phase ?? 0)));
      mp.x = mp.def.x + mp.def.dx * wave;
      mp.y = mp.def.y + mp.def.dy * wave;
    }

    // Carry player if riding a moving platform
    if (this.onGround && this.ridingPlat) {
      this.px += this.ridingPlat.x - this.ridingPlat.prevX;
      this.py += this.ridingPlat.y - this.ridingPlat.prevY;
    }
    this.ridingPlat = null;

    // 2. Update Dynamic Solids (falling blocks, fake floors, disappearing floors)
    for (const sb of this.solids) {
      if (sb.def.kind === 'disappearing_floor') {
        const period = sb.def.cyclePeriod ?? 2.4;
        const t = (this.levelTime + (sb.def.cycleOffset ?? 0)) % period;
        const frac = t / period;
        if (frac < 0.6) {
          sb.solidNow = true;
          sb.alpha = 1;
        } else if (frac < 0.76) {
          sb.solidNow = true;
          sb.alpha = Math.sin(this.levelTime * 36) > 0 ? 0.9 : 0.35;
        } else {
          sb.solidNow = false;
          sb.alpha = 0.14;
        }
      } else if (sb.def.kind === 'falling_block') {
        if (sb.state === 'shaking') {
          sb.timer -= dt;
          if (sb.timer <= 0) {
            sb.state = 'falling';
            sb.solidNow = false;
            this.audio.playTrapTrigger();
            this.setDevilReaction('glee', 'Going down?!', 1.2);
          }
        } else if (sb.state === 'falling') {
          sb.vy += PHYSICS.GRAVITY * 0.85 * dt;
          sb.y += sb.vy * dt;
          sb.alpha = Math.max(0, sb.alpha - dt * 1.4);
          if (sb.y > this.level.height + 80) {
            sb.state = 'broken';
          }
        }
      } else if (sb.def.kind === 'fake_floor' && sb.state === 'intact') {
        const radius = sb.def.triggerRadius ?? 52;
        const cx = sb.x + sb.w / 2;
        const pcx = this.px + PHYSICS.PLAYER_W / 2;
        const pbot = this.py + PHYSICS.PLAYER_H;
        const nearHoriz = Math.abs(pcx - cx) < sb.w / 2 + 12 && Math.abs(pbot - sb.y) < radius;
        if (nearHoriz && pbot >= sb.y - 6) {
          sb.state = 'falling';
          sb.solidNow = false;
          sb.alpha = 0.25;
          this.audio.playTrapTrigger();
          this.spawnBurst(cx, sb.y + 8, '#c8b8a8', 10);
          this.setDevilReaction('glee', 'Oops! Fake floor!', 1.5);
        }
      } else if (sb.def.kind === 'fake_floor' && sb.state === 'falling') {
        sb.vy += PHYSICS.GRAVITY * 0.7 * dt;
        sb.y += sb.vy * dt;
        sb.alpha = Math.max(0, sb.alpha - dt * 2.5);
      }
    }

    // 3. Update Hidden Spikes & Moving Hazards
    let suspiciousNear = false;
    for (const sp of this.spikes) {
      if (sp.def.hidden && !sp.triggered) {
        const tx = sp.def.triggerX ?? sp.x - 60;
        const ty = sp.def.triggerY ?? sp.y - 90;
        const tw = sp.def.triggerW ?? sp.w + 120;
        const th = sp.def.triggerH ?? sp.h + 110;
        if (Math.abs(this.px - sp.x) < 150) {
          suspiciousNear = true;
        }
        if (rectsOverlap(this.px, this.py, PHYSICS.PLAYER_W, PHYSICS.PLAYER_H, tx, ty, tw, th)) {
          sp.triggered = true;
          sp.delayTimer = sp.def.delay ?? 0.14;
          this.audio.playTrapTrigger();
          this.setDevilReaction('glee', 'SURPRISE!', 1.3);
        }
      } else if (sp.triggered && sp.popProgress < 1) {
        if (sp.delayTimer > 0) {
          sp.delayTimer -= dt;
        } else {
          sp.popProgress = Math.min(1, sp.popProgress + dt * 11);
        }
      }
    }

    if (suspiciousNear && this.currentDevilReaction === 'idle') {
      this.setDevilReaction('suspicious', undefined, 0.7);
    }

    for (const hz of this.hazards) {
      const s = Math.sin(this.levelTime * hz.speed + hz.phase);
      hz.x = hz.baseX + hz.dx * s;
      hz.y = hz.baseY + hz.dy * s;
    }

    // 4. Player Movement & Jump Physics
    const moveDir = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);
    if (moveDir !== 0) {
      this.facing = moveDir > 0 ? 1 : -1;
    }
    const targetVx = moveDir * PHYSICS.MOVE_SPEED;
    const accel = this.onGround ? PHYSICS.GROUND_ACCEL : PHYSICS.AIR_ACCEL;
    if (this.vx < targetVx) {
      this.vx = Math.min(targetVx, this.vx + accel * dt);
    } else if (this.vx > targetVx) {
      this.vx = Math.max(targetVx, this.vx - accel * dt);
    }

    if (this.onGround) {
      this.coyoteTimer = PHYSICS.COYOTE_TIME;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if (this.input.jumpPressedBuffer > 0) {
      this.input.jumpPressedBuffer = Math.max(0, this.input.jumpPressedBuffer - dt);
    }

    if (this.input.jumpPressedBuffer > 0 && this.coyoteTimer > 0) {
      this.vy = PHYSICS.JUMP_VELOCITY;
      this.onGround = false;
      this.coyoteTimer = 0;
      this.input.jumpPressedBuffer = 0;
      this.audio.playJump();
      this.spawnBurst(this.px + PHYSICS.PLAYER_W / 2, this.py + PHYSICS.PLAYER_H, '#fff7d6', 7);
    }

    // Variable jump height when button released early
    if (!this.input.jumpHeld && this.vy < -140) {
      this.vy += PHYSICS.GRAVITY * dt * (1 / PHYSICS.JUMP_CUT_MULTIPLIER - 1);
    }

    this.vy = Math.min(PHYSICS.MAX_FALL_SPEED, this.vy + PHYSICS.GRAVITY * dt);

    // 5. Axis-Separated Solid Collision (never tunnel through platforms!)
    this.px += this.vx * dt;
    this.px = Math.max(0, Math.min(this.level.width - PHYSICS.PLAYER_W, this.px));
    this.resolveHorizontalCollisions();

    this.wasOnGround = this.onGround;
    this.onGround = false;
    this.py += this.vy * dt;
    this.resolveVerticalCollisions();

    if (!this.wasOnGround && this.onGround) {
      this.landAnimTimer = 0.12;
      this.audio.playLand();
      this.spawnBurst(this.px + PHYSICS.PLAYER_W / 2, this.py + PHYSICS.PLAYER_H, '#e4d8cf', 5);
    }
    if (this.landAnimTimer > 0) {
      this.landAnimTimer = Math.max(0, this.landAnimTimer - dt);
    }

    // Animation state selection
    if (!this.onGround) {
      this.animState = this.vy < 0 ? 'jump' : 'fall';
    } else if (this.landAnimTimer > 0) {
      this.animState = 'land';
    } else if (Math.abs(this.vx) > 18) {
      this.animState = 'run';
    } else {
      this.animState = 'idle';
    }

    // 6. Optional Level-Devil Goal Troll Shift
    if (
      !this.goalShifted &&
      (this.level.goal.trollShiftX || this.level.goal.trollShiftY) &&
      Math.hypot(this.px - this.goalX, this.py - this.goalY) < 92
    ) {
      this.goalShifted = true;
      this.audio.playTrapTrigger();
      this.setDevilReaction('tongue_taunt', 'Missed me! Hehehe!', 1.8);
    }
    if (this.goalShifted && this.goalShiftProgress < 1) {
      this.goalShiftProgress = Math.min(1, this.goalShiftProgress + dt * 5.5);
      this.goalX = this.level.goal.x + (this.level.goal.trollShiftX ?? 0) * this.goalShiftProgress;
      this.goalY = this.level.goal.y + (this.level.goal.trollShiftY ?? 0) * this.goalShiftProgress;
    }

    // 7. Hazard & Pit Death Checks
    if (this.py > this.level.height + 16) {
      this.triggerDeath('Fell into the abyss!');
      return;
    }

    for (const pit of this.level.pits) {
      if (rectsOverlap(this.px + 4, this.py + 8, PHYSICS.PLAYER_W - 8, PHYSICS.PLAYER_H - 8, pit.x, pit.y, pit.w, pit.h)) {
        this.triggerDeath('Swallowed by the pit!');
        return;
      }
    }

    // Fair forgiving spike hitbox (inset slightly so visual edges feel great)
    for (const sp of this.spikes) {
      if (sp.popProgress < 0.35) continue;
      const extRatio = sp.popProgress;
      const hx = sp.x + 5;
      const hw = Math.max(8, sp.w - 10);
      const hh = Math.max(6, (sp.h - 4) * extRatio);
      const hy = sp.def.dir === 'down' ? sp.y : sp.y + (sp.h - hh);
      if (rectsOverlap(this.px + 4, this.py + 4, PHYSICS.PLAYER_W - 8, PHYSICS.PLAYER_H - 6, hx, hy, hw, hh)) {
        this.triggerDeath(sp.def.hidden ? 'Ambushed by hidden spikes!' : 'Impaled on Devil spikes!');
        return;
      }
    }

    for (const hz of this.hazards) {
      const pcx = this.px + PHYSICS.PLAYER_W / 2;
      const pcy = this.py + PHYSICS.PLAYER_H / 2;
      if (Math.hypot(pcx - hz.x, pcy - hz.y) < hz.radius + 11) {
        this.triggerDeath(
          hz.kind === 'fireball'
            ? 'Scorched by hellfire!'
            : hz.kind === 'skull'
            ? 'Chomped by a cursed skull!'
            : 'Sliced by a spinning blade!'
        );
        return;
      }
    }

    // 8. Win Check (strictly guarded against double completion)
    if (
      !this.completedLock &&
      rectsOverlap(
        this.px,
        this.py,
        PHYSICS.PLAYER_W,
        PHYSICS.PLAYER_H,
        this.goalX + 6,
        this.goalY + 6,
        this.level.goal.w - 12,
        this.level.goal.h - 8
      )
    ) {
      this.triggerWin();
      return;
    }

    // 9. Smooth Camera Follow (strictly clamped inside level bounds)
    const targetCamX = this.px + PHYSICS.PLAYER_W / 2 + this.facing * 65 - this.viewW * 0.42;
    const targetCamY = this.py + PHYSICS.PLAYER_H / 2 - this.viewH * 0.56;
    const smooth = 1 - Math.exp(-9 * dt);
    this.camX += (targetCamX - this.camX) * smooth;
    this.camY += (targetCamY - this.camY) * smooth;
    this.clampCamera();
  }

  private resolveHorizontalCollisions(): void {
    for (const sb of this.solids) {
      if (!sb.solidNow) continue;
      if (rectsOverlap(this.px, this.py, PHYSICS.PLAYER_W, PHYSICS.PLAYER_H, sb.x, sb.y, sb.w, sb.h)) {
        if (this.vx > 0) {
          this.px = sb.x - PHYSICS.PLAYER_W;
          this.vx = 0;
        } else if (this.vx < 0) {
          this.px = sb.x + sb.w;
          this.vx = 0;
        }
      }
    }
    for (const mp of this.movingPlats) {
      if (rectsOverlap(this.px, this.py, PHYSICS.PLAYER_W, PHYSICS.PLAYER_H, mp.x, mp.y, mp.w, mp.h)) {
        if (this.vx > 0) {
          this.px = mp.x - PHYSICS.PLAYER_W;
          this.vx = 0;
        } else if (this.vx < 0) {
          this.px = mp.x + mp.w;
          this.vx = 0;
        }
      }
    }
  }

  private resolveVerticalCollisions(): void {
    for (const sb of this.solids) {
      if (!sb.solidNow) continue;
      if (rectsOverlap(this.px, this.py, PHYSICS.PLAYER_W, PHYSICS.PLAYER_H, sb.x, sb.y, sb.w, sb.h)) {
        if (this.vy >= 0) {
          this.py = sb.y - PHYSICS.PLAYER_H;
          this.vy = 0;
          this.onGround = true;
          if (sb.def.kind === 'falling_block' && sb.state === 'intact') {
            sb.state = 'shaking';
            sb.timer = sb.def.fallDelay ?? 0.32;
          }
        } else if (this.vy < 0) {
          this.py = sb.y + sb.h;
          this.vy = 0;
        }
      }
    }

    for (const mp of this.movingPlats) {
      if (rectsOverlap(this.px, this.py, PHYSICS.PLAYER_W, PHYSICS.PLAYER_H, mp.x, mp.y, mp.w, mp.h)) {
        if (this.vy >= 0 && this.py + PHYSICS.PLAYER_H - this.vy * PHYSICS.FIXED_DT <= mp.y + 14) {
          this.py = mp.y - PHYSICS.PLAYER_H;
          this.vy = 0;
          this.onGround = true;
          this.ridingPlat = mp;
        } else if (this.vy < 0) {
          this.py = mp.y + mp.h;
          this.vy = 0;
        }
      }
    }
  }

  private clampCamera(): void {
    if (!this.level) return;
    const maxCamX = Math.max(0, this.level.width - this.viewW);
    const maxCamY = Math.max(0, this.level.height - this.viewH);
    this.camX = Math.max(0, Math.min(maxCamX, this.camX));
    this.camY = Math.max(0, Math.min(maxCamY, this.camY));
  }

  private triggerDeath(cause: string): void {
    if (this.frozen || this.completedLock) return;
    this.frozen = true;
    this.animState = 'death';
    this.deathFreezeTimer = 0.25;
    this.audio.playDeath();
    this.spawnBurst(this.px + PHYSICS.PLAYER_W / 2, this.py + PHYSICS.PLAYER_H / 2, '#ffffff', 16);
    this.setDevilReaction('laugh', 'BWAHAHAHA!', 2.5);
    this.callbacks.onDeath(cause);
  }

  private triggerWin(): void {
    if (this.completedLock || this.frozen) return;
    this.completedLock = true;
    this.frozen = true;
    this.animState = 'victory';
    this.audio.playVictory();
    this.audio.playDevilMockTap();
    this.spawnBurst(this.goalX + 22, this.goalY + 26, '#ffe066', 24);
    this.setDevilReaction('hip_tap', 'Wait till next level!', 3.0);
    this.callbacks.onWin();
  }

  private spawnBurst(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.5;
      const spd = 45 + Math.random() * 145;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 40,
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.65,
        color,
        size: 2.2 + Math.random() * 2.8,
      });
    }
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 320 * dt;
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
      }
    }
  }

  private render(): void {
    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const scaleX = cw / this.viewW;
    const scaleY = ch / this.viewH;

    ctx.save();
    ctx.scale(scaleX, scaleY);

    // 1. Multi-layer Parallax & Atmospheric Background
    this.bgRenderer.render(ctx, this.theme, this.camX, this.camY, this.viewW, this.viewH, this.simTime);

    if (this.level) {
      ctx.save();
      ctx.translate(-this.camX, -this.camY);

      // 2. Pit Lava / Void Glow Pools
      for (const pit of this.level.pits) {
        const grad = ctx.createLinearGradient(0, pit.y - 12, 0, pit.y + pit.h);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(0.45, this.theme.hazardGlow);
        grad.addColorStop(1, '#120206');
        ctx.fillStyle = grad;
        ctx.fillRect(pit.x, pit.y - 12, pit.w, pit.h + 12);
      }

      // 3. Solid Platforms, Falling Blocks, Fake Floors, Disappearing Floors
      for (const sb of this.solids) {
        if (sb.state === 'broken' || sb.alpha <= 0.02) continue;
        const shakeX = sb.state === 'shaking' ? Math.sin(this.simTime * 55) * 3 : 0;
        ctx.save();
        ctx.globalAlpha = sb.alpha;
        const drawX = sb.x + shakeX;
        const drawY = sb.y;

        ctx.fillStyle = this.theme.groundFill;
        ctx.fillRect(drawX, drawY, sb.w, sb.h);

        // Top crust
        ctx.fillStyle = this.theme.groundTop;
        ctx.fillRect(drawX, drawY, sb.w, Math.min(9, sb.h));
        ctx.fillStyle = this.theme.groundTrim;
        ctx.fillRect(drawX, drawY + 9, sb.w, Math.min(5, Math.max(0, sb.h - 9)));

        // Visual cues for special blocks
        if (sb.def.kind === 'falling_block') {
          ctx.strokeStyle = 'rgba(255, 220, 170, 0.45)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(drawX + 10, drawY + 3);
          ctx.lineTo(drawX + sb.w * 0.45, drawY + 14);
          ctx.lineTo(drawX + sb.w - 12, drawY + 5);
          ctx.stroke();
        } else if (sb.def.kind === 'fake_floor') {
          // Very subtle tell when nearby so keen eyes can spot it
          ctx.strokeStyle = 'rgba(255, 100, 100, 0.25)';
          ctx.setLineDash([4, 4]);
          ctx.strokeRect(drawX + 1, drawY + 1, sb.w - 2, sb.h - 2);
          ctx.setLineDash([]);
        } else if (sb.def.kind === 'disappearing_floor') {
          ctx.strokeStyle = this.theme.portalColor;
          ctx.lineWidth = 1.6;
          ctx.strokeRect(drawX + 1, drawY + 1, sb.w - 2, sb.h - 2);
        }
        ctx.restore();
      }

      // 4. Moving Platforms
      for (const mp of this.movingPlats) {
        ctx.fillStyle = this.theme.groundTrim;
        ctx.beginPath();
        ctx.roundRect(mp.x, mp.y, mp.w, mp.h, 6);
        ctx.fill();
        ctx.fillStyle = this.theme.groundTop;
        ctx.beginPath();
        ctx.roundRect(mp.x, mp.y, mp.w, 7, [6, 6, 0, 0]);
        ctx.fill();
        // Thruster dots underneath
        ctx.fillStyle = this.theme.hazardGlow;
        ctx.beginPath();
        ctx.arc(mp.x + 12, mp.y + mp.h - 3, 3, 0, Math.PI * 2);
        ctx.arc(mp.x + mp.w - 12, mp.y + mp.h - 3, 3, 0, Math.PI * 2);
        ctx.fill();
      }

      // 5. Spikes (including Hidden Pop-up Spikes)
      for (const sp of this.spikes) {
        if (sp.popProgress <= 0.02) {
          // Faint ground slit clue for hidden traps
          if (sp.def.hidden) {
            ctx.fillStyle = 'rgba(0,0,0,0.42)';
            ctx.fillRect(sp.x + 2, sp.def.dir === 'down' ? sp.y : sp.y + sp.h - 3, sp.w - 4, 3);
          }
          continue;
        }
        this.drawSpikeCluster(ctx, sp);
      }

      // 6. Moving Hazards
      for (const hz of this.hazards) {
        this.drawMovingHazard(ctx, hz);
      }

      // 7. Heavenly Escape Goal Gate
      this.drawGoalPortal(ctx, this.goalX, this.goalY, this.level.goal.w, this.level.goal.h);

      // 8. Angel Player
      drawAngel(
        ctx,
        this.px,
        this.py,
        PHYSICS.PLAYER_W,
        PHYSICS.PLAYER_H,
        this.animState,
        this.simTime,
        this.facing,
        this.vy
      );

      // 9. Burst Particles
      for (const p of this.particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.restore();
    }

    ctx.restore();
  }

  private drawSpikeCluster(ctx: CanvasRenderingContext2D, sp: RuntimeSpike): void {
    const count = Math.max(2, Math.round(sp.w / 11));
    const toothW = sp.w / count;
    const h = sp.h * sp.popProgress;

    ctx.save();
    ctx.fillStyle = this.theme.hazardColor;
    ctx.strokeStyle = 'rgba(15, 5, 10, 0.75)';
    ctx.lineWidth = 1.4;
    ctx.shadowColor = this.theme.hazardGlow;
    ctx.shadowBlur = 7;

    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const bx = sp.x + i * toothW;
      if (sp.def.dir === 'down') {
        ctx.moveTo(bx, sp.y);
        ctx.lineTo(bx + toothW / 2, sp.y + h);
        ctx.lineTo(bx + toothW, sp.y);
      } else {
        const baseY = sp.y + sp.h;
        ctx.moveTo(bx, baseY);
        ctx.lineTo(bx + toothW / 2, baseY - h);
        ctx.lineTo(bx + toothW, baseY);
      }
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawMovingHazard(ctx: CanvasRenderingContext2D, hz: RuntimeMovingHazard): void {
    ctx.save();
    ctx.translate(hz.x, hz.y);
    if (hz.kind === 'fireball') {
      ctx.shadowColor = '#ff5722';
      ctx.shadowBlur = 14;
      ctx.fillStyle = '#ff6d00';
      ctx.beginPath();
      ctx.arc(0, 0, hz.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff59d';
      ctx.beginPath();
      ctx.arc(0, 0, hz.radius * 0.52, 0, Math.PI * 2);
      ctx.fill();
    } else if (hz.kind === 'skull') {
      ctx.fillStyle = '#f5efe6';
      ctx.beginPath();
      ctx.arc(0, -2, hz.radius * 0.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-6, 5, 12, 7);
      ctx.fillStyle = '#ff1744';
      ctx.beginPath();
      ctx.arc(-5, -2, 3, 0, Math.PI * 2);
      ctx.arc(5, -2, 3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Spinning sawblade
      ctx.rotate(this.simTime * 11);
      ctx.fillStyle = '#d8e2ec';
      ctx.strokeStyle = '#311b2b';
      ctx.lineWidth = 1.6;
      const teeth = 8;
      ctx.beginPath();
      for (let i = 0; i < teeth * 2; i++) {
        const r = i % 2 === 0 ? hz.radius : hz.radius * 0.62;
        const a = (i * Math.PI) / teeth;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ff3d47';
      ctx.beginPath();
      ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawGoalPortal(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
    const cx = x + w / 2;
    const cy = y + h / 2;
    ctx.save();
    const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, 48);
    glow.addColorStop(0, 'rgba(255, 245, 165, 0.95)');
    glow.addColorStop(0.55, 'rgba(255, 200, 75, 0.35)');
    glow.addColorStop(1, 'rgba(255, 180, 40, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, 48, 0, Math.PI * 2);
    ctx.fill();

    // Archway pillars
    ctx.strokeStyle = '#ffd54f';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x + 4, y + h);
    ctx.lineTo(x + 4, y + 20);
    ctx.arc(cx, y + 20, w / 2 - 4, Math.PI, 0);
    ctx.lineTo(x + w - 4, y + h);
    ctx.stroke();

    // Inner swirling light
    const pulse = 0.72 + 0.25 * Math.sin(this.simTime * 6);
    ctx.fillStyle = `rgba(255, 250, 210, ${pulse})`;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 5, w * 0.28, h * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();

    // Small golden halo crest above gate
    ctx.strokeStyle = '#fff59d';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(cx, y - 6 + Math.sin(this.simTime * 4) * 2, 12, 4, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}
