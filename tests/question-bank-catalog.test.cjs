'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {load, counts} = require('./question-bank-fixture.cjs');
const {Study, QuestionBank} = load();
const rows = Study.builtins();

test('逐题核对 ID、题干、选项、答案、解析和年级难度，含旧题与三科交叉去重', () => {
  const ids = new Set(), prompts = new Map();
  for (const q of rows) {
    assert.ok(Object.hasOwn(Study.subjects, q.subject), q.id);
    assert.ok([1,2,3,4,5,6].includes(q.grade) && [1,2,3].includes(q.difficulty), q.id);
    assert.match(q.id, /^[a-z0-9-]+$/);
    assert.ok(!ids.has(q.id), q.id);
    ids.add(q.id);
    for (const s of [q.prompt, q.topic, q.explanation, ...q.choices]) {
      assert.equal(typeof s, 'string', q.id);
      assert.ok(s.trim() && !/undefined|NaN|\uFFFD/.test(s), q.id);
    }
    const key = QuestionBank.stem(q.prompt);
    assert.ok(key && !prompts.has(key), q.id + ' / ' + prompts.get(key));
    prompts.set(key, q.id);
    assert.equal(q.choices.length, 3, q.id);
    assert.equal(new Set(q.choices.map(s => s.trim().normalize('NFKC'))).size, 3, q.id);
    assert.equal(q.answer, 0, q.id);
    assert.ok(q.choices[q.answer], q.id);
    const shown = Study.review(q.id);
    assert.equal(shown.choices[shown.answer], q.choices[0], q.id);
    assert.deepEqual([...shown.choices].sort(), [...q.choices].sort(), q.id);
    assert.notEqual(shown.choices, q.choices);
  }
  assert.equal(ids.size, 1812);
  assert.equal(prompts.size, ids.size);
});

test('旧库三年段基线不丢不改号，54 个学科、年级、难度组合分别至少翻倍', () => {
  const original = require('../src/study');
  const byId = new Map(rows.map(q => [q.id, q]));
  const baseline = {cn:[40,40,40], math:[128,184,144], en:[40,40,40]};
  const totals = {cn:300, math:1176, en:336};
  for (const subject of Object.keys(baseline)) {
    const group = rows.filter(q => q.subject === subject);
    assert.equal(group.length, totals[subject]);
    for (const band of [1,2,3]) {
      const old = group.filter(q => q.band === band);
      assert.equal(old.length, baseline[subject][band - 1]);
      assert.equal(old.length, original.size(subject, band));
      const recent = [];
      for (let i = 0; i < old.length; i++) {
        const q = original.draw(subject, band, recent);
        recent.push(q.id);
        const current = byId.get(q.id);
        assert.ok(current && current.band === band, q.id);
        assert.equal(current.choices[0], q.choices[q.answer], q.id);
        assert.deepEqual([...current.choices].sort(), q.choices.sort(), q.id);
      }
      assert.equal(new Set(recent).size, old.length);
    }
  }
  const table = counts(rows);
  assert.equal(table.length, 18);
  for (const r of table) {
    assert.equal(Study.sizeFor(r.subject, r.grade), r.total);
    for (let i = 0; i < 3; i++) {
      assert.ok(r.before[i] > 0 && r.after[i] >= 2 * r.before[i], JSON.stringify(r));
    }
  }
});

test('扩展后的旧 draw 仍按年段枚举，年级内难度只由新版接口返回', () => {
  for (const subject of Object.keys(Study.subjects)) {
    for (let band = 1; band <= 3; band++) {
      const history = [];
      for (let i = 0; i < Study.size(subject, band); i++) {
        const q = Study.draw(subject, band, history);
        assert.equal(q.difficulty, band, q.id);
        assert.equal(q.band, band, q.id);
        assert.equal(Math.ceil(q.grade / 2), band, q.id);
        history.push(q.id);
      }
      assert.equal(new Set(history).size, history.length);
    }
  }
});

test('展示顺序打乱后逐一点击每题的三个按钮，核对原始选项、错题本和重载', () => {
  const data = Study.empty();
  let at = 1;
  for (const q of rows) {
    const shown = Study.review(q.id);
    for (let i = 0; i < 3; i++) {
      const choice = shown.choices[i];
      assert.equal(Study.record(data, shown, i, 'skill', at++), choice === q.choices[0], q.id);
      assert.equal(data.log.at(-1)[2], q.choices.indexOf(choice), q.id);
    }
  }
  const restored = Study.restore(JSON.parse(JSON.stringify({log:data.log})));
  const book = Study.mistakes(restored);
  assert.equal(book.length, rows.length);
  for (const entry of book) {
    assert.equal(entry.count, 2, entry.id);
    assert.notEqual(entry.q.choices[entry.wrongIndex], entry.q.choices[0]);
    const s = Study.stats(restored, entry.id);
    assert.equal(s.correct, 1);
    assert.equal(s.wrong, 2);
  }
  const report = Study.report(restored);
  assert.equal(report.total, 3 * rows.length);
  assert.equal(report.correct, rows.length);
});

test('按旧数学题题干复算 456 个答案，包括分母、体积和简易方程', () => {
  const oldMath = rows.filter(q => q.band && q.subject === 'math');
  assert.equal(oldMath.length, 456);
  for (const q of oldMath) {
    const [a, b, c, d] = q.prompt.match(/\d+/g).map(Number);
    const expected = {
      加法:a+b, 减法:a-b, 数位:Math.floor(a/10), 应用题:a-b, 乘法:a*b, 除法:a/b,
      面积:a*b, 周长:2*(a+b), 分数:a/b+c/d, 百分数:a*b/100, 简易方程:(c-b)/a, 体积:a*b*c
    }[q.topic];
    const hits = q.choices.filter(v => Math.abs(v.split('/').map(Number).reduce((n, k) => n/k) - expected) < 1e-10);
    assert.deepEqual([...hits], [q.choices[q.answer]], q.id);
  }
});

test('口算不靠交换运算数增加题量，原题对的另一侧改练从情境列式', () => {
  const expressions = new Set(), contexts = {加法:0, 乘法:0, 分数:0};
  for (const q of rows.filter(q => q.subject === 'math')) {
    const match = q.prompt.match(/^(\d+(?:\/\d+)?)\s*([+×])\s*(\d+(?:\/\d+)?)\s*=\s*[？?]$/);
    if (match) {
      const [, left, op, right] = match;
      const key = [left, right].sort().join(op);
      assert.ok(!expressions.has(key), q.id + ' 重复算式 ' + key);
      expressions.add(key);
    } else if (q.band && Object.hasOwn(contexts, q.topic)) {
      assert.match(q.prompt, {加法:/朵红花.*朵黄花/, 乘法:/行树.*每行/, 分数:/上午.*下午.*全天/}[q.topic], q.id);
      contexts[q.topic]++;
    }
  }
  assert.deepEqual(contexts, {加法:6, 乘法:28, 分数:12});
});
