/* =========================================================================
 *  8 / 15-Puzzle Search Core
 *  人工智能导论作业——8数码问题
 *  Author: 孙泽昊
 *
 *  This file is deliberately dependency-free.  It can be loaded in a browser
 *  with a classic <script> tag, or included by the test harness.  Every
 *  algorithm receives an array of n*n integers (0 denotes the blank) and
 *  returns a uniform result object, which makes the visualisation layer and
 *  the benchmark layer independent from the search implementation.
 * ========================================================================= */
(function (global) {
  'use strict';

  /* -----------------------------------------------------------------------
   *  Constants and small helpers
   * --------------------------------------------------------------------- */
  const INF = Number.POSITIVE_INFINITY;
  const DIRS = [
    { name: 'up',    dr: -1, dc: 0 },
    { name: 'down',  dr: 1,  dc: 0 },
    { name: 'left',  dr: 0,  dc: -1 },
    { name: 'right', dr: 0,  dc: 1 }
  ];

  const DIR_CN = {
    up: '上',
    down: '下',
    left: '左',
    right: '右'
  };

  const ALGO_INFO = {
    astar: {
      label: 'A* 启发式搜索',
      short: 'A*',
      optimal: true,
      complete: true,
      family: 'heuristic',
      desc: '以 f = g + h 排序，兼顾已走代价与未来估计；启发函数可采纳时保证最优。'
    },
    bfs: {
      label: '广度优先搜索',
      short: 'BFS',
      optimal: true,
      complete: true,
      family: 'uninformed',
      desc: '逐层扩展，第一次到达目标即为最短步数；时间与内存开销随层数迅速增长。'
    },
    bidir: {
      label: '双向广度优先',
      short: 'Bi-BFS',
      optimal: true,
      complete: true,
      family: 'uninformed',
      desc: '从初始状态和目标状态同时逐层搜索，在中间相遇；显著压缩搜索体积。'
    },
    dfs: {
      label: '深度优先搜索',
      short: 'DFS',
      optimal: false,
      complete: false,
      family: 'uninformed',
      desc: '沿一条分支尽量深入，配合深度上限与访问表；内存省，但不保证最短解。'
    },
    iddfs: {
      label: '迭代加深搜索',
      short: 'IDDFS',
      optimal: true,
      complete: true,
      family: 'uninformed',
      desc: '不断增大深度上限反复做深度优先搜索，兼具 BFS 的最优性与 DFS 的空间优势。'
    },
    ida: {
      label: 'IDA* 迭代加深 A*',
      short: 'IDA*',
      optimal: true,
      complete: true,
      family: 'heuristic',
      desc: '用 f 值作为迭代阈值，在有限内存下完成启发式搜索，适合较大的 15 数码。'
    },
    greedy: {
      label: '贪心最佳优先',
      short: 'Greedy',
      optimal: false,
      complete: false,
      family: 'heuristic',
      desc: '只按 h 排序，通常很快，但可能绕远路甚至陷入局部最优。'
    },
    random: {
      label: '随机决策搜索',
      short: 'Random',
      optimal: false,
      complete: false,
      family: 'baseline',
      desc: '每次随机打乱合法走法顺序再做深度优先搜索，用于观察“无策略”时的搜索表现。'
    }
  };

  const HEURISTIC_INFO = {
    manhattan: {
      label: '曼哈顿距离',
      short: 'Manhattan',
      desc: '每个数字到目标位置的横、纵距离之和；可采纳且一致。'
    },
    misplaced: {
      label: '错位棋子数',
      short: 'Misplaced',
      desc: '不在目标位置上的数字个数；可采纳但信息量较弱。'
    },
    linear: {
      label: '线性冲突',
      short: 'Linear Conflict',
      desc: '在曼哈顿距离上，对同一行/列中互相阻挡的数字追加 2 步惩罚；更强但仍可采纳。'
    }
  };

  function now() {
    if (typeof performance !== 'undefined' && performance.now) {
      return performance.now();
    }
    return Date.now();
  }

  function goalState(n) {
    const a = new Array(n * n);
    for (let i = 0; i < n * n - 1; i += 1) a[i] = i + 1;
    a[n * n - 1] = 0;
    return a;
  }

  function isGoal(state) {
    const last = state.length - 1;
    for (let i = 0; i < last; i += 1) {
      if (state[i] !== i + 1) return false;
    }
    return state[last] === 0;
  }

  function blankIndex(state) {
    return state.indexOf(0);
  }

  function keyOf(state, n) {
    // For 3x3 the digits 0..8 are unambiguous; for 4x4 a comma is needed
    // because 0..15 contains multi-digit values.
    return n === 3 ? state.join('') : state.join(',');
  }

  function parseKey(key, n) {
    if (n === 3) {
      const out = new Array(9);
      for (let i = 0; i < 9; i += 1) out[i] = key.charCodeAt(i) - 48;
      return out;
    }
    return key.split(',').map(Number);
  }

  function cloneState(state) {
    return state.slice();
  }

  /* -----------------------------------------------------------------------
   *  Solvability
   *
   *  Odd width  : the permutation parity (inversions) must be even.
   *  Even width : inversions + blank row counted from the bottom must be odd.
   * --------------------------------------------------------------------- */
  function countInversions(state) {
    const a = [];
    for (let i = 0; i < state.length; i += 1) {
      if (state[i] !== 0) a.push(state[i]);
    }
    let inv = 0;
    for (let i = 0; i < a.length; i += 1) {
      for (let j = i + 1; j < a.length; j += 1) {
        if (a[i] > a[j]) inv += 1;
      }
    }
    return inv;
  }

  function analyzeSolvability(state, n) {
    const inv = countInversions(state);
    const blank = blankIndex(state);
    const blankRowFromBottom = n - Math.floor(blank / n);
    let solvable;
    if (n % 2 === 1) {
      solvable = inv % 2 === 0;
    } else {
      solvable = (inv + blankRowFromBottom) % 2 === 1;
    }
    return {
      solvable: solvable,
      inversions: inv,
      parity: inv % 2 === 0 ? 'even' : 'odd',
      blankRowFromBottom: blankRowFromBottom,
      rule: n % 2 === 1
        ? '奇数阶：逆序数为偶数时可解'
        : '偶数阶：逆序数 + 空格从下往上行号 为奇数时可解'
    };
  }

  /* -----------------------------------------------------------------------
   *  Neighbour generation.  Tables are cached per board size.
   * --------------------------------------------------------------------- */
  const NEIGHBOUR_TABLE = Object.create(null);

  function neighbourTable(n) {
    if (NEIGHBOUR_TABLE[n]) return NEIGHBOUR_TABLE[n];
    const table = [];
    for (let i = 0; i < n * n; i += 1) {
      const r = Math.floor(i / n);
      const c = i % n;
      const list = [];
      for (let d = 0; d < DIRS.length; d += 1) {
        const dir = DIRS[d];
        const nr = r + dir.dr;
        const nc = c + dir.dc;
        if (nr >= 0 && nr < n && nc >= 0 && nc < n) {
          list.push({ to: nr * n + nc, dir: dir.name });
        }
      }
      table.push(list);
    }
    NEIGHBOUR_TABLE[n] = table;
    return table;
  }

  function getMoves(state, n) {
    const blank = blankIndex(state);
    const table = neighbourTable(n)[blank];
    const moves = new Array(table.length);
    for (let i = 0; i < table.length; i += 1) {
      const item = table[i];
      const next = state.slice();
      next[blank] = state[item.to];
      next[item.to] = 0;
      moves[i] = {
        state: next,
        tile: state[item.to],
        from: blank,
        to: item.to,
        dir: item.dir
      };
    }
    return moves;
  }

  function directionBetween(from, to, n) {
    if (to === from - n) return 'up';
    if (to === from + n) return 'down';
    if (to === from - 1) return 'left';
    if (to === from + 1) return 'right';
    return 'up';
  }

  function deriveMoves(path, n) {
    const moves = [];
    for (let i = 0; i < path.length - 1; i += 1) {
      const from = blankIndex(path[i]);
      const to = blankIndex(path[i + 1]);
      const tile = path[i][to];
      const dir = directionBetween(from, to, n);
      moves.push({
        index: i + 1,
        tile: tile,
        from: from,
        to: to,
        dir: dir,
        label: '空格' + DIR_CN[dir] + '移，数字 ' + tile + ' 滑入空位'
      });
    }
    return moves;
  }

  /* -----------------------------------------------------------------------
   *  Heuristics
   * --------------------------------------------------------------------- */
  const GOAL_POS = Object.create(null);

  function goalPositions(n) {
    if (GOAL_POS[n]) return GOAL_POS[n];
    const pos = new Array(n * n);
    for (let v = 0; v < n * n - 1; v += 1) {
      pos[v + 1] = { r: Math.floor(v / n), c: v % n };
    }
    pos[0] = { r: n - 1, c: n - 1 };
    GOAL_POS[n] = pos;
    return pos;
  }

  function manhattanDistance(state, n) {
    const pos = goalPositions(n);
    let sum = 0;
    for (let i = 0; i < state.length; i += 1) {
      const v = state[i];
      if (v === 0) continue;
      const r = Math.floor(i / n);
      const c = i % n;
      const g = pos[v];
      sum += Math.abs(r - g.r) + Math.abs(c - g.c);
    }
    return sum;
  }

  function misplacedTiles(state, n) {
    let count = 0;
    const last = n * n - 1;
    for (let i = 0; i < last; i += 1) {
      if (state[i] !== 0 && state[i] !== i + 1) count += 1;
    }
    return count;
  }

  function linearConflict(state, n) {
    let total = manhattanDistance(state, n);
    const pos = goalPositions(n);

    // Row conflicts
    for (let r = 0; r < n; r += 1) {
      const tiles = [];
      for (let c = 0; c < n; c += 1) {
        const v = state[r * n + c];
        if (v !== 0 && pos[v].r === r) {
          tiles.push({ value: v, goalCol: pos[v].c });
        }
      }
      for (let i = 0; i < tiles.length; i += 1) {
        for (let j = i + 1; j < tiles.length; j += 1) {
          if (tiles[i].goalCol > tiles[j].goalCol) total += 2;
        }
      }
    }

    // Column conflicts
    for (let c = 0; c < n; c += 1) {
      const tiles = [];
      for (let r = 0; r < n; r += 1) {
        const v = state[r * n + c];
        if (v !== 0 && pos[v].c === c) {
          tiles.push({ value: v, goalRow: pos[v].r });
        }
      }
      for (let i = 0; i < tiles.length; i += 1) {
        for (let j = i + 1; j < tiles.length; j += 1) {
          if (tiles[i].goalRow > tiles[j].goalRow) total += 2;
        }
      }
    }
    return total;
  }

  function heuristic(state, n, type) {
    switch (type) {
      case 'misplaced': return misplacedTiles(state, n);
      case 'linear': return linearConflict(state, n);
      case 'manhattan':
      default: return manhattanDistance(state, n);
    }
  }

  function heuristicLabel(type) {
    return (HEURISTIC_INFO[type] || HEURISTIC_INFO.manhattan).label;
  }

  /* -----------------------------------------------------------------------
   *  Binary min-heap
   * --------------------------------------------------------------------- */
  class MinHeap {
    constructor(compare) {
      this.items = [];
      this.compare = compare || function (a, b) {
        return (a.f - b.f) || (a.h - b.h) || (a.seq - b.seq);
      };
    }
    get size() { return this.items.length; }
    push(item) {
      const a = this.items;
      a.push(item);
      let i = a.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (this.compare(a[i], a[p]) >= 0) break;
        const t = a[i]; a[i] = a[p]; a[p] = t;
        i = p;
      }
    }
    pop() {
      const a = this.items;
      if (a.length === 0) return null;
      const top = a[0];
      const last = a.pop();
      if (a.length > 0) {
        a[0] = last;
        let i = 0;
        for (;;) {
          const l = i * 2 + 1;
          const r = l + 1;
          let best = i;
          if (l < a.length && this.compare(a[l], a[best]) < 0) best = l;
          if (r < a.length && this.compare(a[r], a[best]) < 0) best = r;
          if (best === i) break;
          const t = a[i]; a[i] = a[best]; a[best] = t;
          i = best;
        }
      }
      return top;
    }
  }

  /* -----------------------------------------------------------------------
   *  Trace capture
   *
   *  Full expansion traces for BFS can contain 180k states, which would make
   *  the page heavy.  We keep every early frame, then only powers of two.
   *  The replay panel labels this explicitly as a sampled trace.
   * --------------------------------------------------------------------- */
  function createTrace(cap) {
    const limit = cap || 220;
    const frames = [];
    let seen = 0;
    return {
      frames: frames,
      get seen() { return seen; },
      push: function (state, g, h, f, side) {
        seen += 1;
        if (frames.length < limit || (seen & (seen - 1)) === 0) {
          frames.push({
            s: state.slice(),
            g: g || 0,
            h: h || 0,
            f: (f === undefined ? g : f) || 0,
            index: seen,
            side: side || 'forward'
          });
        }
      }
    };
  }

  /* -----------------------------------------------------------------------
   *  Result construction
   * --------------------------------------------------------------------- */
  function estimateMemory(uniqueStates, maxFrontier, n, traceFrames) {
    const keyBytes = n === 3 ? 28 : 64;
    const nodeBytes = n === 3 ? 56 : 88;
    return (
      uniqueStates * keyBytes +
      maxFrontier * nodeBytes +
      (traceFrames || 0) * (n * n * 8 + 56) +
      262144
    );
  }

  function makeBaseResult(algorithm, n, heuristicType, analysis) {
    return {
      algorithm: algorithm,
      algorithmLabel: (ALGO_INFO[algorithm] || {}).label || algorithm,
      heuristic: heuristicType || null,
      heuristicLabel: heuristicType ? heuristicLabel(heuristicType) : null,
      size: n,
      status: 'running',
      success: false,
      message: '',
      path: [],
      moves: [],
      nodesExpanded: 0,
      nodesGenerated: 0,
      maxFrontier: 0,
      uniqueStates: 1,
      timeMs: 0,
      memoryBytes: 0,
      trace: [],
      traceTotal: 0,
      analysis: analysis
    };
  }

  function finishResult(result, trace, t0, path, n, extra) {
    result.timeMs = now() - t0;
    result.trace = trace.frames;
    result.traceTotal = trace.seen;
    if (path && path.length) {
      result.path = path;
      result.moves = deriveMoves(path, n);
      result.success = true;
      if (result.status === 'running') result.status = 'solved';
    }
    result.memoryBytes = estimateMemory(
      result.uniqueStates,
      result.maxFrontier,
      n,
      result.trace.length
    );
    if (extra) {
      for (const k in extra) {
        if (Object.prototype.hasOwnProperty.call(extra, k)) result[k] = extra[k];
      }
    }
    return result;
  }

  function limitResult(result, trace, t0, n, reason, path) {
    result.status = 'limit';
    result.success = false;
    result.message = reason;
    return finishResult(result, trace, t0, path || [], n, { limited: true });
  }

  function unsolvableResult(result, trace, t0, n) {
    result.status = 'unsolvable';
    result.success = false;
    result.message = '当前局面的逆序数奇偶性不满足可解条件，八数码无解。';
    return finishResult(result, trace, t0, [], n);
  }

  function noSolutionResult(result, trace, t0, n) {
    result.status = 'no-solution';
    result.success = false;
    result.message = '搜索空间已耗尽，未找到解。';
    return finishResult(result, trace, t0, [], n);
  }

  function reconstructPath(parent, startKey, goalKey, n) {
    const keys = [];
    let key = goalKey;
    let guard = 0;
    while (key !== undefined && key !== null) {
      keys.push(key);
      if (key === startKey) break;
      key = parent.get(key);
      guard += 1;
      if (guard > 2000000) return null;
    }
    if (keys[keys.length - 1] !== startKey) return null;
    keys.reverse();
    return keys.map(function (k) { return parseKey(k, n); });
  }

  function basicOptions(n, opts) {
    const o = opts || {};
    return {
      maxNodes: o.maxNodes || (n === 3 ? 650000 : 1500000),
      maxMs: o.maxMs || (n === 3 ? 9000 : 16000),
      maxDepth: o.maxDepth || (n === 3 ? 60 : 90),
      heuristic: o.heuristic || 'manhattan'
    };
  }

  /* -----------------------------------------------------------------------
   *  Breadth-first search
   * --------------------------------------------------------------------- */
  function solveBFS(start, n, opts) {
    const o = basicOptions(n, opts);
    const t0 = now();
    const analysis = analyzeSolvability(start, n);
    const result = makeBaseResult('bfs', n, null, analysis);
    const trace = createTrace();
    if (!analysis.solvable) return unsolvableResult(result, trace, t0, n);

    const goal = goalState(n);
    const startKey = keyOf(start, n);
    const goalKey = keyOf(goal, n);
    if (startKey === goalKey) {
      return finishResult(result, trace, t0, [start.slice()], n);
    }

    const queue = [{ s: start.slice(), key: startKey, g: 0 }];
    let head = 0;
    const visited = new Set([startKey]);
    const parent = new Map();
    parent.set(startKey, null);
    let expanded = 0;
    let generated = 1;
    let maxFrontier = 1;

    while (head < queue.length) {
      const node = queue[head];
      head += 1;
      expanded += 1;
      trace.push(node.s, node.g, 0, node.g);
      result.nodesExpanded = expanded;

      if (node.key === goalKey) {
        result.uniqueStates = visited.size;
        result.maxFrontier = maxFrontier;
        result.nodesGenerated = generated;
        const path = reconstructPath(parent, startKey, goalKey, n);
        return finishResult(result, trace, t0, path || [], n);
      }

      if ((expanded & 2047) === 0) {
        if (now() - t0 > o.maxMs) {
          result.uniqueStates = visited.size;
          result.maxFrontier = maxFrontier;
          result.nodesGenerated = generated;
          return limitResult(result, trace, t0, n, '达到时间上限，搜索已停止。');
        }
      }
      if (expanded > o.maxNodes) {
        result.uniqueStates = visited.size;
        result.maxFrontier = maxFrontier;
        result.nodesGenerated = generated;
        return limitResult(result, trace, t0, n, '达到节点上限，搜索已停止。');
      }

      const moves = getMoves(node.s, n);
      for (let i = 0; i < moves.length; i += 1) {
        const nextKey = keyOf(moves[i].state, n);
        if (visited.has(nextKey)) continue;
        visited.add(nextKey);
        parent.set(nextKey, node.key);
        queue.push({ s: moves[i].state, key: nextKey, g: node.g + 1 });
        generated += 1;
      }
      if (queue.length - head > maxFrontier) maxFrontier = queue.length - head;
    }

    result.uniqueStates = visited.size;
    result.maxFrontier = maxFrontier;
    result.nodesGenerated = generated;
    return noSolutionResult(result, trace, t0, n);
  }

  /* -----------------------------------------------------------------------
   *  Depth-first search (depth-limited, graph-search version)
   * --------------------------------------------------------------------- */
  function solveDFS(start, n, opts) {
    const o = basicOptions(n, opts);
    const t0 = now();
    const analysis = analyzeSolvability(start, n);
    const result = makeBaseResult('dfs', n, null, analysis);
    const trace = createTrace();
    if (!analysis.solvable) return unsolvableResult(result, trace, t0, n);

    const goalKey = keyOf(goalState(n), n);
    const startKey = keyOf(start, n);
    if (startKey === goalKey) {
      return finishResult(result, trace, t0, [start.slice()], n);
    }

    const stack = [{ s: start.slice(), key: startKey, g: 0 }];
    const visited = new Set([startKey]);
    const parent = new Map();
    parent.set(startKey, null);
    let expanded = 0;
    let generated = 1;
    let maxFrontier = 1;
    let maxDepthReached = 0;

    while (stack.length) {
      const node = stack.pop();
      expanded += 1;
      trace.push(node.s, node.g, 0, node.g);
      result.nodesExpanded = expanded;
      if (node.g > maxDepthReached) maxDepthReached = node.g;

      if (node.key === goalKey) {
        result.uniqueStates = visited.size;
        result.maxFrontier = maxFrontier;
        result.nodesGenerated = generated;
        const path = reconstructPath(parent, startKey, goalKey, n);
        return finishResult(result, trace, t0, path || [], n);
      }

      if ((expanded & 2047) === 0 && now() - t0 > o.maxMs) {
        result.uniqueStates = visited.size;
        result.maxFrontier = maxFrontier;
        result.nodesGenerated = generated;
        return limitResult(result, trace, t0, n, '达到时间上限，搜索已停止。');
      }
      if (expanded > o.maxNodes) {
        result.uniqueStates = visited.size;
        result.maxFrontier = maxFrontier;
        result.nodesGenerated = generated;
        return limitResult(result, trace, t0, n, '达到节点上限，搜索已停止。');
      }
      if (node.g >= o.maxDepth) continue;

      const moves = getMoves(node.s, n);
      // Push in reverse so that the first direction in DIRS is processed first.
      for (let i = moves.length - 1; i >= 0; i -= 1) {
        const nextKey = keyOf(moves[i].state, n);
        if (visited.has(nextKey)) continue;
        visited.add(nextKey);
        parent.set(nextKey, node.key);
        stack.push({ s: moves[i].state, key: nextKey, g: node.g + 1 });
        generated += 1;
      }
      if (stack.length > maxFrontier) maxFrontier = stack.length;
    }

    result.uniqueStates = visited.size;
    result.maxFrontier = maxFrontier;
    result.nodesGenerated = generated;
    result.maxDepthReached = maxDepthReached;
    if (maxDepthReached >= o.maxDepth) {
      result.status = 'limit';
      result.message = '达到深度上限 ' + o.maxDepth + '，DFS 未找到解。';
      return finishResult(result, trace, t0, [], n);
    }
    return noSolutionResult(result, trace, t0, n);
  }

  /* -----------------------------------------------------------------------
   *  Iterative deepening DFS
   * --------------------------------------------------------------------- */
  function solveIDDFS(start, n, opts) {
    const o = basicOptions(n, opts);
    const t0 = now();
    const analysis = analyzeSolvability(start, n);
    const result = makeBaseResult('iddfs', n, null, analysis);
    const trace = createTrace();
    if (!analysis.solvable) return unsolvableResult(result, trace, t0, n);

    const goalKey = keyOf(goalState(n), n);
    const startKey = keyOf(start, n);
    if (startKey === goalKey) {
      return finishResult(result, trace, t0, [start.slice()], n);
    }

    let expanded = 0;
    let generated = 1;
    let maxFrontier = 1;
    let maxDepthReached = 0;

    for (let limit = 0; limit <= o.maxDepth; limit += 1) {
      const seenDepth = new Map();
      const pathKeys = [startKey];
      const pathStates = [start.slice()];
      let found = null;

      function dfs(state, key, g) {
        if (found) return true;
        expanded += 1;
        trace.push(state, g, 0, g);
        result.nodesExpanded = expanded;
        if (g > maxDepthReached) maxDepthReached = g;
        if (key === goalKey) {
          found = pathStates.slice();
          return true;
        }
        if ((expanded & 2047) === 0 && now() - t0 > o.maxMs) return false;
        if (expanded > o.maxNodes) return false;
        if (g >= limit) return false;

        const previous = seenDepth.get(key);
        if (previous !== undefined && previous <= g) return false;
        seenDepth.set(key, g);

        const moves = getMoves(state, n);
        for (let i = 0; i < moves.length; i += 1) {
          const nextKey = keyOf(moves[i].state, n);
          // Avoid revisiting a state already on the current branch.  The
          // seenDepth table handles cross-branch domination.
          if (nextKey === key) continue;
          pathKeys.push(nextKey);
          pathStates.push(moves[i].state);
          generated += 1;
          if (dfs(moves[i].state, nextKey, g + 1)) return true;
          pathStates.pop();
          pathKeys.pop();
          if (expanded > o.maxNodes || now() - t0 > o.maxMs) return false;
        }
        if (pathStates.length > maxFrontier) maxFrontier = pathStates.length;
        return false;
      }

      const completed = dfs(start.slice(), startKey, 0);
      if (found) {
        result.uniqueStates = seenDepth.size;
        result.maxFrontier = maxFrontier;
        result.nodesGenerated = generated;
        return finishResult(result, trace, t0, found, n, { depthLimit: limit });
      }
      if (expanded > o.maxNodes || now() - t0 > o.maxMs) {
        result.uniqueStates = seenDepth.size;
        result.maxFrontier = maxFrontier;
        result.nodesGenerated = generated;
        result.depthLimit = limit;
        return limitResult(result, trace, t0, n, '迭代加深达到资源上限（已尝试深度 ' + limit + '）。');
      }
    }

    result.uniqueStates = 0;
    result.maxFrontier = maxFrontier;
    result.nodesGenerated = generated;
    result.depthLimit = o.maxDepth;
    result.status = 'limit';
    result.message = '达到最大深度 ' + o.maxDepth + '，未找到解。';
    return finishResult(result, trace, t0, [], n, { maxDepthReached: maxDepthReached });
  }

  /* -----------------------------------------------------------------------
   *  A* and greedy best-first
   * --------------------------------------------------------------------- */
  function solveAStar(start, n, opts) {
    const o = basicOptions(n, opts);
    const t0 = now();
    const analysis = analyzeSolvability(start, n);
    const result = makeBaseResult('astar', n, o.heuristic, analysis);
    const trace = createTrace();
    if (!analysis.solvable) return unsolvableResult(result, trace, t0, n);

    const goalKey = keyOf(goalState(n), n);
    const startKey = keyOf(start, n);
    if (startKey === goalKey) {
      return finishResult(result, trace, t0, [start.slice()], n);
    }

    const heap = new MinHeap();
    const h0 = heuristic(start, n, o.heuristic);
    let seq = 0;
    heap.push({ s: start.slice(), key: startKey, g: 0, h: h0, f: h0, seq: seq++ });
    const bestG = new Map([[startKey, 0]]);
    const parent = new Map([[startKey, null]]);
    let expanded = 0;
    let generated = 1;
    let maxFrontier = 1;

    while (heap.size) {
      const node = heap.pop();
      if (node.g > (bestG.get(node.key) === undefined ? INF : bestG.get(node.key))) {
        continue;
      }
      expanded += 1;
      trace.push(node.s, node.g, node.h, node.f);
      result.nodesExpanded = expanded;

      if (node.key === goalKey) {
        result.uniqueStates = bestG.size;
        result.maxFrontier = maxFrontier;
        result.nodesGenerated = generated;
        const path = reconstructPath(parent, startKey, goalKey, n);
        return finishResult(result, trace, t0, path || [], n);
      }

      if ((expanded & 2047) === 0 && now() - t0 > o.maxMs) {
        result.uniqueStates = bestG.size;
        result.maxFrontier = maxFrontier;
        result.nodesGenerated = generated;
        return limitResult(result, trace, t0, n, '达到时间上限，搜索已停止。');
      }
      if (expanded > o.maxNodes) {
        result.uniqueStates = bestG.size;
        result.maxFrontier = maxFrontier;
        result.nodesGenerated = generated;
        return limitResult(result, trace, t0, n, '达到节点上限，搜索已停止。');
      }

      const moves = getMoves(node.s, n);
      for (let i = 0; i < moves.length; i += 1) {
        const nextKey = keyOf(moves[i].state, n);
        const nextG = node.g + 1;
        const previous = bestG.get(nextKey);
        if (previous !== undefined && previous <= nextG) continue;
        const nextH = heuristic(moves[i].state, n, o.heuristic);
        bestG.set(nextKey, nextG);
        parent.set(nextKey, node.key);
        heap.push({
          s: moves[i].state,
          key: nextKey,
          g: nextG,
          h: nextH,
          f: nextG + nextH,
          seq: seq++
        });
        generated += 1;
      }
      if (heap.size > maxFrontier) maxFrontier = heap.size;
    }

    result.uniqueStates = bestG.size;
    result.maxFrontier = maxFrontier;
    result.nodesGenerated = generated;
    return noSolutionResult(result, trace, t0, n);
  }

  function solveGreedy(start, n, opts) {
    const o = basicOptions(n, opts);
    const t0 = now();
    const analysis = analyzeSolvability(start, n);
    const result = makeBaseResult('greedy', n, o.heuristic, analysis);
    const trace = createTrace();
    if (!analysis.solvable) return unsolvableResult(result, trace, t0, n);

    const goalKey = keyOf(goalState(n), n);
    const startKey = keyOf(start, n);
    if (startKey === goalKey) {
      return finishResult(result, trace, t0, [start.slice()], n);
    }

    const heap = new MinHeap(function (a, b) {
      return (a.h - b.h) || (a.g - b.g) || (a.seq - b.seq);
    });
    const h0 = heuristic(start, n, o.heuristic);
    let seq = 0;
    heap.push({ s: start.slice(), key: startKey, g: 0, h: h0, f: h0, seq: seq++ });
    const visited = new Set([startKey]);
    const parent = new Map([[startKey, null]]);
    let expanded = 0;
    let generated = 1;
    let maxFrontier = 1;

    while (heap.size) {
      const node = heap.pop();
      expanded += 1;
      trace.push(node.s, node.g, node.h, node.h);
      result.nodesExpanded = expanded;

      if (node.key === goalKey) {
        result.uniqueStates = visited.size;
        result.maxFrontier = maxFrontier;
        result.nodesGenerated = generated;
        const path = reconstructPath(parent, startKey, goalKey, n);
        return finishResult(result, trace, t0, path || [], n);
      }

      if ((expanded & 2047) === 0 && now() - t0 > o.maxMs) {
        result.uniqueStates = visited.size;
        result.maxFrontier = maxFrontier;
        result.nodesGenerated = generated;
        return limitResult(result, trace, t0, n, '达到时间上限，搜索已停止。');
      }
      if (expanded > o.maxNodes) {
        result.uniqueStates = visited.size;
        result.maxFrontier = maxFrontier;
        result.nodesGenerated = generated;
        return limitResult(result, trace, t0, n, '达到节点上限，搜索已停止。');
      }

      const moves = getMoves(node.s, n);
      for (let i = 0; i < moves.length; i += 1) {
        const nextKey = keyOf(moves[i].state, n);
        if (visited.has(nextKey)) continue;
        visited.add(nextKey);
        parent.set(nextKey, node.key);
        const nextH = heuristic(moves[i].state, n, o.heuristic);
        heap.push({
          s: moves[i].state,
          key: nextKey,
          g: node.g + 1,
          h: nextH,
          f: nextH,
          seq: seq++
        });
        generated += 1;
      }
      if (heap.size > maxFrontier) maxFrontier = heap.size;
    }

    result.uniqueStates = visited.size;
    result.maxFrontier = maxFrontier;
    result.nodesGenerated = generated;
    return noSolutionResult(result, trace, t0, n);
  }

  /* -----------------------------------------------------------------------
   *  Bidirectional BFS
   * --------------------------------------------------------------------- */
  function solveBidirectional(start, n, opts) {
    const o = basicOptions(n, opts);
    const t0 = now();
    const analysis = analyzeSolvability(start, n);
    const result = makeBaseResult('bidir', n, null, analysis);
    const trace = createTrace();
    if (!analysis.solvable) return unsolvableResult(result, trace, t0, n);

    const goal = goalState(n);
    const startKey = keyOf(start, n);
    const goalKey = keyOf(goal, n);
    if (startKey === goalKey) {
      return finishResult(result, trace, t0, [start.slice()], n);
    }

    const fQueue = [{ s: start.slice(), key: startKey, g: 0 }];
    const bQueue = [{ s: goal.slice(), key: goalKey, g: 0 }];
    let fHead = 0;
    let bHead = 0;
    const fSeen = new Map([[startKey, null]]);
    const bSeen = new Map([[goalKey, null]]);
    let fG = new Map([[startKey, 0]]);
    let bG = new Map([[goalKey, 0]]);
    let expanded = 0;
    let generated = 2;
    let maxFrontier = 2;
    let meet = null;

    function expandForward() {
      const node = fQueue[fHead++];
      expanded += 1;
      trace.push(node.s, node.g, 0, node.g, 'forward');
      const moves = getMoves(node.s, n);
      for (let i = 0; i < moves.length; i += 1) {
        const k = keyOf(moves[i].state, n);
        if (!fSeen.has(k)) {
          fSeen.set(k, node.key);
          fG.set(k, node.g + 1);
          fQueue.push({ s: moves[i].state, key: k, g: node.g + 1 });
          generated += 1;
        }
        if (bSeen.has(k)) { meet = k; return true; }
      }
      return false;
    }

    function expandBackward() {
      const node = bQueue[bHead++];
      expanded += 1;
      trace.push(node.s, node.g, 0, node.g, 'backward');
      const moves = getMoves(node.s, n);
      for (let i = 0; i < moves.length; i += 1) {
        const k = keyOf(moves[i].state, n);
        if (!bSeen.has(k)) {
          bSeen.set(k, node.key);
          bG.set(k, node.g + 1);
          bQueue.push({ s: moves[i].state, key: k, g: node.g + 1 });
          generated += 1;
        }
        if (fSeen.has(k)) { meet = k; return true; }
      }
      return false;
    }

    while (fHead < fQueue.length && bHead < bQueue.length) {
      const fRemain = fQueue.length - fHead;
      const bRemain = bQueue.length - bHead;
      const found = fRemain <= bRemain ? expandForward() : expandBackward();
      result.nodesExpanded = expanded;
      if ((expanded & 2047) === 0 && now() - t0 > o.maxMs) {
        result.uniqueStates = fSeen.size + bSeen.size;
        result.maxFrontier = Math.max(maxFrontier, fRemain + bRemain);
        result.nodesGenerated = generated;
        return limitResult(result, trace, t0, n, '达到时间上限，搜索已停止。');
      }
      if (expanded > o.maxNodes) {
        result.uniqueStates = fSeen.size + bSeen.size;
        result.maxFrontier = Math.max(maxFrontier, fRemain + bRemain);
        result.nodesGenerated = generated;
        return limitResult(result, trace, t0, n, '达到节点上限，搜索已停止。');
      }
      if (found && meet) break;
      const frontier = (fQueue.length - fHead) + (bQueue.length - bHead);
      if (frontier > maxFrontier) maxFrontier = frontier;
    }

    result.uniqueStates = fSeen.size + bSeen.size;
    result.maxFrontier = maxFrontier;
    result.nodesGenerated = generated;
    result.nodesExpanded = expanded;

    if (meet) {
      // start -> meet (forward parent links point to the start side)
      const headKeys = [];
      let k = meet;
      let guard = 0;
      while (k !== undefined && k !== null) {
        headKeys.push(k);
        if (k === startKey) break;
        k = fSeen.get(k);
        guard += 1;
        if (guard > 1000000) break;
      }
      if (headKeys[headKeys.length - 1] !== startKey) {
        return noSolutionResult(result, trace, t0, n);
      }
      headKeys.reverse();

      // meet -> goal (backward parent links point to the goal side).
      // If the meeting point is already the goal, no tail is needed.
      let keys = headKeys;
      if (meet !== goalKey) {
        const tailKeys = [];
        k = meet;
        guard = 0;
        while (k !== undefined && k !== null && k !== goalKey) {
          k = bSeen.get(k);
          if (k === undefined || k === null) break;
          tailKeys.push(k);
          guard += 1;
          if (guard > 1000000) break;
        }
        if (tailKeys.length === 0 || tailKeys[tailKeys.length - 1] !== goalKey) {
          return noSolutionResult(result, trace, t0, n);
        }
        keys = headKeys.concat(tailKeys);
      }
      const path = keys.map(function (x) { return parseKey(x, n); });
      return finishResult(result, trace, t0, path, n);
    }

    return noSolutionResult(result, trace, t0, n);
  }

  /* -----------------------------------------------------------------------
   *  IDA* (memory-light heuristic search)
   * --------------------------------------------------------------------- */
  function solveIDAStar(start, n, opts) {
    const o = basicOptions(n, opts);
    const t0 = now();
    const analysis = analyzeSolvability(start, n);
    const result = makeBaseResult('ida', n, o.heuristic, analysis);
    const trace = createTrace();
    if (!analysis.solvable) return unsolvableResult(result, trace, t0, n);

    const goalKey = keyOf(goalState(n), n);
    const startKey = keyOf(start, n);
    if (startKey === goalKey) {
      return finishResult(result, trace, t0, [start.slice()], n);
    }

    let expanded = 0;
    let generated = 1;
    let maxFrontier = 1;
    let bound = heuristic(start, n, o.heuristic);
    let found = null;
    let iterations = 0;

    while (bound < INF && iterations < 200) {
      iterations += 1;
      const bestG = new Map();
      const pathStates = [start.slice()];
      let nextBound = INF;

      function dfs(state, key, g) {
        if (found) return true;
        expanded += 1;
        const h = heuristic(state, n, o.heuristic);
        const f = g + h;
        trace.push(state, g, h, f);
        result.nodesExpanded = expanded;
        if (key === goalKey) {
          found = pathStates.slice();
          return true;
        }
        if (f > bound) {
          if (f < nextBound) nextBound = f;
          return false;
        }
        if ((expanded & 2047) === 0 && now() - t0 > o.maxMs) return false;
        if (expanded > o.maxNodes) return false;
        const previous = bestG.get(key);
        if (previous !== undefined && previous <= g) return false;
        bestG.set(key, g);

        const moves = getMoves(state, n);
        for (let i = 0; i < moves.length; i += 1) {
          const nextKey = keyOf(moves[i].state, n);
          if (nextKey === key) continue;
          pathStates.push(moves[i].state);
          generated += 1;
          if (dfs(moves[i].state, nextKey, g + 1)) return true;
          pathStates.pop();
          if (found) return true;
          if (expanded > o.maxNodes || now() - t0 > o.maxMs) return false;
        }
        if (pathStates.length > maxFrontier) maxFrontier = pathStates.length;
        return false;
      }

      dfs(start.slice(), startKey, 0);
      if (found) {
        result.uniqueStates = bestG.size;
        result.maxFrontier = maxFrontier;
        result.nodesGenerated = generated;
        return finishResult(result, trace, t0, found, n, { iterations: iterations, bound: bound });
      }
      if (expanded > o.maxNodes || now() - t0 > o.maxMs) {
        result.uniqueStates = bestG.size;
        result.maxFrontier = maxFrontier;
        result.nodesGenerated = generated;
        result.iterations = iterations;
        return limitResult(result, trace, t0, n, 'IDA* 达到资源上限（阈值 ' + bound + '）。');
      }
      if (nextBound === INF || nextBound <= bound) break;
      bound = nextBound;
    }

    result.uniqueStates = 0;
    result.maxFrontier = maxFrontier;
    result.nodesGenerated = generated;
    result.iterations = iterations;
    result.status = 'limit';
    result.message = 'IDA* 未能在阈值范围内找到解。';
    return finishResult(result, trace, t0, [], n);
  }

  /* -----------------------------------------------------------------------
   *  Randomised DFS: the "random decision" baseline.
   *
   *  At every node the legal moves are shuffled and explored in that random
   *  order.  A visited set prevents infinite loops.  This is deliberately
   *  uninformed: it demonstrates how much work is wasted without a strategy.
   * --------------------------------------------------------------------- */
  function solveRandom(start, n, opts) {
    const o = basicOptions(n, opts);
    o.maxDepth = opts && opts.maxDepth ? opts.maxDepth : (n === 3 ? 80 : 120);
    o.maxNodes = opts && opts.maxNodes ? opts.maxNodes : (n === 3 ? 350000 : 700000);
    o.maxMs = opts && opts.maxMs ? opts.maxMs : (n === 3 ? 6000 : 9000);
    const t0 = now();
    const analysis = analyzeSolvability(start, n);
    const result = makeBaseResult('random', n, null, analysis);
    const trace = createTrace();
    if (!analysis.solvable) return unsolvableResult(result, trace, t0, n);

    const goalKey = keyOf(goalState(n), n);
    const startKey = keyOf(start, n);
    if (startKey === goalKey) {
      return finishResult(result, trace, t0, [start.slice()], n);
    }

    const stack = [{ s: start.slice(), key: startKey, g: 0 }];
    const visited = new Set([startKey]);
    const parent = new Map([[startKey, null]]);
    let expanded = 0;
    let generated = 1;
    let maxFrontier = 1;

    while (stack.length) {
      const node = stack.pop();
      expanded += 1;
      trace.push(node.s, node.g, 0, node.g);
      result.nodesExpanded = expanded;
      if (node.key === goalKey) {
        result.uniqueStates = visited.size;
        result.maxFrontier = maxFrontier;
        result.nodesGenerated = generated;
        const path = reconstructPath(parent, startKey, goalKey, n);
        return finishResult(result, trace, t0, path || [], n);
      }
      if ((expanded & 2047) === 0 && now() - t0 > o.maxMs) {
        result.uniqueStates = visited.size;
        result.maxFrontier = maxFrontier;
        result.nodesGenerated = generated;
        return limitResult(result, trace, t0, n, '随机搜索达到时间上限。');
      }
      if (expanded > o.maxNodes) {
        result.uniqueStates = visited.size;
        result.maxFrontier = maxFrontier;
        result.nodesGenerated = generated;
        return limitResult(result, trace, t0, n, '随机搜索达到节点上限。');
      }
      if (node.g >= o.maxDepth) continue;

      const moves = getMoves(node.s, n);
      // Fisher-Yates shuffle then push so that the first shuffled move is
      // popped first.
      for (let i = moves.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        const t = moves[i]; moves[i] = moves[j]; moves[j] = t;
      }
      for (let i = moves.length - 1; i >= 0; i -= 1) {
        const nextKey = keyOf(moves[i].state, n);
        if (visited.has(nextKey)) continue;
        visited.add(nextKey);
        parent.set(nextKey, node.key);
        stack.push({ s: moves[i].state, key: nextKey, g: node.g + 1 });
        generated += 1;
      }
      if (stack.length > maxFrontier) maxFrontier = stack.length;
    }

    result.uniqueStates = visited.size;
    result.maxFrontier = maxFrontier;
    result.nodesGenerated = generated;
    result.status = 'limit';
    result.message = '随机深度优先搜索遍历完可达状态，仍未找到解（深度上限 ' + o.maxDepth + '）。';
    return finishResult(result, trace, t0, [], n);
  }

  /* -----------------------------------------------------------------------
   *  Public dispatcher
   * --------------------------------------------------------------------- */
  function solve(start, n, algorithm, opts) {
    const a = algorithm || 'astar';
    switch (a) {
      case 'bfs': return solveBFS(start, n, opts);
      case 'dfs': return solveDFS(start, n, opts);
      case 'iddfs': return solveIDDFS(start, n, opts);
      case 'astar': return solveAStar(start, n, opts);
      case 'greedy': return solveGreedy(start, n, opts);
      case 'bidir': return solveBidirectional(start, n, opts);
      case 'ida': return solveIDAStar(start, n, opts);
      case 'random': return solveRandom(start, n, opts);
      default: return solveAStar(start, n, opts);
    }
  }

  /* -----------------------------------------------------------------------
   *  Puzzle generation utilities
   * --------------------------------------------------------------------- */
  function scramble(n, steps, rng) {
    const random = rng || Math.random;
    let state = goalState(n);
    let previousBlank = -1;
    let lastMoves = [];
    for (let s = 0; s < steps; s += 1) {
      const blank = blankIndex(state);
      const options = [];
      const table = neighbourTable(n)[blank];
      for (let i = 0; i < table.length; i += 1) {
        if (table[i].to !== previousBlank) options.push(table[i]);
      }
      if (options.length === 0) continue;
      const pick = options[Math.floor(random() * options.length)];
      const next = state.slice();
      next[blank] = state[pick.to];
      next[pick.to] = 0;
      previousBlank = blank;
      state = next;
      lastMoves.push(pick.dir);
    }
    return state;
  }

  function randomSolvable(n, opts) {
    const o = opts || {};
    const minMoves = o.minMoves || (n === 3 ? 18 : 30);
    const maxMoves = o.maxMoves || (n === 3 ? 30 : 48);
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const steps = minMoves + Math.floor(Math.random() * (maxMoves - minMoves + 1));
      const state = scramble(n, steps);
      const h = manhattanDistance(state, n);
      if (!isGoal(state) && h >= (n === 3 ? 7 : 12)) {
        return state;
      }
    }
    return scramble(n, maxMoves);
  }

  function randomUnsolvable(n) {
    const state = goalState(n);
    const t = state[0];
    state[0] = state[1];
    state[1] = t;
    return state;
  }

  function pretty(state, n) {
    const rows = [];
    for (let r = 0; r < n; r += 1) {
      const row = [];
      for (let c = 0; c < n; c += 1) {
        const v = state[r * n + c];
        row.push(v === 0 ? '·' : String(v));
      }
      rows.push(row.join(' '));
    }
    return rows.join('\n');
  }

  /* -----------------------------------------------------------------------
   *  Exports
   * --------------------------------------------------------------------- */
  const api = {
    ALGO_INFO: ALGO_INFO,
    HEURISTIC_INFO: HEURISTIC_INFO,
    goalState: goalState,
    isGoal: isGoal,
    keyOf: keyOf,
    parseKey: parseKey,
    blankIndex: blankIndex,
    analyzeSolvability: analyzeSolvability,
    countInversions: countInversions,
    getMoves: getMoves,
    deriveMoves: deriveMoves,
    heuristic: heuristic,
    heuristicLabel: heuristicLabel,
    manhattanDistance: manhattanDistance,
    misplacedTiles: misplacedTiles,
    linearConflict: linearConflict,
    solve: solve,
    scramble: scramble,
    randomSolvable: randomSolvable,
    randomUnsolvable: randomUnsolvable,
    pretty: pretty
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  global.PuzzleCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
