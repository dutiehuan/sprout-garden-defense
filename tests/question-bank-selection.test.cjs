'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {load, seeded, familyDistribution} = require('./question-bank-fixture.cjs');
const {Study, QuestionBank} = load();
const request = {subject:'cn', grade:1, source:'skill'};
const ids = Study.builtins().filter(q => q.subject === 'cn' && q.grade === 1 && q.difficulty === 1)
  .map(q => q.id);
const answer = (data, id, ok, source = 'practice') => {
  const q = Study.review(id);
  return Study.record(data, q, ok ? q.answer : (q.answer + 1) % 3, source, data.log.length + 1);
};

test('掌握度严格衰减，答错后即使最不匹配的难度也高过未答题，重做答对后恢复衰减', () => {
  const data = Study.empty();
  const score = () => QuestionBank.weight(Study.stats(data, ids[0]));
  assert.equal(score(), 1);
  for (let n = 1; n <= 30; n++) {
    const before = score();
    answer(data, ids[0], true);
    assert.ok(score() < before);
    assert.equal(score(), 1 / (n + 1));
  }
  answer(data, ids[0], false, 'unlock');
  const once = score();
  assert.ok(once * .5 > 2);
  answer(data, ids[0], false, 'ultimate');
  assert.ok(score() > once);
  const [entry] = Study.mistakes(data);
  assert.equal(entry.count, 2);
  assert.equal(entry.id, ids[0]);
  answer(data, ids[0], true, 'review');
  assert.equal(score(), 1/32);
  assert.equal(Study.mistakes(data).length, 0);
  assert.equal(Study.mistakes(data, true)[0].mastered, true);
});

test('固定同级同档历史，实际抽取十二万次，错答优先且答对越多频次越低', t => {
  const data = Study.empty();
  const [missed, untouched, once, four, nine] = ids;
  for (const [id, n] of [[once,1], [four,4], [nine,9]]) {
    for (let i = 0; i < n; i++) answer(data, id, true);
  }
  answer(data, missed, false);
  const opts = {...request, random:seeded(99173)};
  const hits = new Map();
  let previous = missed;
  for (let i = 0; i < 120000; i++) {
    const q = Study.next(data, opts);
    assert.notEqual(q.id, previous);
    previous = q.id;
    hits.set(q.id, (hits.get(q.id) || 0) + 1);
  }
  const [w, n, a, b, c] = [missed, untouched, once, four, nine].map(id => hits.get(id));
  t.diagnostic('最近答错 / 未答 / 答对 1、4、9 次 = ' + [w, n, a, b, c].join(' / '));
  assert.ok(w > n * 5 && n > a && a > b && b > c && c < n * .16);
  assert.equal(hits.size, Study.sizeFor('cn', 1));
  assert.equal(data.log.length, 15, '抽取和跳过不写作答记录');
});

test('沿用界面最近 24 题和 drawFor 第五参数，防连抽后错题仍优先且熟题逐级减少', t => {
  const data = Study.empty();
  for (const [id, n] of [[ids[2],1], [ids[3],4], [ids[4],9]]) {
    for (let i = 0; i < n; i++) answer(data, id, true);
  }
  answer(data, ids[0], false);
  const recent = data.log.map(row => row[1]), hits = new Map();
  const opts = {source:'skill', data, random:seeded(99173)};
  for (let i = 0; i < 36000; i++) {
    const q = Study.drawFor('cn', 1, recent, false, opts);
    assert.ok(!recent.includes(q.id), q.id);
    hits.set(q.id, (hits.get(q.id) || 0) + 1);
    recent.push(q.id);
    if (recent.length > 24) recent.shift();
  }
  const [w,n,a,b,c] = ids.slice(0,5).map(id => hits.get(id));
  t.diagnostic('窗口 24，最近答错 / 未答 / 答对 1、4、9 次 = ' + [w,n,a,b,c].join(' / '));
  assert.ok(w > n && n > a && a > b && b > c && c > 0);
  assert.equal(data.log.length, 15);
});

test('设置三档影响难度占比，但不越级、不漏档', t => {
  const shares = [];
  for (const difficulty of ['easy','normal','hard']) {
    const data = Study.empty(), counts = [0,0,0];
    const opts = {...request, difficulty, random:seeded(1337)};
    for (let i = 0; i < 12000; i++) {
      const q = Study.next(data, opts);
      assert.equal(q.grade, opts.grade);
      assert.equal(q.subject, opts.subject);
      counts[q.difficulty - 1]++;
    }
    assert.ok(counts.every(n => n > 0));
    shares.push(counts);
    t.diagnostic(difficulty + ' 题数（基础 / 进阶 / 挑战）= ' + counts.join(' / '));
  }
  const [easy, normal, hard] = shares;
  assert.ok(easy[0] > normal[0] && normal[0] > hard[0]);
  assert.ok(easy[2] < normal[2] && normal[2] < hard[2]);
  assert.ok(easy[0] > 2 * hard[0] && hard[2] > 3 * easy[2]);
});

