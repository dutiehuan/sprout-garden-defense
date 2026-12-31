'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {read, load, quizSource, schoolSource} = require('./question-bank-fixture.cjs');

function memory(initial) {
  let text = JSON.stringify(initial);
  return {
    getItem(key) {
      assert.equal(key, 'sprout.garden.v2');
      return text ?? null;
    },
    setItem(key, value) {
      assert.equal(key, 'sprout.garden.v2');
      text = value;
    },
    saved:() => JSON.parse(text)
  };
}

function game(storage) {
  const {context, Study} = load({
    Campaign:require('../src/levels'), ...require('../src/roster'), window:{localStorage:storage}
  });
  const profileApi = vm.runInContext([read('questions'), read('profile'), '({profile, save, Profile})'].join('\n'), context);
  return {...profileApi, context, Study, data:profileApi.profile.data};
}

test('全部 696 道老题的两种错选和数学第二版错选重载后保留原位置与原文', () => {
  const original = require('../src/study');
  const {Study:s} = load();
  const legacy = s.builtins().filter(q => q.band);
  let checked = 0;
  for (const version of [1, 2]) {
    const rows = version === 1 ? legacy : legacy.filter(q => q.subject === 'math');
    for (const index of [1, 2]) {
      const log = rows.map(({id}, i) => version === 1
        ? [i+1, id, index, 'practice'] : [i+1, id, index, 'random', 2]);
      const expected = new Map(original.mistakes(original.restore({log})).map(m => [m.id, m.q.choices]));
      const data = s.restore(JSON.parse(JSON.stringify({log})));
      const actual = s.mistakes(data);
      assert.equal(actual.length, rows.length);
      for (const m of actual) {
        assert.equal(m.version, version, m.id);
        assert.equal(m.wrongIndex, index, m.id);
        assert.deepEqual([...m.q.choices], [...expected.get(m.id)], m.id);
        assert.deepEqual([...s.review(m.id, data).choices].sort(), [...expected.get(m.id)].sort(), m.id);
        checked++;
      }
    }
  }
  assert.equal(checked, 2304);
});

test('实际 Profile.load/save 兼容旧年段、旧题、两版数学选项、删除的家长题及损坏行', () => {
  const id = 'math1-sum-0';
  const old = [[10,id,2,'skill'], [11,'cn2-read-3',0,'unlock'], [12,'family-en-91',1,'ultimate']];
  const storage = memory({difficulty:2, best:[3], open:2, data:{log:[
    ...old, null, {}, [0,id,0,'skill'], [5,'qb-not-real',0,'random'], [9,id,4,'skill'], [1,id,0,'invalid']
  ]}});
  const a = game(storage);
  assert.equal(a.profile.grade, 3);
  assert.equal(a.profile.open, 2);
  assert.equal(a.profile.best[0], 3);
  assert.equal(a.data.log.length, 3);
  assert.equal(a.Study.report(a.data).bySubject.en.total, 1);
  const [miss] = a.Study.mistakes(a.data);
  assert.equal(miss.q.choices[miss.wrongIndex], '2');
  assert.equal(miss.version, 1);
  assert.deepEqual({...a.Study.stats(a.data, id)}, {correct:0, wrong:1, lastAt:10, lastCorrect:false});
  assert.match(a.Study.review('cn2-read-3').prompt, /让给了谁/);
  const oldReview = a.Study.review(id, a.data);
  assert.deepEqual([...oldReview.choices].sort(), ['2','3','4']);
  assert.ok(a.Study.record(a.data, oldReview, oldReview.answer, 'review', 13));
  assert.equal(a.Study.mistakes(a.data).length, 0);
  const second = a.Study.review(id);
  assert.deepEqual([...second.choices].sort(), ['1','2','3']);
  assert.equal(a.Study.record(a.data, second, second.choices.indexOf('1'), 'random', 14), false);
  assert.ok(a.save());
  assert.deepEqual(storage.saved().data.log.slice(0, 3), old);
  assert.equal(storage.saved().data.log.at(-1)[4], 2);
  const b = game(storage);
  const [restored] = b.Study.mistakes(b.data);
  assert.equal(restored.q.choices[restored.wrongIndex], '1');
  assert.equal(restored.count, 2);
  assert.deepEqual({...b.Study.stats(b.data, id)}, {correct:1, wrong:2, lastAt:14, lastCorrect:false});
  assert.equal(b.Study.stats(b.data, 'family-en-91').lastAt, 12);
  assert.equal(b.Study.report(b.data).total, 5);
});

