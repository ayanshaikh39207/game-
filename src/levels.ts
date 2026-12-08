import { PHYSICS } from './physicsConfig.ts';
import type {
  LevelData,
  MovingHazard,
  MovingPlatform,
  PitHazard,
  SolidBlock,
  SpikeHazard,
} from './types.ts';

// Deterministic PRNG (Mulberry32) so every level 1..100 is 100% reproducible and distinct
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LEVEL_ADJECTIVES = [
  'First',
  'Restless',
  'Crooked',
  'Whispering',
  'Wicked',
  'Cursed',
  'Sneaky',
  'Brimstone',
  'Twisted',
  'Shattered',
  'Deceptive',
  'Treacherous',
  'Phantom',
  'Infernal',
  'Mocking',
  'Relentless',
  'Abyssal',
  'Vicious',
  'Merciless',
  'Apocalyptic',
];

const LEVEL_NOUNS = [
  'Steps',
  'Crossing',
  'Leap',
  'Corridor',
  'Gauntlet',
  'Ambush',
  'Precipice',
  'Ledge',
  'Trapdoor',
  'Chasm',
  'Pendulum',
  'Ascent',
  'Betrayal',
  'Spire',
  'Crucible',
];

interface BuildCursor {
  x: number;
  floorY: number;
  solids: SolidBlock[];
  movingPlatforms: MovingPlatform[];
  spikes: SpikeHazard[];
  movingHazards: MovingHazard[];
  pits: PitHazard[];
}

function clampFloorY(y: number): number {
  return Math.max(255, Math.min(495, y));
}

function addPitSpan(cur: BuildCursor, width: number): void {
  cur.pits.push({
    x: cur.x,
    y: PHYSICS.LEVEL_HEIGHT - 36,
    w: width,
    h: 48,
  });
}

type SegmentType =
  | 'flat_walk'
  | 'small_pit'
  | 'step_stairs'
  | 'spike_hop'
  | 'double_spike_run'
  | 'moving_horiz'
  | 'moving_vert'
  | 'falling_bridge'
  | 'hidden_spike_run'
  | 'fake_floor_pit'
  | 'disappearing_chain'
  | 'saw_alley'
  | 'fireball_leap'
  | 'ceiling_ambush'
  | 'combo_gauntlet';

function chooseSegmentPool(globalIndex: number): SegmentType[] {
  if (globalIndex <= 5) {
    return ['flat_walk', 'small_pit', 'step_stairs', 'spike_hop'];
  }
  if (globalIndex <= 10) {
    return globalIndex >= 8
      ? ['small_pit', 'step_stairs', 'spike_hop', 'double_spike_run', 'moving_horiz']
      : ['flat_walk', 'small_pit', 'step_stairs', 'spike_hop', 'double_spike_run'];
  }
  if (globalIndex <= 25) {
    const pool: SegmentType[] = [
      'small_pit',
      'step_stairs',
      'spike_hop',
      'double_spike_run',
      'moving_horiz',
      'moving_vert',
    ];
    if (globalIndex >= 14) pool.push('falling_bridge');
    if (globalIndex >= 18) pool.push('hidden_spike_run');
    return pool;
  }
  if (globalIndex <= 50) {
    return [
      'spike_hop',
      'double_spike_run',
      'moving_horiz',
      'moving_vert',
      'falling_bridge',
      'hidden_spike_run',
      'fake_floor_pit',
      'ceiling_ambush',
      'fireball_leap',
    ];
  }
  if (globalIndex <= 75) {
    return [
      'moving_horiz',
      'moving_vert',
      'falling_bridge',
      'hidden_spike_run',
      'fake_floor_pit',
      'disappearing_chain',
      'saw_alley',
      'fireball_leap',
      'ceiling_ambush',
    ];
  }
  return [
    'moving_horiz',
    'moving_vert',
    'falling_bridge',
    'hidden_spike_run',
    'fake_floor_pit',
    'disappearing_chain',
    'saw_alley',
    'fireball_leap',
    'ceiling_ambush',
    'combo_gauntlet',
  ];
}

