import { LEVELS_PER_STAGE, SaveSystem, TOTAL_LEVELS, toGlobalIndex } from './saveSystem.ts';
import { STAGE_THEMES } from './stages.ts';

export class StageMapController {
  private tabsBar: HTMLElement;
  private scrollEl: HTMLElement;
  private trackEl: HTMLElement;
  private progressText: HTMLElement;
  private saveSystem: SaveSystem;
  private onSelectLevel: (stageId: number, levelInStage: number) => void;
  private activeStageFocus = 1;

  constructor(
    tabsBar: HTMLElement,
    scrollEl: HTMLElement,
    trackEl: HTMLElement,
    progressText: HTMLElement,
    saveSystem: SaveSystem,
    onSelectLevel: (stageId: number, levelInStage: number) => void
  ) {
    this.tabsBar = tabsBar;
    this.scrollEl = scrollEl;
    this.trackEl = trackEl;
    this.progressText = progressText;
    this.saveSystem = saveSystem;
    this.onSelectLevel = onSelectLevel;
  }

  render(): void {
    const data = this.saveSystem.getData();
    this.activeStageFocus = data.currentStage;
    this.progressText.textContent = `${data.completedLevels.length} / ${TOTAL_LEVELS} Completed • Stage ${data.unlockedStage} / 20 Unlocked`;

    // Build quick-jump stage tabs
    this.tabsBar.innerHTML = '';
    for (const theme of STAGE_THEMES) {
      const unlocked = this.saveSystem.isStageUnlocked(theme.id);
      const doneCount = this.saveSystem.getStageCompletionCount(theme.id);
      const completed = doneCount === LEVELS_PER_STAGE;

      const tab = document.createElement('button');
      tab.className = 'stage-tab-pill';
      if (completed) tab.classList.add('completed');
      else if (unlocked) tab.classList.add('unlocked');
      else tab.classList.add('locked');
      if (theme.id === this.activeStageFocus) tab.classList.add('active');

      tab.textContent = `${theme.id}. ${theme.name}${completed ? ' ✓' : unlocked ? '' : ' 🔒'}`;
      tab.addEventListener('click', () => {
        this.scrollToStage(theme.id);
      });
      this.tabsBar.appendChild(tab);
    }

    // Build 20 Stage Islands with 5 connected tombstone-shaped level icons each
    this.trackEl.innerHTML = '';
    for (const theme of STAGE_THEMES) {
      const stageUnlocked = this.saveSystem.isStageUnlocked(theme.id);
      const doneCount = this.saveSystem.getStageCompletionCount(theme.id);
      const stageDone = doneCount === LEVELS_PER_STAGE;

      const island = document.createElement('div');
      island.className = 'stage-island';
      island.id = `stage-island-${theme.id}`;
      if (!stageUnlocked) island.classList.add('locked-stage');
      island.style.background = `linear-gradient(180deg, ${theme.skyTop} 0%, ${theme.skyMid} 55%, ${theme.skyBottom} 100%)`;
      island.style.borderColor = stageDone
        ? 'rgba(130, 255, 178, 0.7)'
        : stageUnlocked
        ? 'rgba(255, 196, 100, 0.55)'
        : 'rgba(255, 255, 255, 0.14)';

      const head = document.createElement('div');
      head.className = 'stage-island-head';

      const titleWrap = document.createElement('div');
      const title = document.createElement('div');
      title.className = 'stage-island-name';
      title.textContent = `Stage ${theme.id}: ${theme.name}`;
      const sub = document.createElement('div');
      sub.style.fontSize = '11px';
      sub.style.color = 'rgba(255,255,255,0.72)';
      sub.textContent = theme.subtitle;
      titleWrap.append(title, sub);

      const badge = document.createElement('div');
      badge.className = `stage-island-badge${stageDone ? ' done' : ''}`;
      badge.textContent = stageDone
        ? `★ ${doneCount}/5 CLEARED`
        : stageUnlocked
        ? `${doneCount}/5`
        : '🔒 LOCKED';

      head.append(titleWrap, badge);

      const pathRow = document.createElement('div');
      pathRow.className = 'stage-path-row';

      for (let lv = 1; lv <= LEVELS_PER_STAGE; lv++) {
        const gIdx = toGlobalIndex(theme.id, lv);
        const unlocked = this.saveSystem.isLevelUnlocked(gIdx);
        const completed = this.saveSystem.isLevelCompleted(gIdx);
        const isCurrent = gIdx === data.unlockedGlobalLevel;

        if (lv > 1) {
          const conn = document.createElement('div');
          conn.className = 'path-connector';
          if (this.saveSystem.isLevelCompleted(gIdx - 1)) {
            conn.classList.add('lit');
          }
          pathRow.appendChild(conn);
        }

        const tomb = document.createElement('button');
        tomb.className = 'tombstone-node';
        if (completed) tomb.classList.add('completed');
        if (isCurrent) tomb.classList.add('current');
        if (unlocked) tomb.classList.add('unlocked');
        else tomb.classList.add('locked');

        tomb.disabled = !unlocked;
        tomb.setAttribute(
          'aria-label',
          `Stage ${theme.id} Level ${lv} ${completed ? 'Completed' : unlocked ? 'Unlocked' : 'Locked'}`
        );

        const cross = document.createElement('span');
        cross.className = 'tomb-cross';
        cross.textContent = completed ? '😇' : unlocked ? '✝' : '🔒';

        const num = document.createElement('span');
        num.className = 'tomb-num';
        num.textContent = `${lv}`;

        const state = document.createElement('span');
        state.className = 'tomb-state';
        state.textContent = completed ? 'DONE' : isCurrent ? 'PLAY' : unlocked ? 'OPEN' : 'LOCKED';

        tomb.append(cross, num, state);

        if (unlocked) {
          tomb.addEventListener('click', () => {
            this.onSelectLevel(theme.id, lv);
          });
        }

        pathRow.appendChild(tomb);
      }

      island.append(head, pathRow);
      this.trackEl.appendChild(island);
    }
  }

  scrollToStage(stageId: number): void {
    this.activeStageFocus = stageId;
    const island = document.getElementById(`stage-island-${stageId}`);
    if (island) {
      const targetLeft = Math.max(0, island.offsetLeft - 24);
      this.scrollEl.scrollTo({ left: targetLeft, behavior: 'smooth' });
    }
    const tabs = this.tabsBar.querySelectorAll('.stage-tab-pill');
    tabs.forEach((el, idx) => {
      el.classList.toggle('active', idx + 1 === stageId);
    });
  }
}