test('独立重启能还原新题的按题统计、最近时间、错题内容、复习状态和家长报告', () => {
  const storage = memory({grade:6, subject:'en'});
  const a = game(storage);
  const q = a.Study.next(a.data, {subject:'en', grade:6, source:'ultimate', random:()=>.999});
  assert.ok(q.id.startsWith('qb-en-'));
  const wrongIndex = (q.answer + 1) % 3;
  const initial = a.Study.stats(a.data, q.id);
  assert.equal(initial.lastAt, null);
  for (const [now, source, i] of [[31,'skill',q.answer], [35,'unlock',wrongIndex], [40,'ultimate',wrongIndex]]) {
    a.Study.record(a.data, q, i, source, now);
    assert.ok(a.save());
    assert.equal(a.Study.stats(a.data, q.id).lastAt, now);
  }
  const b = game(storage);
  const [entry] = b.Study.mistakes(b.data);
  assert.equal(entry.id, q.id);
  assert.equal(entry.q.choices[entry.wrongIndex], q.choices[wrongIndex]);
  assert.equal(entry.q.explanation, q.explanation);
  assert.deepEqual({...b.Study.stats(b.data, q.id)}, {correct:1, wrong:2, lastAt:40, lastCorrect:false});
  assert.notEqual(b.Study.next(b.data, {subject:'en', grade:6, random:()=>.999}).id, q.id);
  const redo = b.Study.review(entry.id, b.data);
  assert.ok(b.Study.record(b.data, redo, redo.answer, 'review', 51));
  assert.ok(b.save());
  const c = game(storage);
  assert.equal(c.Study.mistakes(c.data).length, 0);
  assert.equal(c.Study.mistakes(c.data, true)[0].mastered, true);
  assert.deepEqual({...c.Study.stats(c.data, q.id)}, {correct:2, wrong:2, lastAt:51, lastCorrect:true});
  const report = c.Study.report(c.data);
  assert.equal(report.bySubject.en.total, 4);
  assert.equal(report.bySource.skill.correct, 1);
  assert.equal(report.bySource.review.correct, 1);
  assert.equal(report.bySource.ultimate.total, 1);
  assert.equal(report.bySource.unlock.total, 1);
  assert.equal(report.topics[0].topic, q.topic);
  assert.equal(report.daily[0].correct, 2);
  assert.deepEqual(Object.keys(storage.saved().data), ['log']);
});

test('存储不可用时仍可作答，恢复后正常保存，独立存档之间不串题', () => {
  const storage = memory();
  const write = storage.setItem;
  storage.setItem = () => {throw Error('quota')};
  const a = game(storage);
  const q = a.Study.next(a.data, {subject:'math', grade:5, random:()=>.99});
  a.Study.record(a.data, q, q.answer, 'skill', 33);
  assert.equal(a.save(), false);
  assert.equal(a.profile.available, false);
  const view = a.Study.stats(a.data, q.id);
  assert.equal(view.correct, 1);
  view.correct = 999;
  assert.equal(a.Study.stats(a.data, q.id).correct, 1);
  assert.equal(a.Study.stats(a.Study.empty(), q.id).correct, 0);
  storage.setItem = write;
  assert.ok(a.save());
  const b = game(storage);
  assert.equal(b.Study.stats(b.data, q.id).correct, 1);
  assert.equal(b.profile.available, true);
});

// Exercise the production quiz and button callbacks without source substitutions.
// All effects of a campaign reward stay inside this in-memory profile.
function quizGame(storage) {
  const env = game(storage);
  const calls = [], buttons = [];
  const draw = env.Study.drawFor;
  env.Study.drawFor = (...args) => {
    const q = draw(...args);
    calls.push({q, options:args[4], prefer:args[3]});
    return q;
  };
  Object.assign(env.context, {
    inGarden:false, sourceNames:{}, grades:{}, escapeHTML:x=>x, hint:()=>'', foot:()=>'',
    sound(){}, closePanel(){}, screen(kind, title, render) {
      buttons.length = 0;
      render();
      return {querySelector:() => ({style:{setProperty(){}}, scrollHeight:100, clientHeight:10})};
    },
    btn(label, action) { if (action) buttons.push(Object.assign(action, {label})); return label; },
    game:{phase:'play', answered:0, right:0, rules:{config:{difficulty:'hard'}}},
    GameSettings:{load:()=>({settings:{difficulty:'easy'}})},
    checkpoint:env.save
  });
  const quiz = vm.runInContext([schoolSource(), quizSource(), 'layoutQuiz=()=>{};quiz'].join('\n'), env.context);
  return {...env, buttons, calls, quiz};
}

