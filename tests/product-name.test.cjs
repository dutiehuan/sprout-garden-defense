const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');

const name = '萌芽保卫战';
const read = file => readFileSync(path.join(__dirname, '..', file), 'utf8');

test('工程、桌面端和移动端使用相同的产品名', () => {
  const project = require('../package.json');
  const desktop = require('../desktop/package.json');
  assert.equal(project.name, 'sprout-garden-defense');
  assert.equal(desktop.name, project.name);
  assert.equal(project.productName, name);
  assert.equal(desktop.productName, name);
  assert.equal(require('../mobile/capacitor.config.json').appName, name);
  assert.equal(read('README.md').split(/\r?\n/, 1)[0], '# ' + name);
});

test('网页标题和画布的无障碍名称使用完整产品名', () => {
  const template = read('src/index.html');
  const titles = [...template.matchAll(/<title>(.*?)<\/title>/gi)].map(m => m[1]);
  assert.deepEqual(titles, [name]);
  assert.ok(template.includes('aria-label="' + name + '。'));
});

test('Android 应用和启动页、iOS 桌面图标使用相同名称', () => {
  const strings = read('mobile/android/app/src/main/res/values/strings.xml');
  for (const key of ['app_name', 'title_activity_main']) {
    assert.ok(strings.includes(`<string name="${key}">${name}</string>`), key);
  }
  const plist = read('mobile/ios/App/App/Info.plist');
  assert.equal(plist.match(/<key>CFBundleDisplayName<\/key>\s*<string>([^<]+)<\/string>/)?.[1], name);
});