test('连续作答并周期读档，18 个题池的三个难度各自保留错题优先效果', t => {
  const random = seeded(20261231), rows = Study.builtins();
  const sources = ['practice', 'random', 'unlock', 'ultimate', 'revive'];
  let misses = 0, correct = 0, restarts = 0, groups = 0, minRatio = Infinity;
  for (const subject of Object.keys(Study.subjects)) {
    for (let grade = 1; grade <= 6; grade++) {
      const pool = rows.filter(q => q.subject === subject && q.grade === grade);
      // Preselect one expansion question per difficulty to always miss.
      // Answer all other questions correctly and compare within each tier.
      const targets = [1,2,3].map(d => pool.find(q => !q.band && q.difficulty === d));
      let data = Study.empty(), recent = [];
      for (let i = 0; i < pool.length * 12; i++) {
        const source = sources[i % sources.length];
        const q = Study.drawFor(subject, grade, recent, false, {data, source, random});
        assert.ok(!recent.includes(q.id), q.id);
        const miss = targets.some(target => q.id === target.id);
        assert.equal(Study.record(data, q, (q.answer + Number(miss)) % 3, source, i + 1), !miss);
        recent.push(q.id);
        if (recent.length > 24) recent.shift();
        if ((i + 1) % 137 === 0) {
          data = Study.restore(JSON.parse(JSON.stringify({log:data.log})));
          recent = data.log.slice(-24).map(row => row[1]);
          restarts++;
        }
      }
      for (const {id, difficulty} of targets) {
        const others = pool.filter(q => q.id !== id && q.difficulty === difficulty);
        const total = others.reduce((sum, q) => sum + Study.stats(data, q.id).correct, 0);
        const wrong = Study.stats(data, id).wrong;
        const ratio = wrong / (total / others.length);
        assert.ok(total > 0 && ratio > 1.5, id + ' ' + ratio);
        minRatio = Math.min(minRatio, ratio);
        correct += total;
        misses += wrong;
        groups++;
      }
    }
  }
  assert.equal(groups, 54);
  assert.equal(misses + correct, rows.length * 12);
  t.diagnostic('重载 ' + restarts + ' 次，持续答错 / 答对的抽取总次数 ' + misses + ' / ' + correct +
    '，各档错题相对同档正确题的最低倍数 ' + minRatio.toFixed(3));
});

test('极端固定随机值且始终答错，18 个题池都在四倍题量内覆盖所有未答题', t => {
  const sources = ['skill', 'unlock', 'ultimate', 'random'];
  let total = 0, worst = 0;
  for (const subject of Object.keys(Study.subjects)) {
    for (let grade = 1; grade <= 6; grade++) {
      const size = Study.sizeFor(subject, grade), seen = new Set();
      let data = Study.empty(), previous, n = 0;
      while (n < 4 * size && seen.size < size) {
        const q = Study.next(data, {subject, grade, source:sources[n % 4], random:() => 0});
        assert.notEqual(q.id, previous);
        assert.equal(q.grade, grade);
        assert.equal(q.subject, subject);
        if (n % 4 === 3) assert.ok(!seen.has(q.id), q.id);
        seen.add(q.id);
        previous = q.id;
        Study.record(data, q, (q.answer + 2) % 3, sources[n % 4], ++n);
        if (n % 37 === 0) data = Study.restore({log:data.log});
      }
      assert.equal(seen.size, size, subject + grade);
      total += seen.size;
      worst = Math.max(worst, n / size);
    }
  }
  t.diagnostic('覆盖 ' + total + ' 道，最慢题池耗用 ' + worst.toFixed(3) + ' 倍题量');
});

test('跨来源、跳过、重启、指定题复习均避开上一题，三科轮换沿用已答次数', () => {
  let data = Study.empty();
  const random = () => 0;
  const q1 = Study.next(data, {...request, random});
  const q2 = Study.next(data, {...request, random, source:'unlock'});
  assert.notEqual(q1.id, q2.id);
  assert.equal(data.log.length, 0);
  answer(data, q1.id, false, 'review');
  data = Study.restore(JSON.parse(JSON.stringify({log:data.log})));
  const q3 = Study.drawFor('cn', 1, [], false, {data, random, source:'ultimate'});
  assert.notEqual(q3.id, q1.id);
  assert.equal(q3.id, q2.id);
  for (const subject of ['math','en','cn','math','en','cn']) {
    const q = Study.next(data, {...request, subject:'mix', random});
    assert.equal(q.subject, subject);
    Study.record(data, q, q.answer, 'random', data.log.length + 1);
  }
  assert.throws(() => Study.next(data, {...request, source:'bad'}), /来源/);
  assert.throws(() => Study.next(data, {...request, grade:0}), /年级/);
  assert.throws(() => Study.next(data, {...request, subject:'x'}), /科目/);
});