test('原 quiz 的技能、过关、必杀、随机、复活和练习经统一抽题，按一次按钮只记一次', () => {
  const storage = memory({best:[3], subject:'math', grade:4});
  const a = quizGame(storage);
  let prev;
  for (const source of ['skill','unlock','ultimate','random','revive','practice']) {
    a.context.inGarden = !['unlock', 'practice'].includes(source);
    a.quiz({source, kind:source==='unlock'?'level':undefined, id:2, back(){}, round:1, score:0});
    const {q, options} = a.calls.at(-1);
    assert.equal(options.source, source);
    assert.equal(options.difficulty, a.context.inGarden?'hard':'easy');
    assert.equal(options.data, a.data);
    assert.equal(q.grade, 4);
    assert.notEqual(q.id, prev);
    prev = q.id;
    const choose = a.buttons[q.answer];
    choose();
    choose();
    assert.equal(a.data.log.length, a.calls.length);
    assert.deepEqual(storage.saved().data.log.at(-1).slice(1,4), [q.id, 0, source]);
  }
  assert.equal(a.calls.length, 6);
  assert.equal(a.profile.open, 2);
  const b = game(storage);
  assert.equal(b.Study.report(b.data).correct, 6);
});

test('原 quiz 横屏过长家长题改抽同级内置，失败记录、手动复习均落入同一个档案', () => {
  const bank = [{id:'family-cn-9', grade:2, subject:'cn', prompt:'示例'.repeat(100),
                 correct:'甲', wrong1:'乙', wrong2:'丙', explanation:'说明'}];
  const storage = memory({bank, subject:'cn', grade:2, prefer:true});
  const a = quizGame(storage);
  a.context.window.matchMedia = () => ({matches:true});
  a.quiz({source:'skill', back(){}});
  assert.equal(a.calls.length, 2);
  const [parent, actual] = a.calls;
  assert.equal(parent.q.id, bank[0].id);
  assert.equal(actual.prefer, false);
  assert.equal(actual.options, parent.options);
  assert.equal(actual.q.grade, 2);
  assert.ok(!actual.q.id.startsWith('family-'));
  a.buttons[(actual.q.answer + 1) % 3]();
  assert.equal(a.Study.stats(a.data, parent.q.id).lastAt, null);
  assert.equal(a.Study.mistakes(a.data)[0].id, actual.q.id);
  a.quiz({source:'review', ids:[actual.q.id], round:1, score:0, back(){}});
  assert.equal(a.calls.length, 2, '点名复习不重新抽题');
  const correct = a.Study.mistakes(a.data)[0].q.choices[0];
  const submit = a.buttons.find(action => action.label.endsWith('</span>' + correct));
  assert.ok(submit, '复习界面必须展示原题正确选项');
  submit();
  const b = game(storage);
  assert.equal(b.Study.mistakes(b.data).length, 0);
  const [entry] = b.Study.mistakes(b.data, true);
  assert.equal(entry.id, actual.q.id);
  assert.equal(entry.mastered, true);
  assert.equal(entry.count, 1);
  assert.equal(b.Study.stats(b.data, actual.q.id).correct, 1);
  assert.deepEqual(storage.saved().data.log.map(row => row[3]), ['skill', 'review']);
});

test('暂停页进学习园地、胜利页进下一关使用当前设置，战斗题使用本局快照', () => {
  const a = quizGame(memory({best:[3], subject:'en', grade:6}));
  a.context.inGarden = true;
  for (const source of ['practice', 'unlock', 'ultimate', 'skill', 'random', 'revive']) {
    a.quiz({source, kind:source==='unlock'?'level':undefined, id:2, back(){}, round:1, score:0});
    const {q, options} = a.calls.at(-1);
    assert.equal(options.difficulty, ['practice', 'unlock'].includes(source) ? 'easy' : 'hard');
    assert.equal(q.grade, 6);
  }
  delete a.context.GameSettings;
  delete a.context.game.rules;
  a.quiz({source:'random', back(){}});
  assert.equal(a.calls.at(-1).options.difficulty, 'normal');
  assert.equal(a.data.log.length, 0);
});
