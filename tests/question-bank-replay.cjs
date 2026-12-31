'use strict';
// Run the original suites unchanged with the complete bank loaded. Only each
// suite's local imports see the in-memory sources. No global require or fs patch.
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const {createRequire} = require('node:module');
const {read, files, studySource, schoolSource, quizSource} = require('./question-bank-fixture.cjs');
const study = studySource();
const src = name => path.resolve(__dirname, '../src', name + '.js');
const replacements = new Map([
  [src('study'), [...files.map(read), study].join('\n')],
  [src('school'), schoolSource()],
  [src('quiz'), quizSource()]
]);
const memoryFiles = {
  ...fs,
  readFileSync(file, ...args) {
    return replacements.get(path.resolve(file)) ?? fs.readFileSync(file, ...args);
  }
};

for (const name of ['study', 'study-compat', 'bank', 'question-balance', 'random-question', 'profile']) {
  const filename = path.resolve(__dirname, name + '.test.cjs');
  const local = createRequire(filename);
  const init = vm.compileFunction(study + '\nreturn Study;', ['QuestionBank', 'module']);
  const api = init(require('../src/question-bank-core'));
  if (api.builtins().length !== 1812) throw Error('未加载扩展题库');
  function load(id) {
    if (id === '../src/study') return api;
    if (id === 'node:fs') return memoryFiles;
    return local(id);
  }
  const run = vm.compileFunction(fs.readFileSync(filename, 'utf8'),
    ['require', '__dirname', '__filename'], {filename});
  run(load, __dirname, filename);
}
