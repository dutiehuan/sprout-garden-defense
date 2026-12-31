const test = require('node:test');
const assert = require('node:assert/strict');
const rows = require('../src/question-bank-en');
const {load} = require('./question-bank-fixture.cjs');
const {Study} = load();

function group(topic) {
  const questions = rows.filter(q => q.topic === topic);
  assert.ok(questions.length > 0, topic);
  return questions;
}

function check(q, expected) {
  assert.equal(q.choices[q.answer], expected, q.id + ' ' + q.prompt);
  assert.equal(q.choices.filter(c => c.toLowerCase() === expected.toLowerCase()).length, 1, q.id);
  const shown = Study.review(q.id);
  assert.equal(shown.choices[shown.answer], expected, q.id);
}

test('原库英语 120 题按稳定题号核对单词、对话、数字与语法答案', () => {
  const answers = {
    'en1-vocab': '苹果 牛奶 面包 鸡蛋 兔子 猫 狗 鸟 蓝色 绿色 红色 黄色 手 眼睛 鼻子 耳朵 妈妈 爸爸 姐妹 兄弟'.split(' '),
    'en1-numbers': Array.from({length:10}, (_, i) => String(i + 1)),
    'en1-dialog': ['Good morning!', 'Thank you!', 'Good night!', 'Goodbye!', '你好吗？',
      '你叫什么名字？', 'Sit down, please.', '打开书。', 'Sorry!', '你几岁？'],
    'en2-vocab': '图书馆 操场 厨房 花园 多云的 有风的 多雨的 晴朗的 早餐 午餐 正餐 蔬菜 老师 农民 医生 司机 春天 夏天 秋天 冬天'.split(' '),
    'en2-be': 'am is are are is are are is is are'.split(' '),
    'en2-grammar': 'an a an buses boxes books children tomatoes feet a'.split(' '),
    'en3-vocab': '博物馆 电影院 医院 车站 通常 总是 有时 从不 健康的 聪明的 小心的 昂贵的 昨天 明天 周末 假期 在两者之间 在……后面 在……旁边 在……上方'.split(' '),
    'en3-tense': ['drinks', 'are playing', 'went', 'saw', 'join', 'sleeps', 'is singing', 'made', 'read', 'were'],
    'en3-comparison': ['taller', 'bigger', 'happier', 'better', 'worse', 'nicer', 'heavier', 'hotter', 'more beautiful', 'shorter']
  };
  const legacy = new Map(Study.builtins().filter(q => q.subject === 'en' && q.band).map(q => [q.id, q]));
  assert.equal(legacy.size, 120);
  for (const [prefix, values] of Object.entries(answers)) {
    values.forEach((word, i) => {
      const id = prefix + '-' + i;
      assert.ok(legacy.has(id), id);
      check(legacy.get(id), word);
      legacy.delete(id);
    });
  }
  assert.equal(legacy.size, 0);
});

test('新库英语按题号逐题核对词汇、对话、通知及阅读理解题', () => {
  const expected = {
    '1-animals': ['pig', 'duck', '熊猫', 'tiger', '猴子', 'elephant'],
    '1-class': ['站起来', '拍拍手', '闭上眼睛', '看说话的人', '听我说', '钢笔'],
    '1-phrases': ['一顶白帽子', 'two cars', '小的', 'my bag', '三朵粉花', '一棵大树'],
    '1-meet': ['I am Anan.', 'I am seven.', 'You are welcome.', 'Good afternoon!', 'Nice to meet you.', 'Ben'],
    '2-items': ['pencil', '擦掉铅笔字', 'crayon', '书包', '黑板', '铅笔盒'],
    '2-food': ['rice', '水', '香蕉', 'noodles', '烤面包片', 'carrot'],
    '2-actions': ['游泳', 'I can run.', '放风筝', 'Draw a cat.', '洗手', '一起跳舞'],
    '2-place': ['盒子里', '床下', 'on', '门旁边', 'in the school', 'Stand next to me.'],
    '2-detail': ['Max', '说话的人', '十本', '帽子', '游泳', '爸爸'],
    '3-calendar': ['Monday', '星期三', 'Friday', '第一个月', 'May', '十二月'],
    '3-opposites': ['hot', 'slow', 'old', 'far', 'sad', 'right'],
    '3-questions': ['When', 'Who', 'Where', 'What color', 'How many', 'How'],
    '3-answers': ['Yes, she can.', 'No, it isn’t.', 'Yes, they are.', 'No, I don’t.', 'May I borrow your ruler?', 'Let’s play table tennis.'],
    '4-weather': ['下雪', '有雾', '雨衣', '手套', '脱下夹克', '凉爽'],
    '4-notice': ['请勿踩踏草地', '推', '禁止拍照', '3 号教室', '上午十点', '棕色的包'],
    '5-compound': ['彩虹', '向日葵', 'toothbrush', 'playground', 'note 和 book', 'bed 和 room'],
    '5-shopping': ['It’s ten yuan.', '试穿', '大一点的', '我买了。', '找回的零钱', '30 元'],
    '5-schedule': ['星期五', '8:10', '下午三点', '阅读', '星期二', '5 月 9 日'],
    '6-jobs': ['A pilot.', 'A firefighter.', 'A dentist.', 'A baker.', 'A reporter.', 'A vet.'],
    '6-infer': ['Dan', 'The pen.', '装着鸡蛋', '五月', '9 元', 'No, he didn’t.']
  };
  const byId = new Map(rows.map(q => [q.id, q]));
  for (const [prefix, values] of Object.entries(expected)) {
    values.forEach((word, i) => {
      const id = 'qb-en-' + prefix + '-' + (i + 1);
      assert.ok(byId.has(id), id);
      check(byId.get(id), word);
    });
  }
  assert.match(byId.get('qb-en-1-class-5').prompt, /意思/u);
  assert.match(byId.get('qb-en-5-amount-2').prompt, /个数/u);
});

