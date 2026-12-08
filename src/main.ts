import './styles/main.css';
import { AudioEngine } from './audioEngine.ts';
import { BackgroundRenderer } from './backgroundRenderer.ts';
import {
  drawAngel,
  drawAngelVictoryDance,
  drawDevilCorner,
  drawDevilDeathPopup,
  drawDevilWinTaunt,
} from './characterRenderer.ts';
import { GameEngine } from './gameEngine.ts';
import { getLevel } from './levels.ts';
import { SaveSystem, TOTAL_LEVELS, fromGlobalIndex, toGlobalIndex } from './saveSystem.ts';
import { StageMapController } from './stageMap.ts';
import { getStageTheme } from './stages.ts';
import type { DevilLaughVariant, DevilReaction, ScreenId } from './types.ts';

const DEATH_TAUNTS: Record<DevilLaughVariant, string[]> = {
  0: ['"BWAHAHAHA! My knees hurt from laughing!"', '"Oh, sweet gravity! Classic!"'],
  1: ['"HEE-HEE-HEE! Walked right into it!"', '"Did you even look, feather-brain?!"'],
  2: ['"NYEH-HEH-HEH! Nice halo, clumsy!"', '"Too slow! Try flapping harder!"'],
  3: ['"MUWAHAHA! Look at me, I\'m an \'Angel\'!"', '"100 levels of pain, and you fell HERE?!"'],
};

const WIN_QUIPS = [
  '"Hmph! Pure luck, feather-brain!"',
  '"Enjoy that dance — the next trap is waiting!"',
  '"Okay, okay, nice jump... DON\'T get cocky!"',
  '"Wait till you see what I hid in the next room!"',
];

class HellEscapeApp {
  private saveSystem = new SaveSystem();
  private audio = new AudioEngine();
  private engine: GameEngine;
  private stageMap: StageMapController;
  private menuBgRenderer = new BackgroundRenderer();

  private activeScreen: ScreenId = 'menu';
  private activeStage = 1;
  private activeLevel = 1;
  private sessionDeaths = 0;

  // Devil & Victory popup animation state
  private cornerReaction: DevilReaction = 'idle';
  private deathLaughVariant: DevilLaughVariant = 0;
  private winDevilVariant = 0;
  private overlayAnimStart = 0;
  private speechTimeout: number | null = null;

  // DOM Elements
  private screenMenu = document.getElementById('screen-menu')!;
  private screenStages = document.getElementById('screen-stages')!;
  private screenSettings = document.getElementById('screen-settings')!;
  private hudEl = document.getElementById('gameplay-hud')!;
  private overlayPause = document.getElementById('overlay-pause')!;
  private overlayDeath = document.getElementById('overlay-death')!;
  private overlayWin = document.getElementById('overlay-win')!;
  private overlayConfirmReset = document.getElementById('overlay-confirm-reset')!;
  private rotateOverlay = document.getElementById('rotate-overlay')!;

  private continueSub = document.getElementById('continue-sub')!;
  private menuProgressChip = document.getElementById('menu-progress-chip')!;
  private hudStageName = document.getElementById('hud-stage-name')!;
  private hudLevelLabel = document.getElementById('hud-level-label')!;
  private hudDeathsCount = document.getElementById('hud-deaths-count')!;
  private devilSpeech = document.getElementById('devil-speech-bubble')!;
  private devilTauntText = document.getElementById('devil-taunt-text')!;
  private deathCauseText = document.getElementById('death-cause-text')!;
  private winTitle = document.getElementById('win-title')!;
  private winSubtitle = document.getElementById('win-subtitle')!;
  private winDevilQuip = document.getElementById('win-devil-quip')!;
  private pauseLevelInfo = document.getElementById('pause-level-info')!;
  private btnNextLevel = document.getElementById('btn-next-level')!;

  private toggleSfxBtn = document.getElementById('toggle-sfx')!;
  private toggleMusicBtn = document.getElementById('toggle-music')!;

