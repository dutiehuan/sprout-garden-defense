// Offline exercises. Keep the order within each named group stable for saved mistakes.
const Study = (() => {
  'use strict';
  const subjects = Object.freeze({cn: '语文', math: '数学', en: '英语'});
  const sources = ['practice', 'ultimate', 'revive', 'unlock', 'review', 'skill', 'random'];
  const catalog = new Map();
  const questions = new Map();
  const legacyMath = new Map();


  // A row contains the prompt, correct option, two distractors, then a teaching note.
  function group(subject, difficulty, code, topic, rows, ranks) {
    const key = subject + difficulty;
    if (!catalog.has(key)) catalog.set(key, []);
    const pool = catalog.get(key);

    rows.forEach(([prompt, good, a, b, explanation, step], i) => {
      const id = key + '-' + code + '-' + i;
      const choices = [good, a, b].map(String);
      if (questions.has(id) || new Set(choices).size !== 3) throw Error('题库内容重复 ' + id);
      const q = {id, subject, difficulty, topic, prompt, choices, answer: 0, explanation};
      if(ranks){
        legacyMath.set(id,choices);
        q.choices=mathChoices(choices[0],ranks[i],step);
        q.version=2;
      }
      questions.set(id, q);
      pool.push(q);
    });
  }

  function sound(level, rows) {
    group('cn', level, 'sound', '字音', rows.map(([word, char, right, a, b, note]) =>
      ['“' + word + '”中的“' + char + '”读什么？', right, a, b, note]));
  }
  sound(1, [
    ['雨伞','伞','sǎn','shǎn','sàn','伞的声母是 s，读第三声。'],
    ['小船','船','chuán','cuán','chuǎn','船是翘舌音，读第二声。'],
    ['青蛙','青','qīng','qīn','qǐng','青的韵母是后鼻音 ing，读第一声。'],
    ['月亮','月','yuè','yuě','yù','月读第四声，韵母是 üe，跟 y 拼时去掉两点。'],
    ['森林','林','lín','líng','lǐn','林的韵母是前鼻音 in，读第二声。'],
    ['老师','师','shī','sī','shí','师的声母是 sh，读第一声。'],
    ['花朵','朵','duǒ','duō','dǒu','朵读第三声，注意韵母的顺序是 uo。'],
    ['春天','春','chūn','cūn','chún','春是翘舌音，读第一声。'],
    ['小鸟','鸟','niǎo','liǎo','niáo','鸟的声母是 n，读第三声。'],
    ['白云','云','yún','yùn','yóng','云读第二声，读音和“匀”相同。']
  ]);
  group('cn', 1, 'opposite', '反义词', [
    ['高','矮','大','长','比较两个人的身高，可以说一个高、一个矮。'],
    ['冷','热','凉','冰','冬天冷，夏天热，温度相反。'],
    ['远','近','慢','长','远和近都表示距离。'],
    ['早','晚','快','短','早和晚说明时间的先后。'],
    ['轻','重','小','薄','说物体重量时，羽毛轻，石头重。'],
    ['快','慢','早','小','快和慢都表示速度。'],
    ['左','右','前','东','左手和右手分别在身体两侧。'],
    ['黑','白','蓝','灰','黑和白是一对常见的反义词。'],
    ['开','关','推','拿','开门和关门是相反的动作。'],
    ['多','少','短','矮','多和少用来比较数量。']
  ].map(([word, ...rest]) => ['“' + word + '”的反义词是什么？', ...rest]));
  group('cn', 1, 'measure', '量词', [
    ['一（　）小鱼在水里游。','条','棵','辆','鱼常用“条”来计数。'],
    ['草地上有两（　）大树。','棵','本','条','树木用“棵”来计数。'],
    ['车站开来一（　）公共汽车。','辆','张','朵','汽车、自行车都可以用“辆”。'],
    ['花瓶里插着三（　）红花。','朵','本','片','一朵花，两朵花，用“朵”数花。'],
    ['我读完了一（　）故事书。','本','双','块','书和练习册常用“本”。'],
    ['桌上放着一（　）白纸。','张','辆','把','纸、画等平面的东西可以用“张”。'],
    ['妹妹穿着一（　）新鞋。','双','颗','棵','左右两只鞋合起来是一双鞋。'],
    ['小路上有一（　）石头。','块','本','匹','石头可以一块一块地数。'],
    ['我带了一（　）雨伞。','把','双','艘','伞有手柄，可以说“一把伞”。'],
    ['海面上驶来一（　）大船。','艘','辆','本','船只可以用“艘”来计数。']
  ]);
  group('cn', 1, 'read', '阅读理解', [
    ['小禾先浇花，再画画。她先做什么？','浇花','画画','读书','“先”后面写的是第一件事。'],
    ['妈妈把梨放进了篮子。梨在哪里？','篮子里','树上','门外','“放进了篮子”告诉我们梨的位置。'],
    ['太阳出来了，地上的雪慢慢化了。什么化了？','雪','太阳','地面','“雪”是句子中发生变化的事物。'],
    ['小松鼠在树上吃果子。谁在吃果子？','小松鼠','小兔','小鸟','句子开头的“小松鼠”告诉我们是谁在做这件事。'],
    ['听到闹钟响，小雨起床了。什么响了？','闹钟','电话','门铃','“闹钟响”直接写出了声音的来源。'],
    ['星星挂满天空。现在最可能是什么时候？','夜晚','中午','早晨','在夜晚更容易看见满天星星。'],
    ['姐姐比弟弟高。谁更矮？','弟弟','姐姐','一样高','姐姐更高，所以弟弟更矮。'],
    ['小猫躲在椅子下面。小猫在哪里？','椅子下','椅子上','桌子上','“下面”是表示位置的词。'],
    ['树上有红苹果，也有青苹果。树上有什么？','苹果','橘子','香蕉','红苹果和青苹果都是苹果。'],
    ['下雨了，小叶撑开雨伞。她为什么撑伞？','挡雨','捉鱼','写字','“下雨了”说明了小叶撑伞的原因。']
  ]);
  sound(2, [
    ['银行','行','háng','xíng','hàng','指行业或营业机构时，“行”读 háng。'],
    ['音乐','乐','yuè','lè','yào','表示音乐时读 yuè，表示快乐时读 lè。'],
    ['重要','重','zhòng','chóng','zhǒng','“重要”指有很大作用，这里的“重”读 zhòng。'],
    ['重新','重','chóng','zhòng','chōng','表示再来一次时，“重”读 chóng。'],
    ['长大','长','zhǎng','cháng','zǎng','表示生长、成长时读 zhǎng。'],
    ['一只鸟','只','zhī','zhǐ','zī','“只”用作量词时读 zhī。'],
    ['朝阳升起','朝','zhāo','cháo','zhào','早晨的太阳叫朝阳，表示早晨时读 zhāo。'],
    ['首都','都','dū','dōu','dú','表示大城市或首都时读 dū。'],
    ['树干','干','gàn','gān','gǎn','树木的主干叫树干，这里读 gàn。'],
    ['倒水','倒','dào','dǎo','dāo','把水从容器里倾出来，读 dào。']
  ]);
  group('cn', 2, 'characters', '形近字', [
    ['春风吹过（　）绿的草地。','碧','壁','避','碧绿指像碧玉一样的绿色。'],
    ['我把作业本放（　）书包里。','进','近','尽','“进”表示由外向内，和“出”相对。'],
    ['小溪里的水很清（　）。','澈','撤','彻','水清而透明叫清澈，“澈”有三点水。'],
    ['我们在教室里安（　）地看书。','静','净','境','安静表示没有声音或很少有声音。'],
    ['周末，我们去公（　）散步。','园','圆','元','花园、公园都用“园”，指场所。'],
    ['春天，小草从土里（　）出头来。','探','深','棵','“探出头”表示把头伸出来。'],
    ['小狗有一（　）灵敏的鼻子。','个','各','哥','“个”在这里是量词。'],
    ['他把教室打扫得很干（　）。','净','静','镜','干净表示没有尘土、杂质。'],
    ['小船慢慢地（　）向岸边。','驶','使','史','“驶”表示车、船等行进。'],
    ['我们要爱（　）花草树木。','护','户','沪','“爱护”是爱惜并保护的意思。']
  ]);
  group('cn', 2, 'idioms', '成语', [
    ['五颜六（　）','色','彩','花','五颜六色形容颜色繁多。'],
    ['七上八（　）','下','落','开','七上八下常用来形容心里不安。'],
    ['画蛇添（　）','足','手','头','蛇没有足，画蛇添足比喻多做了无益的事。'],
    ['守株待（　）','兔','鸟','羊','守株待兔比喻指望不努力就得到收获。'],
    ['亡羊补（　）','牢','门','网','“牢”指牲畜圈，亡羊补牢指受损后及时补救。'],
    ['井底之（　）','蛙','鱼','虫','井底之蛙比喻见识短浅的人。'],
    ['一心一（　）','意','手','力','一心一意指心思专一。'],
    ['自言自（　）','语','说','问','自言自语指自己跟自己说话。'],
    ['半信半（　）','疑','问','思','半信半疑表示有些相信，又有些怀疑。'],
    ['刻舟求（　）','剑','鱼','水','刻舟求剑比喻拘泥旧办法，没考虑情况已经变化。']
  ].map(([phrase, ...rest]) => ['补全成语“' + phrase + '”。', ...rest]));
  group('cn', 2, 'read', '阅读理解', [
    ['小雨没带伞，阿南主动和她共撑一把。阿南是个怎样的人？','热心','粗心','胆小','阿南主动帮助没带伞的同学，说明他热心。'],
    ['乌云压低，远处传来雷声。接下来最可能怎样？','下雨','出彩虹','下起花瓣雨','乌云和雷声是即将下雨的线索。'],
    ['天刚亮，小鸟就唱起了歌。写的是什么时间？','清晨','正午','夜晚','“天刚亮”提示时间在清晨。'],
    ['姐姐把最后一块糕点让给了妹妹。谁吃到了糕点？','妹妹','姐姐','哥哥','“让给”说明妹妹得到了糕点。'],
    ['他急得像热锅上的蚂蚁。此时他心情怎样？','焦急','愉快','平静','“急得”和蚂蚁乱转的样子都表现出焦急。'],
    ['爷爷眯着眼，嘴角扬了起来。他最可能在做什么？','微笑','哭泣','生气','眼睛眯起、嘴角上扬常是微笑的表情。'],
    ['他踮起脚尖，轻轻关门，怕吵醒奶奶。他为什么轻声关门？','怕吵醒奶奶','怕门太重','怕下雨','“怕吵醒奶奶”直接说明了原因。'],
    ['风停了，湖面又像镜子一样。湖面有什么特点？','平静','喧闹','汹涌','风停后水面如镜，说明湖面很平静。'],
    ['妈妈叮嘱我带好水壶。“叮嘱”最接近哪个词？','嘱咐','忘记','表扬','叮嘱指再三嘱咐，让人记住某件事。'],
    ['冬天，松树依然翠绿。“依然”表示什么？','仍旧','突然','马上','依然指和原来一样，没有改变。']
  ]);
  sound(3, [
    ['勉强','强','qiǎng','qiáng','jiàng','“勉强”指能力不够仍尽力做，这里读 qiǎng。'],
    ['倔强','强','jiàng','qiáng','qiǎng','倔强形容性格刚强不屈，读 jué jiàng。'],
    ['处理','处','chǔ','chù','chú','表示对付、办理时，“处”读 chǔ。'],
    ['模样','模','mú','mó','mǔ','模样指外表、样子，读 mú yàng。'],
    ['似的','似','shì','sì','shí','“似的”读 shì de，“相似”中的“似”读 sì。'],
    ['给予','给','jǐ','gěi','jì','给予是书面词，读 jǐ yǔ。'],
    ['记载','载','zǎi','zài','zhǎi','表示刊登、记录时读 zǎi。'],
    ['运载','载','zài','zǎi','zhài','表示装载或运送时读 zài。'],
    ['薄雾','薄','bó','báo','bò','薄雾是淡淡的雾，读 bó wù。'],
    ['参差不齐','差','cī','chā','chà','参差读 cēn cī，表示长短、高低不一。']
  ]);
  group('cn', 3, 'figures', '修辞手法', [
    ['弯弯的月亮像一只小船。','比喻','夸张','反问','把月亮比作小船，突出了形状。'],
    ['小溪一路唱着歌奔向大海。','拟人','反问','设问','“唱着歌”把小溪当作人来写。'],
    ['难道我们不应该珍惜时间吗？','反问','比喻','排比','用问句表达肯定的意思，强调应该珍惜时间。'],
    ['是谁送来了清凉？是窗外的风。','设问','反问','夸张','先提出问题再自己回答，这是设问。'],
    ['教室里静得连一根针落地都听得见。','夸张','设问','拟人','用极度放大的听觉效果来突出安静。'],
    ['山坡上的野花向我点头。','拟人','夸张','比喻','“点头”是人的动作，赋予了野花人的特点。'],
    ['星星是夜空里的宝石。','比喻','反问','排比','把星星比作宝石，即使没有“像”也是比喻。'],
    ['这点小事怎么能难倒我们呢？','反问','设问','拟人','这句话不需要回答，意思是小事难不倒我们。'],
    ['他饿得能吞下一座山。','夸张','设问','拟人','把饥饿程度明显放大，突出他很饿。'],
    ['小草探出头，好奇地打量着四周。','拟人','排比','反问','好奇地打量四周是人的神态和动作。']
  ].map(([sentence, ...rest]) => ['“' + sentence + '”用了哪种修辞？', ...rest]));
  group('cn', 3, 'conjunction', '关联词', [
    ['虽然山路崎岖，（　）大家都没有退缩。','但是','所以','而且','前后意思有转折，用“虽然……但是……”。'],
    ['因为下了大雪，（　）比赛延期了。','所以','但是','或者','前句交代原因，后句说明结果。'],
    ['她不但喜欢读书，（　）喜欢写作。','而且','因此','然而','后一句更进一层，用“不但……而且……”。'],
    ['（　）明天下雨，我们就改在室内活动。','如果','虽然','因为','前句是假设，后句是相应的结果。'],
    ['（　）认真观察，才能发现这些细微的变化。','只有','不但','尽管','“只有……才……”说明必要条件。'],
    ['无论天气多冷，他（　）坚持晨跑。','都','才','却','“无论……都……”表示条件变化，结果不变。'],
    ['他并不是忘了约定，（　）记错了时间。','而是','或者','所以','否定前一个判断，肯定后一个判断，用“不是……而是……”。'],
    ['与其等待别人帮忙，（　）自己动手。','不如','并且','所以','“与其……不如……”比较两种做法并作出选择。'],
    ['（　）遇到困难，我们也不会轻易放弃。','即使','因为','既然','“即使……也……”表示假设性的让步。'],
    ['这座小桥既坚固，（　）美观。','又','才','却','“既……又……”连接并列的两个特点。']
  ]);
  group('cn', 3, 'words', '词语辨析', [
    ['他在心里反复（　）这句话的意思。','琢磨','捉摸不定','磨练','“琢磨”在这里表示思索、考虑。'],
    ['运动员不断（　）自己的纪录。','刷新','粉刷','清扫','“刷新纪录”指超过原来的纪录。'],
    ['同学们（　）地注视着升起的国旗。','庄严','严厉','严寒','庄严表示庄重而严肃，符合升旗的场景。'],
    ['队员们配合（　），顺利完成了任务。','默契','安静','平坦','配合默契表示彼此不用明说就能配合得好。'],
    ['为了（　）水土流失，大家在坡上种树。','防止','鼓励','促进','水土流失需要预防和制止。'],
    ['这本书的情节（　），让人猜不到结局。','曲折','笔直','清澈','形容情节变化多、起伏大可以用“曲折”。'],
    ['大家（　）了他的建议，决定周日出发。','采纳','采摘','采集','接受别人的意见或建议用“采纳”。'],
    ['这项发明（　）了人们的出行方式。','改变','改善身体','改写文章','“改变”可以和“方式”搭配。'],
    ['天空中（　）出现一道彩虹，让大家很惊喜。','忽然','一向','从来','“忽然”表示事情出乎意料地发生。'],
    ['面对突发情况，老师依然很（　）。','镇定','寂静','幽静','镇定形容遇事沉着、不慌张。']
  ]);

  function vocabulary(level, rows) {
    group('en', level, 'vocab', '词义', rows.map(([word, meaning, sentence, translation], i) =>
      ['“' + word + '”是什么意思？', meaning, rows[(i+1)%rows.length][1],
       rows[(i+3)%rows.length][1], sentence + ' ' + translation]));
  }
  vocabulary(1, [
    ['apple','苹果','I eat an apple.','我吃一个苹果。'],
    ['milk','牛奶','I like milk.','我喜欢牛奶。'],
    ['bread','面包','This is bread.','这是面包。'],
    ['egg','鸡蛋','I have an egg.','我有一个鸡蛋。'],
    ['rabbit','兔子','The rabbit is white.','兔子是白色的。'],
    ['cat','猫','The cat is small.','猫很小。'],
    ['dog','狗','My dog can run.','我的狗会跑。'],
    ['bird','鸟','A bird can sing.','小鸟会唱歌。'],
    ['blue','蓝色','The sky is blue.','天空是蓝色的。'],
    ['green','绿色','The leaf is green.','这片叶子是绿色的。'],
    ['red','红色','The ball is red.','球是红色的。'],
    ['yellow','黄色','The sun is yellow.','太阳是黄色的。'],
    ['hand','手','Raise your hand.','举起你的手。'],
    ['eye','眼睛','Close your eyes.','闭上眼睛。'],
    ['nose','鼻子','Touch your nose.','摸摸你的鼻子。'],
    ['ear','耳朵','I have two ears.','我有两只耳朵。'],
    ['mother','妈妈','This is my mother.','这是我的妈妈。'],
    ['father','爸爸','My father is tall.','我的爸爸个子高。'],
    ['sister','姐妹','I have a sister.','我有一个姐姐或妹妹。'],
    ['brother','兄弟','He is my brother.','他是我的哥哥或弟弟。']
  ]);
  group('en', 1, 'numbers', '数字', [
    'one','two','three','four','five','six','seven','eight','nine','ten'
  ].map((n,i) => ['“' + n + '”表示几？', i+1, (i+1)%10+1, (i+8)%10+1, n + ' 表示数字 ' + (i+1) + '。']));
  group('en', 1, 'dialog', '日常对话', [
    ['早上见面，怎样打招呼？','Good morning!','Good night!','Goodbye!','morning 是早晨，Good morning! 表示早上好。'],
    ['收到礼物，你可以说什么？','Thank you!','Good night!','I am ten.','Thank you! 表示谢谢你。'],
    ['临睡前，怎样互道晚安？','Good night!','Good morning!','Sit down.','night 是夜晚，Good night! 表示晚安。'],
    ['和朋友告别，可以说什么？','Goodbye!','Hello!','Stand up!','Goodbye! 表示再见。'],
    ['“How are you?” 在问什么？','你好吗？','你几岁？','几点了？','回答时可以说 I am fine. 我很好。'],
    ['“What is your name?” 在问什么？','你叫什么名字？','你住在哪里？','这是什么？','name 表示名字，可以用 My name is ... 回答。'],
    ['请别人坐下，应该怎么说？','Sit down, please.','Stand up, please.','Run, please.','sit down 表示坐下，please 表示请。'],
    ['“Open your book.” 是什么意思？','打开书。','合上书。','举起手。','open 指打开，book 是书。'],
    ['不小心撞到了同学，应该说什么？','Sorry!','Good night!','Well done!','Sorry! 是道歉时说的对不起。'],
    ['“How old are you?” 在问什么？','你几岁？','你好吗？','你是谁？','how old 用来询问年龄。']
  ]);
  vocabulary(2, [
    ['library','图书馆','I read in the library.','我在图书馆看书。'],
    ['playground','操场','We run on the playground.','我们在操场上跑步。'],
    ['kitchen','厨房','Dad is in the kitchen.','爸爸在厨房里。'],
    ['garden','花园','The garden is beautiful.','花园很美。'],
    ['cloudy','多云的','It is cloudy today.','今天多云。'],
    ['windy','有风的','It is windy here.','这里有风。'],
    ['rainy','多雨的','It is a rainy day.','今天是个雨天。'],
    ['sunny','晴朗的','It is sunny today.','今天天气晴朗。'],
    ['breakfast','早餐','I eat breakfast at seven.','我七点吃早饭。'],
    ['lunch','午餐','Lunch is ready.','午餐准备好了。'],
    ['dinner','正餐','We have dinner at six.','我们六点吃晚餐。'],
    ['vegetable','蔬菜','A carrot is a vegetable.','胡萝卜是一种蔬菜。'],
    ['teacher','老师','My teacher is kind.','我的老师很和善。'],
    ['farmer','农民','The farmer grows rice.','这位农民种水稻。'],
    ['doctor','医生','My aunt is a doctor.','我的阿姨是一名医生。'],
    ['driver','司机','She is a bus driver.','她是一名公交车司机。'],
    ['spring','春天','Flowers open in spring.','花儿在春天开放。'],
    ['summer','夏天','Summer is hot.','夏天很热。'],
    ['autumn','秋天','Leaves fall in autumn.','树叶在秋天飘落。'],
    ['winter','冬天','It snows here in winter.','这里冬天会下雪。']
  ]);
  group('en', 2, 'be', 'be 动词', [
    ['I ___ a student.','am'],['She ___ my friend.','is'],['You ___ very kind.','are'],
    ['They ___ in the park.','are'],['The cat ___ white.','is'],['My shoes ___ blue.','are'],
    ['We ___ at home.','are'],['It ___ a kite.','is'],['He ___ eight.','is'],['Tom and I ___ happy.','are']
  ].map(([prompt, right]) => [prompt, right, ...['am','is','are'].filter(v=>v!==right),
    '一般现在时，I 用 am，单数第三人称用 is，you 和复数主语用 are。']));
  group('en', 2, 'grammar', '名词和冠词', [
    ['I have ___ orange.','an','a','two','orange 的发音以元音开头，单数用 an。'],
    ['This is ___ panda.','a','an','five','panda 的发音以辅音开头，单数用 a。'],
    ['She has ___ umbrella.','an','a','three','umbrella 的发音以元音开头，单数用 an。'],
    ['Look! Three ___ are here.','buses','bus','buss','bus 的复数在词尾加 es。'],
    ['He has two ___.','boxes','box','boxs','box 以 x 结尾，复数加 es。'],
    ['There are five ___ in the bag.','books','book','bookes','book 是规则名词，复数加 s。'],
    ['I see two ___.','children','child','childs','child 的复数是不规则变化 children。'],
    ['We have four ___.','tomatoes','tomato','tomatos','tomato 的复数形式是 tomatoes。'],
    ['My two ___ are clean.','feet','foot','foots','foot 的复数是不规则变化 feet。'],
    ['I need ___ pencil.','a','an','six','pencil 的发音以辅音开头，单数用 a。']
  ]);
  vocabulary(3, [
    ['museum','博物馆','Let’s visit the museum.','我们去参观博物馆吧。'],
    ['cinema','电影院','We met at the cinema.','我们在电影院见了面。'],
    ['hospital','医院','He works in a hospital.','他在医院工作。'],
    ['station','车站','The train left the station.','火车驶离了车站。'],
    ['usually','通常','I usually walk to school.','我通常步行上学。'],
    ['always','总是','She always gets up early.','她总是早起。'],
    ['sometimes','有时','He sometimes plays chess.','他有时下棋。'],
    ['never','从不','I never eat in class.','我从不在课堂上吃东西。'],
    ['healthy','健康的','My dog is healthy.','我的狗很健康。'],
    ['clever','聪明的','What a clever boy!','多聪明的男孩啊！'],
    ['careful','小心的','Be careful!','小心！'],
    ['expensive','昂贵的','This coat is expensive.','这件外套很贵。'],
    ['yesterday','昨天','I was busy yesterday.','我昨天很忙。'],
    ['tomorrow','明天','See you tomorrow.','明天见。'],
    ['weekend','周末','Have a nice weekend!','周末愉快！'],
    ['holiday','假期','I enjoyed my holiday.','我度过了愉快的假期。'],
    ['between','在两者之间','I sit between Tom and May.','我坐在汤姆和梅之间。'],
    ['behind','在……后面','The cat is behind the door.','猫在门后面。'],
    ['beside','在……旁边','She sits beside me.','她坐在我旁边。'],
    ['above','在……上方','A lamp is above the table.','桌子上方有盏灯。']
  ]);
  group('en', 3, 'tense', '动词时态', [
    ['She ___ milk every morning.','drinks','drink','drinking','every morning 表示习惯，主语 she 后用 drinks。'],
    ['Look! The boys ___ football.','are playing','plays','is playing','Look! 提示现在正在发生，复数主语用 are playing。'],
    ['I ___ to the park yesterday.','went','go','going','yesterday 表示过去，go 的过去式是 went。'],
    ['We ___ a film last night.','saw','see','seeing','last night 表示过去，see 的过去式是 saw。'],
    ['He will ___ us tomorrow.','join','joins','joined','will 后面接动词原形。'],
    ['My cat usually ___ on the sofa.','sleeps','sleep','sleeping','usually 提示习惯，单数主语 my cat 后用 sleeps。'],
    ['Listen! A bird ___ in the tree.','is singing','are singing','sing','Listen! 提示现在进行时，单数主语用 is singing。'],
    ['She ___ a cake two days ago.','made','makes','making','two days ago 表示过去，make 的过去式是 made。'],
    ['Did you ___ the book?','read','reads','reading','Did 已表示过去，后面的实义动词用原形。'],
    ['They ___ at home last Sunday.','were','are','was','last Sunday 表示过去，复数主语 they 用 were。']
  ]);
  group('en', 3, 'comparison', '形容词比较级', [
    ['tall','taller','tallest','more tall','一般在词尾加 er。'],
    ['big','bigger','biger','biggest','双写末尾的 g，再加 er。'],
    ['happy','happier','happyer','happiest','变 y 为 i，再加 er。'],
    ['good','better','best','gooder','不规则变化，good、better、best。'],
    ['bad','worse','worst','badder','不规则变化，bad、worse、worst。'],
    ['nice','nicer','niceer','nicest','以不发音的 e 结尾，直接加 r。'],
    ['heavy','heavier','heavyer','heaviest','变 y 为 i，再加 er。'],
    ['hot','hotter','hoter','hottest','双写末尾的 t，再加 er。'],
    ['beautiful','more beautiful','most beautiful','beautifuler','多音节形容词 beautiful 前加 more。'],
    ['short','shorter','shortest','more shorter','一般在词尾加 er，不需要再加 more。']
  ].map(([word,...rest])=>['“'+word+'”的比较级是什么？',...rest]));

  // L/M/H specify whether the answer is lowest, middle or highest, independent
  // of the shuffled button order. Keep these fixed for version 2 saved answers.
  function mathChoices(correct,rank,step=1){
    const [n,d]=correct.split('/');
    const offsets={L:[1,2],M:[1,-1],H:[-1,-2]}[rank];
    return [correct,...offsets.map(k=>String(Number(n)+step*k)+(d?'/'+d:''))];
  }
  // Rows retain the two original wrong answers for old notebooks. The optional
  // final value controls the distance between choices (e.g. one multiple).
  function math(level,code,topic,ranks,makeRow){
    group('math',level,code,topic,Array.from(ranks,(_,i)=>makeRow(i)),ranks);
  }
  math(1, 'sum', '加法', 'HLHMLHMLLMHHMLHMMHLLLHLHHMMLMMHLMLLMHMLH', i => {
    const a = 2+i%8, b = 1+Math.floor(i/8)*2, n = a+b;
    return [a+' + '+b+' = ？',n,n+1,n-1,'从 '+a+' 开始，往后数 '+b+' 个数，得到 '+n+'。'];
  });
  math(1, 'sub', '减法', 'LLLMMMHLMHHHLLLMLLMMHLMHMHHHHLMMMHLMHHLM', i => {
    const n = 1+i%8, b = 2+Math.floor(i/8)*2, a = n+b;
    return [a+' − '+b+' = ？',n,n+1,n-1,'用加法验算，'+n+' + '+b+' = '+a+'。'];
  });
  math(1, 'tens', '数位', 'LHLLMLMHMMLLMMHHLMHHMLHH', i => {
    const a = 2+i%8, b = Math.floor(i/8)*3, n = 10*a+b;
    return [n+' 里面有几个十？',a,a+1,a-1,n+' = '+a+' × 10 + '+b+'，十位数字是 '+a+'。'];
  });
  math(1, 'word', '应用题', 'MMMHHMHHHMLHMLLLLLHMLHLM', i => {
    const a = 5+i%8, b = 1+Math.floor(i/8), n = a-b;
    return ['树上有 '+a+' 只鸟，飞走 '+b+' 只，还剩几只？',n,a+b,n+1,
      '鸟飞走了，用减法计算，'+a+' − '+b+' = '+n+'（只）。'];
  });
  for(const op of ['mul','div']) math(2,op,op==='mul'?'乘法':'除法',op==='mul'?
    'MMLMLLLLHLHLLMMHLHMMLLMLHMMHMLLLMLHLLMLHLMMLHHHMHHHMMMMMHHHHHHHH':
    'MMMMLLLLHHMLLLMLHLLHMLMMLMMHMHLHMMHLLLMLLLLMLMHMHHMMHMMHHHHHHHHH',i=>{
    const a=2+i%8, b=2+Math.floor(i/8), n=a*b;
    if(op==='mul') return [a+' × '+b+' = ？',n,n+a,n-a,
      a+' 个 '+b+' 相加，得到 '+n+'。可以用 '+n+' ÷ '+b+' = '+a+' 验算。',a];
    return [n+' ÷ '+a+' = ？',b,b+1,b-1,'想一想，'+a+' 乘几等于 '+n+'？因为 '+a+' × '+b+' = '+n+'，所以商是 '+b+'。'];
  });
  for(const op of ['area','perimeter']) math(2,op,op==='area'?'面积':'周长',op==='area'?
    'LHLMMHLMLMHHLLHMHLHLMLMHMLMH':'HHLMLMLHMMHHLLLLMLHHMMHHLMMH',i=>{
    const a=7+i%7, b=2+Math.floor(i/7);
    const prompt='长方形长 '+a+' 厘米，宽 '+b+' 厘米，';
    if(op==='area') return [prompt+'面积是多少平方厘米？',a*b,a*b+a,a*b-b,
      '面积 = 长 × 宽 = '+a+' × '+b+' = '+a*b+'（平方厘米）。',b];
    return [prompt+'周长是多少厘米？',2*(a+b),a+b,2*a+b,
      '周长 =（长 + 宽）× 2 =（'+a+' + '+b+'）× 2 = '+2*(a+b)+'（厘米）。',2];
  });
  math(3,'frac','分数','LHMHHMHMLLHLMLLMMLHMMMHMHHLLHLLHLLMLMHMH',i=>{
    const a=1+i%5, b=1+Math.floor(i/5)%4, d=i<20?11:13;
    return [a+'/'+d+' + '+b+'/'+d+' = ？',(a+b)+'/'+d,(a+b)+'/'+(2*d),(a+b+1)+'/'+d,
      '同分母分数相加，分母 '+d+' 不变，分子相加得 '+(a+b)+'。'];
  });
  math(3,'pct','百分数','LMLMMMMLLLHHHMMMHHMMLLLHHLHLMHHMMHMHHLLL',i=>{
    const a=(2+i%8)*20,b=[10,15,25,40,75][Math.floor(i/8)],n=a*b/100;
    return [a+' 的 '+b+'% 是多少？',n,n+2,n-1,
      '求一个数的百分之几，用乘法。'+a+' × '+b+' ÷ 100 = '+n+'。',a/20];
  });
  math(3,'eq','简易方程','HHMHLMMLHMLMLHLHMLHMHMLHMHMHMLHLHLHLLLMM',i=>{
    const a=2+i%8,b=3+Math.floor(i/8),x=a+b,n=a*x+b;
    return [a+'x + '+b+' = '+n+'，x 等于多少？',x,x+1,x-1,
      '两边先减去 '+b+'，再除以 '+a+'。x =（'+n+' − '+b+'）÷ '+a+' = '+x+'。'];
  });
  math(3,'vol','体积','MHLLLHHMHMLMLHMHMLLLMHHM',i=>{
    const a=4+i%6,b=3+Math.floor(i/6),h=2,n=a*b*h;
    return ['长方体长 '+a+'、宽 '+b+'、高 2 厘米，体积是多少立方厘米？',n,n+a,a*b,
      '体积 = 长 × 宽 × 高 = '+a+' × '+b+' × 2 = '+n+'（立方厘米）。',2*b];
  });

  const family=new Map();
  const archived=id=>typeof id==='string'&&/^family-(cn|math|en)-[1-9]\d{0,12}$/.test(id);
  function setBank(rows){
    for(const id of family.keys())questions.delete(id);
    family.clear();
    for(const {id,subject,grade,prompt,correct,wrong1,wrong2,explanation} of rows){
      const q={id,subject,grade,prompt,topic:'家长题库',difficulty:Math.ceil(grade/2),choices:[correct,wrong1,wrong2],explanation,answer:0};
      family.set(id,q);questions.set(id,q);
    }
  }
  function matching(subject,grade){
    return [...family.values()].filter(q=>q.subject===subject&&q.grade===grade);
  }
  function choose(pool,recent=[]){
    // Keep one candidate. Other subjects, grades and repeated reviews do not
    // displace the last distinct question from this pool.
    if(pool.length===1)return review(pool[0].id);
    const ids=new Set(pool.map(q=>q.id));
    for(let i=recent.length-1;i>=0&&ids.size>1;i--)ids.delete(recent[i]);
    return review([...ids][Math.floor(Math.random()*ids.size)]);
  }
  function drawFor(subject,grade,recent,prefer){
    const pool=prefer?matching(subject,grade):[];
    if(!pool.length)return draw(subject,Math.ceil(grade/2),recent);
    return choose(pool,recent);
  }
  function size(subject, difficulty) {
    return catalog.get(subject + difficulty)?.length || 0;
  }
  function draw(subject, difficulty, recentIds = []) {
    const pool = catalog.get(subject + difficulty);
    if (!pool) throw new RangeError('请选择语文、数学或英语，以及 1、2、3 中的一个年段');
    return choose(pool,recentIds);
  }
  function day(ms){
    const date=new Date(ms);
    return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
  }
  function empty(){return {log:[],wrong:new Map()}}
  function question(id,version){
    const q=questions.get(id);
    return version===1&&legacyMath.has(id)?{...q,choices:legacyMath.get(id),version:1}:q;
  }
  function apply(data,row){
    const [now,id,answer,source,version=1]=row;
    const entry=data.wrong.get(id);
    if(answer!==0&&questions.has(id)){
      data.wrong.set(id,{id,version,wrongIndex:answer,count:(entry?.count||0)+1,mastered:false,lastAt:now});
    }else if(entry&&source==='review'){
      entry.mastered=true;entry.lastAt=now;
    }
    data.log.push(row);
  }
  function restore(raw){
    const data=empty();
    if(Array.isArray(raw?.log))for(const r of raw.log){
      if(Array.isArray(r)&&Number.isSafeInteger(r[0])&&r[0]>0&&r[0]<8640000000000000&&
        (questions.has(r[1])||archived(r[1]))&&[0,1,2].includes(r[2])&&sources.includes(r[3])){
        apply(data,r.slice(0,r[4]===2&&legacyMath.has(r[1])?5:4));
      }
    }
    return data;
  }
  function record(data,q,index,source,now=Date.now()){
    const key=question(q.id,q.version);
    if(!key||!sources.includes(source)||![0,1,2].includes(index))throw new RangeError('无效答题记录');
    const answer=key.choices.indexOf(q.choices[index]);
    if(answer<0)throw new RangeError('选项不存在');
    const row=[now,q.id,answer,source];
    // Only wrong indices depend on the version. Unmarked rows predate version 2.
    if(answer!==0&&key.version===2)row.push(2);
    apply(data,row);
    return answer===0;
  }
  function mistakes(data,includeMastered=false){
    return [...data.wrong.values()].filter(m=>includeMastered||!m.mastered)
      .sort((a,b)=>b.lastAt-a.lastAt).map(m=>({...m,q:question(m.id,m.version)}));
  }
  function review(id,data){
    const q=question(id,data?.wrong.get(id)?.version);
    if(!q)return null;
    const choices=q.choices.slice();
    for(let i=2;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));
      [choices[i],choices[j]]=[choices[j],choices[i]];
    }
    return {...q,choices,answer:choices.indexOf(q.choices[0])};
  }
  function report(data,days=0,now=Date.now()){
    const start=new Date(now);
    start.setHours(0,0,0,0);start.setDate(start.getDate()-days+1);
    const counter=()=>({total:0,correct:0});
    const bySubject=Object.fromEntries(Object.keys(subjects).map(s=>[s,counter()]));
    const bySource=Object.fromEntries(sources.map(s=>[s,counter()]));
    const sum=counter(),topics=new Map(),daily=new Map();
    for(const [at,id,index,source] of data.log){
      if(at>now||(days&&at<start.getTime()))continue;
      const {subject,topic}=questions.get(id)||{subject:id.split('-')[1],topic:'历史自定义题'};
      const date=day(at),key=subject+'|'+topic;
      if(!daily.has(date))daily.set(date,{date,...counter()});
      if(!topics.has(key))topics.set(key,{subject,topic,...counter()});
      for(const c of [sum,daily.get(date),bySubject[subject],bySource[source],topics.get(key)]){
        c.total++;if(index===0)c.correct++;
      }
    }
    return {...sum,bySubject,bySource,
      topics:[...topics.values()].sort((a,b)=>(a.correct/a.total-b.correct/b.total)||b.total-a.total),
      daily:[...daily.values()].sort((a,b)=>a.date.localeCompare(b.date))};
  }
  const api={subjects,setBank,matching,drawFor,draw,size,empty,restore,record,review,mistakes,report,day};
  // Register all IDs before Profile.load() validates the saved answer log.
  return typeof QuestionBank==='undefined'?api:QuestionBank.extend(api,questions,sources);
})();
if(typeof module!=='undefined')module.exports=Study;