function appendSegment(
  cur: BuildCursor,
  seg: SegmentType,
  globalIndex: number,
  rng: () => number
): void {
  const diff = (globalIndex - 1) / 99; // 0.0 -> 1.0
  const floorHeight = PHYSICS.LEVEL_HEIGHT - cur.floorY;

  switch (seg) {
    case 'flat_walk': {
      const w = 150 + Math.round(rng() * 70);
      cur.solids.push({ x: cur.x, y: cur.floorY, w, h: floorHeight, kind: 'solid' });
      cur.x += w;
      break;
    }

    case 'small_pit': {
      const preW = 100 + Math.round(rng() * 50);
      cur.solids.push({ x: cur.x, y: cur.floorY, w: preW, h: floorHeight, kind: 'solid' });
      cur.x += preW;

      const gap = Math.round(74 + diff * 58 + rng() * 20); // max ~152
      addPitSpan(cur, gap);
      cur.x += gap;

      const deltaY = Math.round((rng() - 0.5) * 80); // max +-40
      cur.floorY = clampFloorY(cur.floorY + deltaY);
      const postW = 110 + Math.round(rng() * 50);
      cur.solids.push({
        x: cur.x,
        y: cur.floorY,
        w: postW,
        h: PHYSICS.LEVEL_HEIGHT - cur.floorY,
        kind: 'solid',
      });
      cur.x += postW;
      break;
    }

    case 'step_stairs': {
      const steps = 2 + (rng() > 0.5 ? 1 : 0);
      for (let s = 0; s < steps; s++) {
        const w = 95 + Math.round(rng() * 35);
        const dir = rng() > 0.35 ? -1 : 1;
        cur.floorY = clampFloorY(cur.floorY + dir * (38 + Math.round(rng() * 26)));
        cur.solids.push({
          x: cur.x,
          y: cur.floorY,
          w,
          h: PHYSICS.LEVEL_HEIGHT - cur.floorY,
          kind: 'solid',
        });
        cur.x += w;
        if (s < steps - 1) {
          const miniGap = 42 + Math.round(rng() * 38);
          addPitSpan(cur, miniGap);
          cur.x += miniGap;
        }
      }
      break;
    }

    case 'spike_hop': {
      const w = 220 + Math.round(rng() * 70);
      cur.solids.push({ x: cur.x, y: cur.floorY, w, h: floorHeight, kind: 'solid' });
      const spikeW = 32 + (diff > 0.4 && rng() > 0.5 ? 14 : 0);
      const sx = cur.x + Math.round(w * 0.45) - Math.round(spikeW / 2);
      cur.spikes.push({
        x: sx,
        y: cur.floorY - 20,
        w: spikeW,
        h: 20,
        dir: 'up',
      });
      cur.x += w;
      break;
    }

    case 'double_spike_run': {
      const w = 310 + Math.round(rng() * 60);
      cur.solids.push({ x: cur.x, y: cur.floorY, w, h: floorHeight, kind: 'solid' });
      const s1 = cur.x + 76;
      const s2 = cur.x + w - 108;
      cur.spikes.push({ x: s1, y: cur.floorY - 20, w: 34, h: 20, dir: 'up' });
      cur.spikes.push({ x: s2, y: cur.floorY - 22, w: 36, h: 22, dir: 'up' });
      cur.x += w;
      break;
    }

    case 'moving_horiz': {
      const preW = 90;
      cur.solids.push({ x: cur.x, y: cur.floorY, w: preW, h: floorHeight, kind: 'solid' });
      cur.x += preW;

      const span = 220 + Math.round(diff * 80);
      addPitSpan(cur, span);
      const platW = 78;
      const travelDx = Math.round(span - platW - 56);
      cur.movingPlatforms.push({
        x: cur.x + 28,
        y: cur.floorY - 8,
        w: platW,
        h: 18,
        dx: Math.max(48, travelDx),
        dy: 0,
        speed: 1.5 + diff * 1.1 + rng() * 0.4,
        phase: rng() * Math.PI * 2,
      });
      cur.x += span;

      const postW = 100;
      cur.solids.push({ x: cur.x, y: cur.floorY, w: postW, h: floorHeight, kind: 'solid' });
      cur.x += postW;
      break;
    }

    case 'moving_vert': {
      const preW = 90;
      cur.solids.push({ x: cur.x, y: cur.floorY, w: preW, h: floorHeight, kind: 'solid' });
      cur.x += preW;

      const gap1 = 68;
      const platW = 80;
      const gap2 = 72;
      const totalPit = gap1 + platW + gap2;
      addPitSpan(cur, totalPit);

      const targetShift = rng() > 0.5 ? -56 : 56;
      const nextY = clampFloorY(cur.floorY + targetShift);
      const midY = Math.round((cur.floorY + nextY) / 2);
      const ampY = Math.max(30, Math.abs(cur.floorY - nextY) / 2 + 12);

      cur.movingPlatforms.push({
        x: cur.x + gap1,
        y: midY,
        w: platW,
        h: 18,
        dx: 0,
        dy: ampY,
        speed: 1.7 + diff * 0.9,
        phase: rng() * Math.PI * 2,
      });
      cur.x += totalPit;
      cur.floorY = nextY;

      const postW = 105;
      cur.solids.push({
        x: cur.x,
        y: cur.floorY,
        w: postW,
        h: PHYSICS.LEVEL_HEIGHT - cur.floorY,
        kind: 'solid',
      });
      cur.x += postW;
      break;
    }

    case 'falling_bridge': {
      const preW = 88;
      cur.solids.push({ x: cur.x, y: cur.floorY, w: preW, h: floorHeight, kind: 'solid' });
      cur.x += preW;

      const blocks = 2 + (diff > 0.45 ? 1 : 0);
      const blockW = 64;
      const gap = 34;
      const totalSpan = blocks * blockW + (blocks + 1) * gap;
      addPitSpan(cur, totalSpan);

      let bx = cur.x + gap;
      for (let i = 0; i < blocks; i++) {
        cur.solids.push({
          x: bx,
          y: cur.floorY,
          w: blockW,
          h: 22,
          kind: 'falling_block',
          fallDelay: Math.max(0.22, 0.42 - diff * 0.16),
        });
        bx += blockW + gap;
      }
      cur.x += totalSpan;

      const postW = 100;
      cur.solids.push({ x: cur.x, y: cur.floorY, w: postW, h: floorHeight, kind: 'solid' });
      cur.x += postW;
      break;
    }

    case 'hidden_spike_run': {
      const w = 260 + Math.round(rng() * 50);
      cur.solids.push({ x: cur.x, y: cur.floorY, w, h: floorHeight, kind: 'solid' });
      const spikeX = cur.x + Math.round(w * 0.52);
      // Hidden spike pops up when Angel approaches within 78px horizontally -> enough room to jump/react
      cur.spikes.push({
        x: spikeX,
        y: cur.floorY - 22,
        w: 36,
        h: 22,
        dir: 'up',
        hidden: true,
        triggerX: spikeX - 88,
        triggerY: cur.floorY - 120,
        triggerW: 130,
        triggerH: 130,
        popOffset: 22,
        delay: Math.max(0.08, 0.18 - diff * 0.08),
      });
      cur.x += w;
      break;
    }

    case 'fake_floor_pit': {
      // A deceptive floor bridge over a jumpable pit with a safe raised stone or clearable gap!
      const preW = 92;
      cur.solids.push({ x: cur.x, y: cur.floorY, w: preW, h: floorHeight, kind: 'solid' });
      cur.x += preW;

      const fakeSpan = 104 + Math.round(rng() * 32); // <= 136px so you can jump straight across!
      addPitSpan(cur, fakeSpan);
      cur.solids.push({
        x: cur.x + 8,
        y: cur.floorY,
        w: fakeSpan - 16,
        h: 22,
        kind: 'fake_floor',
        triggerRadius: 56,
      });
      // Also place an optional high stepping stone in harder levels for variety
      if (diff > 0.55 && rng() > 0.4) {
        cur.solids.push({
          x: cur.x + Math.round(fakeSpan * 0.3),
          y: cur.floorY - 64,
          w: 50,
          h: 16,
          kind: 'solid',
        });
      }
      cur.x += fakeSpan;

      const postW = 100;
      cur.solids.push({ x: cur.x, y: cur.floorY, w: postW, h: floorHeight, kind: 'solid' });
      cur.x += postW;
      break;
    }

    case 'disappearing_chain': {
      const preW = 88;
      cur.solids.push({ x: cur.x, y: cur.floorY, w: preW, h: floorHeight, kind: 'solid' });
      cur.x += preW;

      const count = 2 + (diff > 0.6 ? 1 : 0);
      const platW = 68;
      const gap = 58;
      const span = count * platW + (count + 1) * gap;
      addPitSpan(cur, span);

      let px = cur.x + gap;
      const period = Math.max(2.0, 2.8 - diff * 0.65);
      for (let i = 0; i < count; i++) {
        cur.solids.push({
          x: px,
          y: cur.floorY - (i % 2 === 1 ? 26 : 0),
          w: platW,
          h: 18,
          kind: 'disappearing_floor',
          cyclePeriod: period,
          cycleOffset: i * (period * 0.32),
        });
        px += platW + gap;
      }
      cur.x += span;

      const postW = 96;
      cur.solids.push({ x: cur.x, y: cur.floorY, w: postW, h: floorHeight, kind: 'solid' });
      cur.x += postW;
      break;
    }

    case 'saw_alley': {
      const w = 270 + Math.round(rng() * 50);
      cur.solids.push({ x: cur.x, y: cur.floorY, w, h: floorHeight, kind: 'solid' });
      cur.movingHazards.push({
        kind: rng() > 0.5 ? 'saw' : 'skull',
        x: cur.x + Math.round(w * 0.5),
        y: cur.floorY - 46,
        radius: 17,
        dx: 65,
        dy: 0,
        speed: 2.1 + diff * 1.4,
        phase: rng() * Math.PI * 2,
      });
      cur.x += w;
      break;
    }

    case 'fireball_leap': {
      const preW = 90;
      cur.solids.push({ x: cur.x, y: cur.floorY, w: preW, h: floorHeight, kind: 'solid' });
      cur.x += preW;

      const gap = 122 + Math.round(rng() * 26);
      addPitSpan(cur, gap);
      cur.movingHazards.push({
        kind: 'fireball',
        x: cur.x + Math.round(gap / 2),
        y: cur.floorY - 30,
        radius: 14,
        dx: 0,
        dy: 78,
        speed: 2.4 + diff * 1.3,
        phase: rng() * Math.PI * 2,
      });
      cur.x += gap;

      const postW = 100;
      cur.solids.push({ x: cur.x, y: cur.floorY, w: postW, h: floorHeight, kind: 'solid' });
      cur.x += postW;
      break;
    }

    case 'ceiling_ambush': {
      const w = 260 + Math.round(rng() * 40);
      cur.solids.push({ x: cur.x, y: cur.floorY, w, h: floorHeight, kind: 'solid' });
      // Overhead ceiling block (80px above floor - jumpable over top, or bait the trap underneath!)
      const ceilY = cur.floorY - 80;
      cur.solids.push({ x: cur.x + 70, y: ceilY, w: 116, h: 22, kind: 'solid' });
      // Hidden downward spike that drops when player walks under ceiling
      cur.spikes.push({
        x: cur.x + 110,
        y: ceilY + 22,
        w: 36,
        h: 22,
        dir: 'down',
        hidden: true,
        triggerX: cur.x + 48,
        triggerY: cur.floorY - 75,
        triggerW: 110,
        triggerH: 80,
        popOffset: 22,
        delay: 0.2,
      });
      cur.x += w;
      break;
    }

    case 'combo_gauntlet': {
      // High-level combo: safe launch -> falling block -> moving platform -> hidden spike landing
      const preW = 86;
      cur.solids.push({ x: cur.x, y: cur.floorY, w: preW, h: floorHeight, kind: 'solid' });
      cur.x += preW;

      const span = 270;
      addPitSpan(cur, span);
      cur.solids.push({
        x: cur.x + 42,
        y: cur.floorY,
        w: 58,
        h: 20,
        kind: 'falling_block',
        fallDelay: 0.28,
      });
      cur.movingPlatforms.push({
        x: cur.x + 148,
        y: cur.floorY - 22,
        w: 72,
        h: 18,
        dx: 38,
        dy: 0,
        speed: 2.3 + diff * 0.9,
        phase: rng() * Math.PI * 2,
      });
      cur.x += span;

      cur.floorY = clampFloorY(cur.floorY - 24);
      const postW = 190;
      cur.solids.push({
        x: cur.x,
        y: cur.floorY,
        w: postW,
        h: PHYSICS.LEVEL_HEIGHT - cur.floorY,
        kind: 'solid',
      });
      cur.spikes.push({
        x: cur.x + 92,
        y: cur.floorY - 20,
        w: 34,
        h: 20,
        dir: 'up',
        hidden: true,
        triggerX: cur.x + 28,
        triggerY: cur.floorY - 105,
        triggerW: 96,
        triggerH: 110,
        popOffset: 20,
        delay: 0.12,
      });
      cur.x += postW;
      break;
    }
  }
}