test('家长只有一道同文题时，穿插不同题干的内置题；多题、删除归档和换年级都可用', () => {
  const {Study:s} = load(), data = s.empty();
  const match = s.next(s.empty(), {...request, random:()=>0});
  const parent = {id:'family-cn-1', grade:1, subject:'cn', prompt:' ' + match.prompt,
                  correct:'甲', wrong1:'乙', wrong2:'丙', explanation:''};
  s.setBank([parent]);
  const opts = {...request, random:()=>0, prefer:true};
  const one = s.next(data, opts);
  assert.equal(one.id, parent.id);
  s.record(data, one, (one.answer+1)%3, 'skill', 1);
  const two = s.next(data, opts);
  assert.notEqual(two.id, one.id);
  assert.notEqual(two.prompt, one.prompt.trim());
  assert.equal(two.grade, 1);
  assert.equal(s.next(data, opts).id, parent.id);
  s.setBank([parent, {...parent, id:'family-cn-2', prompt:'第二道题'}]);
  assert.equal(s.next(data, opts).id, 'family-cn-2');
  assert.equal(s.next(data, opts).id, 'family-cn-1');
  assert.equal(s.next(data, {...opts, grade:6}).grade, 6);
  s.setBank([]);
  const restored = s.restore(data);
  assert.equal(s.stats(restored, parent.id).wrong, 1);
  assert.equal(s.report(restored).total, 1);
  assert.equal(s.mistakes(restored).length, 0);
  assert.ok(!s.next(restored, opts).id.startsWith('family-'));
});

test('携带最近 24 题时按题池去重，跨科重启仍轮换家长题，耗尽后先放回最早一道', () => {
  const {Study:s} = load();
  const family = [1, 2, 3].map(n => ({id:'family-math-' + n, subject:'math', grade:2,
    prompt:'练习 ' + n, correct:'甲', wrong1:'乙', wrong2:'丙', explanation:''}));
  s.setBank(family.slice(0, 2));
  let data = s.empty();
  const recent = [], math = [];
  const options = {source:'random', random:()=>0};
  for (let i = 0; i < 30; i++) {
    const q = s.drawFor('mix', 2, recent, true, {...options, data});
    if (q.subject === 'math') math.push(q.id);
    else assert.ok(!recent.includes(q.id), q.id);
    s.record(data, q, q.answer, options.source, i + 1);
    data = s.restore({log:data.log});
    recent.splice(0, recent.length, ...data.log.slice(-24).map(row => row[1]));
  }
  assert.deepEqual(math, Array.from({length:10}, (_, i) => family[i % 2].id));
  s.setBank(family);
  const [a,b,c] = family.map(q => q.id);
  const history = [c, a, b, b, 'math3-eq-0', 'family-math-98'];
  assert.equal(s.drawFor('math', 2, history, true, {...options, data:s.empty()}).id, c);
  assert.deepEqual(history, [c, a, b, b, 'math3-eq-0', 'family-math-98']);
});

test('小型家长题库不会被 24 题窗口锁死为等频轮播，重载后错题优先、熟题递减', t => {
  const {Study:s} = load();
  for (const size of [3, 5, 24, 25]) {
    const counts = familyDistribution(s, size);
    t.diagnostic(size + ' 道家长题，错 / 新 / 对 1、4、9 次 = ' + counts.join(' / '));
    assert.ok(counts.every((n, i) => n > 0 && (!i || n < counts[i - 1])), counts.join(' / '));
  }
});

test('不传界面历史也能避开同科上一题，切换科目、跳题和重载都不重复', () => {
  const opts = {grade:4, random:()=>0};
  let data = Study.empty();
  const first = Study.next(data, {...opts, subject:'cn'});
  Study.record(data, first, first.answer, 'unlock', 1);
  const second = Study.next(data, {...opts, subject:'math'});
  Study.record(data, second, second.answer, 'skill', 2);
  data = Study.restore(data);
  assert.notEqual(Study.next(data, {...opts, subject:'cn'}).id, first.id);
  const english = Study.next(data, {...opts, subject:'en'});
  Study.next(data, {...opts, subject:'math'});
  assert.notEqual(Study.next(data, {...opts, subject:'en'}).id, english.id);
  assert.equal(data.log.length, 2);
});

test('匿名多人预抽按单年级遍历新旧题，不影响个人学习抽取和统计', () => {
  const {Study:s} = load();
  const data = s.empty();
  const first = s.next(data, {...request, random:()=>0});
  for (const subject of Object.keys(s.subjects)) {
    for (let grade = 1; grade <= 6; grade++) {
      const history = [];
      for (let i = 0; i < s.sizeFor(subject, grade); i++) {
        const q = s.drawFor(subject, grade, history, false);
        assert.equal(q.grade, grade, q.id);
        assert.equal(q.subject, subject, q.id);
        history.push(q.id);
      }
      assert.equal(new Set(history).size, history.length);
      assert.ok(history.some(id => id.startsWith('qb-')));
    }
  }
  assert.equal(data.log.length, 0);
  assert.notEqual(s.next(data, {...request, random:()=>0}).id, first.id);
});
