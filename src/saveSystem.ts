import type { SaveData, SessionOutcome } from './types.ts';

const STORAGE_KEY = 'hell_escape_save_v1';

export const TOTAL_STAGES = 20;
export const LEVELS_PER_STAGE = 5;
export const TOTAL_LEVELS = TOTAL_STAGES * LEVELS_PER_STAGE;

export function toGlobalIndex(stageId: number, levelInStage: number): number {
  return (stageId - 1) * LEVELS_PER_STAGE + levelInStage;
}

export function fromGlobalIndex(globalIndex: number): { stageId: number; levelInStage: number } {
  const clamped = Math.max(1, Math.min(TOTAL_LEVELS, Math.floor(globalIndex)));
  const stageId = Math.floor((clamped - 1) / LEVELS_PER_STAGE) + 1;
  const levelInStage = ((clamped - 1) % LEVELS_PER_STAGE) + 1;
  return { stageId, levelInStage };
}

export function createDefaultSave(): SaveData {
  return {
    version: 1,
    unlockedGlobalLevel: 1,
    unlockedStage: 1,
    completedLevels: [],
    currentStage: 1,
    currentLevel: 1,
    sfxEnabled: true,
    musicEnabled: true,
    totalDeaths: 0,
    lastSessionOutcome: 'menu',
    totalProgressPercent: 0,
  };
}

function sanitizeSave(raw: Partial<SaveData> | null | undefined): SaveData {
  const def = createDefaultSave();
  if (!raw || typeof raw !== 'object') return def;

  const completedSet = new Set<number>();
  if (Array.isArray(raw.completedLevels)) {
    for (const id of raw.completedLevels) {
      if (typeof id === 'number' && Number.isInteger(id) && id >= 1 && id <= TOTAL_LEVELS) {
        completedSet.add(id);
      }
    }
  }
  const completedLevels = Array.from(completedSet).sort((a, b) => a - b);

  // Derive minimum unlocked level from completed levels so sequential unlock is never broken
  let derivedMaxUnlock = 1;
  for (const id of completedLevels) {
    if (id >= derivedMaxUnlock && id < TOTAL_LEVELS) {
      derivedMaxUnlock = id + 1;
    } else if (id === TOTAL_LEVELS) {
      derivedMaxUnlock = TOTAL_LEVELS;
    }
  }

  const unlockedGlobalLevel = Math.max(
    derivedMaxUnlock,
    typeof raw.unlockedGlobalLevel === 'number'
      ? Math.max(1, Math.min(TOTAL_LEVELS, Math.floor(raw.unlockedGlobalLevel)))
      : 1
  );

  const unlockedStage = Math.max(
    fromGlobalIndex(unlockedGlobalLevel).stageId,
    typeof raw.unlockedStage === 'number'
      ? Math.max(1, Math.min(TOTAL_STAGES, Math.floor(raw.unlockedStage)))
      : 1
  );

  let currentStage =
    typeof raw.currentStage === 'number'
      ? Math.max(1, Math.min(TOTAL_STAGES, Math.floor(raw.currentStage)))
      : 1;
  let currentLevel =
    typeof raw.currentLevel === 'number'
      ? Math.max(1, Math.min(LEVELS_PER_STAGE, Math.floor(raw.currentLevel)))
      : 1;

  if (toGlobalIndex(currentStage, currentLevel) > unlockedGlobalLevel) {
    const pos = fromGlobalIndex(unlockedGlobalLevel);
    currentStage = pos.stageId;
    currentLevel = pos.levelInStage;
  }

  const lastSessionOutcome: SessionOutcome =
    raw.lastSessionOutcome === 'in_progress' ||
    raw.lastSessionOutcome === 'completed_level' ||
    raw.lastSessionOutcome === 'menu'
      ? raw.lastSessionOutcome
      : 'menu';

  return {
    version: 1,
    unlockedGlobalLevel,
    unlockedStage,
    completedLevels,
    currentStage,
    currentLevel,
    sfxEnabled: typeof raw.sfxEnabled === 'boolean' ? raw.sfxEnabled : true,
    musicEnabled: typeof raw.musicEnabled === 'boolean' ? raw.musicEnabled : true,
    totalDeaths: typeof raw.totalDeaths === 'number' && raw.totalDeaths >= 0 ? Math.floor(raw.totalDeaths) : 0,
    lastSessionOutcome,
    totalProgressPercent: Math.round((completedLevels.length / TOTAL_LEVELS) * 100),
  };
}

