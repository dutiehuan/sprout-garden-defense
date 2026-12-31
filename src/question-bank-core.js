// Load before study.js. Study owns canonical choices, validation, the notebook and the save log.
const QuestionBank = (() => {
  'use strict';
  const commonJS = typeof module !== 'undefined' && typeof require === 'function';
  const legacy = commonJS ? require('./question-bank-legacy') : QuestionBankLegacy;
  const additions = commonJS ?
    [...require('./question-bank-cn'), ...require('./question-bank-math'), ...require('./question-bank-en')] :
    [...QuestionBankCN, ...QuestionBankMath, ...QuestionBankEN];
  const factors = {easy:[2, 1, .5], normal:[1, 1, 1], hard:[.5, 1, 2]};
  const stem = prompt => prompt.normalize('NFKC').toLowerCase().replace(/[\s。！？，、‘’“”!?.,]/gu, '');
  const stems = new WeakMap();
  function keyOf(q) {
    if (!stems.has(q)) stems.set(q, stem(q.prompt));
    return stems.get(q);
  }
  const blank = () => ({correct:0, wrong:0, lastAt:null, lastCorrect:null});

  // Only derived state. The saved log is the single source of truth, including on old installs.
  const indexes = new WeakMap();
  function remember(state, id) {
    const trail = state.trail;
    if (trail[trail.length - 1] === id) return;
    trail.push(id);
    if (trail.length > 24) trail.shift();
  }

  function history(data) {
    const log = data.log;
    let state = indexes.get(log);
    if (!state || state.length > log.length) {
      state = {length:0, stats:new Map(), trail:[], reserved:new Set()};
      indexes.set(log, state);
    }
    while (state.length < log.length) {
      const [at, id, index] = log[state.length++];
      state.reserved.clear();
      const item = state.stats.get(id) || blank();
      item[index === 0 ? 'correct' : 'wrong']++;
      item.lastCorrect = index === 0;
      item.lastAt = at;
      state.stats.set(id, item);
      remember(state, id);
    }
    return state;
  }

  function stats(data, id) {
    return {...(history(data).stats.get(id) || blank())};
  }

  // Even at the lowest difficulty multiplier, a recent miss outweighs any unseen card.
  function weight(item) {
    if (!item) return 1;
    const decay = 1 / (1 + item.correct);
    return item.lastCorrect === false ? 5 + Math.min(3, item.wrong - 1) + 3 * decay : decay;
  }

  // A full 24-card window turns a short family deck into a fixed rotation.
  // When weights differ, keep at most half the distinct prompts on cooldown.
  // Leave the original window intact for a possible built-in fallback.
  function familyWindow(pool, state, ranks) {
    if (pool.length < 3 || ranks.size <= pool.length / 2) return ranks;
    const first = weight(state.stats.get(pool[0].id));
    if (pool.every(q => weight(state.stats.get(q.id)) === first)) return ranks;
    const keys = new Set(pool.map(keyOf));
    const limit = Math.floor(keys.size / 2);
    const seen = [...keys].filter(key => ranks.has(key)).sort((a,b) => ranks.get(b) - ranks.get(a));
    if (seen.length <= limit) return ranks;
    const window = new Map(ranks);
    for (const key of seen.slice(limit)) {
      if (window.get(key) !== Infinity) window.delete(key);
    }
    return window;
  }

  // On every fourth answered slot, reserve an unseen question if any remain.
  function select(pool, state, recent, difficulty, random) {
    const bias = Object.hasOwn(factors, difficulty) ? factors[difficulty] : factors.normal;
    let answered = 0, total = 0, fresh = 0, oldest = Infinity;
    const candidates = [];
    for (const q of pool) {
      const item = state.stats.get(q.id);
      if (item) answered += item.correct + item.wrong;
      // Prefer anything outside the recent window. A short family deck runs
      // out sooner, so release its least recently seen wording first.
      const rank = recent.get(keyOf(q)) || 0;
      if (rank === Infinity || rank > oldest) continue;
      if (rank < oldest) {
        oldest = rank;
        candidates.length = total = fresh = 0;
      }
      const w = weight(item) * bias[q.difficulty - 1];
      candidates.push({q, w, unseen:!item});
      total += w;
      if (!item) fresh += w;
    }
    if (!candidates.length) return null;
    // Retries without recording an answer should not lock every future draw into the
    // coverage slot. Count the first offered card per pool at this log position.
    const key = pool[0].id;
    const cover = answered % 4 === 3 && fresh > 0 && !state.reserved.has(key);
    if (cover) state.reserved.add(key);
    let left = random() * (cover ? fresh : total);
    let last;
    for (const c of candidates) {
      if (cover && !c.unseen) continue;
      last = c.q;
      left -= c.w;
      if (left < 0) break;
    }
    return last;
  }

  // Explicit startup hook inside Study, before Profile.load() restores a single row.
  function extend(study, questions, sources) {
    const builtins = [...Array.from(questions.values(), legacy.label), ...additions];
    const pools = new Map(), ids = new Set(), prompts = new Set();
    for (const q of builtins) {
      const key = keyOf(q);
      if (ids.has(q.id) || prompts.has(key)) throw Error('内置题重复 ' + q.id);
      Object.freeze(q.choices);
      Object.freeze(q);
      ids.add(q.id);
      prompts.add(key);
      const group = q.subject + q.grade;
      if (!pools.has(group)) pools.set(group, []);
      pools.get(group).push(q);
      questions.set(q.id, q);
    }

    function sizeFor(subject, grade) {
      return Number.isInteger(grade) ? pools.get(subject + grade)?.length || 0 : 0;
    }

    function next(data, {subject, grade, source = 'practice', difficulty = 'normal',
                         prefer = false, recent = [], random = Math.random}) {
      if (!sources.includes(source)) throw RangeError('未知答题来源');
      if (subject === 'mix') subject = Object.keys(study.subjects)[data.log.length % 3];
      const pool = pools.get(subject + grade);
      if (!pool || !Number.isInteger(grade)) throw RangeError('请选择科目和 1 至 6 年级');
      const state = history(data);
      const ranks = new Map();
      // The UI supplies its actual display history, including skips. For direct
      // calls, also remember the last offer in this grade across subject changes.
      if (recent.length) {
        recent.forEach((id, i) => {
          const q = questions.get(id);
          if (q) ranks.set(keyOf(q), i + 1);
        });
      } else {
        for (let i = state.trail.length - 1; i >= 0; i--) {
          const q = questions.get(state.trail[i]);
          if (q?.subject === subject && q.grade === grade) {
            ranks.set(keyOf(q), 1);
            break;
          }
        }
      }
      // Never replay the immediate prompt, even across a family/built-in
      // duplicate or a landscape preview rejected before it reached the UI.
      for (const id of [state.trail[state.trail.length - 1], recent[recent.length - 1]]) {
        const q = questions.get(id);
        if (q) ranks.set(keyOf(q), Infinity);
      }
      let picked;
      if (prefer) {
        const family = study.matching(subject, grade);
        // Parent rows have no difficulty label. Do not interpret the old age band as difficulty.
        picked = select(family, state, familyWindow(family, state, ranks), 'normal', random);
      }
      if (!picked) picked = select(pool, state, ranks, difficulty, random);
      remember(state, picked.id);
      return study.review(picked.id);
    }

    // Legacy enumeration exposes the band, even though review() now returns
    // the new per-grade difficulty for that ID.
    function draw(subject, band, recent) {
      const q = study.draw(subject, band, recent);
      return {...q, difficulty:q.band};
    }

    function drawFor(subject, grade, recent, prefer, options) {
      if (options?.data) return next(options.data, {...options, subject, grade, recent, prefer});
      // Anonymous multiplayer previews must not reserve questions in a learner's
      // history. Keep the original single-card family preview contract.
      if (prefer && study.matching(subject, grade).length) return study.drawFor(subject, grade, recent, true);
      return next(study.empty(), {subject, grade, recent});
    }
    return {...study, next, draw, drawFor, stats, sizeFor, builtins:() => builtins.slice()};
  }

  return Object.freeze({extend, weight, stats, stem});
})();
if (typeof module !== 'undefined') module.exports = QuestionBank;