function buildHint(globalIndex: number): string | undefined {
  if (globalIndex === 1) return 'Use ◀ ▶ and Wings to reach the Golden Gate!';
  if (globalIndex === 8) return 'Hop onto moving platforms — wait for the rhythm!';
  if (globalIndex === 14) return 'Cracking stone blocks fall shortly after you step!';
  if (globalIndex === 18) return 'Watch closely! Some spikes ambush from below!';
  if (globalIndex === 26) return 'Fake floors look solid... jump right across!';
  if (globalIndex === 51) return 'Phasing platforms blink before vanishing!';
  if (globalIndex === 80) return 'Not even the Exit Gate sits still in deep Hell!';
  if (globalIndex === 100) return 'FINAL TRIAL: Outwit every trick in Final Hell!';
  return undefined;
}

function generateLevel(globalIndex: number): LevelData {
  const stageId = Math.floor((globalIndex - 1) / 5) + 1;
  const levelInStage = ((globalIndex - 1) % 5) + 1;
  const rng = mulberry32(globalIndex * 9973 + stageId * 313 + levelInStage * 71);

  const adj = LEVEL_ADJECTIVES[(globalIndex * 3 + stageId) % LEVEL_ADJECTIVES.length];
  const noun = LEVEL_NOUNS[(globalIndex * 5 + levelInStage * 2) % LEVEL_NOUNS.length];
  const name = `${adj} ${noun}`;

  const startFloorY = clampFloorY(390 + Math.round((rng() - 0.5) * 70));
  const cur: BuildCursor = {
    x: 0,
    floorY: startFloorY,
    solids: [],
    movingPlatforms: [],
    spikes: [],
    movingHazards: [],
    pits: [],
  };

  // Safe starting platform
  const startW = 190 + Math.round(rng() * 40);
  cur.solids.push({
    x: 0,
    y: cur.floorY,
    w: startW,
    h: PHYSICS.LEVEL_HEIGHT - cur.floorY,
    kind: 'solid',
  });
  cur.x = startW;

  const pool = chooseSegmentPool(globalIndex);
  const numSegments = Math.min(9, 4 + Math.floor(globalIndex / 18) + (levelInStage >= 4 ? 1 : 0));

  let prevSeg: SegmentType | null = null;
  for (let i = 0; i < numSegments; i++) {
    // Rotate deterministically + seed so every level has a unique sequence
    let candidate: SegmentType = pool[Math.floor(rng() * pool.length)];
    if (candidate === prevSeg && pool.length > 1) {
      const idx: number = (pool.indexOf(candidate) + 1 + Math.floor(rng() * (pool.length - 1))) % pool.length;
      candidate = pool[idx];
    }
    prevSeg = candidate;
    appendSegment(cur, candidate, globalIndex, rng);
  }

  // Ensure level meets minimum width so ultra-wide phones never expose out-of-bounds space
  const minBeforeGoal = PHYSICS.MIN_LEVEL_WIDTH - 240;
  while (cur.x < minBeforeGoal) {
    const extraSeg = pool[(cur.solids.length + globalIndex) % pool.length];
    appendSegment(cur, extraSeg, globalIndex, rng);
  }

  // Final Goal Platform (with optional cheeky Level-Devil trollShift on late levels!)
  const goalPlatW = 240;
  cur.solids.push({
    x: cur.x,
    y: cur.floorY,
    w: goalPlatW,
    h: PHYSICS.LEVEL_HEIGHT - cur.floorY,
    kind: 'solid',
  });

  // In select levels >= 35, gate playfully shifts slightly forward/up on the SAME safe platform when approached!
  const canTrollGoal = globalIndex >= 35 && (globalIndex % 7 === 0 || globalIndex >= 80);
  const trollShiftX = canTrollGoal ? (globalIndex >= 80 ? 52 : 38) : 0;
  const trollShiftY = canTrollGoal && globalIndex >= 65 ? -28 : 0;

  // Optional final surprise spike between landing and goal (always avoidable!)
  if (globalIndex >= 22 && globalIndex % 3 === 0) {
    cur.spikes.push({
      x: cur.x + 38,
      y: cur.floorY - 20,
      w: 28,
      h: 20,
      dir: 'up',
      hidden: globalIndex >= 40,
      triggerX: cur.x - 10,
      triggerY: cur.floorY - 100,
      triggerW: 78,
      triggerH: 105,
      popOffset: 20,
      delay: 0.14,
    });
  }

  const goalX = cur.x + 112;
  const goalY = cur.floorY - 68;
  const totalWidth = cur.x + goalPlatW;

  return {
    globalIndex,
    stageId,
    levelInStage,
    name,
    width: totalWidth,
    height: PHYSICS.LEVEL_HEIGHT,
    spawn: {
      x: 64,
      y: startFloorY - PHYSICS.PLAYER_H,
    },
    goal: {
      x: goalX,
      y: goalY,
      w: 44,
      h: 68,
      trollShiftX,
      trollShiftY,
    },
    solids: cur.solids,
    movingPlatforms: cur.movingPlatforms,
    spikes: cur.spikes,
    movingHazards: cur.movingHazards,
    pits: cur.pits,
    devilHint: buildHint(globalIndex),
  };
}

export const ALL_LEVELS: LevelData[] = Array.from({ length: 100 }, (_, i) => generateLevel(i + 1));

export function getLevel(stageId: number, levelInStage: number): LevelData {
  const idx = (stageId - 1) * 5 + (levelInStage - 1);
  return ALL_LEVELS[Math.max(0, Math.min(99, idx))];
}

export function getLevelByGlobalIndex(globalIndex: number): LevelData {
  return ALL_LEVELS[Math.max(0, Math.min(99, globalIndex - 1))];
}
