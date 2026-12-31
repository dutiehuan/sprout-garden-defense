// 组名和组内序号构成存档 ID。已发布的组只能末尾追加，不能重排。
const QuestionBankEN = (() => {
  'use strict';
  const rows = [];
  function unit(grade, difficulty, code, topic, items) {
    items.forEach(([prompt, good, wrong1, wrong2, explanation], index) => {
      rows.push({
        id: 'qb-en-' + grade + '-' + code + '-' + (index + 1),
        subject: 'en', grade, difficulty, topic, prompt,
        choices: [good, wrong1, wrong2], answer: 0, explanation
      });
    });
  }

  // Grade 1
  unit(1,1,'letters','大小写',[
    ['大写字母 B 对应的小写字母是哪个？','b','d','p','B 的小写是 b，竖在左，圆在右。'],
    ['小写字母 g 对应哪个大写字母？','G','C','J','G 和 g 是同一个字母的两种写法。'],
    ['哪一对是同一个字母的大小写？','Tt','Ft','Li','T 和 t 分别是大写和小写，另外两组的字母不同。'],
    ['小写字母 q 的大写形式是哪个？','Q','O','P','Q 和 q 是一对，注意大写 Q 比 O 多一小笔。'],
    ['把 DOG 写成小写，应该怎么写？','dog','bog','gob','D、O、G 分别对应 d、o、g，顺序也要相同。'],
    ['把 sun 写成大写，应该怎么写？','SUN','SUM','RUN','s、u、n 对应大写 S、U、N。']
  ]);
  unit(1,1,'animals','小动物',[
    ['“猪”用英语怎么说？','pig','cow','hen','pig 是猪，cow 是母牛，hen 是母鸡。'],
    ['“鸭子”用英语怎么说？','duck','fish','frog','duck 是鸭子，fish 是鱼，frog 是青蛙。'],
    ['panda 是哪种动物？','熊猫','大象','小马','panda 是熊猫，如 a panda 表示一只熊猫。'],
    ['“老虎”用英语怎么说？','tiger','lion','bear','tiger 是老虎，lion 是狮子，bear 是熊。'],
    ['monkey 是哪种动物？','猴子','绵羊','山羊','monkey 是猴子，如 a little monkey 表示一只小猴子。'],
    ['“大象”对应哪个英语单词？','elephant','horse','mouse','elephant 是大象，horse 是马，mouse 是老鼠。']
  ]);
  unit(1,2,'alphabet','字母顺序',[
    ['按字母表顺序，B 的下一个字母是什么？','C','D','E','字母表的前三个字母是 A、B、C。'],
    ['按字母表顺序，e 和 g 中间是什么？','f','h','d','这三个字母依次是 e、f、g。'],
    ['按字母表顺序，紧挨在 K 前面的是哪个字母？','J','I','L','顺序是 I、J、K、L，K 的前一个是 J。'],
    ['按字母表顺序，填空：m、n、___、p。','o','q','l','m、n、o、p 依次相连。'],
    ['字母表里，R 的下一个字母是什么？','S','T','Q','先是 Q、R，接着是 S、T。'],
    ['哪一组是字母表最后三个字母，顺序也正确？','XYZ','XZY','YXZ','字母表以 X、Y、Z 结尾。']
  ]);
  unit(1,2,'class','课堂口令',[
    ['老师说“Stand up.”，你要做什么？','站起来','坐下','挥手','stand up 是站起来，sit down 才是坐下。'],
    ['听到“Clap your hands.”，你要怎么做？','拍拍手','跺跺脚','摇摇头','clap 是拍，clap your hands 就是拍手。'],
    ['“Close your eyes.” 请你做什么？','闭上眼睛','张开嘴巴','摸摸耳朵','close 是闭上，eyes 是眼睛。'],
    ['“Look at me.” 是让你看哪里？','看说话的人','看窗外','看书本','look at 是看向，me 指说话的人自己。'],
    ['老师说的“Listen to me.”是什么意思？','听我说','跟我跑','给我看','listen to 表示听，me 表示我。'],
    ['“Show me your pen.” 要你出示什么？','钢笔','尺子','书包','show me 是给我看，pen 是钢笔。']
  ]);
  unit(1,3,'phrases','短语理解',[
    ['a white hat 指的是什么？','一顶白帽子','一双白袜子','一顶黑帽子','white 是白色的，hat 是帽子。'],
    ['选出“两辆小汽车”的英语说法。','two cars','two stars','three cars','two 表示二，cars 是 car 的复数，指多辆小汽车。'],
    ['a small box 是什么样的盒子？','小的','大的','长的','small 表示小的，box 是盒子。'],
    ['“我的包”对应哪个短语？','my bag','my ball','your bag','my 是我的，bag 是包，your 表示你的。'],
    ['three pink flowers 说的是哪一种？','三朵粉花','三朵黄花','两朵粉花','three 是三，pink 是粉色的，flowers 是花。'],
    ['a big tree 指的是什么？','一棵大树','一棵小树','一栋大房子','big 是大的，tree 是树。']
  ]);
  unit(1,3,'meet','见面交流',[
    ['想向新同学介绍自己叫安安，可以说哪一句？','I am Anan.','Hi, Anan!','Bye, Anan!','I am 后接自己的名字，可以用来做自我介绍。'],
    ['想回答“我七岁了”，应该怎么说？','I am seven.','I am six.','I am fine.','seven 表示七，用 I am 加数字可以说年龄。'],
    ['别人说“Thank you.”，要回答“不客气”，怎么说？','You are welcome.','Good evening.','I am sorry.','You are welcome. 可以用来回应感谢。'],
    ['下午见面，想说“下午好”，你会说什么？','Good afternoon!','Good morning!','Good night!','afternoon 是下午，Good afternoon! 表示下午好。'],
    ['如果想说“见到你很高兴”，选哪句？','Nice to meet you.','How old are you?','See you later.','meet 是见面，Nice to meet you. 是初次见面的问候语。'],
    ['听到“Bye, Ben!”时，说话的人在和谁道别？','Ben','Ann','Sam','Bye 是再见，后面的 Ben 是对方的名字。']
  ]);
  // Grade 2
  unit(2,1,'items','学习用品',[
    ['“铅笔”用英语怎么说？','pencil','ruler','desk','pencil 是铅笔，ruler 是尺子，desk 是书桌。'],
    ['eraser 可以用来做什么？','擦掉铅笔字','剪纸','给书包拉上拉链','eraser 是橡皮，可以擦掉铅笔字。'],
    ['“蜡笔”用英语怎么说？','crayon','paper','chair','crayon 是蜡笔，paper 是纸，chair 是椅子。'],
    ['schoolbag 指哪一样东西？','书包','黑板','地球仪','school 是学校，bag 是包，合起来 schoolbag 表示书包。'],
    ['教室里的 blackboard 是什么？','黑板','窗户','教室门','blackboard 指黑板，是老师写板书的地方。'],
    ['pencil case 指的是什么？','铅笔盒','卷笔刀','作业本','case 在这里指盒子，pencil case 是装笔的盒子。']
  ]);
  unit(2,1,'food','食物与饮料',[
    ['“米饭”用英语怎么说？','rice','juice','tea','rice 可以表示米饭，juice 是果汁，tea 是茶。'],
    ['a cup of water 指一杯什么？','水','牛奶','果汁','water 是水，a cup of water 表示一杯水。'],
    ['banana 是哪一种水果？','香蕉','葡萄','桃子','banana 是香蕉，如 a banana 表示一根香蕉。'],
    ['“面条”用英语怎么说？','noodles','grapes','cakes','noodles 是面条，grapes 是葡萄，cakes 是蛋糕。'],
    ['吃早餐时说的 toast 指什么？','烤面包片','鸡蛋','燕麦粥','toast 在这里指烤面包片。'],
    ['“胡萝卜”用英语怎么说？','carrot','potato','pear','carrot 是胡萝卜，potato 是土豆，pear 是梨。']
  ]);
  unit(2,2,'actions','动作表达',[
    ['I can swim. 说话的人会做什么？','游泳','跳舞','唱歌','can 表示会，swim 是游泳。'],
    ['想说“我会跑”，应选哪句？','I can run.','I can jump.','I can read.','run 是跑，jump 是跳，read 是阅读。'],
    ['“Fly a kite.” 说的是哪项活动？','放风筝','踢球','骑车','fly 在这里表示放飞，kite 是风筝。'],
    ['“画一只猫”用英语怎么说？','Draw a cat.','Draw a cap.','Read a book.','draw 是画，cat 是猫，cap 是帽子。'],
    ['“Wash your hands.” 是让你做什么？','洗手','刷牙','洗脸','wash 是清洗，hands 是双手。'],
    ['小伙伴说“Let’s dance!” 是在提议什么？','一起跳舞','一起走路','一起唱歌','Let’s 可用来提建议，dance 是跳舞。']
  ]);
  unit(2,2,'place','空间位置',[
    ['The ball is in the box. 球在哪里？','盒子里','盒子上','盒子下面','in 表示在……里面，in the box 就是在盒子里。'],
    ['The toy is under the bed. 玩具在哪里？','床下','床上','门后','under 表示在……下面，bed 是床。'],
    ['书在桌面上。The book is ___ the desk.','on','in','under','on 表示接触物体表面的“在……上”。'],
    ['The bag is by the door. 书包在哪里？','门旁边','窗户旁边','椅子下面','by 在这里表示在……旁边，door 是门。'],
    ['“在学校里”对应哪个短语？','in the school','in the park','in the shop','school 是学校，park 是公园，shop 是商店。'],
    ['“站在我旁边”用英语怎么说？','Stand next to me.','Stand behind me.','Sit next to me.','stand 是站，next to me 是在我旁边。']
  ]);
  unit(2,3,'spelling','单词拼写',[
    ['补全“鱼”的英语单词：f_sh。','i','a','e','鱼是 fish，第二个字母是 i。'],
    ['补全“脸”的英语单词：fa_e。','c','s','k','脸是 face，第三个字母是 c。'],
    ['补全“月亮”的英语单词：m_on。','o','a','e','月亮是 moon，中间是两个 o。'],
    ['补全“星星”的英语单词：s_ar。','t','p','c','星星是 star，开头两个字母是 st。'],
    ['补全“蛋糕”的英语单词：cak_。','e','a','i','蛋糕是 cake，末尾有一个不发音的 e。'],
    ['补全“椅子”的英语单词：ch_ir。','a','e','u','椅子是 chair，字母 h 后面接 a。']
  ]);
  unit(2,3,'detail','短句找信息',[
    ['I am May. My dog is Max. 小狗叫什么？','Max','May','Mia','My dog is Max. 说明狗名是 Max，May 是主人的名字。'],
    ['I like pears. Sam does not. 谁喜欢梨？','说话的人','Sam','没有人','I 指说话的人，pears 表示梨。Sam does not. 表示 Sam 不喜欢梨。'],
    ['I have two pens and ten books. 我有几本书？','十本','两本','十二本','ten 修饰 books，指十本书。two 修饰 pens。'],
    ['My coat is red. My hat is blue. 什么是蓝色的？','帽子','外套','鞋子','第二句说 hat 是 blue，所以帽子是蓝色的。'],
    ['Bob can jump but cannot swim. Bob 不会什么？','游泳','跳跃','两样都不会','cannot 表示不会，后面跟的是 swim。'],
    ['This is my dad. He is tall. 谁个子高？','爸爸','妈妈','我','He 指上句的 dad，tall 表示个子高。']
  ]);
  // Grade 3
  unit(3,1,'calendar','星期与日期',[
    ['星期一的英文名称是什么？','Monday','Tuesday','Friday','Monday 是星期一，Tuesday 是星期二，Friday 是星期五。'],
    ['Wednesday 是星期几？','星期三','星期四','星期五','Wednesday 表示星期三，前一天是 Tuesday，后一天是 Thursday。'],
    ['Saturday 的前一天是哪一天？','Friday','Sunday','Thursday','Saturday 是星期六，前一天是星期五，即 Friday。'],
    ['January 是一年的第几个月？','第一个月','第二个月','第三个月','January 是一月，也就是一年的第一个月。'],
    ['英语中的“五月”怎么写？','May','March','June','May 是五月，March 是三月，June 是六月。'],
    ['December 是几月？','十二月','十月','十一月','December 是十二月，是一年中的最后一个月。']
  ]);
  unit(3,1,'opposites','反义词',[
    ['表示温度时，cold 的反义词是什么？','hot','old','slow','cold 表示冷的，hot 表示热的。'],
    ['表示速度时，fast 的反义词是什么？','slow','short','thin','fast 是快的，slow 是慢的。'],
    ['表示新旧时，new 的反义词是什么？','old','young','long','new 是新的，old 在这里指旧的。'],
    ['表示距离时，near 的反义词是什么？','far','full','high','near 是近的，far 是远的。'],
    ['表示心情时，happy 的反义词是什么？','sad','glad','hungry','happy 是快乐的，sad 是难过的，glad 也表示高兴。'],
    ['表示方向时，left 的反义词是什么？','right','down','back','left 在这里表示左，right 表示右。']
  ]);
  unit(3,2,'pronoun','人称代词',[
    ['Mia 是个女孩。___ is my friend. 用代词指代 Mia。','She','He','They','这里指一个女孩，作主语用 She，与 is 搭配。'],
    ['Tom 是个男孩。___ is nine. 用代词指代 Tom。','He','She','We','指代一个男孩作主语，选 He。'],
    ['Ben and I are classmates. ___ are in Class Two. 指我们俩。','We','They','You','Ben and I 包括说话的人，作主语可换成 We。'],
    ['Look at those ducks. ___ are white. 用代词指代那些鸭子。','They','It','He','those ducks 是复数，用 They 指代。'],
    ['This is a bike. ___ is new. 用代词指代这辆车。','It','We','They','单数物品 a bike 通常用 It 指代。'],
    ['“我来自中国。” ___ am from China.','I','He','You','am 与第一人称单数 I 搭配。']
  ]);
  unit(3,2,'nouns','名词复数',[
    ['one kite, two ___','kites','kite','kiteses','kite 是规则名词，表示两个时在末尾加 s。'],
    ['one dish, three ___','dishes','dishs','dish','dish 以 sh 结尾，复数加 es。'],
    ['one baby, four ___','babies','babys','babyes','baby 以辅音字母加 y 结尾，复数变 y 为 i 再加 es。'],
    ['one toy, five ___','toys','toies','toyes','toy 以元音字母加 y 结尾，直接加 s。'],
    ['one tooth, many ___','teeth','tooths','tooth','tooth 的复数是不规则形式 teeth。'],
    ['one sheep, six ___','sheep','sheeps','sheepes','sheep 的单复数形式相同。']
  ]);
  unit(3,3,'questions','特殊疑问词',[
    ['___ is your birthday? — In June.','When','Where','Who','答语 In June 表示时间，询问时间用 When。'],
    ['___ is the boy in red? — My brother.','Who','Where','When','答语是人物身份，询问“谁”用 Who。'],
    ['___ is my ruler? — In your bag.','Where','Who','What color','答语说的是位置，询问地点用 Where。'],
    ['___ is your bike? — It’s black.','What color','How old','Where','black 是颜色，询问颜色用 What color。'],
    ['___ birds can you see? — I can see six.','How many','How old','How much','birds 是可数名词复数，问数量用 How many。'],
    ['___ do you go to school? — By bus.','How','Who','When','By bus 表示乘公交车，询问出行方式用 How。']
  ]);
  unit(3,3,'answers','问答配对',[
    ['Can your sister skate? 选肯定的简短回答。','Yes, she can.','Yes, she is.','No, she can’t.','以 Can 开头的问句可用 can 回答，sister 对应 she。'],
    ['Is this your watch? 选否定的简短回答。','No, it isn’t.','No, they aren’t.','Yes, it is.','问句中的 this 指一只手表，回答用 it，否定用 isn’t。'],
    ['Are these your socks? 选肯定的简短回答。','Yes, they are.','Yes, it is.','No, they aren’t.','these socks 是复数，回答用 they are。'],
    ['Do you like peaches? 用“我不喜欢”回答。','No, I don’t.','No, I can’t.','Yes, I do.','Do 开头的问句，第一人称否定简答用 No, I don’t.'],
    ['向同学借尺子，哪一句最合适？','May I borrow your ruler?','Can you spell ruler?','Is this a ruler?','May I 用来征求许可，borrow 表示借入。'],
    ['想邀请同桌一起打乒乓球，应该怎么说？','Let’s play table tennis.','I like table tennis.','This is a table.','Let’s 表示提议一起做某事，table tennis 是乒乓球。']
  ]);
  // Grade 4
  unit(4,1,'clock','时间读法',[
    ['It’s half past six. 现在是几点？','6:30','6:15','5:30','half past 表示过了半小时，six 是六点。'],
    ['It’s a quarter past nine. 对应什么时间？','9:15','9:45','8:45','a quarter 是一刻钟，past nine 表示九点过。'],
    ['It’s a quarter to eight. 现在是几点？','7:45','8:15','8:45','a quarter to eight 表示差一刻到八点，即 7:45。'],
    ['It’s ten past two. 对应什么时间？','2:10','10:02','1:50','ten past two 表示两点过十分。'],
    ['It’s five to eleven. 现在是几点？','10:55','11:05','5:11','five to eleven 表示再过五分钟就到十一点。'],
    ['It’s seven twenty. 对应什么时间？','7:20','7:12','6:40','先读小时 seven，再读分钟 twenty，即 7:20。']
  ]);
  unit(4,1,'weather','天气与穿着',[
    ['It is snowing. 外面在发生什么？','下雪','下雨','起雾','snow 作动词表示下雪，is snowing 表示正在下雪。'],
    ['It is foggy today. 今天的天气如何？','有雾','晴朗','多风','fog 是雾，foggy 指有雾的。'],
    ['You need a raincoat. 你需要什么？','雨衣','围巾','太阳镜','rain 是雨，coat 是外套，raincoat 是雨衣。'],
    ['Put on your gloves. 你要戴上什么？','手套','帽子','眼镜','put on 表示穿上或戴上，gloves 指手套。'],
    ['Take off your jacket. 你需要做什么？','脱下夹克','穿上夹克','戴上围巾','take off 在这里表示脱下，jacket 是夹克。'],
    ['It is cool in the shade. 树荫下感觉如何？','凉爽','炎热','刺骨寒冷','cool 表示凉爽的，in the shade 是在阴凉处。']
  ]);
  unit(4,2,'possessive','物主代词',[
    ['This is ___ pencil. It belongs to me.','my','I','mine','名词 pencil 前用形容词性物主代词 my，表示我的。'],
    ['These are ___ bags. They belong to us.','our','we','ours','表示我们的，修饰 bags 用 our，ours 不直接修饰名词。'],
    ['The cap belongs to Lily. It is ___ cap.','her','she','hers','修饰 cap 需要 her。she 作主语，hers 可单独使用。'],
    ['The bikes belong to them. These are ___ bikes.','their','they','theirs','名词 bikes 前用 their，表示他们的。'],
    ['This kite belongs to you. It is ___.','yours','your','you','空后没有名词，yours 相当于 your kite。'],
    ['That ball belongs to us. It is ___.','ours','our','we','空后没有名词，ours 相当于 our ball。']
  ]);
  unit(4,2,'timeprep','时间介词',[
    ['The show starts ___ seven o’clock.','at','on','in','表示具体钟点通常用 at，如 at seven o’clock。'],
    ['We have music class ___ Tuesdays.','on','in','at','具体星期前用 on，on Tuesdays 表示每逢星期二。'],
    ['My birthday is ___ April.','in','on','at','只说月份时用 in，如 in April 表示在四月。'],
    ['We walk the dog ___ the morning.','in','at','on','泛指在早晨，短语是 in the morning。'],
    ['The race is ___ June 1st.','on','in','at','June 1st 是具体日期，前面用 on。'],
    ['Our school opened ___ 2015.','in','at','on','年份前用 in，in 2015 表示在 2015 年。']
  ]);
  unit(4,3,'present','一般现在时',[
    ['Mum ___ to work every day.','walks','walk','walking','Mum 是第三人称单数，一般现在时 walk 加 s。'],
    ['Leo often ___ TV after dinner.','watches','watchs','watch','第三人称单数 Leo 后，watch 以 ch 结尾，加 es。'],
    ['My cousin ___ English on Fridays.','studies','studys','study','主语是单数，study 变 y 为 i 再加 es。'],
    ['The twins ___ breakfast at home every day.','have','has','having','twins 是复数，表示习惯用 have。'],
    ['___ your dad cook on Sundays?','Does','Do','Is','主语 your dad 是第三人称单数，实义动词的一般疑问句用 Does。'],
    ['Eva doesn’t ___ coffee.','drink','drinks','drinking','doesn’t 后面用动词原形 drink。']
  ]);
  unit(4,3,'notice','通知与标志',[
    ['标志“Keep off the grass.” 提醒我们什么？','请勿踩踏草地','请给草地浇水','请修剪草坪','keep off 表示不要踏上，grass 是草地。'],
    ['门上写着“Push”，应该怎样开门？','推','拉','敲','push 是推，pull 才是拉。'],
    ['标志“No photos.” 表示什么？','禁止拍照','请交照片','免费拍照','No 加名词可表示禁止，photos 指照片。'],
    ['“Art Club — Room 3, 4 pm” 美术社在哪儿活动？','3 号教室','4 号教室','体育馆','Room 3 是 3 号教室，4 pm 是下午四点。'],
    ['“Zoo open from 9 am to 5 pm.” 几点可以入园？','上午十点','上午八点','下午六点','开放时段是上午九点到下午五点，上午十点在范围内。'],
    ['“Lost: a brown bag. Call Amy.” 这则启事要寻找什么？','棕色的包','黑色的包','棕色的笔','Lost 表示丢失，brown 是棕色的，bag 是包。']
  ]);
  // Grade 5
  unit(5,1,'compound','合成词',[
    ['把 rain 和 bow 合在一起，rainbow 表示什么？','彩虹','雨伞','雨鞋','rainbow 是彩虹，如 a rainbow in the sky 表示天空中的彩虹。'],
    ['sun 和 flower 组成的 sunflower 是什么？','向日葵','太阳光','阳光房','sunflower 是向日葵，flower 提示它是一种花。'],
    ['哪个词由 tooth 和 brush 合成，表示牙刷？','toothbrush','toothpaste','toothache','brush 是刷子，toothbrush 是牙刷，toothpaste 是牙膏。'],
    ['把 play 和 ground 合成一个词，应该怎样拼写？','playground','playgroup','playgarden','play 加上 ground 构成 playground，表示操场或游乐场。'],
    ['哪两个词可以组成 notebook？','note 和 book','not 和 book','nose 和 book','note 表示笔记，book 表示本子，notebook 可以指笔记本。'],
    ['“卧室”一词 bedroom 由哪两个词组成？','bed 和 room','bad 和 room','be 和 door','bed 表示床，room 表示房间，bedroom 是卧室。']
  ]);
  unit(5,1,'shopping','购物交流',[
    ['How much is this scarf? 选直接回答价格的句子。','It’s ten yuan.','It’s yellow.','It’s soft.','How much 在这里询问价格，ten yuan 是十元。'],
    ['Can I try it on? 顾客想做什么？','试穿','打包','付款','try on 表示试穿，代词 it 放在 try 和 on 之间。'],
    ['It’s too small. Do you have a larger one? 顾客想换什么？','大一点的','小一点的','便宜一点的','too small 指太小，larger 表示更大的。'],
    ['I’ll take it. 在商店里通常表示什么？','我买了。','我不喜欢。','我先看看。','挑好商品后说 I’ll take it. 表示决定购买。'],
    ['Here is your change. 收银员正在给你什么？','找回的零钱','购物清单','折扣券','change 在结账时可以指找给顾客的零钱。'],
    ['These shoes cost thirty yuan. 鞋子多少钱？','30 元','13 元','3 元','thirty 是三十，thirteen 才是十三，cost 表示价钱为。']
  ]);
  unit(5,2,'continuous','现在进行时',[
    ['Look! The baby ___ now.','is sleeping','are sleeping','sleeping','主语 the baby 是单数，现在进行时用 is 加 sleeping。'],
    ['Listen! The girls ___ in the hall.','are singing','is singing','singing','the girls 为复数，现在进行时用 are 加 singing。'],
    ['I am ___ a letter now.','writing','writeing','wrote','write 去掉末尾不发音的 e 再加 ing。'],
    ['We are ___ in the pool now.','swimming','swiming','swim','swim 变现在分词时要双写 m 再加 ing。'],
    ['What ___ the children doing now?','are','is','do','children 是复数，进行时提问把 are 放在主语前。'],
    ['Is Ben ___ a model plane now?','making','make','makes','Is 提到句首，后面仍用现在分词 making。']
  ]);
  unit(5,2,'amount','数量表达',[
    ['How ___ water is in the bottle?','much','many','few','water 表示水时不可数，询问量用 how much。'],
    ['How ___ apples are on the plate? 询问苹果的个数。','many','much','little','apples 是可数名词复数，询问数量用 how many。'],
    ['We need two ___ of bread.','slices','slice','slicing','两片面包用 two slices of bread，数量二要求 slice 用复数。'],
    ['I have a ___ friends in this town. 表示“有几个朋友”。','few','little','much','friends 是复数，a few 表示有几个。'],
    ['There is a ___ milk in the cup.','little','few','many','milk 表示牛奶时不可数，a little 表示有一点。'],
    ['I don’t have ___ money with me. 表示“一点也没带”。','any','many','a few','否定句中 not ... any 表示一点也没有，money 不可数。']
  ]);
  unit(5,3,'plans','计划与邀请',[
    ['She is going to ___ her aunt on Sunday.','visit','visits','visited','be going to 表示打算做某事，后接动词原形 visit。'],
    ['We ___ going to plant trees tomorrow.','are','is','am','主语是 We，be going to 中的 be 用 are。'],
    ['___ he going to buy a new bike?','Is','Does','Are','主语是 he，be going to 的一般疑问句把 Is 提到句首。'],
    ['Would you like ___ to our party?','to come','comes','came','would like 后接 to 加动词原形，表示想要做某事。'],
    ['Shall we ___ a picnic this weekend?','have','having','had','Shall we 后接动词原形，have a picnic 表示野餐。'],
    ['How about ___ a movie tonight?','watching','watch','watched','about 是介词，后接动词时用 ing 形式。']
  ]);
  unit(5,3,'schedule','日程阅读',[
    ['“Piano: Mon & Wed. Chess: Fri.” 哪天可以去下棋？','星期五','星期三','星期一','Chess 指国际象棋，Fri 是 Friday 的缩写。'],
    ['The train leaves at 8:20. Arrive 10 minutes early. 应几点到？','8:10','8:30','8:20','early 表示提前，8:20 减去十分钟是 8:10。'],
    ['The film starts at 2 pm and lasts one hour. 几点结束？','下午三点','下午一点','下午四点','lasts one hour 是持续一小时，下午两点开始，三点结束。'],
    ['I do my homework before dinner and read after dinner. 晚饭后我做什么？','阅读','写作业','做饭','before 是在……之前，after 是在……之后，read 是阅读。'],
    ['The pool is open every day except Tuesday. 哪天不开放？','星期二','星期三','星期四','except 表示除……之外，这里排除的是 Tuesday。'],
    ['Our trip was moved from May 6 to May 9. 改到哪天出发？','5 月 9 日','5 月 6 日','6 月 9 日','from 指原来的日期，to 引出新日期 May 9。']
  ]);
  // Grade 6
  unit(6,1,'jobs','职业描述',[
    ['I fly planes for a living. What am I?','A pilot.','A cook.','A nurse.','fly planes 是驾驶飞机，pilot 是飞行员。'],
    ['I put out fires for a living. What am I?','A firefighter.','A dentist.','An artist.','put out fires 是灭火，firefighter 是消防员。'],
    ['I fix teeth for a living. What am I?','A dentist.','A singer.','A pilot.','fix teeth 表示修补牙齿，dentist 是牙医。'],
    ['I bake and sell bread. What is my job?','A baker.','A painter.','A farmer.','bake 是烘焙，baker 是面包师。'],
    ['I write news for a newspaper. What is my job?','A reporter.','A swimmer.','A dancer.','为报纸写报道的人是 reporter，即记者。'],
    ['I treat sick animals at an animal hospital. What am I?','A vet.','A driver.','A waiter.','在动物医院给动物看病的人是 vet，即兽医。']
  ]);
  unit(6,1,'irregular','不规则动词',[
    ['表示“买”的 buy，过去式是什么？','bought','brought','buyed','buy 的过去式是 bought，brought 是 bring 的过去式。'],
    ['表示“教”的 teach，过去式是什么？','taught','teached','thought','teach 的过去式是 taught，thought 是 think 的过去式。'],
    ['表示“带来”的 bring，过去式是什么？','brought','bought','bringed','bring 的过去式是 brought，注意保留字母 r。'],
    ['表示“吃”的 eat，过去式是什么？','ate','eaten','eated','eat 的过去式是 ate，eaten 是过去分词。'],
    ['表示“写”的 write，过去式是什么？','wrote','written','writed','write 的过去式是 wrote，written 是过去分词。'],
    ['表示“跑”的 run，过去式是什么？','ran','run','runned','run 的过去式是 ran，中间的 u 变为 a。']
  ]);
  unit(6,2,'compare','比较与最高级',[
    ['My pencil is ___ than yours.','longer','longest','long','than 表示两者比较，long 的比较级是 longer。'],
    ['Which bag is ___, the red one or the blue one? 表示“更轻”。','lighter','lightest','light','两个包比较用比较级 lighter，表示更轻的。'],
    ['Of the three boys, Joe is the ___. 表示“年龄最小”。','youngest','younger','young','在三人中年龄最小，用最高级 youngest。'],
    ['This puzzle is as ___ as that one.','easy','easier','easiest','as ... as 表示同等程度，中间用形容词原级 easy。'],
    ['My bag is much ___ than yours. 表示“更重”。','heavier','heaviest','heavy','much 可修饰比较级，heavy 变 y 为 i 加 er。'],
    ['June is the ___ month here. 表示“最热”。','hottest','hotter','hot','最高级 hottest 要双写 t 再加 est。']
  ]);
  unit(6,2,'past','过去的事情',[
    ['Dad ___ me a story last night.','told','tells','tell','last night 表示过去，tell 的过去式是 told。'],
    ['We didn’t ___ the bus yesterday.','catch','caught','catches','didn’t 已表示过去，后接动词原形 catch。'],
    ['___ you at the museum last Saturday?','Were','Was','Did','上周六是过去时间，主语 you 对应 be 动词的过去式 were。'],
    ['There ___ a small shop here ten years ago.','was','were','is','ten years ago 表示过去，a small shop 是单数，用 was。'],
    ['What did Lily ___ for lunch yesterday?','have','had','has','did 后的实义动词用原形，have ... for lunch 表示午餐吃……。'],
    ['My parents ___ to a new house last year.','moved','move','moving','last year 表示过去，move 以 e 结尾，加 d 构成过去式。']
  ]);
  unit(6,3,'links','句意与连接词',[
    ['I wore a coat ___ it was cold. 填入表示原因的词。','because','but','so','it was cold 是穿外套的原因，because 表示因为。'],
    ['It was raining, ___ we stayed inside. 填入表示结果的词。','so','or','because','待在室内是下雨带来的结果，so 表示所以。'],
    ['The bag looks small, ___ it can hold ten books. 表示转折。','but','so','or','看起来小却能装十本书，前后转折，用 but。'],
    ['Would you like tea ___ juice? 请对方二选一。','or','and','because','or 表示或者，用于提供两个选择。'],
    ['Wash your hands ___ you eat. 表示“饭前洗手”。','before','after','until','before 表示在……之前，before you eat 就是在吃饭之前。'],
    ['___ it is sunny tomorrow, we will go hiking. 表示“如果”。','If','But','So','If 表示如果，后面是远足的条件，主句用 will 表示将来。']
  ]);
  unit(6,3,'infer','短文推断',[
    ['Ivy is older than Max. Max is older than Dan. Who is the youngest?','Dan','Max','Ivy','older than 表示年龄更大，从大到小是 Ivy、Max、Dan。'],
    ['Tom gave Mia his red pen. She put it in her bag. What does “it” mean?','The pen.','The bag.','Tom.','it 指上句送出的红笔，her bag 是放笔的地方。'],
    ['Ava went out with an empty basket. She came back with eggs in it. 回来时篮子怎样？','装着鸡蛋','还是空的','装着苹果','empty 描述出门时的篮子，came back with eggs 表示带着鸡蛋回来。'],
    ['Leo was born in May. His twin sister was born on the same day. 她几月出生？','五月','三月','六月','on the same day 指同一天。Leo 生于五月，姐姐或妹妹也生于五月。'],
    ['Two tickets cost 18 yuan in all. They cost the same. 一张票多少钱？','9 元','18 元','36 元','in all 表示总共，两张票价格相同，18 除以 2 得 9。'],
    ['The bus left Sam’s stop at 7:30. He got there at 7:35. Did Sam catch it at that stop?','No, he didn’t.','Yes, he did.','He drove it.','there 指同一个车站。Sam 到站时车已开走五分钟，没能在这一站坐上车。']
  ]);
  return rows;
})();
if(typeof module!=='undefined')module.exports=QuestionBankEN;
