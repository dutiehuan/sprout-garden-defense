const {test} = require('node:test');
const assert = require('node:assert/strict');
const rows = require('../src/question-bank-cn.js');
const lookup = new Map(rows.map(q => [q.id, q]));
const {load} = require('./question-bank-fixture.cjs');
const legacy = new Map(load().Study.builtins()
  .filter(q => q.subject === 'cn' && q.band).map(q => [q.id, q]));

test('原库语文 120 题按稳定题号核对答案，字音包括声调', () => {
  const answers = {
    'cn1-sound': 'sǎn chuán qīng yuè lín shī duǒ chūn niǎo yún',
    'cn1-opposite': '矮 热 近 晚 重 慢 右 白 关 少',
    'cn1-measure': '条 棵 辆 朵 本 张 双 块 把 艘',
    'cn1-read': '浇花 篮子里 雪 小松鼠 闹钟 夜晚 弟弟 椅子下 苹果 挡雨',
    'cn2-sound': 'háng yuè zhòng chóng zhǎng zhī zhāo dū gàn dào',
    'cn2-characters': '碧 进 澈 静 园 探 个 净 驶 护',
    'cn2-idioms': '色 下 足 兔 牢 蛙 意 语 疑 剑',
    'cn2-read': '热心 下雨 清晨 妹妹 焦急 微笑 怕吵醒奶奶 平静 嘱咐 仍旧',
    'cn3-sound': 'qiǎng jiàng chǔ mú shì jǐ zǎi zài bó cī',
    'cn3-figures': '比喻 拟人 反问 设问 夸张 拟人 比喻 反问 夸张 拟人',
    'cn3-conjunction': '但是 所以 而且 如果 只有 都 而是 不如 即使 又',
    'cn3-words': '琢磨 刷新 庄严 默契 防止 曲折 采纳 改变 忽然 镇定'
  };
  const checked = new Set();
  for (const [prefix, words] of Object.entries(answers)) {
    words.split(' ').forEach((word, i) => {
      const id = prefix + '-' + i;
      const q = legacy.get(id);
      assert.ok(q, id);
      assert.equal(q.choices[q.answer], word, q.prompt);
      checked.add(id);
    });
  }
  assert.equal(checked.size, 120);
  assert.equal(checked.size, legacy.size);
});

test('旧题用语境消除长大的读音、成语末字和糕点去向的歧义', () => {
  assert.match(legacy.get('cn2-sound-4').prompt, /树苗.*长大了/u);
  // “七上八落”和“一心一力”也能成词，必须保留限定。
  assert.match(legacy.get('cn2-idioms-1').prompt, /末字与“上”意思相反/u);
  assert.match(legacy.get('cn2-idioms-6').prompt, /心思专一/u);
  assert.match(legacy.get('cn2-read-3').prompt, /让给了谁/u);
});

// 以题号取题，判定时读 answer 指向的文本，不依赖数组或题目顺序。
function checkAnswers(expected) {
  for (const [key, answer] of Object.entries(expected)) {
    const q = lookup.get('qb-cn-' + key);
    assert.ok(q, key);
    assert.equal(q.choices[q.answer], answer, q.prompt);
  }
}

test('语文六个年级各档至少十题，每档至少两类知识点', () => {
  for (let grade = 1; grade <= 6; grade++) {
    for (let difficulty = 1; difficulty <= 3; difficulty++) {
      const group = rows.filter(q => q.grade === grade && q.difficulty === difficulty);
      const label = grade + '年级，难度' + difficulty;
      assert.ok(group.length >= 10, label);
      assert.ok(new Set(group.map(q => q.topic)).size >= 2, label);
    }
  }
});

