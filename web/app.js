/* =========================================================================
 *  人工智能导论作业——8数码问题
 *  Author: 孙泽昊
 *
 *  UI controller.  The search algorithms live in core.js; this file only
 *  converts puzzle state into DOM, animates paths, and renders metrics.
 * ========================================================================= */
(function () {
  'use strict';

  const core = window.PuzzleCore;
  if (!core) {
    document.body.innerHTML = '<pre style="padding:40px;font:14px monospace">core.js 加载失败。</pre>';
    return;
  }

  const DEFAULT_3 = [4, 1, 8, 3, 0, 5, 6, 7, 2];
  const HARDEST = [8, 6, 7, 2, 5, 4, 3, 0, 1];
  const HERO_STATE = [4, 1, 8, 3, 0, 5, 6, 7, 2];
  const BENCH_CONFIG = [
    { algo: 'astar', heuristic: 'linear', label: 'A* LC', sub: '线性冲突' },
    { algo: 'astar', heuristic: 'manhattan', label: 'A* MH', sub: '曼哈顿' },
    { algo: 'astar', heuristic: 'misplaced', label: 'A* MP', sub: '错位数' },
    { algo: 'greedy', heuristic: 'manhattan', label: 'Greedy', sub: '贪心' },
    { algo: 'bidir', heuristic: null, label: 'Bi-BFS', sub: '双向 BFS' },
    { algo: 'bfs', heuristic: null, label: 'BFS', sub: '广度优先' },
    { algo: 'ida', heuristic: 'linear', label: 'IDA*', sub: '迭代 A*' },
    { algo: 'iddfs', heuristic: null, label: 'IDDFS', sub: '迭代加深' },
    { algo: 'dfs', heuristic: null, label: 'DFS', sub: '深度优先' },
    { algo: 'random', heuristic: null, label: 'Random', sub: '随机决策' }
  ];

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));
  const numberFormat = new Intl.NumberFormat('en-US');
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const ui = {
    board: $('#board'),
    goalMini: $('#goalMini'),
    heroPuzzle: $('#heroPuzzle'),
    hardestMini: $('#hardestMini'),
    sizeLabel: $('#sizeLabel'),
    solvableChip: $('#solvableChip'),
    solvabilityHint: $('#solvabilityHint'),
    moveCount: $('#moveCount'),
    boardHint: $('#boardHint'),
    algoSelect: $('#algoSelect'),
    heuristicSelect: $('#heuristicSelect'),
    heuristicField: $('#heuristicField'),
    algoDesc: $('#algoDesc'),
    heuristicDesc: $('#heuristicDesc'),
    limitSelect: $('#limitSelect'),
    timeSelect: $('#timeSelect'),
    solveBtn: $('#solveBtn'),
    metricStatus: $('#metricStatus'),
    mExpanded: $('#mExpanded'),
    mGenerated: $('#mGenerated'),
    mTime: $('#mTime'),
    mMemory: $('#mMemory'),
    mPath: $('#mPath'),
    mFrontier: $('#mFrontier'),
    metricNote: $('#metricNote'),
    benchmarkState: $('#benchmarkState'),
    benchmarkBars: $('#benchmarkBars'),
    benchmarkCaption: $('#benchmarkCaption'),
    pathLength: $('#pathLength'),
    pathKind: $('#pathKind'),
    pathAlgo: $('#pathAlgo'),
    pathSlider: $('#pathSlider'),
    pathTicks: $('#pathTicks'),
    playbackStatus: $('#playbackStatus'),
    playPath: $('#playPath'),
    prevStep: $('#prevStep'),
    nextStep: $('#nextStep'),
    traceBoard: $('#traceBoard'),
    traceFrame: $('#traceFrame'),
    traceG: $('#traceG'),
    traceH: $('#traceH'),
    traceF: $('#traceF'),
    traceSlider: $('#traceSlider'),
    traceStrip: $('#traceStrip'),
    replayDialog: $('#replayDialog'),
    replayTitle: $('#replayTitle'),
    replayBoard: $('#replayBoard'),
    replaySide: $('#replaySide'),
    replayNode: $('#replayNode'),
    replayG: $('#replayG'),
    replayH: $('#replayH'),
    replayF: $('#replayF'),
    replaySlider: $('#replaySlider'),
    replayFilm: $('#replayFilm'),
    replayPlay: $('#replayPlay'),
    editDialog: $('#editDialog'),
    editGrid: $('#editGrid'),
    editError: $('#editError'),
    toast: $('#toast'),
    confetti: $('#confetti')
  };

  const state = {
    size: 3,
    initial: DEFAULT_3.slice(),
    current: DEFAULT_3.slice(),
    goal: core.goalState(3),
    result: null,
    busy: false,
    pathIndex: 0,
    playing: false,
    playTimer: null,
    speed: 1,
    manualMoves: 0,
    activeTab: 'path',
    traceIndex: 0,
    traceFrames: [],
    tracePlaying: false,
    traceTimer: null,
    replayIndex: 0,
    replayPlaying: false,
    replayTimer: null,
    benchmarkBusy: false,
    benchmarkRows: [],
    benchmarkVersion: 0,
    tileEls: new Map(),
    tileSize: 0,
    gap: 8,
    layouting: false,
    layoutRetries: 0,
    celebrated: '',
    boot: 'loading'
  };

  /* -----------------------------------------------------------------------
   *  Boot status (useful for the automated screenshot / smoke test)
   * --------------------------------------------------------------------- */
  const bootMeta = document.createElement('meta');
  bootMeta.id = 'bootStatus';
  bootMeta.name = 'boot-status';
  bootMeta.content = 'loading';
  document.head.appendChild(bootMeta);
  function markBoot(value) {
    state.boot = value;
    bootMeta.content = value;
  }
  window.addEventListener('error', function (event) {
    markBoot('error: ' + (event.message || 'unknown'));
  });
  window.addEventListener('unhandledrejection', function (event) {
    markBoot('error: ' + (event.reason && event.reason.message ? event.reason.message : 'promise'));
  });

  /* -----------------------------------------------------------------------
   *  Formatters
   * --------------------------------------------------------------------- */
  function fmtNumber(value) {
    return value === null || value === undefined ? '—' : numberFormat.format(value);
  }
  function fmtMs(value) {
    if (value === null || value === undefined) return '—';
    if (value < 1) return '<1 ms';
    if (value < 1000) return value.toFixed(value < 10 ? 1 : 0) + ' ms';
    return (value / 1000).toFixed(2) + ' s';
  }
  function fmtMemory(bytes) {
    if (!bytes) return '—';
    const mb = bytes / 1048576;
    if (mb < 0.1) return Math.max(1, Math.round(bytes / 1024)) + ' KB';
    return mb.toFixed(mb < 10 ? 1 : 0) + ' MB';
  }
  function pathSteps(result) {
    return result && result.success && result.path.length ? result.path.length - 1 : null;
  }
  function pad2(n) {
    return String(n).padStart(2, '0');
  }
  function sameState(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  }

  /* -----------------------------------------------------------------------
   *  Mini boards
   * --------------------------------------------------------------------- */
  function renderMini(container, puzzle, n, opts) {
    if (!container) return;
    const o = opts || {};
    const grid = document.createElement('div');
    grid.className = 'mini-grid';
    grid.style.setProperty('--n', n);
    for (let i = 0; i < n * n; i += 1) {
      const value = puzzle[i];
      const cell = document.createElement('span');
      cell.className = 'mini-cell';
      if (value === 0) {
        cell.classList.add('blank');
      } else {
        cell.textContent = value;
        if (value === i + 1) cell.classList.add('correct');
      }
      if (o.focusIndex === i) cell.classList.add('focus');
      grid.appendChild(cell);
    }
    container.replaceChildren(grid);
    container.style.setProperty('--n', n);
  }

  function renderHero() {
    if (!ui.heroPuzzle) return;
    ui.heroPuzzle.replaceChildren();
    for (let i = 0; i < 9; i += 1) {
      const value = HERO_STATE[i];
      const cell = document.createElement('div');
      cell.className = 'hero-tile';
      if (value === 0) {
        cell.classList.add('blank');
      } else {
        cell.textContent = value;
        if (value === 5) cell.classList.add('accent');
      }
      ui.heroPuzzle.appendChild(cell);
    }
  }

  function renderGoalMini() {
    if (!ui.goalMini) return;
    ui.goalMini.style.gridTemplateColumns = 'repeat(' + state.size + ', 1fr)';
    ui.goalMini.replaceChildren();
    for (let i = 0; i < state.size * state.size; i += 1) {
      const cell = document.createElement('span');
      cell.className = 'g-cell';
      const v = state.goal[i];
      if (v === 0) {
        cell.classList.add('blank');
      } else {
        cell.textContent = v;
      }
      ui.goalMini.appendChild(cell);
    }
  }

  function renderHardestMini() {
    if (!ui.hardestMini) return;
    renderMini(ui.hardestMini, HARDEST, 3);
    ui.hardestMini.style.setProperty('--n', 3);
  }

  /* -----------------------------------------------------------------------
   *  Main board
   * --------------------------------------------------------------------- */
  function buildMainBoard() {
    const board = ui.board;
    if (!board) return;
    const n = state.size;
    board.classList.toggle('size-4', n === 4);
    board.innerHTML = '';
    board.style.setProperty('--n', n);
    board.style.setProperty('--gap', n === 3 ? '8px' : '6px');

    const grid = document.createElement('div');
    grid.className = 'board-grid';
    for (let i = 0; i < n * n; i += 1) {
      const slot = document.createElement('div');
      slot.className = 'board-slot';
      grid.appendChild(slot);
    }

    const layer = document.createElement('div');
    layer.className = 'tile-layer';
    state.tileEls = new Map();

    for (let v = 1; v < n * n; v += 1) {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'tile';
      tile.dataset.value = String(v);
      tile.setAttribute('aria-label', '数字 ' + v);
      const face = document.createElement('span');
      face.className = 'tile-face';
      face.textContent = String(v);
      tile.appendChild(face);
      layer.appendChild(tile);
      state.tileEls.set(v, tile);
    }

    board.appendChild(grid);
    board.appendChild(layer);

    // The board may already have a measurable width at this point (the usual
    // case).  Do a synchronous pass as well as the rAF pass so a demo that
    // starts immediately cannot race the initial tile layout.
    layoutTiles();
    requestAnimationFrame(layoutTiles);

    requestAnimationFrame(function () {
      layoutTiles();
      applyBoard(state.current, {
        animate: false,
        highlight: null
      });
    });
  }

  function layoutTiles() {
    const board = ui.board;
    if (!board) return;
    const layer = $('.tile-layer', board);
    if (!layer || !layer.clientWidth) return;
    const n = state.size;
    const gap = n === 3 ? 8 : 6;
    const width = layer.clientWidth;
    const height = layer.clientHeight;
    const tileSize = (width - gap * (n - 1)) / n;
    state.tileSize = tileSize;
    state.gap = gap;
    if (!tileSize || tileSize < 4) return;
    state.tileEls.forEach(function (el) {
      el.style.width = tileSize + 'px';
      el.style.height = Math.min(tileSize, height) + 'px';
    });
    applyBoard(state.current, { animate: false, highlight: null });
  }

  function applyBoard(puzzle, opts) {
    const o = opts || {};
    const n = state.size;
    const gap = state.gap;
    let tileSize = state.tileSize;
    if (!tileSize && !state.layouting) {
      state.layouting = true;
      layoutTiles();
      state.layouting = false;
      tileSize = state.tileSize;
    }
    if (!tileSize) {
      if (state.layoutRetries < 40) {
        state.layoutRetries += 1;
        requestAnimationFrame(function () { applyBoard(puzzle, opts); });
      }
      return;
    }
    state.layoutRetries = 0;
    const board = ui.board;
    if (!board) return;
    if (o.animate === false) {
      board.classList.add('no-anim');
      requestAnimationFrame(function () {
        setTimeout(function () { board.classList.remove('no-anim'); }, 30);
      });
    }
    for (let v = 1; v < n * n; v += 1) {
      const idx = puzzle.indexOf(v);
      const r = Math.floor(idx / n);
      const c = idx % n;
      const el = state.tileEls.get(v);
      if (!el) continue;
      el.style.transform = 'translate3d(' + (c * (tileSize + gap)) + 'px,' + (r * (tileSize + gap)) + 'px,0)';
      el.classList.toggle('correct', idx === v - 1);
      el.classList.remove('just-moved');
      if (o.highlight === v) {
        el.classList.add('just-moved');
        setTimeout(function () {
          el.classList.remove('just-moved');
        }, 520);
      }
    }
    board.classList.toggle('solved', core.isGoal(puzzle));
    updateMoveCounter();
    updateBoardHint();
  }

  function updateMoveCounter() {
    if (!ui.moveCount) return;
    let count = state.manualMoves;
    if (state.activeTab === 'trace' && state.traceFrames.length) {
      const frame = state.traceFrames[state.traceIndex];
      count = frame ? frame.g : 0;
    } else if (state.result && state.result.success && state.result.path[state.pathIndex]) {
      count = state.pathIndex;
    }
    ui.moveCount.textContent = pad2(count);
  }

  function updateBoardHint() {
    if (!ui.boardHint) return;
    if (state.activeTab === 'trace' && state.traceFrames.length) {
      const frame = state.traceFrames[state.traceIndex];
      ui.boardHint.textContent = frame
        ? '搜索回放：第 ' + frame.index + ' 个扩展节点，当前深度 g = ' + frame.g + '。'
        : '搜索回放：拖动下方进度条查看扩展顺序。';
      return;
    }
    if (core.isGoal(state.current)) {
      ui.boardHint.textContent = '目标状态已达成。可以回放解法，或再随机一题。';
    } else if (state.playing) {
      ui.boardHint.textContent = '正在演示解法路径，可随时暂停或拖动进度。';
    } else if (state.result && state.result.success) {
      ui.boardHint.textContent = '已找到解。播放旁边的步骤条，观察每一步如何逼近目标。';
    } else {
      ui.boardHint.textContent = '点击空格相邻的数字，或使用方向键移动。';
    }
  }

  /* -----------------------------------------------------------------------
   *  Status and meta
   * --------------------------------------------------------------------- */
  function refreshMeta() {
    const n = state.size;
    const analysis = core.analyzeSolvability(state.current, n);
    if (ui.sizeLabel) ui.sizeLabel.textContent = n + ' × ' + n + ' ' + (n === 3 ? '八数码' : '十五数码');
    if (ui.solvableChip) {
      ui.solvableChip.className = 'chip ' + (analysis.solvable ? 'chip-green' : 'chip-red');
      ui.solvableChip.innerHTML = '<svg class="icon"><use href="#' + (analysis.solvable ? 'i-check' : 'i-warning') + '"></use></svg>' +
        (analysis.solvable ? '可解' : '不可解');
    }
    if (ui.solvabilityHint) {
      ui.solvabilityHint.className = 'hint ' + (analysis.solvable ? 'ok' : 'warn');
      ui.solvabilityHint.textContent = '逆序数 ' + analysis.inversions + '（' +
        (analysis.parity === 'even' ? '偶数' : '奇数') + '），' + analysis.rule + '。';
    }
    if (ui.goalMini) {
      ui.goalMini.style.gridTemplateColumns = 'repeat(' + n + ', 1fr)';
    }
    const top = $('.ruler-top');
    const left = $('.ruler-left');
    if (top && left) {
      top.innerHTML = '';
      left.innerHTML = '';
      for (let i = 0; i < n; i += 1) {
        const a = document.createElement('span');
        a.textContent = String.fromCharCode(97 + i);
        top.appendChild(a);
        const b = document.createElement('span');
        b.textContent = String(i + 1);
        left.appendChild(b);
      }
    }
    if (ui.metricStatus && !state.result) {
      ui.metricStatus.className = 'chip chip-neutral';
      ui.metricStatus.textContent = '未运行';
    }
  }

  /* -----------------------------------------------------------------------
   *  Metrics / path / trace rendering
   * --------------------------------------------------------------------- */
  function clearMetrics() {
    ui.mExpanded.textContent = '—';
    ui.mGenerated.textContent = '—';
    ui.mTime.textContent = '—';
    ui.mMemory.textContent = '—';
    ui.mPath.textContent = '—';
    ui.mFrontier.textContent = '—';
    ui.metricStatus.className = 'chip chip-neutral';
    ui.metricStatus.textContent = '未运行';
    ui.metricNote.textContent = '运行一次搜索，查看算法的完整开销。';
  }

  function renderPathUI(result) {
    const steps = pathSteps(result);
    const max = steps === null ? 0 : steps;
    state.pathIndex = 0;
    if (ui.pathLength) ui.pathLength.textContent = steps === null ? '—' : String(steps);
    if (ui.pathKind) {
      const optimal = result && result.success && core.ALGO_INFO[result.algorithm] && core.ALGO_INFO[result.algorithm].optimal;
      ui.pathKind.textContent = result && result.success ? (optimal ? '最短解' : '找到解') : '未完成';
    }
    if (ui.pathAlgo) {
      if (!result) {
        ui.pathAlgo.textContent = '尚未运行算法';
      } else {
        ui.pathAlgo.textContent = result.algorithmLabel + (result.heuristicLabel ? ' · ' + result.heuristicLabel : '');
      }
    }
    if (ui.pathSlider) {
      ui.pathSlider.max = String(max);
      ui.pathSlider.value = '0';
      ui.pathSlider.disabled = max === 0;
      setRangeFill(ui.pathSlider, 0, max);
    }
    renderPathTicks(max);
    if (ui.playPath) ui.playPath.disabled = max === 0;
    if (ui.prevStep) ui.prevStep.disabled = max === 0;
    if (ui.nextStep) ui.nextStep.disabled = max === 0;
    if (ui.playbackStatus) {
      if (!result) ui.playbackStatus.textContent = '等待搜索';
      else if (result.success) ui.playbackStatus.textContent = '已找到 ' + steps + ' 步解 · 点击播放';
      else if (result.status === 'unsolvable') ui.playbackStatus.textContent = '当前局面不可解';
      else if (result.status === 'limit') ui.playbackStatus.textContent = '达到资源上限';
      else ui.playbackStatus.textContent = '未找到解';
    }
  }

  function renderPathTicks(max) {
    if (!ui.pathTicks) return;
    ui.pathTicks.replaceChildren();
    for (let i = 1; i <= max; i += 1) {
      const tick = document.createElement('button');
      tick.type = 'button';
      tick.className = 'path-tick';
      tick.title = '第 ' + i + ' 步';
      tick.setAttribute('aria-label', '跳到第 ' + i + ' 步');
      tick.addEventListener('click', function () {
        stopPlayback();
        setPathIndex(i, true);
      });
      ui.pathTicks.appendChild(tick);
    }
    updatePathProgress(0);
  }

  function updatePathProgress(index) {
    if (!ui.pathTicks) return;
    const ticks = $$('.path-tick', ui.pathTicks);
    ticks.forEach(function (tick, i) {
      tick.classList.toggle('passed', i + 1 <= index);
      tick.classList.toggle('active', i + 1 === index);
    });
    if (ui.pathSlider) {
      ui.pathSlider.value = String(index);
      setRangeFill(ui.pathSlider, index, Number(ui.pathSlider.max));
    }
  }

  function setRangeFill(el, value, max) {
    const pct = max > 0 ? (value / max) * 100 : 0;
    el.style.setProperty('--fill', pct + '%');
  }

  function setPathIndex(index, animate) {
    if (!state.result || !state.result.success) return;
    const max = Math.max(0, state.result.path.length - 1);
    const i = Math.max(0, Math.min(max, index));
    const before = state.pathIndex;
    state.pathIndex = i;
    state.current = state.result.path[i].slice();
    const move = i > 0 && state.result.moves[i - 1] ? state.result.moves[i - 1] : null;
    applyBoard(state.result.path[i], {
      animate: animate !== false,
      highlight: move && i !== before ? move.tile : null
    });
    updatePathProgress(i);
    if (ui.playbackStatus) {
      ui.playbackStatus.textContent = i === max ? '演示完成 · ' + max + ' 步' : '步骤 ' + i + ' / ' + max;
    }
    updateBoardHint();
    if (i === max) {
      celebrateIfNeeded();
    }
  }

  function setTransportPlaying(playing) {
    if (!ui.playPath) return;
    ui.playPath.classList.toggle('playing', playing);
    const label = $('span', ui.playPath);
    if (label) label.textContent = playing ? '暂停' : '播放';
  }

  function stopPlayback() {
    state.playing = false;
    if (state.playTimer) {
      clearInterval(state.playTimer);
      state.playTimer = null;
    }
    if (!state.tracePlaying) setTransportPlaying(false);
  }

  function playPath() {
    if (!state.result || !state.result.success) {
      showToast('请先运行一次搜索。');
      return;
    }
    const max = state.result.path.length - 1;
    if (max === 0) return;
    if (state.playing) {
      stopPlayback();
      return;
    }
    stopTracePlayback();
    if (state.pathIndex >= max) {
      state.pathIndex = 0;
      state.current = state.result.path[0].slice();
      applyBoard(state.result.path[0], { animate: false });
      updatePathProgress(0);
    }
    state.playing = true;
    setTransportPlaying(true);
    state.playTimer = setInterval(function () {
      if (!state.playing) return;
      if (state.pathIndex >= max) {
        stopPlayback();
        return;
      }
      setPathIndex(state.pathIndex + 1, true);
    }, Math.max(100, 430 / state.speed));
  }

  function stepPath(delta) {
    if (!state.result || !state.result.success) return;
    stopPlayback();
    stopTracePlayback();
    setPathIndex(state.pathIndex + delta, true);
  }

  function stopTracePlayback() {
    state.tracePlaying = false;
    if (state.traceTimer) {
      clearInterval(state.traceTimer);
      state.traceTimer = null;
    }
    if (!state.playing) setTransportPlaying(false);
  }

  function playTrace() {
    if (!state.traceFrames.length) {
      showToast('需要先运行一次搜索。');
      return;
    }
    if (state.tracePlaying) {
      stopTracePlayback();
      return;
    }
    stopPlayback();
    if (state.traceIndex >= state.traceFrames.length - 1) setTraceIndex(0);
    state.tracePlaying = true;
    setTransportPlaying(true);
    state.traceTimer = setInterval(function () {
      if (!state.tracePlaying) return;
      if (state.traceIndex >= state.traceFrames.length - 1) {
        stopTracePlayback();
        if (ui.playbackStatus) ui.playbackStatus.textContent = '回放结束 · ' + state.traceFrames.length + ' 帧';
        return;
      }
      setTraceIndex(state.traceIndex + 1);
      if (ui.playbackStatus) {
        ui.playbackStatus.textContent = '搜索回放 · 帧 ' + (state.traceIndex + 1) + ' / ' + state.traceFrames.length;
      }
    }, Math.max(100, 360 / state.speed));
  }

  function stepTrace(delta) {
    if (!state.traceFrames.length) return;
    stopTracePlayback();
    setTraceIndex(state.traceIndex + delta);
    if (ui.playbackStatus) {
      ui.playbackStatus.textContent = '搜索回放 · 帧 ' + (state.traceIndex + 1) + ' / ' + state.traceFrames.length;
    }
  }

  function renderTraceUI() {
    const frames = state.result && state.result.trace ? state.result.trace : [];
    state.traceFrames = frames;
    state.traceIndex = 0;
    if (ui.traceSlider) {
      ui.traceSlider.max = String(Math.max(0, frames.length - 1));
      ui.traceSlider.value = '0';
      ui.traceSlider.disabled = frames.length === 0;
      setRangeFill(ui.traceSlider, 0, Math.max(0, frames.length - 1));
    }
    if (ui.traceStrip) {
      ui.traceStrip.replaceChildren();
      if (!frames.length) {
        const empty = document.createElement('span');
        empty.className = 'hint';
        empty.textContent = '运行一次搜索后，这里会显示抽样轨迹。';
        ui.traceStrip.appendChild(empty);
      } else {
        const picks = sampleIndices(frames.length, 24);
        picks.forEach(function (frameIndex) {
          const frame = frames[frameIndex];
          const thumb = document.createElement('button');
          thumb.type = 'button';
          thumb.className = 'trace-thumb';
          thumb.title = '第 ' + frame.index + ' 个扩展节点';
          thumb.dataset.index = String(frameIndex);
          const mini = document.createElement('span');
          mini.className = 'mini-grid';
          mini.style.setProperty('--n', state.size);
          for (let i = 0; i < frame.s.length; i += 1) {
            const c = document.createElement('span');
            c.className = 'mini-cell' + (frame.s[i] === 0 ? ' blank' : '');
            if (frame.s[i] !== 0) c.textContent = frame.s[i];
            mini.appendChild(c);
          }
          thumb.appendChild(mini);
          thumb.addEventListener('click', function () {
            setTraceIndex(frameIndex);
          });
          ui.traceStrip.appendChild(thumb);
        });
      }
    }
    setTraceIndex(0);
  }

  function sampleIndices(total, count) {
    if (total <= count) {
      return Array.from({ length: total }, function (_, i) { return i; });
    }
    const out = [];
    for (let i = 0; i < count; i += 1) {
      out.push(Math.round((i / (count - 1)) * (total - 1)));
    }
    return Array.from(new Set(out));
  }

  function setTraceIndex(index) {
    const frames = state.traceFrames;
    if (!frames.length) {
      if (ui.traceFrame) ui.traceFrame.textContent = '—';
      return;
    }
    const i = Math.max(0, Math.min(frames.length - 1, index));
    state.traceIndex = i;
    const frame = frames[i];
    state.current = frame.s.slice();
    applyBoard(frame.s, { animate: false });
    renderMini(ui.traceBoard, frame.s, state.size);
    if (ui.traceFrame) ui.traceFrame.textContent = '#' + frame.index;
    if (ui.traceG) ui.traceG.textContent = frame.g;
    if (ui.traceH) ui.traceH.textContent = frame.h;
    if (ui.traceF) ui.traceF.textContent = frame.f;
    if (ui.traceSlider) {
      ui.traceSlider.value = String(i);
      setRangeFill(ui.traceSlider, i, Number(ui.traceSlider.max));
    }
    $$('.trace-thumb', ui.traceStrip).forEach(function (thumb) {
      thumb.classList.toggle('active', Number(thumb.dataset.index) === i);
    });
    if (state.activeTab === 'trace' && ui.playbackStatus) {
      ui.playbackStatus.textContent = '搜索回放 · 帧 ' + (i + 1) + ' / ' + frames.length;
    }
  }

  function updateResultUI(result) {
    if (!result) {
      clearMetrics();
      renderPathUI(null);
      renderTraceUI();
      return;
    }
    ui.mExpanded.textContent = fmtNumber(result.nodesExpanded);
    ui.mGenerated.textContent = fmtNumber(result.nodesGenerated);
    ui.mTime.textContent = fmtMs(result.timeMs);
    ui.mMemory.textContent = fmtMemory(result.memoryBytes);
    ui.mPath.textContent = result.success ? String(pathSteps(result)) : '—';
    ui.mFrontier.textContent = fmtNumber(result.maxFrontier);
    ui.metricStatus.className = 'chip ' + (result.success ? 'chip-green' : (result.status === 'unsolvable' ? 'chip-red' : 'chip-amber'));
    ui.metricStatus.textContent = result.success ? '完成' : (result.status === 'unsolvable' ? '无解' : '超限');
    if (result.success) {
      const optimal = core.ALGO_INFO[result.algorithm] && core.ALGO_INFO[result.algorithm].optimal;
      ui.metricNote.textContent = (optimal ? '已找到最短解。' : '已找到一条可行解，但不保证最短。') +
        ' 内存为根据访问表与前沿规模的结构估算。';
    } else {
      ui.metricNote.textContent = result.message || '搜索未完成，尝试提高资源上限。';
    }
    renderPathUI(result);
    renderTraceUI();
    if (result.success) {
      applyBoard(result.path[0], { animate: false });
      updateMoveCounter();
    }
    updateBoardHint();
  }

  /* -----------------------------------------------------------------------
   *  Puzzle lifecycle
   * --------------------------------------------------------------------- */
  function setPuzzle(next, n, opts) {
    const o = opts || {};
    if (n) state.size = n;
    state.goal = core.goalState(state.size);
    state.initial = next.slice();
    state.current = next.slice();
    state.result = null;
    state.pathIndex = 0;
    state.manualMoves = 0;
    state.celebrated = '';
    state.traceFrames = [];
    state.benchmarkVersion += 1;
    stopPlayback();
    stopTracePlayback();
    stopReplay();
    if (state.activeTab !== 'path') activateTab('path');
    buildMainBoard();
    renderGoalMini();
    refreshMeta();
    clearMetrics();
    renderPathUI(null);
    renderTraceUI();
    updateBoardHint();
    if (o.updateHash !== false) updateHash();
    if (o.scroll) {
      document.getElementById('solver').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function setCurrent(next, opts) {
    state.current = next.slice();
    applyBoard(state.current, opts || {});
    refreshMeta();
  }

  // The board element is reused when a new puzzle is generated; bind this
  // delegated listener only once in init().  Adding it inside
  // buildMainBoard() would stack one listener per generated puzzle, so a
  // single click could move a tile and immediately move it back.
  function handleBoardClick(event) {
    const tile = event.target.closest('.tile');
    if (!tile) return;
    tryMoveValue(Number(tile.dataset.value));
  }

  function tryMoveValue(value) {
    if (state.busy) return;
    const n = state.size;
    const blank = state.current.indexOf(0);
    const tileIndex = state.current.indexOf(value);
    if (tileIndex < 0) return;
    const br = Math.floor(blank / n);
    const bc = blank % n;
    const tr = Math.floor(tileIndex / n);
    const tc = tileIndex % n;
    const distance = Math.abs(br - tr) + Math.abs(bc - tc);
    if (distance !== 1) {
      showToast('数字 ' + value + ' 不在空格旁边。');
      return;
    }
    stopPlayback();
    stopTracePlayback();
    if (state.result) {
      state.result = null;
      clearMetrics();
      renderPathUI(null);
      renderTraceUI();
      if (state.activeTab !== 'path') activateTab('path');
      showToast('已切换为手动模式，搜索统计已清空。');
    }
    const next = state.current.slice();
    next[blank] = value;
    next[tileIndex] = 0;
    state.manualMoves += 1;
    setCurrent(next, { animate: true, highlight: value });
    if (core.isGoal(next)) {
      burstConfetti();
      if (ui.playbackStatus) ui.playbackStatus.textContent = '手动复原成功';
    }
    updateHash();
  }

  function moveBlank(direction) {
    const n = state.size;
    const blank = state.current.indexOf(0);
    const r = Math.floor(blank / n);
    const c = blank % n;
    const deltas = {
      up: [-1, 0],
      down: [1, 0],
      left: [0, -1],
      right: [0, 1]
    };
    const d = deltas[direction];
    if (!d) return;
    const nr = r + d[0];
    const nc = c + d[1];
    if (nr < 0 || nr >= n || nc < 0 || nc >= n) return;
    const value = state.current[nr * n + nc];
    if (value !== 0) tryMoveValue(value);
  }

  function generateRandom(scroll) {
    const n = state.size;
    let next;
    if (n === 3) {
      next = core.randomSolvable(3);
    } else {
      next = core.scramble(4, 12);
      if (core.isGoal(next)) next = core.scramble(4, 14);
    }
    setPuzzle(next, n, { scroll: scroll, updateHash: true });
    if (scroll) showToast('已生成新的可解题目。');
  }

  function generateUnsolvable() {
    const n = state.size;
    setPuzzle(core.randomUnsolvable(n), n, { updateHash: true });
    showToast('已载入无解局面：逆序数奇偶性不满足。');
  }

  function resetPuzzle() {
    stopPlayback();
    state.current = state.initial.slice();
    state.manualMoves = 0;
    state.celebrated = '';
    applyBoard(state.current, { animate: false });
    refreshMeta();
    if (state.result && state.result.success) {
      state.pathIndex = 0;
      updatePathProgress(0);
      if (ui.playbackStatus) ui.playbackStatus.textContent = '已回到初始局面 · ' + pathSteps(state.result) + ' 步解';
    }
    updateBoardHint();
  }

  /* -----------------------------------------------------------------------
   *  Search
   * --------------------------------------------------------------------- */
  function currentAlgorithm() {
    return ui.algoSelect.value;
  }
  function currentHeuristic() {
    return ui.heuristicSelect.value;
  }

  function updateAlgoUI() {
    const algo = currentAlgorithm();
    const info = core.ALGO_INFO[algo] || core.ALGO_INFO.astar;
    const usesHeuristic = algo === 'astar' || algo === 'greedy' || algo === 'ida';
    if (ui.heuristicField) ui.heuristicField.hidden = !usesHeuristic;
    if (ui.algoDesc) ui.algoDesc.textContent = info.desc;
    if (ui.heuristicDesc) {
      const h = core.HEURISTIC_INFO[currentHeuristic()] || core.HEURISTIC_INFO.manhattan;
      ui.heuristicDesc.textContent = h.desc;
    }
  }

  async function runSolve(options) {
    const o = options || {};
    if (state.busy) return null;
    stopPlayback();
    stopTracePlayback();
    stopReplay();
    state.busy = true;
    state.result = null;
    state.celebrated = '';
    clearMetrics();
    renderPathUI(null);
    renderTraceUI();
    setSolveLoading(true);

    // Solving starts from the state currently shown on the board.  It also
    // becomes the new "initial" state, so Reset returns to the puzzle the
    // user actually searched.
    if (!sameState(state.current, state.initial)) {
      state.initial = state.current.slice();
      state.manualMoves = 0;
      updateHash();
    }
    const start = state.current.slice();
    const n = state.size;
    const algo = currentAlgorithm();
    const heuristic = currentHeuristic();
    const maxNodes = Number(ui.limitSelect.value) || (n === 3 ? 650000 : 1500000);
    const maxMs = Number(ui.timeSelect.value) || (n === 3 ? 9000 : 16000);

    if (ui.playbackStatus) ui.playbackStatus.textContent = '搜索中…';
    await sleep(35);

    let result;
    try {
      result = core.solve(start, n, algo, {
        heuristic: heuristic,
        maxNodes: maxNodes,
        maxMs: maxMs
      });
    } catch (error) {
      result = {
        algorithm: algo,
        algorithmLabel: (core.ALGO_INFO[algo] || {}).label || algo,
        heuristic: heuristic,
        heuristicLabel: core.heuristicLabel(heuristic),
        size: n,
        status: 'error',
        success: false,
        message: '搜索过程出现异常：' + (error && error.message ? error.message : String(error)),
        path: [],
        moves: [],
        nodesExpanded: 0,
        nodesGenerated: 0,
        maxFrontier: 0,
        timeMs: 0,
        memoryBytes: 0,
        trace: [],
        traceTotal: 0,
        analysis: core.analyzeSolvability(start, n)
      };
    }

    state.result = result;
    state.pathIndex = 0;
    updateResultUI(result);
    setSolveLoading(false);
    state.busy = false;

    if (result.success) {
      if (!o.silent) showToast('搜索完成：' + pathSteps(result) + ' 步，扩展 ' + fmtNumber(result.nodesExpanded) + ' 个节点。');
      if (o.autoPlay) {
        setTimeout(function () {
          if (state.result === result) playPath();
        }, 420);
      }
    } else if (result.status === 'unsolvable') {
      if (!o.silent) showToast('该局面无解，已由逆序数判定直接返回。');
    } else {
      if (!o.silent) showToast(result.message || '搜索未完成。');
    }
    return result;
  }

  function setSolveLoading(loading) {
    if (!ui.solveBtn) return;
    ui.solveBtn.classList.toggle('loading', loading);
    const label = $('.solve-label', ui.solveBtn);
    if (label) label.textContent = loading ? '正在搜索…' : '开始搜索';
  }

  /* -----------------------------------------------------------------------
   *  Tabs
   * --------------------------------------------------------------------- */
  function activateTab(name) {
    state.activeTab = name;
    const isPath = name === 'path';
    stopPlayback();
    stopTracePlayback();
    $('#tabPath').classList.toggle('active', isPath);
    $('#tabTrace').classList.toggle('active', !isPath);
    $('#tabPath').setAttribute('aria-selected', String(isPath));
    $('#tabTrace').setAttribute('aria-selected', String(!isPath));
    $('#pathView').hidden = !isPath;
    $('#traceView').hidden = isPath;
    if (!isPath) {
      if (state.result && !state.traceFrames.length) renderTraceUI();
      if (state.traceFrames.length) setTraceIndex(0);
      if (ui.playPath) ui.playPath.disabled = state.traceFrames.length === 0;
      if (ui.playbackStatus) {
        ui.playbackStatus.textContent = state.traceFrames.length
          ? '搜索回放 · 帧 1 / ' + state.traceFrames.length
          : '暂无搜索轨迹';
      }
    } else {
      if (ui.playPath) ui.playPath.disabled = !(state.result && state.result.success);
      if (state.result && state.result.success) {
        setPathIndex(state.pathIndex, false);
      }
      if (ui.playbackStatus) {
        if (state.result && state.result.success) {
          ui.playbackStatus.textContent = '已找到 ' + pathSteps(state.result) + ' 步解 · 点击播放';
        } else {
          ui.playbackStatus.textContent = state.result ? '本次搜索未完成' : '等待搜索';
        }
      }
    }
  }

  function toggleTransport() {
    if (state.activeTab === 'trace') playTrace();
    else playPath();
  }

  /* -----------------------------------------------------------------------
   *  Replay dialog
   * --------------------------------------------------------------------- */
  function openReplay() {
    if (!state.traceFrames.length) {
      showToast('需要先运行一次搜索，才有轨迹可以回放。');
      return;
    }
    state.replayIndex = 0;
    stopReplay();
    if (ui.replayTitle) {
      ui.replayTitle.textContent = '搜索回放 · ' + state.result.algorithmLabel +
        (state.result.heuristicLabel ? ' / ' + state.result.heuristicLabel : '');
    }
    if (ui.replaySlider) {
      ui.replaySlider.max = String(state.traceFrames.length - 1);
      ui.replaySlider.value = '0';
      setRangeFill(ui.replaySlider, 0, state.traceFrames.length - 1);
    }
    if (ui.replayFilm) {
      ui.replayFilm.replaceChildren();
      const picks = sampleIndices(state.traceFrames.length, 36);
      picks.forEach(function (frameIndex) {
        const frame = state.traceFrames[frameIndex];
        const thumb = document.createElement('button');
        thumb.type = 'button';
        thumb.className = 'replay-thumb';
        thumb.dataset.index = String(frameIndex);
        const mini = document.createElement('span');
        mini.className = 'mini-grid';
        mini.style.setProperty('--n', state.size);
        for (let i = 0; i < frame.s.length; i += 1) {
          const c = document.createElement('span');
          c.className = 'mini-cell' + (frame.s[i] === 0 ? ' blank' : '');
          if (frame.s[i] !== 0) c.textContent = frame.s[i];
          mini.appendChild(c);
        }
        thumb.appendChild(mini);
        thumb.addEventListener('click', function () {
          stopReplay();
          setReplayIndex(frameIndex);
        });
        ui.replayFilm.appendChild(thumb);
      });
    }
    setReplayIndex(0);
    if (typeof ui.replayDialog.showModal === 'function') {
      ui.replayDialog.showModal();
    } else {
      ui.replayDialog.setAttribute('open', '');
    }
  }

  function setReplayIndex(index) {
    const frames = state.traceFrames;
    if (!frames.length) return;
    const i = Math.max(0, Math.min(frames.length - 1, index));
    state.replayIndex = i;
    const frame = frames[i];
    renderMini(ui.replayBoard, frame.s, state.size);
    if (ui.replaySide) ui.replaySide.textContent = frame.side === 'backward' ? 'BACKWARD' : 'FORWARD';
    if (ui.replayNode) ui.replayNode.textContent = '#' + frame.index;
    if (ui.replayG) ui.replayG.textContent = frame.g;
    if (ui.replayH) ui.replayH.textContent = frame.h;
    if (ui.replayF) ui.replayF.textContent = frame.f;
    if (ui.replaySlider) {
      ui.replaySlider.value = String(i);
      setRangeFill(ui.replaySlider, i, Number(ui.replaySlider.max));
    }
    $$('.replay-thumb', ui.replayFilm).forEach(function (thumb) {
      thumb.classList.toggle('active', Number(thumb.dataset.index) === i);
    });
  }

  function stopReplay() {
    state.replayPlaying = false;
    if (state.replayTimer) {
      clearInterval(state.replayTimer);
      state.replayTimer = null;
    }
    if (ui.replayPlay) {
      ui.replayPlay.classList.remove('playing');
      const label = $('span', ui.replayPlay);
      if (label) label.textContent = '播放';
    }
  }

  function toggleReplay() {
    if (!state.traceFrames.length) return;
    if (state.replayPlaying) {
      stopReplay();
      return;
    }
    if (state.replayIndex >= state.traceFrames.length - 1) {
      state.replayIndex = 0;
      setReplayIndex(0);
    }
    state.replayPlaying = true;
    ui.replayPlay.classList.add('playing');
    const label = $('span', ui.replayPlay);
    if (label) label.textContent = '暂停';
    state.replayTimer = setInterval(function () {
      if (!state.replayPlaying) return;
      if (state.replayIndex >= state.traceFrames.length - 1) {
        stopReplay();
        return;
      }
      setReplayIndex(state.replayIndex + 1);
    }, 360);
  }

  /* -----------------------------------------------------------------------
   *  Benchmark
   * --------------------------------------------------------------------- */
  function benchmarkStatus(result) {
    if (!result) return { text: '—', cls: '' };
    if (result.status === 'solved') return { text: '完成', cls: 'status-solved' };
    if (result.status === 'unsolvable') return { text: '无解', cls: 'status-unsolvable' };
    if (result.status === 'limit') return { text: '达上限', cls: 'status-limit' };
    return { text: '未完成', cls: 'status-nosolution' };
  }

  async function runBenchmark(options) {
    if (state.benchmarkBusy) return;
    const o = options || {};
    state.benchmarkBusy = true;
    const version = ++state.benchmarkVersion;
    const n = state.size;
    const start = state.initial.slice();
    const btn = $('#runBenchmark');
    if (btn) {
      btn.disabled = true;
      btn.style.opacity = '0.55';
      btn.style.pointerEvents = 'none';
    }
    const releaseButton = function () {
      if (btn) {
        btn.disabled = false;
        btn.style.opacity = '';
        btn.style.pointerEvents = '';
      }
      state.benchmarkBusy = false;
    };
    if (ui.benchmarkState) ui.benchmarkState.textContent = '初始化…';
    if (ui.benchmarkBars) {
      ui.benchmarkBars.innerHTML = '';
      const loading = document.createElement('div');
      loading.className = 'bench-placeholder';
      loading.innerHTML = '<span class="placeholder-ring"></span><p>正在让算法依次运行，请稍候…</p>';
      ui.benchmarkBars.appendChild(loading);
    }
    const rows = [];
    let shortest = Infinity;

    for (let i = 0; i < BENCH_CONFIG.length; i += 1) {
      const cfg = BENCH_CONFIG[i];
      if (version !== state.benchmarkVersion) {
        releaseButton();
        return;
      }
      if (ui.benchmarkState) ui.benchmarkState.textContent = '运行 ' + cfg.label + ' (' + (i + 1) + '/' + BENCH_CONFIG.length + ')';
      await sleep(18);
      let result;
      try {
        result = core.solve(start, n, cfg.algo, {
          heuristic: cfg.heuristic || 'manhattan',
          maxNodes: 420000,
          maxMs: 5000
        });
      } catch (error) {
        result = {
          status: 'error',
          success: false,
          path: [],
          nodesExpanded: 0,
          nodesGenerated: 0,
          maxFrontier: 0,
          timeMs: 0,
          memoryBytes: 0,
          algorithm: cfg.algo,
          algorithmLabel: cfg.label,
          heuristicLabel: cfg.heuristic ? core.heuristicLabel(cfg.heuristic) : null,
          message: String(error)
        };
      }
      if (result.success) shortest = Math.min(shortest, pathSteps(result));
      rows.push({
        config: cfg,
        result: result
      });
    }

    if (version !== state.benchmarkVersion) {
      releaseButton();
      return;
    }
    state.benchmarkRows = rows;
    releaseButton();
    renderBenchmark(rows, shortest);
    if (o.scroll) {
      document.getElementById('benchmark').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function renderBenchmark(rows, shortest) {
    if (!ui.benchmarkBars) return;
    ui.benchmarkBars.replaceChildren();
    const maxLog = Math.max.apply(null, rows.map(function (row) {
      return Math.log10(Math.max(1, row.result.nodesExpanded) + 1);
    }).concat([1]));
    const sorted = rows.slice().sort(function (a, b) {
      const av = a.result.success ? 0 : 1;
      const bv = b.result.success ? 0 : 1;
      if (av !== bv) return av - bv;
      return a.result.nodesExpanded - b.result.nodesExpanded;
    });

    sorted.forEach(function (row) {
      const result = row.result;
      const isLimit = result.status === 'limit';
      const isFail = result.status === 'unsolvable' || result.status === 'error';
      const isBest = result.success && pathSteps(result) === shortest;
      const width = Math.max(3, Math.min(100, (Math.log10(Math.max(1, result.nodesExpanded) + 1) / maxLog) * 100));
      const item = document.createElement('div');
      item.className = 'bench-row' + (isLimit ? ' limit' : '') + (isFail ? ' fail' : '') + (isBest ? ' best' : '');
      const name = document.createElement('div');
      name.className = 'bench-name';
      const label = document.createElement('b');
      label.textContent = row.config.label;
      const sub = document.createElement('span');
      sub.textContent = row.config.sub;
      name.appendChild(label);
      name.appendChild(sub);

      const track = document.createElement('div');
      track.className = 'bench-track';
      const fill = document.createElement('span');
      fill.className = 'bench-fill';
      fill.style.width = '0%';
      track.appendChild(fill);

      const value = document.createElement('div');
      value.className = 'bench-value';
      value.innerHTML = '<b>' + fmtNumber(result.nodesExpanded) + '</b><br>' + fmtMs(result.timeMs);

      item.appendChild(name);
      item.appendChild(track);
      item.appendChild(value);
      ui.benchmarkBars.appendChild(item);
      // Set the final width immediately.  The CSS transition still animates
      // the growth, but the bar is never left invisible if a screenshot or a
      // background tab pauses requestAnimationFrame.
      fill.style.width = width + '%';
    });

    if (ui.benchmarkCaption) {
      const steps = shortest === Infinity ? '—' : shortest;
      ui.benchmarkCaption.textContent = state.size + ' × ' + state.size + ' · 最短 ' + steps + ' 步';
    }
    if (ui.benchmarkState) ui.benchmarkState.textContent = '完成 · ' + rows.length + ' 个算法';

    const tbody = $('#benchmarkTable tbody');
    if (!tbody) return;
    tbody.replaceChildren();
    rows.forEach(function (row) {
      const result = row.result;
      const status = benchmarkStatus(result);
      const tr = document.createElement('tr');
      if (result.success && pathSteps(result) === shortest) tr.className = 'best-row';
      const cells = [
        row.config.label,
        '<span class="table-status ' + status.cls + '">' + status.text + '</span>',
        fmtNumber(result.nodesExpanded),
        fmtMs(result.timeMs),
        fmtMemory(result.memoryBytes),
        result.success ? String(pathSteps(result)) : '—'
      ];
      cells.forEach(function (html, index) {
        const td = document.createElement('td');
        if (index === 1) td.innerHTML = html;
        else td.textContent = html;
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
  }

  /* -----------------------------------------------------------------------
   *  Manual input
   * --------------------------------------------------------------------- */
  function openEdit() {
    if (!ui.editDialog) return;
    ui.editError.textContent = '';
    ui.editGrid.style.gridTemplateColumns = 'repeat(' + state.size + ', 1fr)';
    ui.editGrid.replaceChildren();
    for (let i = 0; i < state.size * state.size; i += 1) {
      const input = document.createElement('input');
      input.className = 'edit-cell';
      input.type = 'text';
      input.inputMode = 'numeric';
      input.maxLength = 2;
      input.value = String(state.current[i]);
      input.setAttribute('aria-label', '第 ' + (i + 1) + ' 格');
      input.addEventListener('input', function () {
        input.value = input.value.replace(/[^0-9]/g, '').slice(0, 2);
      });
      ui.editGrid.appendChild(input);
    }
    if (typeof ui.editDialog.showModal === 'function') {
      ui.editDialog.showModal();
    } else {
      ui.editDialog.setAttribute('open', '');
    }
    setTimeout(function () {
      const first = $('.edit-cell', ui.editGrid);
      if (first) first.focus();
    }, 50);
  }

  function applyEdit() {
    const inputs = $$('.edit-cell', ui.editGrid);
    const values = inputs.map(function (input) { return Number(input.value); });
    const n = state.size;
    const expected = Array.from({ length: n * n }, function (_, i) { return i; });
    const sorted = values.slice().sort(function (a, b) { return a - b; });
    const valid = values.length === n * n &&
      sorted.every(function (v, i) { return v === expected[i]; });
    if (!valid) {
      ui.editError.textContent = '请输入 0–' + (n * n - 1) + '，且每个数字恰好出现一次。';
      return;
    }
    if (core.isGoal(values)) {
      ui.editError.textContent = '这已经是目标状态，换一个更有挑战性的局面吧。';
      return;
    }
    ui.editDialog.close();
    setPuzzle(values, n, { updateHash: true });
    showToast('已载入手动输入的局面。');
  }

  /* -----------------------------------------------------------------------
   *  URL / share
   * --------------------------------------------------------------------- */
  function encodePuzzle(puzzle, n) {
    return n + ',' + puzzle.join(',');
  }
  function decodePuzzle(raw) {
    if (!raw) return null;
    const parts = raw.split(',').map(Number);
    if (parts.length < 10) return null;
    const n = parts[0];
    if (n !== 3 && n !== 4) return null;
    const values = parts.slice(1);
    if (values.length !== n * n) return null;
    const sorted = values.slice().sort(function (a, b) { return a - b; });
    for (let i = 0; i < n * n; i += 1) {
      if (sorted[i] !== i) return null;
    }
    return { n: n, puzzle: values };
  }

  function updateHash() {
    if (!window.history || !window.history.replaceState) return;
    const raw = '#p=' + encodePuzzle(state.initial, state.size);
    window.history.replaceState(null, '', raw);
  }

  function restoreFromHash() {
    const hash = window.location.hash || '';
    if (!hash.startsWith('#p=')) return false;
    const decoded = decodePuzzle(hash.slice(3));
    if (!decoded) return false;
    state.size = decoded.n;
    state.goal = core.goalState(state.size);
    state.initial = decoded.puzzle.slice();
    state.current = decoded.puzzle.slice();
    return true;
  }

  async function copyShareLink() {
    const puzzle = state.result && state.result.success ? state.initial : state.current;
    const url = window.location.href.split('#')[0] + '#p=' + encodePuzzle(puzzle, state.size);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(url);
        showToast('局面链接已复制到剪贴板。');
      } else {
        const area = document.createElement('textarea');
        area.value = url;
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        area.remove();
        showToast('局面链接已复制到剪贴板。');
      }
    } catch (error) {
      showToast('复制失败，请直接从地址栏复制。');
    }
  }

  /* -----------------------------------------------------------------------
   *  Longest chain
   * --------------------------------------------------------------------- */
  function loadHardest(scroll) {
    state.size = 3;
    ui.algoSelect.value = 'astar';
    ui.heuristicSelect.value = 'linear';
    updateAlgoUI();
    setPuzzle(HARDEST, 3, { scroll: scroll !== false, updateHash: true });
    if (scroll !== false) showToast('已载入 31 步最长链局面。');
  }

  async function solveHardest() {
    loadHardest(false);
    ui.algoSelect.value = 'astar';
    ui.heuristicSelect.value = 'linear';
    updateAlgoUI();
    await sleep(30);
    document.getElementById('solver').scrollIntoView({ behavior: 'smooth', block: 'start' });
    await runSolve({ autoPlay: false });
  }

  /* -----------------------------------------------------------------------
   *  Confetti / toast
   * --------------------------------------------------------------------- */
  let toastTimer = null;
  function showToast(message) {
    if (!ui.toast) return;
    ui.toast.textContent = message;
    ui.toast.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      ui.toast.classList.remove('show');
    }, 2800);
  }

  function celebrateIfNeeded() {
    if (!state.result || !state.result.success) return;
    if (state.celebrated === state.result.algorithm + ':' + state.result.path.length) return;
    state.celebrated = state.result.algorithm + ':' + state.result.path.length;
    burstConfetti();
  }

  function burstConfetti() {
    if (!ui.confetti) return;
    const colors = ['#e46b4b', '#d4a44e', '#2e765f', '#9bd5b8', '#f4efe3'];
    for (let i = 0; i < 56; i += 1) {
      const piece = document.createElement('i');
      piece.className = 'confetti-piece';
      piece.style.left = (35 + Math.random() * 30) + '%';
      piece.style.background = colors[Math.floor(Math.random() * colors.length)];
      piece.style.setProperty('--drift', (Math.random() * 260 - 130) + 'px');
      piece.style.setProperty('--rot', (Math.random() * 900 - 450) + 'deg');
      piece.style.animationDelay = (Math.random() * 0.25) + 's';
      piece.style.width = (4 + Math.random() * 6) + 'px';
      piece.style.height = (7 + Math.random() * 8) + 'px';
      ui.confetti.appendChild(piece);
      setTimeout(function () { piece.remove(); }, 3000);
    }
  }

  /* -----------------------------------------------------------------------
   *  Sizing / keyboard / nav
   * --------------------------------------------------------------------- */
  function setSize(n) {
    if (n !== 3 && n !== 4) return;
    if (state.size === n) return;
    state.size = n;
    state.goal = core.goalState(n);
    if (n === 4) {
      state.limitSelectDefault = '1500000';
      ui.limitSelect.value = '1500000';
      ui.timeSelect.value = '16000';
      let next = core.scramble(4, 13);
      if (core.isGoal(next)) next = core.scramble(4, 15);
      setPuzzle(next, 4, { updateHash: true });
      showToast('已切换到 4×4 十五数码。搜索空间更大，建议使用 A* / IDA*。');
    } else {
      ui.limitSelect.value = '650000';
      ui.timeSelect.value = '9000';
      const next = core.randomSolvable(3);
      setPuzzle(next, 3, { updateHash: true });
      showToast('已切换回 3×3 八数码。');
    }
    $$('.size-toggle button').forEach(function (btn) {
      btn.classList.toggle('active', Number(btn.dataset.size) === n);
    });
    if (ui.benchmarkCaption) ui.benchmarkCaption.textContent = n + ' × ' + n + ' · 初始题面';
    if (ui.benchmarkBars) {
      ui.benchmarkBars.innerHTML = '<div class="bench-placeholder"><span class="placeholder-ring"></span><p>棋盘规模已改变，运行一次新的对比实验。</p></div>';
    }
    if (ui.benchmarkState) ui.benchmarkState.textContent = '等待运行';
  }

  function handleKeyboard(event) {
    const tag = (event.target && event.target.tagName) || '';
    if (/INPUT|SELECT|TEXTAREA/.test(tag)) return;
    if (ui.replayDialog && ui.replayDialog.open) return;
    if (ui.editDialog && ui.editDialog.open) return;
    const map = {
      ArrowUp: 'up',
      ArrowDown: 'down',
      ArrowLeft: 'left',
      ArrowRight: 'right'
    };
    if (map[event.key]) {
      event.preventDefault();
      moveBlank(map[event.key]);
    }
    if (event.key === ' ' && state.result && state.result.success) {
      event.preventDefault();
      toggleTransport();
    }
  }

  function setupNavObserver() {
    if (!('IntersectionObserver' in window)) return;
    const links = $$('.nav-link');
    const sections = ['solver', 'benchmark', 'longest', 'about'].map(function (id) {
      return document.getElementById(id);
    }).filter(Boolean);
    const observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        const id = entry.target.id;
        links.forEach(function (link) {
          link.classList.toggle('active', link.getAttribute('href') === '#' + id);
        });
      });
    }, { rootMargin: '-30% 0px -55% 0px', threshold: 0.01 });
    sections.forEach(function (section) { observer.observe(section); });
  }

  /* -----------------------------------------------------------------------
   *  Demo mode used for documentation screenshots
   * --------------------------------------------------------------------- */
  async function runDemo() {
    const params = new URLSearchParams(window.location.search);
    const demo = params.get('demo');
    if (!demo) return;
    if (demo === 'longest') {
      loadHardest(false);
      await sleep(40);
      const r = await runSolve({ silent: true });
      if (r && r.success) {
        setPathIndex(r.path.length - 1, false);
      }
      return;
    }
    if (demo === 'benchmark') {
      await runBenchmark({ scroll: false });
      return;
    }
    if (demo === 'unsolvable') {
      generateUnsolvable();
      return;
    }
    if (demo === 'four') {
      setSize(4);
      return;
    }
    const r = await runSolve({ silent: true });
    if (!r || !r.success) return;
    if (demo === 'solved') {
      setPathIndex(r.path.length - 1, false);
    } else if (demo === 'play') {
      setPathIndex(Math.min(11, r.path.length - 1), false);
    } else if (demo === 'trace') {
      activateTab('trace');
      await sleep(60);
      setTraceIndex(Math.floor(r.trace.length * 0.55));
    }
  }

  /* -----------------------------------------------------------------------
   *  Event wiring and init
   * --------------------------------------------------------------------- */
  function init() {
    const restored = restoreFromHash();
    if (!restored) {
      state.size = 3;
      state.initial = DEFAULT_3.slice();
      state.current = DEFAULT_3.slice();
    }
    state.goal = core.goalState(state.size);
    renderHero();
    renderHardestMini();
    buildMainBoard();
    ui.board.addEventListener('click', handleBoardClick);
    renderGoalMini();
    refreshMeta();
    clearMetrics();
    renderPathUI(null);
    renderTraceUI();
    updateAlgoUI();
    $$('.size-toggle button').forEach(function (btn) {
      btn.classList.toggle('active', Number(btn.dataset.size) === state.size);
    });
    if (!restored) updateHash();

    // Hero
    $('#heroRandom').addEventListener('click', function () {
      generateRandom(true);
    });

    // Generation
    $('#randomBtn').addEventListener('click', function () { generateRandom(false); });
    $('#unsolvableBtn').addEventListener('click', generateUnsolvable);
    $('#resetBoard').addEventListener('click', resetPuzzle);

    // Size
    $$('.size-toggle button').forEach(function (btn) {
      btn.addEventListener('click', function () { setSize(Number(btn.dataset.size)); });
    });

    // Algorithm
    ui.algoSelect.addEventListener('change', updateAlgoUI);
    ui.heuristicSelect.addEventListener('change', updateAlgoUI);

    // Search
    ui.solveBtn.addEventListener('click', function () { runSolve({ autoPlay: false }); });

    // Playback
    ui.playPath.addEventListener('click', toggleTransport);
    ui.prevStep.addEventListener('click', function () {
      if (state.activeTab === 'trace') stepTrace(-1);
      else stepPath(-1);
    });
    ui.nextStep.addEventListener('click', function () {
      if (state.activeTab === 'trace') stepTrace(1);
      else stepPath(1);
    });
    ui.pathSlider.addEventListener('input', function () {
      stopPlayback();
      setPathIndex(Number(ui.pathSlider.value), true);
    });
    $$('.speed-group button').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.speed = Number(btn.dataset.speed);
        $$('.speed-group button').forEach(function (b) { b.classList.toggle('active', b === btn); });
        if (state.playing) {
          stopPlayback();
          playPath();
        }
      });
    });

    // Tabs
    $('#tabPath').addEventListener('click', function () { activateTab('path'); });
    $('#tabTrace').addEventListener('click', function () { activateTab('trace'); });
    ui.traceSlider.addEventListener('input', function () {
      setTraceIndex(Number(ui.traceSlider.value));
    });

    // Replay dialog
    $('#openReplay').addEventListener('click', openReplay);
    ui.replayPlay.addEventListener('click', toggleReplay);
    $('#replayPrev').addEventListener('click', function () { stopReplay(); setReplayIndex(state.replayIndex - 1); });
    $('#replayNext').addEventListener('click', function () { stopReplay(); setReplayIndex(state.replayIndex + 1); });
    ui.replaySlider.addEventListener('input', function () {
      stopReplay();
      setReplayIndex(Number(ui.replaySlider.value));
    });
    $$('[data-close="replayDialog"]').forEach(function (btn) {
      btn.addEventListener('click', function () { stopReplay(); ui.replayDialog.close(); });
    });
    ui.replayDialog.addEventListener('close', stopReplay);
    ui.replayDialog.addEventListener('click', function (event) {
      if (event.target === ui.replayDialog) {
        stopReplay();
        ui.replayDialog.close();
      }
    });

    // Benchmark
    $('#runBenchmark').addEventListener('click', function () { runBenchmark({ scroll: false }); });

    // Longest chain
    $('#loadHardest').addEventListener('click', function () { loadHardest(true); });
    $('#solveHardest').addEventListener('click', solveHardest);

    // Edit dialog
    $('#editBtn').addEventListener('click', openEdit);
    $('#applyEdit').addEventListener('click', applyEdit);
    $('#fillGoal').addEventListener('click', function () {
      const inputs = $$('.edit-cell', ui.editGrid);
      state.goal.forEach(function (v, i) {
        if (inputs[i]) inputs[i].value = String(v);
      });
      ui.editError.textContent = '';
    });
    $$('[data-close="editDialog"]').forEach(function (btn) {
      btn.addEventListener('click', function () { ui.editDialog.close(); });
    });
    ui.editDialog.addEventListener('click', function (event) {
      if (event.target === ui.editDialog) ui.editDialog.close();
    });

    // Share
    $('#shareBtn').addEventListener('click', copyShareLink);

    // Keyboard
    document.addEventListener('keydown', handleKeyboard);

    // Resize
    if ('ResizeObserver' in window) {
      const ro = new ResizeObserver(function () { layoutTiles(); });
      ro.observe(ui.board);
    } else {
      window.addEventListener('resize', layoutTiles);
    }
    window.addEventListener('load', layoutTiles, { once: true });
    setTimeout(layoutTiles, 80);
    setTimeout(layoutTiles, 350);

    setupNavObserver();
    markBoot('ready');

    // A populated comparison table makes the first visit immediately useful.
    // Demo/screenshot pages opt out so their state stays deterministic.
    const params = new URLSearchParams(window.location.search);
    if (!params.get('demo') && !params.get('nobench') && state.size === 3) {
      setTimeout(function () {
        if (!state.benchmarkBusy && !state.busy && !state.result) {
          runBenchmark({ scroll: false });
        }
      }, 1250);
    }

    // Screenshot / demo query (e.g. ?demo=solved)
    runDemo().catch(function (error) {
      markBoot('error: ' + error.message);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
