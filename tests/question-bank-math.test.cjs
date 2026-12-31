const { test } = require('node:test');
const assert = require('node:assert/strict');
const rows = require('../src/question-bank-math');
const { load } = require('./question-bank-fixture.cjs');

// 从题面读数，不使用生成器的序号、答案或中间变量。分数以数值比较，
// 避免把与正确选项等值的不同写法当作有效干扰项。
const value = text => {
  assert.match(text, /^(?:\d+(?:\.\d+)?|\d+\/[1-9]\d*)$/);
  const [n, d = 1] = text.split('/').map(Number);
  return n / d;
};

const solve = {
  数的顺序: ([x]) => x + 1,
  数的组成: ([t, u]) => Number(`${t}${u}`),
  合起来有多少: ([x, y]) => x + y,
  认识整时: ([minuteMark, hourMark]) => {
    assert.equal(minuteMark, 12);
    return hourMark;
  },
  填加数: ([x, total]) => total - x,
  两位数减一位数: ([x, y]) => x - y,
  按规律数数: ([step, x, y, z]) => {
    assert.equal(y - x, step);
    assert.equal(z - y, step);
    return x + 3 * step;
  },
  退位减法: ([x, y]) => {
    assert.ok(x % 10 < y);
    return x - y;
  },
  比多少: ([x, y]) => x - y,
  加减混合: ([x, enter, leave]) => x + enter - leave,

  元和角: ([x, y]) => x * 10 + y,
  米和厘米: ([x, y]) => x * 100 + y,
  几个几: ([x, y]) => x * y,
  购物找零: ([price, paid]) => paid - price,
  认识时间: ([h1, m1, h2, m2]) => (h2 - h1) * 60 + m2 - m1,
  平均分: ([total, people]) => total / people,
  凑整元: ([yuan, jiao, price]) => (yuan * 10 + jiao + price) / 10,
  有余数的除法: ([total, size]) => total % size,
  乘加: ([x, y, z]) => x * y + z,
  先乘后减: ([start, x, y]) => start - x * y,

  分和秒: ([m, s]) => m * 60 + s,
  千克和克: ([kg, g]) => kg * 1000 + g,
  整百数相加: ([x, y]) => x + y,
  倍的认识: ([x, y]) => x * y,
  正方形周长: ([x]) => x * 4,
  同分母分数相减: ([x, d, y, e]) => {
    assert.equal(d, e);
    return x / d - y / e;
  },
  '24 时计时法': ([hour, minute, cycle, resultMinute]) => {
    assert.equal(cycle, 24);
    assert.equal(minute, resultMinute);
    return hour + 12;
  },
  间隔问题: ([distance, spacing]) => {
    let flags = 0;
    for (let x = 0; x <= distance; x += spacing) flags++;
    return flags;
  },
  单价: ([qty, paid]) => paid / qty,
  租车问题: ([passengers, seats]) => Math.ceil(passengers / seats),
  已知面积求宽: ([area, length]) => area / length,
  两步计算: ([boxes, n, sold]) => boxes * n - sold,

  小数点移动: ([x, y]) => x * y,
  平角: ([x]) => 180 - x,
  公顷: ([x]) => x * 10000,
  小数加法: ([x, y]) => x + y,
  三角形内角和: ([x, y]) => 180 - x - y,
  路程与速度: ([hours, km]) => km / hours,
  平均数: nums => nums.reduce((a, b) => a + b) / nums.length,
  乘法分配律: ([a, b, c, d]) => a * b + c * d,
  鸡兔同笼: ([n, legs]) => {
    for (let rabbits = 0; rabbits <= n; rabbits++) {
      if (rabbits * 4 + (n - rabbits) * 2 === legs) return rabbits;
    }
    assert.fail('鸡兔数量无解');
  },

  小数乘整数: ([x, y]) => x * y,
  解方程: ([x, y]) => x + y,
  分数的基本性质: ([n, d, e]) => n / d * e,
  除数是小数: ([x, y]) => x / y,
  三角形面积: ([base, height]) => base * height / 2,
  平行四边形面积: ([base, height]) => base * height,
  正方体体积: ([side]) => side * side * side,
  长方体表面积: ([l, w, h]) => (l + w) * 2 * h + 2 * l * w,
  最小公倍数: ([x, y]) => {
    for (let seconds = 1; seconds <= x * y; seconds++) {
      if (seconds % x === 0 && seconds % y === 0) return seconds;
    }
    assert.fail('找不到公倍数');
  },
  梯形求高: ([area, top, bottom]) => area / ((top + bottom) / 2),

  分数乘整数: ([x, a, b]) => x * a / b,
  圆的周长: ([d, pi]) => pi * d,
  比值: ([x, y]) => x / y,
  已知部分求整体: ([n, d, part]) => part / (n / d),
  折扣: ([price], prompt) => price * ('零一二三四五六七八九'.indexOf(prompt.match(/打(.)折/)[1]) / 10),
  按比分配: ([n, a, b]) => n * a / (a + b),
  圆柱体积: ([r, h, pi]) => pi * r ** 2 * h,
  百分数应用: ([current, percent]) => current / (1 + percent / 100),
  比例尺: ([a, b, cm]) => cm * b / a / 100000
};

