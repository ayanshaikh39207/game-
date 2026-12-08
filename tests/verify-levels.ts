import assert from 'node:assert/strict';
import { ALL_LEVELS } from '../src/levels.ts';
import { PHYSICS } from '../src/physicsConfig.ts';
import { SaveSystem, toGlobalIndex } from '../src/saveSystem.ts';
import { STAGE_THEMES } from '../src/stages.ts';
import type { LevelData } from '../src/types.ts';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

function verifyThemes(): void {
  assert.equal(STAGE_THEMES.length, 20, 'Must have exactly 20 stages');
  const names = new Set(STAGE_THEMES.map((t) => t.name));
  assert.equal(names.size, 20, 'All 20 stage names must be distinct');

  const palettes = new Set(STAGE_THEMES.map((t) => `${t.skyTop}|${t.skyMid}|${t.skyBottom}|${t.groundTop}`));
  assert.equal(palettes.size, 20, 'All 20 stage palettes must be distinct');
}

function canReachNext(
  from: { x1: number; x2: number; y: number },
  to: { x1: number; x2: number; y: number }
): boolean {
  const maxStepUp = (PHYSICS.JUMP_VELOCITY * PHYSICS.JUMP_VELOCITY) / (2 * PHYSICS.GRAVITY) - 10; // ~105px safe
  const maxHoriz = 210; // well within ~225px + coyote
  const rise = from.y - to.y; // positive if `to` is higher
  if (rise > maxStepUp) return false;
  const gap = Math.max(0, to.x1 - from.x2, from.x1 - to.x2);
  return gap <= maxHoriz;
}

function verifyLevelPlayability(lv: LevelData): void {
  assert.ok(lv.width >= PHYSICS.MIN_LEVEL_WIDTH, `Lv ${lv.globalIndex} width >= MIN_LEVEL_WIDTH`);
  assert.equal(lv.height, PHYSICS.LEVEL_HEIGHT, `Lv ${lv.globalIndex} height matches PHYSICS.LEVEL_HEIGHT`);

  // Verify spawn rests safely above a solid block and does not overlap any immediate visible spike
  const spawnFootY = lv.spawn.y + PHYSICS.PLAYER_H;
  const spawnGround = lv.solids.find(
    (s) =>
      (s.kind ?? 'solid') === 'solid' &&
      lv.spawn.x >= s.x &&
      lv.spawn.x + PHYSICS.PLAYER_W <= s.x + s.w &&
      Math.abs(s.y - spawnFootY) <= 2
  );
  assert.ok(spawnGround, `Lv ${lv.globalIndex}: spawn must stand on solid ground`);

  for (const sp of lv.spikes) {
    const overlapsSpawn =
      lv.spawn.x < sp.x + sp.w &&
      lv.spawn.x + PHYSICS.PLAYER_W > sp.x &&
      lv.spawn.y < sp.y + sp.h &&
      lv.spawn.y + PHYSICS.PLAYER_H > sp.y;
    assert.equal(overlapsSpawn, false, `Lv ${lv.globalIndex}: spike overlaps spawn`);
  }

  // Verify goal & trollShift goal remain inside bounds and above solid ground
  const finalGoalX = lv.goal.x + (lv.goal.trollShiftX ?? 0);
  const finalGoalY = lv.goal.y + (lv.goal.trollShiftY ?? 0);
  assert.ok(finalGoalX + lv.goal.w <= lv.width - 10, `Lv ${lv.globalIndex}: goal inside width`);
  assert.ok(finalGoalY >= 40, `Lv ${lv.globalIndex}: goal inside height`);

  // Collect all traversable footholds (excluding fake_floor which collapses)
  interface Node {
    x1: number;
    x2: number;
    y: number;
  }
  const nodes: Node[] = [];
  for (const s of lv.solids) {
    if (s.kind === 'fake_floor') continue;
    nodes.push({ x1: s.x, x2: s.x + s.w, y: s.y });
  }
  for (const mp of lv.movingPlatforms) {
    // Moving platform sweeps from [mp.x, mp.x + mp.dx + mp.w] vertically [mp.y - |dy|, mp.y + |dy|]
    nodes.push({
      x1: Math.min(mp.x, mp.x + mp.dx),
      x2: Math.max(mp.x, mp.x + mp.dx) + mp.w,
      y: mp.y,
    });
  }

  const startIdx = nodes.findIndex((n) => lv.spawn.x >= n.x1 && lv.spawn.x <= n.x2 && Math.abs(n.y - spawnFootY) <= 2);
  assert.ok(startIdx >= 0, `Lv ${lv.globalIndex}: start node exists`);

  const visited = new Set<number>([startIdx]);
  const queue: number[] = [startIdx];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (let i = 0; i < nodes.length; i++) {
      if (visited.has(i)) continue;
      if (canReachNext(nodes[cur], nodes[i])) {
        visited.add(i);
        queue.push(i);
      }
    }
  }

  const goalReachable = Array.from(visited).some((idx) => {
    const n = nodes[idx];
    return finalGoalX >= n.x1 - 40 && finalGoalX <= n.x2 + 40 && Math.abs(n.y - (finalGoalY + lv.goal.h)) <= 85;
  });
  assert.ok(goalReachable, `Lv ${lv.globalIndex}: goal must be reachable from spawn!`);
}

