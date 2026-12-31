// 离线小学数学。每个年级分别设基础、提高、挑战三档。
const QuestionBankMath = (() => {
  'use strict';

  const rows = [];
  const tenths = n => String(n / 10);
  const hundredths = n => String(n / 100);

  // 每组 12 题。题号和选项顺序写入答题记录，已发布的组保持不变。
  // 先用整数计算，再按题意显示小数或分数。每组答案的数值排名各占 4 题。
  function series(grade, difficulty, code, topic, make) {
    const patterns = ['012120210102', '220101021210', '101220021012'];
    const ranks = patterns[code.length % patterns.length];
    for (let i = 0; i < 12; i++) {
      const [prompt, n, reason, step = 1, show = String] = make(i, i % 4, Math.floor(i / 4));
      const offsets = [[1, 2], [-1, 1], [-2, -1]][ranks[i]];
      const choices = [n, ...offsets.map(k => n + k * step)].map(show);
      rows.push({
        id: `qb-math-${code}-${i}`, subject: 'math', grade, difficulty, topic,
        prompt, choices, answer: 0, explanation: `${reason}${choices[0]}。`
      });
    }
  }

  // 一年级
  series(1, 1, 'next', '数的顺序', i => {
    const n = 3 + i;
    return [`从小到大一个一个数，${n} 后面紧接着几？`, n + 1, `往后数一个就加 1，${n} + 1 = `];
  });
  series(1, 1, 'digits', '数的组成', (i, a, b) => {
    const t = 3 + a, u = 2 + b;
    return [`${t} 个十和 ${u} 个一合起来是几？`, t * 10 + u, `十位写 ${t}，个位写 ${u}，合起来是 `, 10];
  });
  series(1, 1, 'fruit', '合起来有多少', (i, a, b) => {
    const x = 3 + a, y = 2 + b;
    return [`盘里有 ${x} 个苹果和 ${y} 个梨，一共有几个水果？`, x + y, `把两种水果的个数相加，${x} + ${y} = `];
  });

  series(1, 2, 'missing', '填加数', (i, a, b) => {
    const x = 6 + b, y = 5 + a;
    return [`${x} + □ = ${x + y}，□ 里填几？`, y, `用总数减去已知的加数，${x + y} − ${x} = `];
  });
  series(1, 2, 'subtract', '两位数减一位数', (i, a, b) => {
    const x = 37 + 10 * a, y = 2 + b;
    return [`${x} − ${y} = ？`, x - y, `个位上 7 − ${y} = ${7 - y}，十位不变，得 `];
  });
  series(1, 2, 'skip', '按规律数数', i => {
    const x = 2 + i;
    return [`每次多 2，${x}、${x + 2}、${x + 4}，下一个数是几？`, x + 6, `给最后的数再加 2，${x + 4} + 2 = `, 2];
  });

  series(1, 3, 'borrow', '退位减法', (i, a, b) => {
    const x = 32 + 10 * a, y = 5 + b;
    return [`${x} − ${y} = ？`, x - y, `先减 2 到整十，再减 ${y - 2}，${x - 2} − ${y - 2} = `];
  });
  series(1, 3, 'less', '比多少', (i, a, b) => {
    const x = 12 + a, y = 3 + b;
    return [`小云有 ${x} 张画片，比小雨多 ${y} 张。小雨有几张？`, x - y, `小雨的画片少，要从小云的张数里减去 ${y}，${x} − ${y} = `];
  });
  series(1, 3, 'bus', '加减混合', (i, a, b) => {
    const x = 7 + a, y = 3 + b, z = 2 + a % 3;
    return [`车上有 ${x} 名乘客，上来 ${y} 名，又下去 ${z} 名。现在有几名乘客？`,
      x + y - z, `上车后有 ${x + y} 名，再减下车人数，${x + y} − ${z} = `];
  });

  // 二年级
  series(2, 1, 'money', '元和角', (i, a, b) => {
    const x = 4 + a, y = 2 + 2 * b;
    return [`${x} 元 ${y} 角一共是多少角？`, 10 * x + y, `1 元是 10 角，${x} 元是 ${x * 10} 角。${x * 10} + ${y} = `, 10];
  });
  series(2, 1, 'length', '米和厘米', (i, a, b) => {
    const x = 3 + a, y = 15 + 10 * b;
    return [`${x} 米 ${y} 厘米等于多少厘米？`, 100 * x + y, `1 米是 100 厘米，${x} 米是 ${x * 100} 厘米。${x * 100} + ${y} = `, 10];
  });
  series(2, 1, 'groups', '几个几', (i, a, b) => {
    const x = 3 + a, y = 4 + b;
    return [`种了 ${x} 行小树，每行 ${y} 棵。一共种了几棵？`, x * y, `${x} 个 ${y} 相加，用乘法算，${x} × ${y} = `, y];
  });

  series(2, 2, 'change', '购物找零', i => {
    const price = 16 + i * 2;
    return [`一盒彩笔 ${price} 元，付了 50 元。应找回多少元？`, 50 - price, `付出的钱减去价钱，50 − ${price} = `, 2];
  });
  series(2, 2, 'clock', '认识时间', (i, a, b) => {
    const start = 5 + a * 5, end = 35 + b * 5;
    return [`从上午 8 时 ${start} 分到上午 8 时 ${end} 分，经过多少分钟？`,
      end - start, `都在 8 时这一小时内，直接减分钟数，${end} − ${start} = `, 5];
  });
  series(2, 2, 'share', '平均分', (i, a, b) => {
    const x = 4 + a, y = 3 + b;
    return [`${x * y} 颗糖平均分给 ${y} 人，每人几颗？`, x, `因为 ${y} × ${x} = ${x * y}，所以 ${x * y} ÷ ${y} = `];
  });

  series(2, 3, 'left', '有余数的除法', (i, a, b) => {
    const r = 3 + a, q = 3 + b, d = 9;
    return [`${q * d + r} 朵花，每 ${d} 朵扎一束。尽量多扎后还剩几朵？`,
      r, `能扎 ${q} 束，用去 ${q * d} 朵。剩下 ${q * d + r} − ${q * d} = `];
  });
  series(2, 3, 'books', '乘加', (i, a, b) => {
    const x = 4 + a, y = 5 + b, z = 2 + b;
    return [`书架有 ${x} 层，每层 ${y} 本书，桌上另有 ${z} 本。合计几本？`,
      x * y + z, `书架上有 ${x} × ${y} = ${x * y} 本，再加桌上的，${x * y} + ${z} = `, y];
  });
  series(2, 3, 'buy', '先乘后减', (i, a, b) => {
    const x = 3 + a, y = 4 + b;
    return [`小松有 50 元，买了 ${x} 本笔记本，每本 ${y} 元。还剩多少元？`,
      50 - x * y, `先算花了 ${x} × ${y} = ${x * y} 元，再算剩下的钱，50 − ${x * y} = `, y];
  });

  // 三年级
  series(3, 1, 'seconds', '分和秒', (i, a, b) => {
    const m = 3 + a, s = 15 + 10 * b;
    return [`${m} 分 ${s} 秒是多少秒？`, m * 60 + s, `每分钟有 60 秒，${m} × 60 + ${s} = `, 60];
  });
  series(3, 1, 'mass', '千克和克', (i, a, b) => {
    const x = 3 + a, y = 200 + 100 * b;
    return [`${x} 千克 ${y} 克是多少克？`, x * 1000 + y, `1 千克是 1000 克，${x * 1000} + ${y} = `, 100];
  });
  series(3, 1, 'triple', '整百数相加', (i, a, b) => {
    const x = 4 + a, y = 1 + b;
    return [`${x * 100} + ${y * 100} = ？`, (x + y) * 100, `${x} 个百加 ${y} 个百得 ${x + y} 个百，也就是 `, 100];
  });

  series(3, 2, 'multiple', '倍的认识', (i, a, b) => {
    const x = 12 + a, y = 3 + b;
    return [`池中有 ${x} 条红鱼，黑鱼的条数是红鱼的 ${y} 倍。有几条黑鱼？`,
      x * y, `求 ${x} 的 ${y} 倍，用乘法，${x} × ${y} = `, x];
  });
  series(3, 2, 'square', '正方形周长', i => {
    const x = 5 + i;
    return [`正方形边长 ${x} 厘米，周长是多少厘米？`, x * 4, `正方形的 4 条边一样长，${x} × 4 = `, 4];
  });
  series(3, 2, 'part', '同分母分数相减', (i, a, b) => {
    const x = 6 + a, y = 1 + b, d = x + 3;
    return [`${x}/${d} − ${y}/${d} = ？`, x - y, `分母不变，分子相减得 ${x} − ${y} = ${x - y}，差是 `, 1, n => `${n}/${d}`];
  });

  series(3, 3, 'seats', '租车问题', (i, a, b) => {
    const x = 4 + a, r = 1 + b;
    return [`${x * 6 + r} 名乘客乘车，每辆车最多坐 6 名乘客。至少要几辆车？`,
      x + 1, `坐满 ${x} 辆还剩 ${r} 人，需要再加一辆，${x} + 1 = `];
  });
  series(3, 3, 'side', '已知面积求宽', (i, a, b) => {
    const x = 12 + a, y = 4 + b;
    return [`长方形菜地面积为 ${x * y} 平方米，长 ${x} 米，宽几米？`,
      y, `用面积除以长求宽，${x * y} ÷ ${x} = `];
  });
  series(3, 3, 'boxes', '两步计算', (i, a, b) => {
    const x = 12 + a, y = 15 + b;
    return [`仓库有 ${x} 箱橙子，每箱 ${y} 个，卖出 56 个，还剩几个？`,
      x * y - 56, `原有 ${x} × ${y} = ${x * y} 个，剩下 ${x * y} − 56 = `, 10];
  });

  // 四年级
  series(4, 1, 'times', '小数点移动', (i, a, b) => {
    const n = 211 + a * 100 + b * 10;
    return [`${hundredths(n)} × 10 = ？`, n, `乘 10 时小数点向右移动一位，结果是 `, 10, tenths];
  });
  series(4, 1, 'degrees', '平角', i => {
    const x = 35 + 5 * i;
    return [`一个平角分成两个角，一个是 ${x}°，另一个是多少度？`, 180 - x, `平角是 180°，用 180 − ${x} = `, 5];
  });
  series(4, 1, 'hectare', '公顷', i => {
    const x = 3 + i;
    return [`${x} 公顷等于多少平方米？`, x * 10000, `1 公顷是 10000 平方米，${x} × 10000 = `, 10000];
  });

  series(4, 2, 'decimal', '小数加法', (i, a, b) => {
    const x = 236 + a * 100, y = 175 + b * 10;
    return [`${hundredths(x)} + ${hundredths(y)} = ？`,
      x + y, `把小数点对齐，从百分位加起，满十进一，和是 `, 10, hundredths];
  });
  series(4, 2, 'triangle', '三角形内角和', (i, a, b) => {
    const x = 30 + 5 * a, y = 55 + 5 * b;
    return [`三角形的两个内角是 ${x}° 和 ${y}°，第三个内角是多少度？`,
      180 - x - y, `三个内角的和是 180°，180 − ${x} − ${y} = `, 5];
  });
  series(4, 2, 'speed', '路程与速度', (i, a, b) => {
    const x = 45 + a * 5, y = 3 + b;
    return [`汽车匀速行驶，${y} 小时行了 ${x * y} 千米，每小时行多少千米？`,
      x, `速度等于路程除以时间，${x * y} ÷ ${y} = `, 5];
  });

  series(4, 3, 'mean', '平均数', (i, a, b) => {
    const n = 14 + i, x = n - 3 - a, y = n + 1 + b, z = n * 3 - x - y;
    return [`三人分别跳了 ${x}、${y}、${z} 下，平均每人跳多少下？`,
      n, `先合计 ${x} + ${y} + ${z} = ${n * 3}，再平均分，${n * 3} ÷ 3 = `];
  });
  series(4, 3, 'factor', '乘法分配律', (i, a, b) => {
    const x = 21 + i, y = 65 + 3 * b + a;
    return [`${x} × ${y} + ${x} × ${100 - y} = ？`, 100 * x, `用乘法分配律，${x} ×（${y} + ${100 - y}）= ${x} × 100 = `, 100];
  });
  series(4, 3, 'animals', '鸡兔同笼', (i, a, b) => {
    const rabbits = 4 + a, total = 12 + b, legs = 2 * (total + rabbits);
    return [`鸡兔共 ${total} 只，共 ${legs} 条腿。有几只兔子？`,
      rabbits, `若全是鸡则有 ${2 * total} 条腿，每换成一只兔多 2 条，（${legs} − ${2 * total}）÷ 2 = `];
  });

  // 五年级
  series(5, 1, 'multiply', '小数乘整数', (i, a, b) => {
    const x = 13 + 2 * a, y = 3 + b;
    return [`${tenths(x)} × ${y} = ？`, x * y, `先算 ${x} × ${y} = ${x * y}，再把积缩小到原来的十分之一，得 `, 10, tenths];
  });
  series(5, 1, 'balance', '解方程', (i, a, b) => {
    const n = 23 + a, x = 11 + b;
    return [`x − ${x} = ${n}，求 x。`, n + x, `方程两边同时加上 ${x}，x = ${n} + ${x} = `, 2];
  });
  series(5, 1, 'equivalent', '分数的基本性质', (i, a, b) => {
    const x = 2 + a, y = 3 + b;
    return [`${x}/7 = □/${7 * y}，□ 里填几？`, x * y, `分母由 7 乘 ${y} 得到 ${7 * y}，分子也乘 ${y}，${x} × ${y} = `, x];
  });

  series(5, 2, 'divide', '除数是小数', (i, a, b) => {
    const x = 13 + a, y = 4 + b;
    return [`${tenths(x * y)} ÷ ${tenths(y)} = ？`, x, `被除数和除数同时乘 10，商不变，${x * y} ÷ ${y} = `];
  });
  series(5, 2, 'field', '三角形面积', (i, a, b) => {
    const x = 10 + 2 * a, y = 5 + b;
    return [`三角形底 ${x} 厘米，对应的高 ${y} 厘米，面积是多少平方厘米？`,
      x * y / 2, `底乘高再除以 2，${x} × ${y} ÷ 2 = `, x / 2];
  });
  series(5, 2, 'parallelogram', '平行四边形面积', (i, a, b) => {
    const x = 9 + a, y = 5 + b;
    return [`平行四边形底 ${x} 米，对应的高 ${y} 米，面积是多少平方米？`,
      x * y, `沿高剪拼成长方形，面积等于底乘高，${x} × ${y} = `, x];
  });

  series(5, 3, 'surface', '长方体表面积', (i, a, b) => {
    const x = 8 + a, y = 5 + b, z = 3;
    return [`长方体长 ${x}、宽 ${y}、高 ${z} 厘米，表面积是多少平方厘米？`,
      2 * (x * y + x * z + y * z), `三对相对的面分别相等，（${x * y} + ${x * z} + ${y * z}）× 2 = `, 6];
  });
  series(5, 3, 'bells', '最小公倍数', (i, a, b) => {
    const x = 3 + i, y = 2 + b;
    return [`两盏灯分别每 ${x * y} 秒、每 ${x * (y + 1)} 秒闪一次。现在同时闪，再过几秒首次同时闪？`,
      x * y * (y + 1), `求最小公倍数。最大公因数是 ${x}，所以 ${x * y} × ${x * (y + 1)} ÷ ${x} = `, x];
  });
  series(5, 3, 'trap', '梯形求高', (i, a, b) => {
    const x = 4 + a, y = 10 + a, h = 5 + b, area = (x + y) * h / 2;
    return [`梯形面积 ${area} 平方厘米，上底 ${x} 厘米，下底 ${y} 厘米，高几厘米？`,
      h, `面积乘 2，再除以上下底的和，${area} × 2 ÷（${x} + ${y}）= `];
  });

  // 六年级
  series(6, 1, 'fraction', '分数乘整数', (i, a, b) => {
    const n = 4 + a, x = 2 + b;
    return [`${7 * n} × ${x}/7 = ？`, n * x, `先约分，${7 * n} ÷ 7 = ${n}，再算 ${n} × ${x} = `, x];
  });
  series(6, 1, 'diameter', '圆的周长', i => {
    const d = 4 + i;
    return [`圆的直径为 ${d} 厘米，π 取 3.14，周长是多少厘米？`,
      314 * d, `周长等于圆周率乘直径，3.14 × ${d} = `, 314, hundredths];
  });
  series(6, 1, 'rate', '比值', (i, a, b) => {
    const x = 4 + a, y = 5 + b;
    return [`${x * y}∶${y} 的比值是多少？`, x, `用前项除以后项，${x * y} ÷ ${y} = `];
  });

  series(6, 2, 'whole', '已知部分求整体', (i, a, b) => {
    const n = 6 + a, x = 2 + b;
    return [`一本书的 ${x}/5 是 ${x * n} 页，这本书一共有多少页？`,
      n * 5, `每份有 ${x * n} ÷ ${x} = ${n} 页，5 份共有 ${n} × 5 = `, 5];
  });
  series(6, 2, 'discount', '折扣', (i, a, b) => {
    const x = 40 + 10 * a, y = 6 + b;
    return [`球拍原价 ${x} 元，打${'六七八'[b]}折后售价多少元？`,
      x * y / 10, `按原价的 ${y * 10}% 出售，${x} × ${y * 10}% = `, 2];
  });
  series(6, 2, 'ratio', '按比分配', (i, a, b) => {
    const x = 4 + a, y = 4 + b, total = (x + 3) * y;
    return [`把 ${total} 颗珠子按 ${x}∶3 分给甲、乙，甲分到几颗？`,
      x * y, `每份 ${total} ÷（${x} + 3）= ${y} 颗，甲分 ${x} 份，${y} × ${x} = `, y];
  });

  series(6, 3, 'cylinder', '圆柱体积', (i, a, b) => {
    const r = 3 + a, h = 5 + b;
    return [`圆柱底面半径 ${r} 厘米，高 ${h} 厘米。π 取 3.14，体积是多少立方厘米？`,
      314 * r * r * h, `底面积乘高，3.14 × ${r} × ${r} × ${h} = `, 314 * r * r, hundredths];
  });
  series(6, 3, 'increase', '百分数应用', (i, a, b) => {
    const x = 40 + a * 20, y = 10 + b * 5, n = x * (100 + y) / 100;
    return [`今年收获 ${n} 千克，比去年增加 ${y}%。去年收获多少千克？`,
      x, `去年是单位“1”，今年是去年的 ${100 + y}%。${n} ÷ ${100 + y}% = `, 2];
  });
  series(6, 3, 'map', '比例尺', (i, a, b) => {
    const x = 4 + a, y = 2 + b;
    return [`地图比例尺是 1∶${100000 * y}。图上 ${x} 厘米代表实际多少千米？`,
      x * y, `实际每 100000 厘米是 1 千米，图上 1 厘米代表 ${y} 千米，${x} × ${y} = `, y];
  });


  series(1, 1, 'clockface', '认识整时', i => {
    // 让钟面边界处的备选时刻也在 1 到 12 之间。
    const h = [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 10, 12][i];
    return [`钟面上，分针指着 12，时针指着 ${h}，现在是几时？`,
      h, `分针指着 12 是整时。时针指着几就是几时，所以填 `];
  });

  series(2, 2, 'pencil', '凑整元', (i, a, b) => {
    const yuan = 2 + b, jiao = 4 + a;
    return [`一支铅笔 ${yuan} 元 ${jiao} 角，一块橡皮 ${10 - jiao} 角。合起来共几元？`,
      yuan + 1, `${jiao} 角和 ${10 - jiao} 角正好凑成 1 元，${yuan} + 1 = `];
  });

  series(3, 2, 'afternoon', '24 时计时法', i => {
    const h = 1 + i % 9, m = 10 + i % 4 * 10, period = h <= 5 ? '下午' : '晚上';
    return [`${period} ${h} 时 ${m} 分，用 24 时计时法写成 □ 时 ${m} 分。□ 里填几？`,
      h + 12, `${period}的小时数加上 12，分钟数不变，${h} + 12 = `];
  });
  series(3, 2, 'flags', '间隔问题', (i, a, b) => {
    const gaps = 6 + a, spacing = 3 + b;
    return [`直路长 ${gaps * spacing} 米，在路的一侧每隔 ${spacing} 米插一面旗，两端都插。一共插几面？`,
      gaps + 1, `有 ${gaps * spacing} ÷ ${spacing} = ${gaps} 个间隔，两端都插，旗数比间隔数多 1，得 `];
  });
  series(3, 2, 'unitprice', '单价', (i, a, b) => {
    const price = 12 + a, qty = 4 + b;
    return [`买 ${qty} 个同价的水杯共花 ${qty * price} 元，每个水杯多少元？`,
      price, `把总价按水杯个数平均分，${qty * price} ÷ ${qty} = `];
  });

  series(5, 2, 'cube', '正方体体积', i => {
    const x = 3 + i;
    return [`正方体的棱长为 ${x} 厘米，体积是多少立方厘米？`,
      x ** 3, `正方体的长、宽、高都等于棱长，${x} × ${x} × ${x} = `, x * x];
  });

  return rows;
})();
if (typeof module !== 'undefined') module.exports = QuestionBankMath;