test('英语每一档覆盖两个知识点，单词和常用语以外也有理解与运用题', () => {
  for (let grade = 1; grade <= 6; grade++) {
    for (let level = 1; level <= 3; level++) {
      const pool = rows.filter(q => q.grade === grade && q.difficulty === level);
      assert.ok(pool.length >= 12, grade + ' / ' + level);
      assert.ok(new Set(pool.map(q => q.topic)).size >= 2);
    }
    const harder = rows.filter(q => q.grade === grade && q.difficulty === 3);
    assert.ok(harder.some(q => /[a-z]+ [a-z]+/i.test(q.prompt)));
  }
  for (const q of rows) {
    assert.ok(/[\u4e00-\u9fff]/u.test(q.explanation), q.id);
    assert.equal(new Set(q.choices.map(s => s.trim().toLowerCase())).size, 3, q.id);
  }
});

test('大小写题、字母顺序、缺字补全能得到唯一匹配的拼写', () => {
  for (const q of group('大小写')) {
    const [word] = q.prompt.match(/[A-Za-z]+/) || [];
    if (word) check(q, word === word.toUpperCase() ? word.toLowerCase() : word.toUpperCase());
    else {
      const matches = q.choices.filter(([a, b]) => a.toLowerCase() === b);
      assert.equal(matches.length, 1);
      check(q, matches[0]);
    }
  }
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const first = group('字母顺序')[0];
  assert.match(first.prompt, /B 的下一个字母/);
  assert.deepEqual(first.choices.filter(c => alphabet.includes('AB' + c)), [first.choices[first.answer]]);
  const position = [3, 6, 10, 15, 19];
  group('字母顺序').forEach((q, i) => {
    const letter = alphabet[position[i] - 1];
    check(q, letter ? (/[a-z]/.test(q.prompt) ? letter.toLowerCase() : letter) : alphabet.slice(-3));
  });
  const words = { 鱼: 'fish', 脸: 'face', 月亮: 'moon', 星星: 'star', 蛋糕: 'cake', 椅子: 'chair' };
  for (const q of group('单词拼写')) {
    const [, zh, gap] = q.prompt.match(/“(.+?)”.+：([a-z]+_[a-z]*)。/);
    const word = words[zh];
    assert.deepEqual(q.choices.filter(c => gap.replace('_', c) === word), [q.choices[q.answer]], q.id);
    assert.ok(q.explanation.includes(word), q.id);
  }
});

test('寻物启事只按告示中写出的失物作答，不推断联系人就是失主', () => {
  const notice = group('通知与标志').find(q => q.prompt.includes('Lost:'));
  assert.match(notice.prompt, /Lost: a brown bag\./);
  assert.match(notice.prompt, /启事.*寻找什么/);
  check(notice, '棕色的包');
});

test('核对名词复数、动词不规则变化与形容词等级', () => {
  const irregular = { tooth: 'teeth', sheep: 'sheep' };
  for (const q of group('名词复数')) {
    const [, word] = q.prompt.match(/^one (\w+),/);
    const plural = irregular[word] || (/[^aeiou]y$/.test(word)
      ? word.slice(0, -1) + 'ies'
      : word + (/(?:sh|ch|x|s)$/.test(word) ? 'es' : 's'));
    check(q, plural);
  }
  const past = { buy: 'bought', teach: 'taught', bring: 'brought', eat: 'ate', write: 'wrote', run: 'ran' };
  for (const q of group('不规则动词')) {
    const [word] = q.prompt.match(/[a-z]+/);
    check(q, past[word]);
  }
  for (const q of group('比较与最高级')) {
    const endings = q.prompt.includes('as ___ as') ? /^easy$/ : /than|更轻/.test(q.prompt) ? /er$/ : /est$/;
    const unique = q.choices.filter(c => endings.test(c));
    assert.equal(unique.length, 1, q.id);
    check(q, unique[0]);
  }
});

