export type ScreenId = 'menu' | 'stages' | 'settings' | 'game';

export type DevilReaction =
  | 'idle'
  | 'suspicious'
  | 'glee'
  | 'laugh'
  | 'hip_tap'
  | 'mock_cry'
  | 'tongue_taunt';

export type DevilLaughVariant = 0 | 1 | 2 | 3;

export type AngelAnimState =
  | 'idle'
  | 'run'
  | 'jump'
  | 'fall'
  | 'land'
  | 'death'
  | 'victory';

export type AtmosphereEffect =
  | 'fog'
  | 'fireflies'
  | 'embers'
  | 'lava_sparks'
  | 'dust'
  | 'bones'
  | 'poison_bubbles'
  | 'snow'
  | 'shadow_wisps'
  | 'ghosts'
  | 'sand_motes'
  | 'rain'
  | 'magma_ash'
  | 'hell_runes'
  | 'feathers'
  | 'nightmare_eyes'
  | 'crystals'
  | 'blood_rain'
  | 'lightning'
  | 'apocalypse';

export interface StageTheme {
  id: number; // 1..20
  name: string;
  subtitle: string;
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  celestialType: 'moon' | 'blood_moon' | 'eclipse' | 'void_sun' | 'broken_halo' | 'none';
  celestialColor: string;
  farLayerColor: string;
  midLayerColor: string;
  nearLayerColor: string;
  groundFill: string;
  groundTop: string;
  groundTrim: string;
  hazardColor: string;
  hazardGlow: string;
  portalColor: string;
  atmosphere: AtmosphereEffect;
  particleColor: string;
  silhouetteStyle:
    | 'tombstones'
    | 'dead_trees'
    | 'hell_spires'
    | 'volcanoes'
    | 'castle_towers'
    | 'ribcages'
    | 'fungus'
    | 'ice_peaks'
    | 'jagged_peaks'
    | 'haunted_houses'
    | 'pyramids'
    | 'mausoleums'
    | 'stalactites'
    | 'horns'
    | 'broken_pillars'
    | 'twisted_arches'
    | 'crystal_clusters'
    | 'obelisk'
    | 'fortress'
    | 'throne';
  musicRootMidi: number;
  musicScale: number[];
  musicTempoBpm: number;
  musicLeadWave: OscillatorType;
}

export type SpikeDir = 'up' | 'down' | 'left' | 'right';

export interface SolidBlock {
  x: number;
  y: number;
  w: number;
  h: number;
  kind?: 'solid' | 'fake_floor' | 'falling_block' | 'disappearing_floor';
  // For falling_block: delay in seconds before drop once stepped on
  fallDelay?: number;
  // For disappearing_floor: cycle duration and phase offset
  cyclePeriod?: number;
  cycleOffset?: number;
  // For fake_floor: trigger on step or proximity
  triggerRadius?: number;
}

export interface MovingPlatform {
  x: number;
  y: number;
  w: number;
  h: number;
  dx: number;
  dy: number;
  speed: number; // cycles per second (radians/sec or speed)
  phase?: number;
}

export interface SpikeHazard {
  x: number;
  y: number;
  w: number;
  h: number;
  dir: SpikeDir;
  hidden?: boolean;
  triggerX?: number;
  triggerY?: number;
  triggerW?: number;
  triggerH?: number;
  popOffset?: number; // how far it pops out when triggered
  delay?: number; // slight warning delay or instant
}

export interface MovingHazard {
  kind: 'saw' | 'fireball' | 'skull' | 'spike_bar';
  x: number;
  y: number;
  radius: number;
  dx: number;
  dy: number;
  speed: number;
  phase?: number;
}

export interface PitHazard {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LevelData {
  globalIndex: number; // 1..100
  stageId: number; // 1..20
  levelInStage: number; // 1..5
  name: string;
  width: number;
  height: number;
  spawn: { x: number; y: number };
  goal: {
    x: number;
    y: number;
    w: number;
    h: number;
    // Optional Level-Devil surprise shift when player gets close (still guaranteed reachable!)
    trollShiftX?: number;
    trollShiftY?: number;
  };
  solids: SolidBlock[];
  movingPlatforms: MovingPlatform[];
  spikes: SpikeHazard[];
  movingHazards: MovingHazard[];
  pits: PitHazard[];
  devilHint?: string;
}

export type SessionOutcome = 'menu' | 'in_progress' | 'completed_level';

export interface SaveData {
  version: number;
  unlockedGlobalLevel: number; // 1..100
  unlockedStage: number; // 1..20
  completedLevels: number[]; // list of globalIndex 1..100
  currentStage: number; // 1..20
  currentLevel: number; // 1..5
  sfxEnabled: boolean;
  musicEnabled: boolean;
  totalDeaths: number;
  lastSessionOutcome: SessionOutcome;
  totalProgressPercent: number;
}

export interface InputState {
  left: boolean;
  right: boolean;
  jumpHeld: boolean;
  jumpPressedBuffer: number; // seconds remaining
}
