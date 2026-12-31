'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = name => fs.readFileSync(path.join(__dirname, '../src', name + '.js'), 'utf8');
const files = ['question-bank-cn', 'question-bank-math', 'question-bank-en',
               'question-bank-legacy', 'question-bank-core'];

// Test the checked-in wiring as-is. Never repair a missing call in the fixture.
const studySource = () => read('study');
const quizSource = () => read('quiz');
const schoolSource = () => read('school');

function load(options = {}) {
  const context = vm.createContext(options);
  const code = [...files.map(read), studySource(), '({Study, QuestionBank})'].join('\n');
  const api = vm.runInContext(code, context);
  return {...api, context};
}

// A reproducible stream independent of the presentation shuffle.
function seeded(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function familyDistribution(s, size) {
  const rows = Array.from({length:size}, (_, i) => ({
    id:'family-cn-' + (i+1), subject:'cn', grade:1, prompt:'练习 ' + (i+1),
    correct:'甲', wrong1:'乙', wrong2:'丙', explanation:''
  }));
  s.setBank(rows);
  const data = s.empty();
  for (const [index, count] of [[2,1], [3,4], [4,9], [0,-1]]) {
    if (index >= size) continue;
    const q = s.review(rows[index].id);
    for (let i = 0; i < Math.abs(count); i++) {
      s.record(data, q, count > 0 ? q.answer : (q.answer + 1) % 3, 'practice', data.log.length+1);
    }
  }
  const saved = s.restore(JSON.parse(JSON.stringify({log:data.log})));
  const recent = saved.log.map(row => row[1]), hits = new Map(rows.map(q => [q.id, 0]));
  const opts = {data:saved, source:'random', random:seeded(99173)};
  for (let i = 0; i < 9000; i++) {
    const {id} = s.drawFor('cn', 1, recent, true, opts);
    assert.ok(hits.has(id), '家长题优先');
    assert.notEqual(id, recent.at(-1), '同一题不能连抽');
    hits.set(id, hits.get(id) + 1);
    recent.push(id);
    if (recent.length > 24) recent.shift();
  }
  assert.equal(JSON.stringify(saved.log), JSON.stringify(data.log));
  return [...hits.values()].slice(0, 5);
}

function counts(rows) {
  const table = [];
  for (const subject of ['cn', 'math', 'en']) {
    for (let grade = 1; grade <= 6; grade++) {
      const pool = rows.filter(q => q.subject === subject && q.grade === grade);
      const triple = part => [1, 2, 3].map(n => part.filter(q => q.difficulty === n).length);
      const old = pool.filter(q => q.band);
      table.push({subject, grade, before:triple(old), after:triple(pool),
                  old:old.length, total:pool.length});
    }
  }
  return table;
}

// Compare a trusted local game page with the working tree. Use --verify after
// integration to reject a page that still ships the old wording or selection.
function comparePage(current, mode, filename = path.join(__dirname, '../萌芽保卫战.html')) {
  assert.ok(['--compare', '--verify'].includes(mode), '预期 --compare 或 --verify [本地页面]');
  const html = fs.readFileSync(filename, 'utf8');
  const start = html.search(/const\s+QuestionBankCN\s*=/), end = html.search(/const\s+FamilyBank\s*=/);
  assert.ok(start >= 0 && end > start, '页面未按构建顺序包含题库、Study 和 FamilyBank');
  const game = vm.runInNewContext(html.slice(start, end) + '\nStudy', {}, {timeout:5000});
  const snapshot = study => JSON.parse(JSON.stringify(study.builtins()));
  const rows = snapshot(current), shipped = new Map(snapshot(game).map(q => [q.id, q]));
  assert.equal(shipped.size, rows.length);
  let prompts = 0, notes = 0;
  for (const {prompt, explanation, ...rest} of rows) {
    const {id} = rest;
    assert.ok(shipped.has(id), id);
    const {prompt:oldPrompt, explanation:oldNote, ...old} = shipped.get(id);
    assert.deepEqual(old, rest, id);
    if (prompt !== oldPrompt) prompts++;
    if (explanation !== oldNote) notes++;
  }
  const before = familyDistribution(game, 5), after = familyDistribution(current, 5);
  console.log('页面与源码题号、分级、选项顺序和答案一致', rows.length, '题，题干差异', prompts, '解析差异', notes);
  console.log('家长题 9000 抽，页面', before.join('/'), '源码', after.join('/'));
  if (mode === '--verify') {
    assert.equal(prompts + notes, 0, '页面未同步题目文案');
    assert.deepEqual(before, after, '页面未同步抽题策略');
  }
}

if (require.main === module) {
  const {Study} = load();
  if (process.argv[2]) comparePage(Study, process.argv[2], process.argv[3]);
  const rows = Study.builtins();
  const table = counts(rows);
  console.log('| 科目 | 年级 | 原库易 / 中 / 难 | 原合计 | 扩充后易 / 中 / 难 | 现合计 |');
  console.log('| --- | ---: | --- | ---: | --- | ---: |');
  for (const r of table) {
    console.log('| ' + [{cn:'语文', math:'数学', en:'英语'}[r.subject], r.grade, r.before.join(' / '),
                         r.old, r.after.join(' / '), r.total].join(' | ') + ' |');
  }
  for (const key of ['before', 'after']) {
    console.log(key, [0, 1, 2].map(i => table.reduce((sum, row) => sum + row[key][i], 0)));
  }
}

module.exports = {read, studySource, quizSource, schoolSource, files, load, seeded, counts, familyDistribution};