function verifyLevels(): void {
  assert.equal(ALL_LEVELS.length, 100, 'Must have exactly 100 levels');
  const layoutHashes = new Set<string>();

  for (let i = 0; i < ALL_LEVELS.length; i++) {
    const lv = ALL_LEVELS[i];
    assert.equal(lv.globalIndex, i + 1);
    assert.equal(lv.stageId, Math.floor(i / 5) + 1);
    assert.equal(lv.levelInStage, (i % 5) + 1);

    verifyLevelPlayability(lv);

    const hash = JSON.stringify({
      solids: lv.solids,
      movingPlatforms: lv.movingPlatforms,
      spikes: lv.spikes,
      movingHazards: lv.movingHazards,
      goal: lv.goal,
    });
    assert.equal(layoutHashes.has(hash), false, `Duplicate layout found at level ${lv.globalIndex}`);
    layoutHashes.add(hash);
  }
  assert.equal(layoutHashes.size, 100, 'All 100 levels must have unique layouts');
}

function verifySaveSystem(): void {
  const mem = new MemoryStorage();
  const s1 = new SaveSystem(mem);
  assert.equal(s1.isLevelUnlocked(1), true);
  assert.equal(s1.isLevelUnlocked(2), false);
  assert.equal(s1.isStageUnlocked(2), false);

  s1.markLevelStarted(1, 1);
  assert.equal(s1.getData().lastSessionOutcome, 'in_progress');

  // Simulate reload mid-level
  const s2 = new SaveSystem(mem);
  assert.equal(s2.getData().lastSessionOutcome, 'in_progress');
  assert.equal(s2.getData().currentStage, 1);
  assert.equal(s2.getData().currentLevel, 1);

  // Complete levels 1..5 to unlock Stage 2
  for (let lv = 1; lv <= 5; lv++) {
    s2.markLevelCompleted(1, lv);
  }
  assert.equal(s2.getData().lastSessionOutcome, 'completed_level');
  assert.equal(s2.isStageUnlocked(2), true);
  assert.equal(s2.isLevelUnlocked(toGlobalIndex(2, 1)), true);
  assert.equal(s2.isLevelUnlocked(toGlobalIndex(2, 2)), false);
  assert.equal(s2.getData().totalProgressPercent, 5);

  // Persist audio toggles across reload
  s2.setSfxEnabled(false);
  s2.setMusicEnabled(false);
  const s3 = new SaveSystem(mem);
  assert.equal(s3.getData().sfxEnabled, false);
  assert.equal(s3.getData().musicEnabled, false);
  assert.equal(s3.getData().completedLevels.length, 5);
}

verifyThemes();
verifyLevels();
verifySaveSystem();
console.log('ALL CHECKS PASSED: 20 distinct stages, 100 unique playable levels, and save/unlock logic verified.');
