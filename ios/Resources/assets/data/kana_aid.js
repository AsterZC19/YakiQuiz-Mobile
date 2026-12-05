/* 五十音记忆助手 — 原创助记、字源与听辨最小对立体
   数据键为 46 个平假名 + 46 个片假名，共 92 条；minimalPairs 共 30 组。
   所有助记、字源说明、发音提示与例句均为本项目原创编写。 */
(function () {
  'use strict';

  var aids = {
    'あ': {
      origin: '安（草书演变）',
      mnemonic: '像一个戴安全帽弯腰干活的人，开口喊“啊(a)”',
      tip: '口型自然张大，舌位低平，短促清晰不拖腔',
      confusables: ['お', 'ぬ', 'め']
    },
    'い': {
      origin: '以（草书演变）',
      mnemonic: '两笔像被压扁的“以”字，左边一撇、右边一竖，像并排站着的两个人',
      tip: '嘴角向两边微拉，舌尖抵下齿，声音短而亮',
      confusables: ['り', 'こ']
    },
    'う': {
      origin: '宇（草书演变）',
      mnemonic: '宝盖头“宇”缩成一点加一道弯钩，像一个人低头缩肩发出“呜”声',
      tip: '双唇放松微收，不要像中文“乌”那样撅圆',
      confusables: ['ら', 'つ']
    },
    'え': {
      origin: '衣（草书演变）',
      mnemonic: '“衣”字的领口和衣摆连写成折线，像晾衣绳上挂着的一件衣服',
      tip: '嘴角略向两边，舌面抬到半高，短促不拖音',
      confusables: ['ん', 'そ']
    },
    'お': {
      origin: '於（草书演变）',
      mnemonic: '“於”字草书留下横、竖和右下一点，像一个人伸手打招呼说“哦”',
      tip: '双唇收圆但别太紧，舌位在后，声音饱满',
      confusables: ['あ', 'ぬ', 'め']
    },
    'か': {
      origin: '加（草书演变）',
      mnemonic: '“加”的“力”写成带钩的一竖，像一把小刀在削木头',
      tip: '舌根抵软腭后放开，送气清楚，不要发成中文“卡”',
      confusables: ['こ', 'け']
    },
    'き': {
      origin: '幾（草书演变）',
      mnemonic: '“幾”字上半部连成两横，下面一竖带钩，像一把钥匙插在锁孔里',
      tip: '舌根音，嘴角稍扁，第二拍不要拖长',
      confusables: ['さ', 'ち']
    },
    'く': {
      origin: '久（草书演变）',
      mnemonic: '“久”字草书只留下一个尖角，像张开的鸟嘴',
      tip: '舌根抵住软腭再放开，口型小而短',
      confusables: ['へ', 'し']
    },
    'け': {
      origin: '計（草书演变）',
      mnemonic: '“計”的言字旁缩成一竖，右边“十”展开，像一个人站在栏杆旁',
      tip: '先发短促的“ke”，送气自然，别加上元音尾',
      confusables: ['は', 'ほ']
    },
    'こ': {
      origin: '己（草书演变）',
      mnemonic: '“己”字草书留下上下两横，像两条平行的小路',
      tip: '舌根轻触软腭，声音短，两口型不变',
      confusables: ['に', 'い']
    },
    'さ': {
      origin: '左（草书演变）',
      mnemonic: '“左”字的一横一撇加竖钩，像一个人侧身坐在椅子上',
      tip: '齿龈摩擦音，舌尖靠近上齿，气流从缝隙挤出',
      confusables: ['き', 'ち']
    },
    'し': {
      origin: '之（草书演变）',
      mnemonic: '“之”字连笔成一竖弯钩，像一条竖起的小蛇',
      tip: '舌尖抬起靠近硬腭，气流摩擦而出，嘴角展开',
      confusables: ['く', 'へ']
    },
    'す': {
      origin: '寸（草书演变）',
      mnemonic: '“寸”字的竖钩穿过一横，像一根吸管插进杯子',
      tip: '舌尖靠近上齿龈，发出带摩擦的“su”，双唇不要圆',
      confusables: ['む', 'お']
    },
    'せ': {
      origin: '世（草书演变）',
      mnemonic: '“世”字的三竖简化成一横一竖一折，像一只展翅的燕子',
      tip: '舌尖靠近上齿龈，短促摩擦，别读成“塞”',
      confusables: ['け', 'さ']
    },
    'そ': {
      origin: '曾（草书演变）',
      mnemonic: '“曾”字上部连成一笔 Z 形，像一条弯弯曲曲的小路',
      tip: '舌尖抵上齿龈发“so”，口型保持半开',
      confusables: ['ん', 'え']
    },
    'た': {
      origin: '太（草书演变）',
      mnemonic: '“太”字去掉下面一点，留下“大”形，像一个人张开双臂',
      tip: '舌尖抵上齿龈后弹开，送气清楚，别读成“他”',
      confusables: ['な', 'に']
    },
    'ち': {
      origin: '知（草书演变）',
      mnemonic: '“知”字的“矢”旁连写成一横一弯，像一支搭在弓上的箭',
      tip: '先发“chi”，舌尖接触硬腭，声音短而柔',
      confusables: ['さ', 'き']
    },
    'つ': {
      origin: '川（草书演变）',
      mnemonic: '“川”字三竖连成一笔弯钩，像一弯月牙',
      tip: '舌尖抵上齿龈，气流冲出，口型扁而小',
      confusables: ['う', 'し']
    },
    'て': {
      origin: '天（草书演变）',
      mnemonic: '“天”字草书留下一横一弯，像一个人伸手够东西',
      tip: '舌尖抵上齿龈后放开，声音轻短，不送气过强',
      confusables: ['と', 'そ']
    },
    'と': {
      origin: '止（草书演变）',
      mnemonic: '“止”字草书留下一点一竖，像一只停在树枝上的小鸟',
      tip: '舌尖轻触上齿龈，短促清晰，别拖成“托”',
      confusables: ['て', 'そ']
    },
    'な': {
      origin: '奈（草书演变）',
      mnemonic: '“奈”字上面“大”下面“示”连写，像一个人在跪坐行礼',
      tip: '舌尖抵上齿龈发“na”，鼻腔共鸣要轻',
      confusables: ['た', 'み']
    },
    'に': {
      origin: '仁（草书演变）',
      mnemonic: '“仁”字的单人旁拉长，右边“二”缩成两横，像一个人靠在两道栏杆上',
      tip: '舌尖抵上齿龈发“ni”，元音短而扁',
      confusables: ['こ', 'た']
    },
    'ぬ': {
      origin: '奴（草书演变）',
      mnemonic: '“奴”字的女字旁和又字连写成一个圆圈加尾巴，像一团绕起来的毛线',
      tip: '舌尖抵上齿龈发“nu”，双唇不要圆得太紧',
      confusables: ['あ', 'め', 'お']
    },
    'ね': {
      origin: '祢（草书演变）',
      mnemonic: '“祢”字的示字旁简化成一竖，右边像一个人弯腰抱膝',
      tip: '舌尖抵上齿龈发“ne”，嗓音自然，不拖腔',
      confusables: ['れ', 'わ']
    },
    'の': {
      origin: '乃（草书演变）',
      mnemonic: '“乃”字连笔成一个螺旋，像一根绕圈的弹簧',
      tip: '舌尖抵上齿龈发“no”，口型圆而短',
      confusables: ['め', 'ぬ']
    },
    'は': {
      origin: '波（草书演变）',
      mnemonic: '“波”字的三点水变成一竖，右边“皮”展开，像一个人挥手说“哈”',
      tip: '喉部送气，像轻轻哈气，声带不振动',
      confusables: ['ほ', 'ま', 'け']
    },
    'ひ': {
      origin: '比（草书演变）',
      mnemonic: '“比”字左右两半连成一笔弯钩，像一个大耳朵',
      tip: '舌面抬近硬腭，气流摩擦，嘴角向两边',
      confusables: ['り', 'ん']
    },
    'ふ': {
      origin: '不（草书演变）',
      mnemonic: '“不”字草书留下一点一横和一个弯，像一座小山丘',
      tip: '双唇靠近轻轻吹气，声带不振动，别咬下唇',
      confusables: ['む', 'う']
    },
    'へ': {
      origin: '部（草书演变）',
      mnemonic: '“部”字右边的耳朵旁简化成一个尖顶，像一座小帐篷',
      tip: '喉部轻送气，口型从扁到开，声音短',
      confusables: ['く', 'し']
    },
    'ほ': {
      origin: '保（草书演变）',
      mnemonic: '“保”字的人旁和木字连写，像一个人站在树旁',
      tip: '喉部送气发“ho”，双唇保持自然圆',
      confusables: ['は', 'ま', 'け']
    },
    'ま': {
      origin: '末（草书演变）',
      mnemonic: '“末”字的两横一竖连写成一个圈加一横，像一只蜷着的小猫',
      tip: '双唇闭拢发“ma”，鼻音轻，元音短',
      confusables: ['は', 'ほ']
    },
    'み': {
      origin: '美（草书演变）',
      mnemonic: '“美”字的上部连成一横，下面像一个人伸腿，像在跳舞',
      tip: '双唇闭拢发“mi”，嘴角向两边展开',
      confusables: ['す', 'な']
    },
    'む': {
      origin: '武（草书演变）',
      mnemonic: '“武”字的“止”和“戈”连成一个圆圈加一撇，像一只蜗牛',
      tip: '双唇闭拢发“mu”，声音沉，别发成“木”',
      confusables: ['す', 'お']
    },
    'め': {
      origin: '女（草书演变）',
      mnemonic: '“女”字的交叉笔画连成一个圆圈加一撇，像一只眼睛',
      tip: '双唇闭拢发“me”，元音清晰，不拖长',
      confusables: ['ぬ', 'あ', 'お']
    },
    'も': {
      origin: '毛（草书演变）',
      mnemonic: '“毛”字的两横和一竖弯钩连写，像一根鱼钩',
      tip: '双唇闭拢发“mo”，口型圆，声音短',
      confusables: ['ま', 'ほ']
    },
    'や': {
      origin: '也（草书演变）',
      mnemonic: '“也”字草书留下一个弯钩加一撇，像一只竖起耳朵的兔子',
      tip: '舌面抬向硬腭发“ya”，声音轻快',
      confusables: ['ゆ', 'か']
    },
    'ゆ': {
      origin: '由（草书演变）',
      mnemonic: '“由”字的外框连成一笔，像一条游动的小鱼',
      tip: '双唇微圆发“yu”，舌面抬高，短促',
      confusables: ['や', 'む']
    },
    'よ': {
      origin: '与（草书演变）',
      mnemonic: '“与”字草书留下一横一弯，像一个人侧身招手',
      tip: '舌面抬向硬腭发“yo”，口型圆而短',
      confusables: ['ま', 'も']
    },
    'ら': {
      origin: '良（草书演变）',
      mnemonic: '“良”字草书留下一点一横一弯，像一个人低头坐着',
      tip: '舌尖轻弹上齿龈，日语“r”介于 l 和 r 之间',
      confusables: ['う', 'ち']
    },
    'り': {
      origin: '利（草书演变）',
      mnemonic: '“利”字的竖刀旁简化成两竖，像两根并排的筷子',
      tip: '舌尖弹一下上齿龈，短促，别卷舌',
      confusables: ['い', 'ひ']
    },
    'る': {
      origin: '留（草书演变）',
      mnemonic: '“留”字草书连成一个圈加一个弯钩，像一只打转的陀螺',
      tip: '舌尖弹上齿龈发“ru”，口型放松',
      confusables: ['ろ', 'そ']
    },
    'れ': {
      origin: '礼（草书演变）',
      mnemonic: '“礼”字的示字旁拉直，右边像一个人弯腰伸手',
      tip: '舌尖弹上齿龈发“re”，声音短，不卷舌',
      confusables: ['わ', 'ね']
    },
    'ろ': {
      origin: '呂（草书演变）',
      mnemonic: '“呂”字两个口连写成一个方形加一弯，像一条折尾的鱼',
      tip: '舌尖弹上齿龈发“ro”，口型圆，短促',
      confusables: ['る', 'そ']
    },
    'わ': {
      origin: '和（草书演变）',
      mnemonic: '“和”字的禾旁和口连写成一个圆加一竖弯，像一个人抱着球',
      tip: '双唇收圆发“wa”，声带振动，短促',
      confusables: ['れ', 'ね']
    },
    'を': {
      origin: '遠（草书演变）',
      mnemonic: '“遠”字草书留下一个横折和一个弯，像一个人弯腰鞠躬',
      tip: '只作助词，读音接近“o”，双唇轻圆',
      confusables: ['お', 'め']
    },
    'ん': {
      origin: '无（草书演变）',
      mnemonic: '“无”字草书连成一个弯钩，像一条摆动的小尾巴',
      tip: '占一整拍，鼻腔共鸣，音值随后面的音变化',
      confusables: ['え', 'そ']
    },

    'ア': {
      origin: '阿（取左部阝）',
      mnemonic: '“阿”字左边的耳朵旁被拉直，像一个张开双臂的人',
      tip: '口型自然张开，短促有力，别拖长',
      confusables: ['マ', 'ヤ']
    },
    'イ': {
      origin: '伊（取左部亻）',
      mnemonic: '“伊”字的单人旁只留一撇一竖，像两个人并排站着',
      tip: '嘴角向两边，舌尖抵下齿，声音短亮',
      confusables: ['リ', 'ト']
    },
    'ウ': {
      origin: '宇（取上部宀）',
      mnemonic: '“宇”字的宝盖头简化成一横一竖一弯，像一顶帽子',
      tip: '双唇微收，别像中文“乌”那样撅圆',
      confusables: ['ワ', 'フ', 'ラ']
    },
    'エ': {
      origin: '江（取右部工）',
      mnemonic: '“江”字右边的“工”被保留下来，像一个工字架',
      tip: '嘴角略向两边，舌面半高，短促',
      confusables: ['ユ', 'ニ']
    },
    'オ': {
      origin: '於（取左部方）',
      mnemonic: '“於”字左边的“方”被拉直，像一个人叉腰站立',
      tip: '双唇收圆，舌位靠后，声音饱满',
      confusables: ['カ', 'ア']
    },
    'カ': {
      origin: '加（取右部力）',
      mnemonic: '“加”字的“力”被写成带钩的一笔，像一把小刀',
      tip: '舌根抵软腭后放开，送气清楚',
      confusables: ['オ', 'ケ']
    },
    'キ': {
      origin: '幾（取上部）',
      mnemonic: '“幾”字上半部的两横一竖被保留，像一把钥匙',
      tip: '舌根音，嘴角稍扁，第二拍不拖',
      confusables: ['サ', 'チ']
    },
    'ク': {
      origin: '久（取左部）',
      mnemonic: '“久”字左边的撇和横折被放大，像一张侧脸',
      tip: '舌根抵软腭发“ku”，口型小，短促',
      confusables: ['ケ', 'タ', 'ヌ']
    },
    'ケ': {
      origin: '介（取上部）',
      mnemonic: '“介”字上部的撇捺被拉直，像一个人张开腿站着',
      tip: '先发短促的“ke”，送气自然',
      confusables: ['ク', 'タ', 'ヌ']
    },
    'コ': {
      origin: '己（取上部）',
      mnemonic: '“己”字的上半部保留成两横一竖，像一个方框的上面两条边',
      tip: '舌根轻触软腭，声音短，两口型不变',
      confusables: ['ユ', 'ヨ']
    },
    'サ': {
      origin: '散（取左上）',
      mnemonic: '“散”字左上角的草字头被拉直，像三根并排的草',
      tip: '齿龈摩擦音，舌尖靠近上齿，气流挤出',
      confusables: ['キ', 'セ']
    },
    'シ': {
      origin: '之（草书）',
      mnemonic: '“之”字草书的三笔偏横排开，像被风吹斜的三根雨丝',
      tip: '舌尖靠近硬腭，气流摩擦；三笔偏横，别与「ツ」混',
      confusables: ['ツ', 'ソ', 'ン']
    },
    'ス': {
      origin: '須（取右部）',
      mnemonic: '“須”字右边的“页”被简化成一个折线，像一条弯曲的滑梯',
      tip: '舌尖靠近上齿龈发“su”，双唇不要圆',
      confusables: ['ヌ', 'フ']
    },
    'セ': {
      origin: '世（取上部）',
      mnemonic: '“世”字的一横一竖一折被保留，像一只展翅的燕子',
      tip: '舌尖靠近上齿龈，短促摩擦',
      confusables: ['サ', 'キ']
    },
    'ソ': {
      origin: '曽（取上部）',
      mnemonic: '“曽”字上部的短笔落在右肩，长笔向左下扫，像一片斜飘的叶子',
      tip: '舌尖抵上齿龈发“so”；短笔在右肩、长笔向左下，别与「ン」混',
      confusables: ['ン', 'シ', 'ツ']
    },
    'タ': {
      origin: '多（取上部）',
      mnemonic: '“多”字上面的“夕”被保留，像一个侧身的人',
      tip: '舌尖抵上齿龈后弹开，送气清楚',
      confusables: ['ク', 'ケ', 'ヌ']
    },
    'チ': {
      origin: '千（取上部）',
      mnemonic: '“千”字的一撇一横一竖被保留，像一支箭',
      tip: '先发“chi”，舌尖接触硬腭，声音短柔',
      confusables: ['キ', 'テ']
    },
    'ツ': {
      origin: '川（取上部）',
      mnemonic: '“川”字的三笔偏竖排开，像从高处落下的三根水柱',
      tip: '舌尖抵上齿龈，气流冲出；三笔偏竖，别与「シ」混',
      confusables: ['シ', 'ソ', 'ン']
    },
    'テ': {
      origin: '天（取上部）',
      mnemonic: '“天”字的一横一撇一竖被保留，像一个人张开手臂',
      tip: '舌尖抵上齿龈后放开，声音轻短',
      confusables: ['チ', 'ト']
    },
    'ト': {
      origin: '止（取右上）',
      mnemonic: '“止”字右上的一竖一点被保留，像一根立着的木棍',
      tip: '舌尖轻触上齿龈，短促清晰',
      confusables: ['イ', 'テ']
    },
    'ナ': {
      origin: '奈（取上部）',
      mnemonic: '“奈”字上面“大”的一横一撇被保留，像一把撑开的伞',
      tip: '舌尖抵上齿龈发“na”，鼻腔共鸣轻',
      confusables: ['メ', 'ノ']
    },
    'ニ': {
      origin: '仁（取右部二）',
      mnemonic: '“仁”字右边的“二”被完整保留，像两道平行的横线',
      tip: '舌尖抵上齿龈发“ni”，元音短而扁',
      confusables: ['エ', 'ユ']
    },
    'ヌ': {
      origin: '奴（取右部又）',
      mnemonic: '“奴”字右边的“又”被保留，像一个交叉的路口',
      tip: '舌尖抵上齿龈发“nu”，双唇不要圆紧',
      confusables: ['ク', 'タ', 'ス']
    },
    'ネ': {
      origin: '祢（取左部礻）',
      mnemonic: '“祢”字左边的示字旁被保留，像一个人站在祭坛旁',
      tip: '舌尖抵上齿龈发“ne”，嗓音自然',
      confusables: ['ホ', 'ヌ']
    },
    'ノ': {
      origin: '乃（取左撇）',
      mnemonic: '“乃”字左边的一撇被单独留下，像一根斜插的羽毛',
      tip: '舌尖轻弹上齿龈，短促，不卷舌',
      confusables: ['ナ', 'メ']
    },
    'ハ': {
      origin: '八（取上部）',
      mnemonic: '“八”字的两笔被分开，像两片张开的贝壳',
      tip: '喉部送气发“ha”，声带不振动',
      confusables: ['ヘ', 'ヒ']
    },
    'ヒ': {
      origin: '比（取左部）',
      mnemonic: '“比”字左边的一竖弯钩被保留，像一个大耳朵',
      tip: '舌面抬近硬腭，气流摩擦',
      confusables: ['ハ', 'リ']
    },
    'フ': {
      origin: '不（取上部）',
      mnemonic: '“不”字上面的一横一撇被保留，像一个倒扣的碗',
      tip: '双唇靠近轻轻吹气，声带不振动',
      confusables: ['ウ', 'ラ']
    },
    'ヘ': {
      origin: '部（取右部阝）',
      mnemonic: '“部”字右边的耳朵旁被拉平，像一座小帐篷',
      tip: '喉部轻送气，口型从扁到开',
      confusables: ['ハ', 'ヒ']
    },
    'ホ': {
      origin: '保（取下部木）',
      mnemonic: '“保”字下面的“木”被保留，两边各加一点，像一棵树',
      tip: '喉部送气发“ho”，双唇自然圆',
      confusables: ['ネ', 'ヌ']
    },
    'マ': {
      origin: '万（草书）',
      mnemonic: '“万”字草书留下一个横折和一个弯钩，像一条折尾的鱼',
      tip: '双唇闭拢发“ma”，鼻音轻',
      confusables: ['ア', 'ム']
    },
    'ミ': {
      origin: '三（取上部）',
      mnemonic: '“三”字的三横被写成三条斜线，像三根斜插的筷子',
      tip: '双唇闭拢发“mi”，嘴角向两边',
      confusables: ['シ', 'ソ']
    },
    'ム': {
      origin: '牟（取上部）',
      mnemonic: '“牟”字上面的“厶”被保留，像一个张开的嘴',
      tip: '双唇闭拢发“mu”，声音沉',
      confusables: ['マ', 'ス']
    },
    'メ': {
      origin: '女（取下部）',
      mnemonic: '“女”字交叉的两笔被保留，像一个叉号',
      tip: '双唇闭拢发“me”，元音清晰',
      confusables: ['ナ', 'ノ', 'ヌ']
    },
    'モ': {
      origin: '毛（取上部）',
      mnemonic: '“毛”字的两横和一竖弯钩被保留，像一根鱼钩',
      tip: '双唇闭拢发“mo”，口型圆',
      confusables: ['ヨ', 'コ']
    },
    'ヤ': {
      origin: '也（取上部）',
      mnemonic: '“也”字上面的一横一弯被保留，像一只竖起耳朵的兔子',
      tip: '舌面抬向硬腭发“ya”，轻快',
      confusables: ['ア', 'マ']
    },
    'ユ': {
      origin: '由（取下部）',
      mnemonic: '“由”字下面的一横一竖被保留，像一个单杠',
      tip: '双唇微圆发“yu”，舌面抬高',
      confusables: ['コ', 'ヨ']
    },
    'ヨ': {
      origin: '与（取下部）',
      mnemonic: '“与”字下面的一横一折被保留，像三层抽屉',
      tip: '舌面抬向硬腭发“yo”，口型圆',
      confusables: ['コ', 'ユ']
    },
    'ラ': {
      origin: '良（取上部）',
      mnemonic: '“良”字上面的一点一横被保留，像一个戴帽子的人',
      tip: '舌尖轻弹上齿龈，日语“r”介于 l 和 r 之间',
      confusables: ['ウ', 'フ']
    },
    'リ': {
      origin: '利（取右部刂）',
      mnemonic: '“利”字右边的立刀旁被保留成两竖，像两根并排的筷子',
      tip: '舌尖弹一下上齿龈，短促，别卷舌',
      confusables: ['イ', 'ヒ']
    },
    'ル': {
      origin: '流（取右下）',
      mnemonic: '“流”字右下角的笔画被保留，像一条分叉的小溪',
      tip: '舌尖弹上齿龈发“ru”，口型放松',
      confusables: ['レ', 'リ']
    },
    'レ': {
      origin: '礼（取右部乚）',
      mnemonic: '“礼”字右边的一竖弯钩被保留，像一个人单膝跪地',
      tip: '舌尖弹上齿龈发“re”，声音短',
      confusables: ['ル', 'ワ']
    },
    'ロ': {
      origin: '呂（取上部口）',
      mnemonic: '“呂”字上面的“口”被完整保留，像一个方方的窗口',
      tip: '舌尖弹上齿龈发“ro”，口型圆',
      confusables: ['コ', 'ユ']
    },
    'ワ': {
      origin: '和（取右部口）',
      mnemonic: '“和”字右边的“口”被拉宽，像一个张开的嘴',
      tip: '双唇收圆发“wa”，声带振动',
      confusables: ['ウ', 'フ', 'ラ']
    },
    'ヲ': {
      origin: '乎（取上部）',
      mnemonic: '“乎”字上面的笔画被保留，像一个侧放的梯子',
      tip: '只作助词，读音接近“o”，双唇轻圆',
      confusables: ['ヨ', 'ワ']
    },
    'ン': {
      origin: '尓（取上部）',
      mnemonic: '“尓”字上部的短笔落在左肩，长笔向右上挑，像一根斜插的羽毛',
      tip: '占一整拍，鼻腔共鸣，音值随后续音变化；短笔在左肩、长笔向右上，别与「ソ」混',
      confusables: ['ソ', 'シ', 'ツ']
    }
  };

  var minimalPairs = [
    {
      id: 'mp-01',
      cat: 'voiced',
      a: { ja: '柿', hira: 'かき', romaji: 'kaki', zh: '柿子' },
      b: { ja: '鍵', hira: 'かぎ', romaji: 'kagi', zh: '钥匙' },
      tip: '「か」声带不振动，「が」在喉咙处先振动；柿子与钥匙只差一个浊音'
    },
    {
      id: 'mp-02',
      cat: 'voiced',
      a: { ja: '金', hira: 'きん', romaji: 'kin', zh: '金子 / 金钱' },
      b: { ja: '銀', hira: 'ぎん', romaji: 'gin', zh: '银子' },
      tip: '词首的清音「き」气流更强，浊音「ぎ」声带振动更明显；金与银不能听反'
    },
    {
      id: 'mp-03',
      cat: 'voiced',
      a: { ja: '天気', hira: 'てんき', romaji: 'tenki', zh: '天气' },
      b: { ja: '電気', hira: 'でんき', romaji: 'denki', zh: '电 / 电器' },
      tip: '「て」与「で」清浊对立，注意词首辅音是否伴随声带振动'
    },
    {
      id: 'mp-04',
      cat: 'voiced',
      a: { ja: '過去', hira: 'かこ', romaji: 'kako', zh: '过去' },
      b: { ja: 'かご', hira: 'かご', romaji: 'kago', zh: '篮子' },
      tip: '「こ」清音短促，「ご」声带振动、听起来更沉；过去与篮子意思差很远'
    },
    {
      id: 'mp-05',
      cat: 'voiced',
      a: { ja: '本', hira: 'ほん', romaji: 'hon', zh: '书' },
      b: { ja: '盆', hira: 'ぼん', romaji: 'bon', zh: '盂兰盆节' },
      tip: '「ほ」双唇放松送气，「ぼ」闭唇爆破并振动声带；本与盂兰盆节'
    },
    {
      id: 'mp-06',
      cat: 'voiced',
      a: { ja: 'ここ', hira: 'ここ', romaji: 'koko', zh: '这里' },
      b: { ja: '午後', hira: 'ごご', romaji: 'gogo', zh: '下午' },
      tip: '「ここ」两个清音；「ごご」两处都浊化，声带持续振动；这里与下午'
    },
    {
      id: 'mp-07',
      cat: 'long',
      a: { ja: 'おばさん', hira: 'おばさん', romaji: 'obasan', zh: '阿姨 / 姑妈' },
      b: { ja: 'おばあさん', hira: 'おばあさん', romaji: 'obaasan', zh: '奶奶 / 外婆' },
      tip: '注意中间「あ」拉长一拍，4拍与5拍语义完全不同；短音是阿姨，长音是奶奶'
    },
    {
      id: 'mp-08',
      cat: 'long',
      a: { ja: 'おじさん', hira: 'おじさん', romaji: 'ojisan', zh: '叔叔 / 舅舅' },
      b: { ja: 'おじいさん', hira: 'おじいさん', romaji: 'ojiisan', zh: '爷爷 / 外公' },
      tip: '「じ」只占一拍，「じい」要拖满两拍；叔叔与爷爷不能混'
    },
    {
      id: 'mp-09',
      cat: 'long',
      a: { ja: '雪', hira: 'ゆき', romaji: 'yuki', zh: '雪' },
      b: { ja: '勇気', hira: 'ゆうき', romaji: 'yuuki', zh: '勇气' },
      tip: '「ゆき」2拍，「ゆうき」3拍；「う」要拖满一拍，和「ゆ」连成一个长音'
    },
    {
      id: 'mp-10',
      cat: 'long',
      a: { ja: 'ビル', hira: 'びる', romaji: 'biru', zh: '大楼' },
      b: { ja: 'ビール', hira: 'びーる', romaji: 'biiru', zh: '啤酒' },
      tip: '短音「ビ」一拍，长音「ビー」两拍；大楼与啤酒靠时长区分'
    },
    {
      id: 'mp-11',
      cat: 'long',
      a: { ja: 'ここ', hira: 'ここ', romaji: 'koko', zh: '这里' },
      b: { ja: '高校', hira: 'こうこう', romaji: 'koukou', zh: '高中' },
      tip: '「ここ」2拍，「こうこう」4拍；「う」表示把前一个「こ」拉长'
    },
    {
      id: 'mp-12',
      cat: 'long',
      a: { ja: '取る', hira: 'とる', romaji: 'toru', zh: '拿 / 取' },
      b: { ja: '通る', hira: 'とおる', romaji: 'tooru', zh: '通过' },
      tip: '「とる」2拍，「とおる」3拍；「お」要单独拖满一拍'
    },
    {
      id: 'mp-13',
      cat: 'long',
      a: { ja: '世界', hira: 'せかい', romaji: 'sekai', zh: '世界' },
      b: { ja: '正解', hira: 'せいかい', romaji: 'seikai', zh: '正确答案' },
      tip: '「せかい」3拍，「せいかい」4拍；多出的「い」要清晰发出，否则听成世界'
    },
    {
      id: 'mp-14',
      cat: 'sokuon',
      a: { ja: '来て', hira: 'きて', romaji: 'kite', zh: '来（て形）' },
      b: { ja: '切手', hira: 'きって', romaji: 'kitte', zh: '邮票' },
      tip: '「きて」2拍；「きって」的「っ」占一拍，停顿时值要够'
    },
    {
      id: 'mp-15',
      cat: 'sokuon',
      a: { ja: '音', hira: 'おと', romaji: 'oto', zh: '声音' },
      b: { ja: '夫', hira: 'おっと', romaji: 'otto', zh: '丈夫' },
      tip: '「おっと」在「と」前闭住气流停一拍，像一拍顿挫'
    },
    {
      id: 'mp-16',
      cat: 'sokuon',
      a: { ja: '坂', hira: 'さか', romaji: 'saka', zh: '坡' },
      b: { ja: '作家', hira: 'さっか', romaji: 'sakka', zh: '作家' },
      tip: '「さっか」的「っ」不能吞掉，停顿一拍再发「か」'
    },
    {
      id: 'mp-17',
      cat: 'sokuon',
      a: { ja: '町', hira: 'まち', romaji: 'machi', zh: '城镇' },
      b: { ja: 'マッチ', hira: 'まっち', romaji: 'matchi', zh: '火柴' },
      tip: '「まっち」的「っ」让「ち」的爆破更用力，前面有一拍顿挫'
    },
    {
      id: 'mp-18',
      cat: 'sokuon',
      a: { ja: '猫', hira: 'ねこ', romaji: 'neko', zh: '猫' },
      b: { ja: '根っこ', hira: 'ねっこ', romaji: 'nekko', zh: '根部' },
      tip: '「ねこ」2拍，「ねっこ」3拍；「っ」不是装饰，必须占一拍'
    },
    {
      id: 'mp-19',
      cat: 'sokuon',
      a: { ja: '外', hira: 'そと', romaji: 'soto', zh: '外面' },
      b: { ja: 'そっと', hira: 'そっと', romaji: 'sotto', zh: '悄悄地' },
      tip: '「そっと」在「と」前多一拍顿挫，不是把「と」拉长'
    },
    {
      id: 'mp-20',
      cat: 'sokuon',
      a: { ja: '部下', hira: 'ぶか', romaji: 'buka', zh: '部下' },
      b: { ja: '物価', hira: 'ぶっか', romaji: 'bukka', zh: '物价' },
      tip: '「ぶっか」中间停一拍再发「か」；部下与物价靠这个顿挫区分'
    },
    {
      id: 'mp-21',
      cat: 'yoon',
      a: { ja: '美容院', hira: 'びよういん', romaji: 'biyouin', zh: '美容院' },
      b: { ja: '病院', hira: 'びょういん', romaji: 'byouin', zh: '医院' },
      tip: '「びよういん」5拍，「びょういん」4拍；小「ょ」与普通「よ」是两回事'
    },
    {
      id: 'mp-22',
      cat: 'yoon',
      a: { ja: '自由', hira: 'じゆう', romaji: 'jiyuu', zh: '自由' },
      b: { ja: '十', hira: 'じゅう', romaji: 'juu', zh: '十' },
      tip: '「じゆう」3拍，「じゅう」2拍；小「ゅ」表示拗音，只占一拍'
    },
    {
      id: 'mp-23',
      cat: 'yoon',
      a: { ja: '今日', hira: 'きょう', romaji: 'kyou', zh: '今天' },
      b: { ja: '器用', hira: 'きよう', romaji: 'kiyou', zh: '灵巧 / 手巧' },
      tip: '「きょう」2拍，「きよう」3拍；小「ょ」不能拆成独立的「よ」'
    },
    {
      id: 'mp-24',
      cat: 'yoon',
      a: { ja: '寮', hira: 'りょう', romaji: 'ryou', zh: '宿舍' },
      b: { ja: '利用', hira: 'りよう', romaji: 'riyou', zh: '利用' },
      tip: '「りょう」2拍，「りよう」3拍；注意「り」后面有没有独立的「よ」'
    },
    {
      id: 'mp-25',
      cat: 'yoon',
      a: { ja: '表', hira: 'ひょう', romaji: 'hyou', zh: '表格' },
      b: { ja: '費用', hira: 'ひよう', romaji: 'hiyou', zh: '费用' },
      tip: '「ひょう」2拍，「ひよう」3拍；拗音「ひょ」要一口气发出'
    },
    {
      id: 'mp-26',
      cat: 'nasal',
      a: { ja: '記念', hira: 'きねん', romaji: 'kinen', zh: '纪念' },
      b: { ja: '禁煙', hira: 'きんえん', romaji: "kin'en", zh: '戒烟' },
      tip: '「きねん」的「ん」在「ね」前，「きんえん」的「ん」在「え」前，位置不同'
    },
    {
      id: 'mp-27',
      cat: 'nasal',
      a: { ja: '谷', hira: 'たに', romaji: 'tani', zh: '山谷' },
      b: { ja: '単位', hira: 'たんい', romaji: "tan'i", zh: '单位' },
      tip: '「たに」2拍，「たんい」3拍；「ん」要占满一拍，不能和「に」连读'
    },
    {
      id: 'mp-28',
      cat: 'nasal',
      a: { ja: '点', hira: 'てん', romaji: 'ten', zh: '点 / 分数' },
      b: { ja: '手', hira: 'て', romaji: 'te', zh: '手' },
      tip: '「てん」2拍，「て」1拍；词尾的「ん」要闭住并保持鼻腔共鸣'
    },
    {
      id: 'mp-29',
      cat: 'nasal',
      a: { ja: 'みんな', hira: 'みんな', romaji: 'minna', zh: '大家（口语）' },
      b: { ja: 'みな', hira: 'みな', romaji: 'mina', zh: '大家（书面）' },
      tip: '「みんな」3拍，「みな」2拍；「ん」后接「な」时不能漏掉一拍'
    },
    {
      id: 'mp-30',
      cat: 'nasal',
      a: { ja: '元気', hira: 'げんき', romaji: 'genki', zh: '精神 / 健康' },
      b: { ja: '劇', hira: 'げき', romaji: 'geki', zh: '戏剧' },
      tip: '「げんき」3拍，「げき」2拍；「ん」占一拍，省略就变成戏剧'
    }
  ];

  window.YQ_KANA_AID = { aids: aids, minimalPairs: minimalPairs };
})();