export class SaveSystem {
  private storage: Storage | null;
  private data: SaveData;

  constructor(storage?: Storage | null) {
    if (storage !== undefined) {
      this.storage = storage;
    } else if (typeof window !== 'undefined' && window.localStorage) {
      this.storage = window.localStorage;
    } else {
      this.storage = null;
    }
    this.data = this.load();
  }

  load(): SaveData {
    if (!this.storage) return createDefaultSave();
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultSave();
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      return sanitizeSave(parsed);
    } catch {
      return createDefaultSave();
    }
  }

  save(): void {
    this.data.totalProgressPercent = Math.round((this.data.completedLevels.length / TOTAL_LEVELS) * 100);
    if (!this.storage) return;
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Ignore storage quota issues safely
    }
  }

  getData(): SaveData {
    return this.data;
  }

  isLevelUnlocked(globalIndex: number): boolean {
    return globalIndex >= 1 && globalIndex <= this.data.unlockedGlobalLevel;
  }

  isLevelCompleted(globalIndex: number): boolean {
    return this.data.completedLevels.includes(globalIndex);
  }

  isStageUnlocked(stageId: number): boolean {
    return stageId >= 1 && stageId <= this.data.unlockedStage;
  }

  getStageCompletionCount(stageId: number): number {
    let count = 0;
    for (let lv = 1; lv <= LEVELS_PER_STAGE; lv++) {
      if (this.isLevelCompleted(toGlobalIndex(stageId, lv))) count++;
    }
    return count;
  }

  markLevelStarted(stageId: number, levelInStage: number): void {
    const idx = toGlobalIndex(stageId, levelInStage);
    if (!this.isLevelUnlocked(idx)) return;
    this.data.currentStage = stageId;
    this.data.currentLevel = levelInStage;
    this.data.lastSessionOutcome = 'in_progress';
    this.save();
  }

  markDeath(): void {
    this.data.totalDeaths += 1;
    this.save();
  }

  markLevelCompleted(stageId: number, levelInStage: number): { unlockedNext: number | null } {
    const idx = toGlobalIndex(stageId, levelInStage);
    if (!this.data.completedLevels.includes(idx)) {
      this.data.completedLevels.push(idx);
      this.data.completedLevels.sort((a, b) => a - b);
    }

    let unlockedNext: number | null = null;
    if (idx < TOTAL_LEVELS && this.data.unlockedGlobalLevel <= idx) {
      this.data.unlockedGlobalLevel = idx + 1;
      unlockedNext = idx + 1;
    }
    const nextPos = fromGlobalIndex(Math.min(TOTAL_LEVELS, idx + 1));
    this.data.unlockedStage = Math.max(
      this.data.unlockedStage,
      fromGlobalIndex(this.data.unlockedGlobalLevel).stageId
    );
    this.data.currentStage = nextPos.stageId;
    this.data.currentLevel = nextPos.levelInStage;
    this.data.lastSessionOutcome = 'completed_level';
    this.save();
    return { unlockedNext };
  }

  setSessionOutcome(outcome: SessionOutcome): void {
    this.data.lastSessionOutcome = outcome;
    this.save();
  }

  setSfxEnabled(enabled: boolean): void {
    this.data.sfxEnabled = enabled;
    this.save();
  }

  setMusicEnabled(enabled: boolean): void {
    this.data.musicEnabled = enabled;
    this.save();
  }

  resetAll(): SaveData {
    const sfx = this.data.sfxEnabled;
    const music = this.data.musicEnabled;
    this.data = createDefaultSave();
    this.data.sfxEnabled = sfx;
    this.data.musicEnabled = music;
    this.save();
    return this.data;
  }
}
