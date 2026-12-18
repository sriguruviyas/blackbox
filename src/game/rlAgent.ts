import type {
  CellCoord,
  EpisodeMetric,
  MazeData,
  RewardBeacon,
  RLAlgorithm,
} from './types';

export const ACTION_DIRS: readonly CellCoord[] = [
  { r: -1, c: 0 }, // 0: North (-Z)
  { r: 1, c: 0 },  // 1: South (+Z)
  { r: 0, c: -1 }, // 2: West (-X)
  { r: 0, c: 1 },  // 3: East (+X)
];

export interface RLStepDecision {
  action: number;
  targetCell: CellCoord;
  useDash: boolean;
  useEmp: boolean;
  useDecoy: boolean;
}

export class RLBrain {
  private qTableA: Map<string, Float64Array> = new Map();
  private qTableB: Map<string, Float64Array> = new Map();
  private maze: MazeData;

  // Tunable Hyperparameters
  public algorithm: RLAlgorithm = 'q_learning';
  public alpha = 0.35;
  public gamma = 0.94;
  public epsilon = 0.45;
  private readonly minEpsilon = 0.05;
  private readonly epsilonDecay = 0.92;

  // Stats & History
  public episode = 1;
  public episodeReward = 0;
  public episodeSteps = 0;
  public successCount = 0;
  public lastOutcome = 'LEARNING';
  public history: EpisodeMetric[] = [];

  // Interactive User Reward Shaping Beacons
  public beacons: RewardBeacon[] = [];

  // Anti-oscillation short-term memory during live autopilot
  private recentCells: string[] = [];
  private sarsaPendingAction = 0;

  constructor(maze: MazeData) {
    this.maze = maze;
  }

  public resetForNewMaze(maze: MazeData): void {
    this.maze = maze;
    this.qTableA.clear();
    this.qTableB.clear();
    this.episode = 1;
    this.epsilon = 0.45;
    this.episodeReward = 0;
    this.episodeSteps = 0;
    this.successCount = 0;
    this.lastOutcome = 'LEARNING';
    this.history = [];
    this.beacons = [];
    this.recentCells = [];
  }

  public setAlgorithm(algo: RLAlgorithm): void {
    this.algorithm = algo;
  }

  public setHyperparams(alpha: number, gamma: number, epsilon: number): void {
    this.alpha = Math.max(0.05, Math.min(0.95, alpha));
    this.gamma = Math.max(0.5, Math.min(0.99, gamma));
    this.epsilon = Math.max(0.02, Math.min(0.95, epsilon));
  }

  public setBeacons(beacons: RewardBeacon[]): void {
    this.beacons = beacons;
  }

  private getKey(r: number, c: number, hasBox: boolean): string {
    return `${r},${c},${hasBox ? 1 : 0}`;
  }

  private initQArray(r: number, c: number, hasBox: boolean): Float64Array {
    const arr = new Float64Array(4);
    const distMap = hasBox ? this.maze.distToExit : this.maze.distToVault;
    const curDist = distMap[r]?.[c] ?? 999;
    for (let a = 0; a < 4; a++) {
      const nr = r + ACTION_DIRS[a].r;
      const nc = c + ACTION_DIRS[a].c;
      if (this.isWalkable(nr, nc)) {
        const nd = distMap[nr]?.[nc] ?? 999;
        arr[a] = nd < curDist ? 1.5 : -0.4;
      } else {
        arr[a] = -999;
      }
    }
    return arr;
  }

  private getQArray(
    table: Map<string, Float64Array>,
    r: number,
    c: number,
    hasBox: boolean,
  ): Float64Array {
    const key = this.getKey(r, c, hasBox);
    let arr = table.get(key);
    if (!arr) {
      arr = this.initQArray(r, c, hasBox);
      table.set(key, arr);
    }
    return arr;
  }

  private isWalkable(r: number, c: number): boolean {
    return (
      r >= 0 &&
      r < this.maze.rows &&
      c >= 0 &&
      c < this.maze.cols &&
      this.maze.grid[r][c] === 0
    );
  }