test('从题面独立复算全部新增数学题，每题恰有一个数值正确的选项，解析给出同一结果', () => {
  for (const q of rows) {
    const nums = q.prompt.match(/\d+(?:\.\d+)?/g).map(Number);
    const expected = solve[q.topic](nums, q.prompt);
    const values = q.choices.map(value);
    const correct = values.map(n => Math.abs(n - expected) < 1e-9);
    assert.deepEqual(correct, [true, false, false], q.id);
    assert.equal(q.answer, 0, q.id);
    assert.ok(q.explanation.endsWith(` ${q.choices[q.answer]}。`), q.id);
    assert.equal(new Set(values).size, 3, q.id);
    for (const n of values) {
      assert.ok(n > 0 && Number.isFinite(n), q.id);
      if (q.topic === '认识整时') assert.ok(n <= 12, q.id);
      if (q.topic === '24 时计时法') assert.ok(n < 24, q.id);
      if (q.topic === '有余数的除法') assert.ok(n < nums[1], q.id);
      if (q.topic === '同分母分数相减') assert.ok(n < 1, q.id);
      if (['按比分配', '折扣', '百分数应用', '比多少', '鸡兔同笼', '先乘后减'].includes(q.topic)) {
        assert.ok(n < nums[0], q.id);
      }
    }
  }
});

test('旧数学题从两版错题本重做，按题意反验每个选项，唯一解与实际判分一致', () => {
  const {Study} = load();
  const old = Study.builtins().filter(q => q.band && q.subject === 'math');
  assert.equal(old.length, 456);
  // 不带版本的日志保留最早的干扰项，不能拿当前选项替代旧选项验算。
  for (const version of [1, 2]) {
    const log = old.map(({id}, i) => version === 1
      ? [i + 1, id, 1, 'practice'] : [i + 1, id, 1, 'practice', 2]);
    const data = Study.restore({log});
    for (const {id} of old) {
      const q = Study.review(id, data);
      assert.equal(q.version, version, id);
      const [a, b, c, d] = q.prompt.match(/\d+/g).map(Number);
      const satisfies = {
        加法: n => n - a === b, 减法: n => n + b === a,
        数位: n => a - 10 * n >= 0 && a - 10 * n < 10,
        应用题: n => n + b === a,
        乘法: n => n / b === a, 除法: n => n * b === a,
        面积: n => n / a === b, 周长: n => n / 2 - a === b,
        分数: n => Math.abs(n * b * d - (a * d + c * b)) < 1e-9,
        百分数: n => n * 100 === a * b,
        简易方程: n => a * n + b === c, 体积: n => n / a / b === c
      }[q.topic];
      const values = q.choices.map(value);
      assert.equal(new Set(values).size, 3, id);
      assert.equal(values.filter(satisfies).length, 1, id);
      for (const [i, n] of values.entries()) {
        const correct = satisfies(n);
        assert.equal(i === q.answer, correct, id);
        assert.equal(Study.record(data, q, i, 'review'), correct, id);
      }
    }
  }
});

test('数学覆盖 18 个年级难度组合，每格至少 3 个知识点，各知识点正确数值的大小排名均衡', () => {
  assert.equal(rows.length, 720);
  const topics = new Map();
  for (const q of rows) {
    const values = q.choices.map(value);
    const rank = values.filter(n => n < values[q.answer]).length;
    if (!topics.has(q.topic)) topics.set(q.topic, [0, 0, 0]);
    topics.get(q.topic)[rank]++;
  }
  assert.deepEqual([...topics.keys()].sort(), Object.keys(solve).sort());
  for (const [topic, counts] of topics) assert.deepEqual(counts, [4, 4, 4], topic);
  for (let grade = 1; grade <= 6; grade++) {
    for (let difficulty = 1; difficulty <= 3; difficulty++) {
      const cell = rows.filter(q => q.grade === grade && q.difficulty === difficulty);
      const count = {11: 4, 22: 4, 32: 6, 52: 4}[10 * grade + difficulty] || 3;
      assert.equal(cell.length, 12 * count);
      assert.equal(new Set(cell.map(q => q.topic)).size, count);
    }
  }
});
