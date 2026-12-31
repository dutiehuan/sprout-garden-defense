// 内置旧题的 difficulty 是两年一个年段。保留 ID、选项顺序与数学版本，另标单年级和年级内难度。
const QuestionBankLegacy = (() => {
  'use strict';

  // 按原题组内序号标注。每对数字依次为建议年级和难度（1 基础、2 进阶、3 挑战）。
  const levels = {
    'cn1-sound':       '11 12 12 13 12 11 13 12 11 13',
    'cn1-opposite':    '11 11 12 11 12 11 11 11 12 11',
    'cn1-measure':     '21 21 22 21 21 22 22 21 22 23',
    'cn1-read':        '21 21 21 21 21 22 23 22 22 23',
    'cn2-sound':       '31 31 31 32 31 32 33 32 32 33',
    'cn2-characters':  '32 31 33 32 31 32 31 32 33 31',
    'cn2-idioms':      '41 41 42 42 43 42 41 41 42 43',
    'cn2-read':        '42 42 41 41 42 43 41 42 43 43',
    'cn3-sound':       '52 53 51 52 52 53 51 51 52 53',
    'cn3-figures':     '51 51 52 53 52 51 52 52 51 53',
    'cn3-conjunction': '61 61 61 62 62 62 63 63 63 61',
    'cn3-words':       '63 61 62 62 62 62 63 61 61 63',
    'en1-vocab':       '11 11 12 11 12 11 11 12 11 12 11 12 12 12 12 12 13 13 13 13',
    'en1-numbers':     '21 21 21 21 21 21 22 22 22 21',
    'en1-dialog':      '21 21 21 21 22 23 22 23 22 23',
    'en2-vocab':       '32 33 32 31 32 32 32 31 33 31 32 33 31 31 32 31 32 31 33 31',
    'en2-be':          '41 41 41 41 42 42 41 41 41 42',
    'en2-grammar':     '42 41 42 42 42 41 43 43 43 41',
    'en3-vocab':       '52 51 51 51 52 52 52 52 52 51 52 53 53 53 51 52 53 52 52 52',
    'en3-tense':       '61 62 62 62 61 61 62 63 63 63',
    'en3-comparison':  '61 62 62 63 63 61 62 62 63 61'
  };

  function mathLevel(q) {
    const [a, b, c] = q.prompt.match(/\d+/g).map(Number);
    switch (q.id.split('-')[1]) {
      case 'sum': return a + b <= 10 ? 11 : 12;
      case 'sub': return a <= 10 ? 11 : a % 10 < b ? 13 : 12;
      case 'tens': return a % 10 ? 22 : 21;
      case 'word': return a > 10 && a % 10 < b ? 23 : 22;
      case 'mul': return a * b <= 25 ? 31 : 32;
      case 'div': return a <= 25 ? 32 : 33;
      case 'area': return a <= 10 ? 41 : 42;
      case 'perimeter': return a + b <= 12 ? 42 : 43;
      case 'frac': return a + c < 6 ? 51 : 52;
      case 'eq': return c < 50 ? 52 : 53;
      case 'vol': return a * b <= 30 ? 51 : 52;
      case 'pct': return b === 10 ? 61 : b === 15 || b === 75 ? 63 : 62;
      default: throw Error('未分类的数学题 ' + q.id);
    }
  }

  // 只补题意，不改存档依赖的题号、选项次序和正确值。
  const prompts = {
    'cn2-sound-4': '“小树苗慢慢长大了”中的“长”读什么？',
    'cn2-idioms-1': '补全成语“七上八（　）”，末字与“上”意思相反。',
    'cn2-idioms-6': '补全表示心思专一、没有杂念的成语“一心一（　）”。',
    'cn2-read-3': '姐姐把最后一块糕点让给了妹妹。姐姐把糕点让给了谁？'
  };

  function mathPrompt(q) {
    // 原口算中有互换两个数的题对。一边保留口算，另一边练习从情境列式。
    const [a, b, c, d] = q.prompt.match(/\d+/g).map(Number);
    switch (q.topic) {
      case '加法':
        // 原题的第二个加数均为奇数，两个加数都是奇数才有反向题。
        if (a < b && a % 2) return '花坛里有 ' + a + ' 朵红花和 ' + b + ' 朵黄花，一共有几朵花？';
        break;
      case '乘法':
        if (a < b) return '同学们种了 ' + a + ' 行树，每行 ' + b + ' 棵，一共种了多少棵树？';
        break;
      case '分数':
        if (a < c) return '修一条路，上午修了全长的 ' + a + '/' + b + '，下午又修了全长的 ' + c + '/' + d + '。全天共修了全长的几分之几？';
        break;
    }
    return q.prompt;
  }

  function label(q) {
    const i = q.id.lastIndexOf('-');
    const level = q.subject === 'math' ? mathLevel(q) :
      Number(levels[q.id.slice(0, i)]?.split(' ')[Number(q.id.slice(i + 1))]);
    if (!level) throw Error('未分类的旧题 ' + q.id);
    const prompt = q.subject === 'math' ? mathPrompt(q) : prompts[q.id] ?? q.prompt;
    return {...q, prompt, grade:Math.floor(level / 10), difficulty:level % 10, band:q.difficulty};
  }
  return Object.freeze({label});
})();
if (typeof module !== 'undefined') module.exports = QuestionBankLegacy;