  private menuBgCanvas = document.getElementById('menu-bg-canvas') as HTMLCanvasElement;
  private devilCornerCanvas = document.getElementById('devil-corner-canvas') as HTMLCanvasElement;
  private devilDeathCanvas = document.getElementById('devil-death-canvas') as HTMLCanvasElement;
  private angelWinCanvas = document.getElementById('angel-win-canvas') as HTMLCanvasElement;
  private devilWinCanvas = document.getElementById('devil-win-canvas') as HTMLCanvasElement;

  constructor() {
    const save = this.saveSystem.getData();
    this.audio.setSettings(save.sfxEnabled, save.musicEnabled);

    const gameCanvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    this.engine = new GameEngine(gameCanvas, this.audio, {
      onDeath: (cause) => this.handlePlayerDeath(cause),
      onWin: () => this.handleLevelWin(),
      onDevilReaction: (reaction, speech) => this.handleDevilReaction(reaction, speech),
    });

    this.stageMap = new StageMapController(
      document.getElementById('stage-tabs-bar')!,
      document.getElementById('tombstone-map-scroll')!,
      document.getElementById('tombstone-map-track')!,
      document.getElementById('map-progress-text')!,
      this.saveSystem,
      (stageId, levelInStage) => {
        this.audio.playUiClick();
        this.startLevel(stageId, levelInStage);
      }
    );

    this.bindMenuAndModalEvents();
    this.bindTouchControls();
    this.bindKeyboardControls();
    this.bindOrientationAndLifecycle();

    this.syncSettingsUi();
    this.refreshMenuSummary();

    // Auto-restore startup behavior (Requirement 8)
    if (save.lastSessionOutcome === 'completed_level') {
      this.showScreen('stages');
      requestAnimationFrame(() => this.stageMap.scrollToStage(save.currentStage));
    } else {
      this.showScreen('menu');
    }

    this.startUiAnimationLoop();
  }