  private potential(r: number, c: number, hasBox: boolean): number {
    const d = hasBox
      ? this.maze.distToExit[r]?.[c]
      : this.maze.distToVault[r]?.[c];
    if (d === undefined || d === Infinity) return -100;
    let p = -d * 1.4;

    // Incorporate user-placed reward shaping beacons
    for (let i = 0; i < this.beacons.length; i++) {
      const b = this.beacons[i];
      const md = Math.abs(b.r - r) + Math.abs(b.c - c);
      if (b.type === 'attract') {
        p += 14 / (1 + md);
      } else {
        if (md === 0) p -= 26;
        else if (md === 1) p -= 11;
      }
    }
    return p;
  }

  private getBeaconCellPenalty(r: number, c: number): number {
    let score = 0;
    for (let i = 0; i < this.beacons.length; i++) {
      const b = this.beacons[i];
      const md = Math.abs(b.r - r) + Math.abs(b.c - c);
      if (b.type === 'attract') {
        score += 18 / (1 + md);
      } else {
        if (md === 0) score -= 42;
        else if (md === 1) score -= 14;
      }
    }
    return score;
  }

  /**
   * Updates Q-table(s) using Q-Learning, SARSA, or Double-Q Learning.
   */
  public recordTransition(
    r: number,
    c: number,
    hasBox: boolean,
    action: number,
    nr: number,
    nc: number,
    nextHasBox: boolean,
    rawReward: number,
    terminal: boolean,
    nextActionForSarsa?: number,
  ): number {
    const phiS = this.potential(r, c, hasBox);
    const phiNext = this.potential(nr, nc, nextHasBox);
    const shapedReward = rawReward + (this.gamma * phiNext - phiS);

    if (this.algorithm === 'double_q') {
      const updateA = Math.random() < 0.5;
      const qUpdate = this.getQArray(
        updateA ? this.qTableA : this.qTableB,
        r,
        c,
        hasBox,
      );
      const qEval = this.getQArray(
        updateA ? this.qTableB : this.qTableA,
        nr,
        nc,
        nextHasBox,
      );
      const qSelect = this.getQArray(
        updateA ? this.qTableA : this.qTableB,
        nr,
        nc,
        nextHasBox,
      );

      let nextValue = 0;
      if (!terminal) {
        let bestA = 0;
        let bestV = -Infinity;
        for (let a = 0; a < 4; a++) {
          const tr = nr + ACTION_DIRS[a].r;
          const tc = nc + ACTION_DIRS[a].c;
          if (this.isWalkable(tr, tc) && qSelect[a] > bestV) {
            bestV = qSelect[a];
            bestA = a;
          }
        }
        nextValue = bestV === -Infinity ? 0 : qEval[bestA];
      }

      const target = shapedReward + (terminal ? 0 : this.gamma * nextValue);
      qUpdate[action] += this.alpha * (target - qUpdate[action]);
    } else {
      const q = this.getQArray(this.qTableA, r, c, hasBox);
      let nextVal = 0;

      if (!terminal) {
        const nextQ = this.getQArray(this.qTableA, nr, nc, nextHasBox);
        if (this.algorithm === 'sarsa' && nextActionForSarsa !== undefined) {
          nextVal = nextQ[nextActionForSarsa] ?? 0;
        } else {
          let maxNext = -Infinity;
          for (let a = 0; a < 4; a++) {
            const tr = nr + ACTION_DIRS[a].r;
            const tc = nc + ACTION_DIRS[a].c;
            if (this.isWalkable(tr, tc) && nextQ[a] > maxNext) {
              maxNext = nextQ[a];
            }
          }
          nextVal = maxNext === -Infinity ? 0 : maxNext;
        }
      }

      const target = shapedReward + (terminal ? 0 : this.gamma * nextVal);
      q[action] += this.alpha * (target - q[action]);
    }

    this.episodeReward += rawReward;
    this.episodeSteps += 1;
    return shapedReward;
  }