test('按英文时间短语换算时分，核对日程与短文中的数值', () => {
  const numbers = { two: 2, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11,
    half: 30, 'a quarter': 15, twenty: 20 };
  for (const q of group('时间读法')) {
    const [, first, relation, second] = q.prompt.match(/^It’s (a quarter|\w+) (?:(past|to) )?(\w+)\./);
    const minutes = relation
      ? numbers[second] * 60 + (relation === 'past' ? 1 : -1) * numbers[first]
      : numbers[first] * 60 + numbers[second];
    check(q, Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0'));
  }
  const train = group('日程阅读').find(q => q.prompt.includes('minutes early'));
  const [hour, minute, early] = train.prompt.match(/\d+/g).map(Number);
  const arrival = hour * 60 + minute - early;
  check(train, Math.floor(arrival / 60) + ':' + String(arrival % 60).padStart(2, '0'));
  const ticket = group('短文推断').find(q => q.prompt.startsWith('Two tickets'));
  check(ticket, Number(ticket.prompt.match(/\d+/)[0]) / 2 + ' 元');
  const bus = group('短文推断').find(q => q.prompt.startsWith('The bus'));
  assert.match(bus.prompt, /left Sam’s stop at [\d:]+\. He got there at/);
  assert.match(bus.prompt, /catch it at that stop\?/);
  const [h1, m1, h2, m2] = bus.prompt.match(/\d+/g).map(Number);
  assert.ok(h1 * 60 + m1 < h2 * 60 + m2);
  check(bus, 'No, he didn’t.');
});

test('将语法填空的答案代回原句，与独立复核过的句子逐一比对', () => {
  // 只列句子中的英文部分。大小写、助动词和动词形式都参与比对。
  const complete = {
    '人称代词': ['She is my friend.', 'He is nine.', 'We are in Class Two.', 'They are white.', 'It is new.', 'I am from China.'],
    '物主代词': ['This is my pencil.', 'These are our bags.', 'It is her cap.', 'These are their bikes.', 'It is yours.', 'It is ours.'],
    '时间介词': ['The show starts at seven o’clock.', 'We have music class on Tuesdays.', 'My birthday is in April.',
      'We walk the dog in the morning.', 'The race is on June 1st.', 'Our school opened in 2015.'],
    '一般现在时': ['Mum walks to work every day.', 'Leo often watches TV after dinner.', 'My cousin studies English on Fridays.',
      'The twins have breakfast at home every day.', 'Does your dad cook on Sundays?', 'Eva doesn’t drink coffee.'],
    '现在进行时': ['The baby is sleeping now.', 'The girls are singing in the hall.', 'I am writing a letter now.',
      'We are swimming in the pool now.', 'What are the children doing now?', 'Is Ben making a model plane now?'],
    '数量表达': ['How much water is in the bottle?', 'How many apples are on the plate?', 'We need two slices of bread.',
      'I have a few friends in this town.', 'There is a little milk in the cup.', 'I don’t have any money with me.'],
    '计划与邀请': ['She is going to visit her aunt on Sunday.', 'We are going to plant trees tomorrow.', 'Is he going to buy a new bike?',
      'Would you like to come to our party?', 'Shall we have a picnic this weekend?', 'How about watching a movie tonight?'],
    '过去的事情': ['Dad told me a story last night.', 'We didn’t catch the bus yesterday.', 'Were you at the museum last Saturday?',
      'There was a small shop here ten years ago.', 'What did Lily have for lunch yesterday?', 'My parents moved to a new house last year.'],
    '句意与连接词': ['I wore a coat because it was cold.', 'It was raining, so we stayed inside.', 'The bag looks small, but it can hold ten books.',
      'Would you like tea or juice?', 'Wash your hands before you eat.', 'If it is sunny tomorrow, we will go hiking.']
  };
  for (const [topic, sentences] of Object.entries(complete)) {
    const questions = group(topic);
    assert.equal(questions.length, sentences.length, topic);
    questions.forEach((q, i) => {
      const matches = q.choices.filter(c => q.prompt.replace('___', c).includes(sentences[i]));
      assert.equal(matches.length, 1, q.id);
      check(q, matches[0]);
    });
  }
});