  private bindMenuAndModalEvents(): void {
    document.getElementById('btn-menu-play')!.addEventListener('click', () => {
      this.audio.playUiClick();
      this.tryFullscreenLandscape();
      const save = this.saveSystem.getData();
      this.startLevel(save.currentStage, save.currentLevel);
    });

    document.getElementById('btn-menu-continue')!.addEventListener('click', () => {
      this.audio.playUiClick();
      this.tryFullscreenLandscape();
      const save = this.saveSystem.getData();
      this.startLevel(save.currentStage, save.currentLevel);
    });

    document.getElementById('btn-menu-stages')!.addEventListener('click', () => {
      this.audio.playUiClick();
      this.showScreen('stages');
      requestAnimationFrame(() => this.stageMap.scrollToStage(this.saveSystem.getData().currentStage));
    });

    document.getElementById('btn-menu-settings')!.addEventListener('click', () => {
      this.audio.playUiClick();
      this.screenSettings.classList.add('active');
    });

    document.getElementById('btn-settings-close')!.addEventListener('click', () => {
      this.audio.playUiClick();
      this.screenSettings.classList.remove('active');
    });

    document.getElementById('btn-stages-back')!.addEventListener('click', () => {
      this.audio.playUiClick();
      this.showScreen('menu');
    });

    document.getElementById('btn-jump-current')!.addEventListener('click', () => {
      this.audio.playUiClick();
      this.stageMap.scrollToStage(this.saveSystem.getData().currentStage);
    });

    document.getElementById('btn-fullscreen-menu')!.addEventListener('click', () => {
      this.audio.playUiClick();
      this.tryFullscreenLandscape();
    });

    document.getElementById('btn-settings-fullscreen')!.addEventListener('click', () => {
      this.audio.playUiClick();
      this.tryFullscreenLandscape();
    });

    document.getElementById('btn-try-landscape')!.addEventListener('click', () => {
      this.tryFullscreenLandscape();
    });

    this.toggleSfxBtn.addEventListener('click', () => {
      const next = !this.saveSystem.getData().sfxEnabled;
      this.saveSystem.setSfxEnabled(next);
      this.audio.setSettings(next, this.saveSystem.getData().musicEnabled);
      this.syncSettingsUi();
      if (next) this.audio.playUiClick();
    });

    this.toggleMusicBtn.addEventListener('click', () => {
      const next = !this.saveSystem.getData().musicEnabled;
      this.saveSystem.setMusicEnabled(next);
      this.audio.setSettings(this.saveSystem.getData().sfxEnabled, next);
      this.syncSettingsUi();
      this.audio.playUiClick();
    });

    document.getElementById('btn-reset-save')!.addEventListener('click', () => {
      this.audio.playUiClick();
      this.overlayConfirmReset.classList.remove('hidden');
    });

    document.getElementById('btn-confirm-reset-no')!.addEventListener('click', () => {
      this.audio.playUiClick();
      this.overlayConfirmReset.classList.add('hidden');
    });

    document.getElementById('btn-confirm-reset-yes')!.addEventListener('click', () => {
      this.audio.playUiClick();
      this.saveSystem.resetAll();
      this.overlayConfirmReset.classList.add('hidden');
      this.refreshMenuSummary();
      this.stageMap.render();
    });

    // Gameplay HUD & Pause buttons
    document.getElementById('btn-pause')!.addEventListener('click', () => {
      this.audio.playUiClick();
      this.openPause();
    });

    document.getElementById('btn-restart-hud')!.addEventListener('click', () => {
      this.audio.playUiClick();
      this.restartCurrentLevel();
    });

    document.getElementById('btn-resume')!.addEventListener('click', () => {
      this.audio.playUiClick();
      this.closePause();
    });

    document.getElementById('btn-pause-restart')!.addEventListener('click', () => {
      this.audio.playUiClick();
      this.closePause();
      this.restartCurrentLevel();
    });

    document.getElementById('btn-pause-map')!.addEventListener('click', () => {
      this.audio.playUiClick();
      this.exitToScreen('stages');
    });

    document.getElementById('btn-pause-menu')!.addEventListener('click', () => {
      this.audio.playUiClick();
      this.exitToScreen('menu');
    });

    // Death Overlay buttons
    document.getElementById('btn-try-again')!.addEventListener('click', () => {
      this.audio.playUiClick();
      this.overlayDeath.classList.add('hidden');
      this.restartCurrentLevel();
    });

    document.getElementById('btn-death-map')!.addEventListener('click', () => {
      this.audio.playUiClick();
      this.overlayDeath.classList.add('hidden');
      this.exitToScreen('stages');
    });

    // Win Overlay buttons
    this.btnNextLevel.addEventListener('click', () => {
      this.audio.playUiClick();
      this.overlayWin.classList.add('hidden');
      const gIdx = toGlobalIndex(this.activeStage, this.activeLevel);
      if (gIdx < TOTAL_LEVELS) {
        const next = fromGlobalIndex(gIdx + 1);
        this.startLevel(next.stageId, next.levelInStage);
      } else {
        this.exitToScreen('stages');
      }
    });

    document.getElementById('btn-win-map')!.addEventListener('click', () => {
      this.audio.playUiClick();
      this.overlayWin.classList.add('hidden');
      this.exitToScreen('stages');
    });
  }

  private bindTouchControls(): void {
    const leftBtn = document.getElementById('ctrl-left')!;
    const rightBtn = document.getElementById('ctrl-right')!;
    const jumpBtn = document.getElementById('ctrl-jump')!;

    const leftPointers = new Set<number>();
    const rightPointers = new Set<number>();
    const jumpPointers = new Set<number>();

    const updateStates = () => {
      const left = leftPointers.size > 0;
      const right = rightPointers.size > 0;
      const jump = jumpPointers.size > 0;
      leftBtn.classList.toggle('pressed', left);
      rightBtn.classList.toggle('pressed', right);
      jumpBtn.classList.toggle('pressed', jump);
      this.engine.setInput({ left, right });
      if (!jump) {
        this.engine.releaseJump();
      }
    };

    const bindHoldButton = (el: HTMLElement, set: Set<number>, isJump: boolean) => {
      const down = (e: PointerEvent) => {
        e.preventDefault();
        this.audio.unlock();
        if (el.setPointerCapture) {
          try {
            el.setPointerCapture(e.pointerId);
          } catch {
            // ignore synthetic events
          }
        }
        const wasEmpty = set.size === 0;
        set.add(e.pointerId);
        if (isJump && wasEmpty) {
          this.engine.triggerJumpPress();
        }
        updateStates();
      };
      const up = (e: PointerEvent) => {
        e.preventDefault();
        set.delete(e.pointerId);
        updateStates();
      };
      el.addEventListener('pointerdown', down);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('lostpointercapture', up);
    };

    bindHoldButton(leftBtn, leftPointers, false);
    bindHoldButton(rightBtn, rightPointers, false);
    bindHoldButton(jumpBtn, jumpPointers, true);
  }