  public endEpisode(succeeded: boolean, label: string): void {
    if (succeeded) this.successCount += 1;
    this.lastOutcome = label;

    this.history.push({
      episode: this.episode,
      reward: Math.round(this.episodeReward),
      steps: this.episodeSteps,
      succeeded,
    });
    if (this.history.length > 40) {
      this.history.shift();
    }

    this.episode += 1;
    this.episodeReward = 0;
    this.episodeSteps = 0;
    this.epsilon = Math.max(this.minEpsilon, this.epsilon * this.epsilonDecay);
    this.recentCells = [];
  }

  public getStatesLearned(): number {
    return this.qTableA.size;
  }

  public getCellPolicy(
    r: number,
    c: number,
    hasBox: boolean,
  ): { value: number; bestAction: number; visited: boolean } {
    const key = this.getKey(r, c, hasBox);
    const arrA = this.qTableA.get(key);
    if (!arrA) {
      return { value: 0, bestAction: -1, visited: false };
    }
    const arrB = this.algorithm === 'double_q' ? this.qTableB.get(key) : undefined;
    let bestAction = -1;
    let bestVal = -Infinity;
    for (let a = 0; a < 4; a++) {
      const nr = r + ACTION_DIRS[a].r;
      const nc = c + ACTION_DIRS[a].c;
      if (this.isWalkable(nr, nc)) {
        const val = arrB ? (arrA[a] + arrB[a]) * 0.5 : arrA[a];
        if (val > bestVal) {
          bestVal = val;
          bestAction = a;
        }
      }
    }
    if (bestVal === -Infinity) bestVal = 0;
    const norm = Math.max(-1, Math.min(1, bestVal / 40));
    return { value: norm, bestAction, visited: true };
  }

  public chooseLiveAction(
    r: number,
    c: number,
    hasBox: boolean,
    dangerGrid: number[][],
    dashReady: boolean,
    empReady: boolean,
    decoyReady: boolean,
  ): RLStepDecision {
    const qA = this.getQArray(this.qTableA, r, c, hasBox);
    const qB =
      this.algorithm === 'double_q'
        ? this.getQArray(this.qTableB, r, c, hasBox)
        : null;

    const validActions: number[] = [];
    for (let a = 0; a < 4; a++) {
      const nr = r + ACTION_DIRS[a].r;
      const nc = c + ACTION_DIRS[a].c;
      if (this.isWalkable(nr, nc)) validActions.push(a);
    }

    if (validActions.length === 0) {
      return {
        action: 0,
        targetCell: { r, c },
        useDash: false,
        useEmp: false,
        useDecoy: false,
      };
    }

    const curDanger = dangerGrid[r]?.[c] ?? 0;
    const cellTag = `${r},${c}`;
    if (this.recentCells[this.recentCells.length - 1] !== cellTag) {
      this.recentCells.push(cellTag);
      if (this.recentCells.length > 6) this.recentCells.shift();
    }

    let chosenAction = validActions[0];
    if (curDanger < 0.25 && Math.random() < this.epsilon * 0.5) {
      const safe = validActions.filter((a) => {
        const nr = r + ACTION_DIRS[a].r;
        const nc = c + ACTION_DIRS[a].c;
        return (dangerGrid[nr]?.[nc] ?? 0) < 0.45;
      });
      const pool = safe.length > 0 ? safe : validActions;
      chosenAction = pool[Math.floor(Math.random() * pool.length)];
    } else {
      let bestScore = -Infinity;
      for (const a of validActions) {
        const nr = r + ACTION_DIRS[a].r;
        const nc = c + ACTION_DIRS[a].c;
        const nextDanger = dangerGrid[nr]?.[nc] ?? 0;
        const nTag = `${nr},${nc}`;
        const revisitCount = this.recentCells.filter((t) => t === nTag).length;
        const qVal = qB ? (qA[a] + qB[a]) * 0.5 : qA[a];
        const beaconBias = this.getBeaconCellPenalty(nr, nc);

        const score = qVal + beaconBias - nextDanger * 38 - revisitCount * 4.5;
        if (score > bestScore) {
          bestScore = score;
          chosenAction = a;
        }
      }
    }

    this.sarsaPendingAction = chosenAction;

    const targetCell = {
      r: r + ACTION_DIRS[chosenAction].r,
      c: c + ACTION_DIRS[chosenAction].c,
    };

    const nextDanger = dangerGrid[targetCell.r]?.[targetCell.c] ?? 0;
    const useEmp = empReady && curDanger >= 0.82;
    const useDecoy = !useEmp && decoyReady && curDanger >= 0.6 && nextDanger >= 0.5;
    const useDash =
      dashReady &&
      !useEmp &&
      !useDecoy &&
      (curDanger >= 0.5 || nextDanger >= 0.52);

    return {
      action: chosenAction,
      targetCell,
      useDash,
      useEmp,
      useDecoy,
    };
  }