test('语文拼音与多音字逐题核对声调，同字换语境时读音正确', () => {
  const sounds = {
    '马':'mǎ', '火':'huǒ', '山':'shān', '土':'tǔ', '门':'mén',
    '还有一块饼干':'hái', '把书还给他':'huán', '爷爷在种菜':'zhòng',
    '种子发芽了':'zhǒng', '天空很蓝':'kōng', '小船停泊在岸边':'bó',
    '捧着盛开的鲜花':'shèng', '请帮我盛一碗饭':'chéng',
    '她会弹钢琴':'tán', '他把消息转告了我':'zhuǎn'
  };
  const phonetics = rows.filter(q => ['拼音', '多音字', '多音字辨读'].includes(q.topic));
  assert.equal(phonetics.length, Object.keys(sounds).length);
  for (const q of phonetics) {
    const word = q.prompt.match(/“(.+?)”/u)[1];
    assert.equal(q.choices[q.answer], sounds[word], q.prompt);
    for (const syllable of q.choices) {
      assert.equal(syllable.normalize('NFC'), syllable);
      assert.equal(syllable.match(/[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/gu)?.length, 1, syllable);
    }
  }
});

test('语文填空复原后命中量词搭配、正确字形和完整成语，干扰项不能命中', () => {
  const targets = {
    pen:'一支铅笔', bird:'一只小鸟', flag:'一面红旗', horse:'一匹白马', star:'几颗星星',
    hat:'戴上了帽子', ball:'踢进球门', rain:'大雨', song:'唱起了歌',
    kite:'放风筝', boat:'一起划船', flower:'浇花', drum:'敲鼓', tree:'栽了一排小树',
    qing:'放晴', bian:'分辨', zhan:'车站', jing:'风景', jun:'骏马',
    order:'遵守交通规则', secret:'保守秘密', opinion:'发表自己的看法',
    habit:'养成良好的阅读习惯', wish:'实现了儿时的愿望',
    brave:'一往无前', patient:'不厌其烦', calm:'迫不及待', splendid:'赞不绝口', crowd:'络绎不绝'
  };
  for (const [key, phrase] of Object.entries(targets)) {
    const q = lookup.get('qb-cn-' + key);
    assert.equal(q.prompt.split('（　）').length, 2, q.prompt);
    q.choices.forEach((choice, i) => {
      const filled = q.prompt.replace('（　）', choice);
      assert.equal(filled.includes(phrase), i === q.answer, filled);
    });
  }
});

test('语文题面排除同样成立的搭配，阅读推断和词义解释有依据', () => {
  // “晴朗”和“清朗”都能形容天气，换用“放晴”使三个字只有一个能填入。
  const qing = lookup.get('qb-cn-qing');
  const valid = qing.choices.filter(c => /放晴|天气[晴清]朗/u.test(qing.prompt.replace('（　）', c)));
  assert.deepEqual(valid, ['晴']);
  assert.match(lookup.get('qb-cn-jun').prompt, /跑得快的好马/u);
  assert.match(lookup.get('qb-cn-shade').prompt, /同一棵树/u);
  const slow = lookup.get('qb-cn-slow');
  assert.match(slow.prompt, /等/u);
  assert.match(slow.choices[slow.answer], /等待/u);
  for (const id of ['hope', 'see']) {
    assert.match(lookup.get('qb-cn-' + id).explanation, /眺望.*向远处看/u);
  }
});

test('语文识字、标点和句式专项，标点选项保存为全角符号', () => {
  checkAnswers({
    forest:'林', bright:'明', good:'好', rest:'木', ask:'口',
    river:'河', copper:'铜', peach:'桃', frog:'蛙', run:'跑',
    when:'？', wow:'！', tell:'。', pause:'，',
    balloon:'气球被风吹走了。', window:'小林把窗户擦干净了。',
    borrow:'小石向小安借了字典。', asked:'这片树林值得保护。',
    double:'我只好承认自己错了。', each:'所有队员都没有中途退出。',
    notify:'小川说，他的书在我桌上。', visit:'老师通知周二去参观。',
    return:'姐姐请弟弟把伞借给她。', owner:'小明和小强说起小强的画。'
  });
});

test('语文阅读专项，核对顺序、指代、说明方法和材料支持的结论', () => {
  checkAnswers({
    seat:'小米', pear:'桃', seed:'种子', gate:'石凳上', cups:'白的', race:'小鹿',
    note:'小雨', plum:'时间先后', key:'放入小苗', day:'周四', road:'通往溪边的路',
    shade:'季节在变，地点相同', data:'列数字', compare:'作比较', sample:'举例子',
    analogy:'打比方', classify:'分类别', zhi:'那只鸟', nai:'才', jie:'都', yue:'说', bu:'未',
    progress:'递进', choice:'选择', despite:'转折', parallel:'并列',
    survey:'受访同学中多数喜欢读科普书。', garden:'逐种核对后整理出的百种植物名录',
    cause:'长椅和读书的人都增加了。', fact:'比赛在下午两点开始。', source:'裁判组赛后公布的成绩表',
    link:'承上启下', theme:'在反复尝试中解决问题', perspective:'我亲眼看到的动作'
  });
});

test('语文识词、词义辨析、情境搭配和病句修改核对', () => {
  checkAnswers({
    rice:'大米', hand:'手心', eye:'目', mouth:'口', water:'开水', scent:'鼻子',
    happy:'高兴', careful:'认真', begin:'结束', wide:'窄', dry:'干',
    season:'秋天', direction:'西北', feel:'兴奋', noise:'哗啦啦', taste:'酸溜溜',
    single:'聚精会神', colors:'五彩缤纷', silent:'鸦雀无声', bustle:'热闹非凡', panic:'手足无措',
    quiet:'安静', hope:'盼望', solid:'结实', protect:'保护', see:'眺望',
    repeat:'又', pair:'提高', lack:'同学们', scope:'直尺', conflict:'把“都”改为“几乎都”',
    deep:'程度高', open:'绽放', familiar:'熟悉', light:'光线强', fine:'详细',
    mirror:'一针见血', practice:'熟能生巧', whole:'以偏概全', first:'事先做好准备', listenall:'集思广益'
  });
});

test('语文语境推断、表达效果与得体用语核对', () => {
  checkAnswers({
    bag:'包', color:'叶子', morning:'洗脸', raincoat:'雨衣上',
    letter:'昨天，姐姐寄出了一封信。', squirrel:'毛茸茸的松鼠跳上树枝。',
    sweet:'终于', branches:'茂密的树冠', melt:'由不高兴变得高兴', glimpse:'一闪',
    near:'有人走到了门前', schoolbag:'得到表扬的喜悦', nest:'筑巢', lost:'丢了蓝色水杯的人',
    speech:'语言', action:'动作', thought:'心理描写', hair:'外貌', look:'神态',
    clock:'急切', title:'多彩的课间活动', exclusive:'小兰一人', almost:'几乎', promise:'每天读十页书',
    hesitate:'犹豫', grass:'嫩芽向上用力', empty:'用物品依旧反衬人的缺席',
    listen:'教室的安静', slow:'等待时觉得时间很漫长',
    library:'请小声一点，好吗？', advice:'老师，请您给我提些修改建议。',
    thanks:'谢谢你帮我找回了笔记本！', invite:'周五下午三点，来一楼阅览室参加读书会吧。',
    decline:'谢谢邀请，可惜我那天另有安排。', since:'开始的理由',
    echo:'首尾呼应，突出旅途的收获', focus:'米饭夹生后怎样想办法补救'
  });
});