  private bindKeyboardControls(): void {
    const keys = { left: false, right: false };

    window.addEventListener('keydown', (e) => {
      if (this.activeScreen !== 'game') return;
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        keys.left = true;
        this.engine.setInput({ left: true });
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        keys.right = true;
        this.engine.setInput({ right: true });
      } else if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        if (!e.repeat) this.engine.triggerJumpPress();
      } else if (e.code === 'KeyR' && !e.repeat) {
        if (!this.overlayDeath.classList.contains('hidden')) {
          this.overlayDeath.classList.add('hidden');
        }
        this.restartCurrentLevel();
      } else if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) {
        if (!this.overlayPause.classList.contains('hidden')) {
          this.closePause();
        } else if (this.overlayDeath.classList.contains('hidden') && this.overlayWin.classList.contains('hidden')) {
          this.openPause();
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        keys.left = false;
        this.engine.setInput({ left: false });
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        keys.right = false;
        this.engine.setInput({ right: false });
      } else if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        this.engine.releaseJump();
      }
    });
  }

  private bindOrientationAndLifecycle(): void {
    const checkOrientation = () => {
      const isPortrait = window.innerHeight > window.innerWidth + 20;
      this.rotateOverlay.classList.toggle('hidden', !isPortrait);
      this.engine.handleResize();
    };
    window.addEventListener('resize', checkOrientation);
    window.addEventListener('orientationchange', checkOrientation);
    checkOrientation();

    window.addEventListener('pagehide', () => this.saveSystem.save());
    window.addEventListener('beforeunload', () => this.saveSystem.save());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.activeScreen === 'game') {
        this.saveSystem.save();
      }
    });
  }

  private tryFullscreenLandscape(): void {
    const root = document.documentElement;
    if (!document.fullscreenElement && root.requestFullscreen) {
      root.requestFullscreen().catch(() => {});
    }
    const orientation = screen.orientation as unknown as { lock?: (mode: string) => Promise<void> };
    if (orientation && typeof orientation.lock === 'function') {
      orientation.lock('landscape').catch(() => {});
    }
  }

  private syncSettingsUi(): void {
    const data = this.saveSystem.getData();
    this.toggleSfxBtn.classList.toggle('on', data.sfxEnabled);
    this.toggleSfxBtn.setAttribute('aria-checked', String(data.sfxEnabled));
    this.toggleSfxBtn.querySelector('.toggle-text')!.textContent = data.sfxEnabled ? 'ON' : 'OFF';

    this.toggleMusicBtn.classList.toggle('on', data.musicEnabled);
    this.toggleMusicBtn.setAttribute('aria-checked', String(data.musicEnabled));
    this.toggleMusicBtn.querySelector('.toggle-text')!.textContent = data.musicEnabled ? 'ON' : 'OFF';
  }

  private refreshMenuSummary(): void {
    const data = this.saveSystem.getData();
    const theme = getStageTheme(data.currentStage);
    this.continueSub.textContent = `Stage ${data.currentStage}: ${theme.name} • Lv ${data.currentLevel}`;
    this.menuProgressChip.textContent = `Progress: ${data.completedLevels.length} / ${TOTAL_LEVELS} Levels (${data.totalProgressPercent}%)`;
  }

  private showScreen(screen: ScreenId): void {
    this.activeScreen = screen;
    this.screenMenu.classList.toggle('active', screen === 'menu');
    this.screenStages.classList.toggle('active', screen === 'stages');
    this.hudEl.classList.toggle('hidden', screen !== 'game');
    this.screenSettings.classList.remove('active');

    if (screen === 'menu') {
      this.refreshMenuSummary();
      this.engine.stop();
    } else if (screen === 'stages') {
      this.stageMap.render();
      this.engine.stop();
    }
  }

  private startLevel(stageId: number, levelInStage: number): void {
    this.activeStage = stageId;
    this.activeLevel = levelInStage;
    this.sessionDeaths = 0;

    this.saveSystem.markLevelStarted(stageId, levelInStage);
    this.refreshMenuSummary();

    const level = getLevel(stageId, levelInStage);
    const theme = getStageTheme(stageId);

    this.hudStageName.textContent = `${stageId}. ${theme.name}`;
    this.hudLevelLabel.textContent = `Level ${stageId}-${levelInStage} • ${level.name}`;
    this.hudDeathsCount.textContent = '0';
    this.pauseLevelInfo.textContent = `Stage ${stageId}: ${theme.name} — Level ${levelInStage}`;

    this.overlayPause.classList.add('hidden');
    this.overlayDeath.classList.add('hidden');
    this.overlayWin.classList.add('hidden');

    this.showScreen('game');
    this.engine.loadLevel(level);
  }

  private restartCurrentLevel(): void {
    this.engine.setInput({ left: false, right: false, jumpHeld: false });
    this.engine.restartLevel();
  }

  private openPause(): void {
    this.engine.setPaused(true);
    this.overlayPause.classList.remove('hidden');
  }

  private closePause(): void {
    this.overlayPause.classList.add('hidden');
    this.engine.setPaused(false);
  }

  private exitToScreen(target: 'menu' | 'stages'): void {
    this.overlayPause.classList.add('hidden');
    this.overlayDeath.classList.add('hidden');
    this.overlayWin.classList.add('hidden');
    this.engine.setInput({ left: false, right: false, jumpHeld: false });
    this.showScreen(target);
    if (target === 'stages') {
      requestAnimationFrame(() => this.stageMap.scrollToStage(this.activeStage));
    }
  }

  private handleDevilReaction(reaction: DevilReaction, speech?: string): void {
    this.cornerReaction = reaction;
    if (speech) {
      this.devilSpeech.textContent = speech;
      this.devilSpeech.classList.remove('hidden');
      if (this.speechTimeout !== null) clearTimeout(this.speechTimeout);
      this.speechTimeout = window.setTimeout(() => {
        this.devilSpeech.classList.add('hidden');
      }, 2400);
    }
  }

  private handlePlayerDeath(cause: string): void {
    this.sessionDeaths += 1;
    this.hudDeathsCount.textContent = String(this.sessionDeaths);
    this.saveSystem.markDeath();

    // Randomly select 1 of the 4 Devil laughing animation variations
    const variant = Math.floor(Math.random() * 4) as DevilLaughVariant;
    this.deathLaughVariant = variant;
    const pool = DEATH_TAUNTS[variant];
    this.devilTauntText.textContent = pool[Math.floor(Math.random() * pool.length)];
    this.deathCauseText.textContent = cause;
    this.overlayAnimStart = performance.now();

    this.audio.playDevilLaugh(variant);

    window.setTimeout(() => {
      if (this.activeScreen === 'game') {
        this.overlayDeath.classList.remove('hidden');
      }
    }, 260);
  }

  private handleLevelWin(): void {
    const gIdx = toGlobalIndex(this.activeStage, this.activeLevel);
    this.saveSystem.markLevelCompleted(this.activeStage, this.activeLevel);
    this.refreshMenuSummary();

    const theme = getStageTheme(this.activeStage);
    this.winDevilVariant = (gIdx + Math.floor(Math.random() * 3)) % 3;
    this.winDevilQuip.textContent = WIN_QUIPS[gIdx % WIN_QUIPS.length];
    this.overlayAnimStart = performance.now();

    if (gIdx >= TOTAL_LEVELS) {
      this.winTitle.textContent = 'HELL ESCAPED!';
      this.winSubtitle.textContent = 'All 100 Levels Completed! You conquered Final Hell!';
      this.btnNextLevel.querySelector('.btn-label')!.textContent = 'VICTORY MAP';
    } else {
      this.winTitle.textContent = 'LEVEL COMPLETED!';
      this.winSubtitle.textContent = `Stage ${this.activeStage}: ${theme.name} — Level ${this.activeLevel} Cleared`;
      this.btnNextLevel.querySelector('.btn-label')!.textContent = 'NEXT LEVEL';
    }

    this.overlayWin.classList.remove('hidden');
  }

  private startUiAnimationLoop(): void {
    const tick = (now: number) => {
      const t = now / 1000;

      // 1. Animated Main Menu Showcase
      if (this.activeScreen === 'menu') {
        const w = (this.menuBgCanvas.width = this.menuBgCanvas.clientWidth || window.innerWidth);
        const h = (this.menuBgCanvas.height = this.menuBgCanvas.clientHeight || window.innerHeight);
        const mctx = this.menuBgCanvas.getContext('2d');
        if (mctx) {
          const showcaseTheme = getStageTheme(this.saveSystem.getData().currentStage);
          this.menuBgRenderer.update(1 / 60, showcaseTheme, w, h);
          this.menuBgRenderer.render(mctx, showcaseTheme, t * 28, 0, w, h, t);

          // Showcase Angel & peeking Devil on menu sides
          mctx.save();
          mctx.translate(w * 0.14, h * 0.65);
          mctx.scale(2.1, 2.1);
          drawAngel(mctx, -14, -21, 28, 42, 'idle', t, 1, 0);
          mctx.restore();

          mctx.save();
          mctx.translate(w * 0.86 - 70, h * 0.52 - 70);
          drawDevilCorner(mctx, 140, 140, 'idle', t, -0.65, 0.1, false);
          mctx.restore();
        }
      }

      // 2. Permanent Corner Devil HUD
      if (this.activeScreen === 'game') {
        const cctx = this.devilCornerCanvas.getContext('2d');
        if (cctx) {
          const p = this.engine.getPlayerWorldPos();
          const cam = this.engine.getCameraInfo();
          const relX = Math.max(-1, Math.min(1, (p.x - (cam.camX + cam.viewW * 0.85)) / 300));
          const relY = Math.max(-1, Math.min(1, (p.y - cam.camY) / 300 - 0.2));
          drawDevilCorner(
            cctx,
            this.devilCornerCanvas.width,
            this.devilCornerCanvas.height,
            this.cornerReaction,
            t,
            relX,
            relY
          );
        }
      }

      // 3. Death Popup: 1 of 4 random Devil Laughing Animations
      if (!this.overlayDeath.classList.contains('hidden')) {
        const dctx = this.devilDeathCanvas.getContext('2d');
        if (dctx) {
          const elapsed = (now - this.overlayAnimStart) / 1000;
          drawDevilDeathPopup(
            dctx,
            this.devilDeathCanvas.width,
            this.devilDeathCanvas.height,
            this.deathLaughVariant,
            elapsed
          );
        }
      }

      // 4. Win Popup: Angel Victory Dance + Devil Hip-Tap Trolling
      if (!this.overlayWin.classList.contains('hidden')) {
        const elapsed = (now - this.overlayAnimStart) / 1000;
        const actx = this.angelWinCanvas.getContext('2d');
        if (actx) {
          drawAngelVictoryDance(actx, this.angelWinCanvas.width, this.angelWinCanvas.height, elapsed);
        }
        const dwctx = this.devilWinCanvas.getContext('2d');
        if (dwctx) {
          drawDevilWinTaunt(
            dwctx,
            this.devilWinCanvas.width,
            this.devilWinCanvas.height,
            this.winDevilVariant,
            elapsed
          );
        }
      }

      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}

new HellEscapeApp();