  public getLastSarsaAction(): number {
    return this.sarsaPendingAction;
  }

  private pickActionForTraining(
    r: number,
    c: number,
    hasBox: boolean,
  ): number | null {
    const qA = this.getQArray(this.qTableA, r, c, hasBox);
    const qB =
      this.algorithm === 'double_q'
        ? this.getQArray(this.qTableB, r, c, hasBox)
        : null;

    const valid: number[] = [];
    for (let a = 0; a < 4; a++) {
      const nr = r + ACTION_DIRS[a].r;
      const nc = c + ACTION_DIRS[a].c;
      if (this.isWalkable(nr, nc)) valid.push(a);
    }
    if (valid.length === 0) return null;

    if (Math.random() < this.epsilon) {
      return valid[Math.floor(Math.random() * valid.length)];
    }

    let bestAction = valid[0];
    let bestVal = -Infinity;
    for (const a of valid) {
      const val = qB ? (qA[a] + qB[a]) * 0.5 : qA[a];
      if (val > bestVal) {
        bestVal = val;
        bestAction = a;
      }
    }
    return bestAction;
  }

  public trainEpisodes(count: number): void {
    const maxSteps = this.maze.rows * this.maze.cols * 3;
    const routes = this.maze.goonRoutes;

    for (let ep = 0; ep < count; ep++) {
      let r = this.maze.exitCell.r;
      let c = this.maze.exitCell.c;
      let hasBox: boolean = false;
      this.episodeReward = 0;
      this.episodeSteps = 0;
      let succeeded = false;
      let outcome = 'TIMEOUT';

      let curAction = this.pickActionForTraining(r, c, hasBox);

      for (let step = 0; step < maxSteps && curAction !== null; step++) {
        const goonCells: CellCoord[] = routes.map((rt) => {
          if (rt.waypoints.length === 0) return { r: 0, c: 0 };
          const idx = step % rt.waypoints.length;
          return rt.waypoints[idx];
        });

        const nr = r + ACTION_DIRS[curAction].r;
        const nc = c + ACTION_DIRS[curAction].c;

        let nextHasBox: boolean = hasBox;
        let reward = -0.25;
        let terminal = false;

        let caught = false;
        let nearThreat = false;
        for (const gc of goonCells) {
          const md = Math.abs(gc.r - nr) + Math.abs(gc.c - nc);
          if (md === 0) {
            caught = true;
            break;
          }
          if (md === 1) nearThreat = true;
        }

        if (caught) {
          reward = -120;
          terminal = true;
          outcome = 'CAPTURED';
        } else {
          if (nearThreat) reward -= 8;
          if (
            !hasBox &&
            nr === this.maze.vaultCell.r &&
            nc === this.maze.vaultCell.c
          ) {
            nextHasBox = true;
            reward += 120;
          } else if (
            hasBox &&
            nr === this.maze.exitCell.r &&
            nc === this.maze.exitCell.c
          ) {
            reward += 250;
            terminal = true;
            succeeded = true;
            outcome = 'EXTRACTED';
          }
        }

        const nextAction = terminal
          ? null
          : this.pickActionForTraining(nr, nc, nextHasBox);

        this.recordTransition(
          r,
          c,
          hasBox,
          curAction,
          nr,
          nc,
          nextHasBox,
          reward,
          terminal,
          nextAction ?? undefined,
        );
        r = nr;
        c = nc;
        hasBox = nextHasBox;
        curAction = nextAction;

        if (terminal) break;
      }

      this.endEpisode(succeeded, outcome);
    }
  }
}
