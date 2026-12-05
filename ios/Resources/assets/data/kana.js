/* 五十音数据 — 平假名 / 片假名 完全表（清音・浊音・半浊音・拗音・外来音）
   每个格子: [假名, 罗马字]，null 表示空位；用于表格对齐。 */
window.YQ_KANA = {
  hira: {
    label: '平假名',
    hint: '日语的基本文字，用于语法助词、动词词尾和没有汉字的词。',
    groups: [
      {
        id: 'seion', name: '清音（五十音）',
        cols: ['a', 'i', 'u', 'e', 'o'],
        rows: [
          { label: 'あ行', cells: [['あ', 'a'], ['い', 'i'], ['う', 'u'], ['え', 'e'], ['お', 'o']] },
          { label: 'か行', cells: [['か', 'ka'], ['き', 'ki'], ['く', 'ku'], ['け', 'ke'], ['こ', 'ko']] },
          { label: 'さ行', cells: [['さ', 'sa'], ['し', 'shi'], ['す', 'su'], ['せ', 'se'], ['そ', 'so']] },
          { label: 'た行', cells: [['た', 'ta'], ['ち', 'chi'], ['つ', 'tsu'], ['て', 'te'], ['と', 'to']] },
          { label: 'な行', cells: [['な', 'na'], ['に', 'ni'], ['ぬ', 'nu'], ['ね', 'ne'], ['の', 'no']] },
          { label: 'は行', cells: [['は', 'ha'], ['ひ', 'hi'], ['ふ', 'fu'], ['へ', 'he'], ['ほ', 'ho']] },
          { label: 'ま行', cells: [['ま', 'ma'], ['み', 'mi'], ['む', 'mu'], ['め', 'me'], ['も', 'mo']] },
          { label: 'や行', cells: [['や', 'ya'], null, ['ゆ', 'yu'], null, ['よ', 'yo']] },
          { label: 'ら行', cells: [['ら', 'ra'], ['り', 'ri'], ['る', 'ru'], ['れ', 're'], ['ろ', 'ro']] },
          { label: 'わ行', cells: [['わ', 'wa'], null, null, null, ['を', 'wo']] },
          { label: '拨音', cells: [['ん', 'n'], null, null, null, null] }
        ]
      },
      {
        id: 'dakuon', name: '浊音',
        cols: ['a', 'i', 'u', 'e', 'o'],
        rows: [
          { label: 'が行', cells: [['が', 'ga'], ['ぎ', 'gi'], ['ぐ', 'gu'], ['げ', 'ge'], ['ご', 'go']] },
          { label: 'ざ行', cells: [['ざ', 'za'], ['じ', 'ji'], ['ず', 'zu'], ['ぜ', 'ze'], ['ぞ', 'zo']] },
          { label: 'だ行', cells: [['だ', 'da'], ['ぢ', 'ji'], ['づ', 'zu'], ['で', 'de'], ['ど', 'do']] },
          { label: 'ば行', cells: [['ば', 'ba'], ['び', 'bi'], ['ぶ', 'bu'], ['べ', 'be'], ['ぼ', 'bo']] }
        ]
      },
      {
        id: 'handakuon', name: '半浊音',
        cols: ['a', 'i', 'u', 'e', 'o'],
        rows: [
          { label: 'ぱ行', cells: [['ぱ', 'pa'], ['ぴ', 'pi'], ['ぷ', 'pu'], ['ぺ', 'pe'], ['ぽ', 'po']] }
        ]
      },
      {
        id: 'yoon', name: '拗音',
        cols: ['ya', 'yu', 'yo'],
        rows: [
          { label: 'きゃ行', cells: [['きゃ', 'kya'], ['きゅ', 'kyu'], ['きょ', 'kyo']] },
          { label: 'しゃ行', cells: [['しゃ', 'sha'], ['しゅ', 'shu'], ['しょ', 'sho']] },
          { label: 'ちゃ行', cells: [['ちゃ', 'cha'], ['ちゅ', 'chu'], ['ちょ', 'cho']] },
          { label: 'にゃ行', cells: [['にゃ', 'nya'], ['にゅ', 'nyu'], ['にょ', 'nyo']] },
          { label: 'ひゃ行', cells: [['ひゃ', 'hya'], ['ひゅ', 'hyu'], ['ひょ', 'hyo']] },
          { label: 'みゃ行', cells: [['みゃ', 'mya'], ['みゅ', 'myu'], ['みょ', 'myo']] },
          { label: 'りゃ行', cells: [['りゃ', 'rya'], ['りゅ', 'ryu'], ['りょ', 'ryo']] },
          { label: 'ぎゃ行', cells: [['ぎゃ', 'gya'], ['ぎゅ', 'gyu'], ['ぎょ', 'gyo']] },
          { label: 'じゃ行', cells: [['じゃ', 'ja'], ['じゅ', 'ju'], ['じょ', 'jo']] },
          { label: 'びゃ行', cells: [['びゃ', 'bya'], ['びゅ', 'byu'], ['びょ', 'byo']] },
          { label: 'ぴゃ行', cells: [['ぴゃ', 'pya'], ['ぴゅ', 'pyu'], ['ぴょ', 'pyo']] }
        ]
      }
    ]
  },

  kata: {
    label: '片假名',
    hint: '用于外来语、拟声词和强调，形状取自汉字的一部分。',
    groups: [
      {
        id: 'seion', name: '清音（五十音）',
        cols: ['a', 'i', 'u', 'e', 'o'],
        rows: [
          { label: 'ア行', cells: [['ア', 'a'], ['イ', 'i'], ['ウ', 'u'], ['エ', 'e'], ['オ', 'o']] },
          { label: 'カ行', cells: [['カ', 'ka'], ['キ', 'ki'], ['ク', 'ku'], ['ケ', 'ke'], ['コ', 'ko']] },
          { label: 'サ行', cells: [['サ', 'sa'], ['シ', 'shi'], ['ス', 'su'], ['セ', 'se'], ['ソ', 'so']] },
          { label: 'タ行', cells: [['タ', 'ta'], ['チ', 'chi'], ['ツ', 'tsu'], ['テ', 'te'], ['ト', 'to']] },
          { label: 'ナ行', cells: [['ナ', 'na'], ['ニ', 'ni'], ['ヌ', 'nu'], ['ネ', 'ne'], ['ノ', 'no']] },
          { label: 'ハ行', cells: [['ハ', 'ha'], ['ヒ', 'hi'], ['フ', 'fu'], ['ヘ', 'he'], ['ホ', 'ho']] },
          { label: 'マ行', cells: [['マ', 'ma'], ['ミ', 'mi'], ['ム', 'mu'], ['メ', 'me'], ['モ', 'mo']] },
          { label: 'ヤ行', cells: [['ヤ', 'ya'], null, ['ユ', 'yu'], null, ['ヨ', 'yo']] },
          { label: 'ラ行', cells: [['ラ', 'ra'], ['リ', 'ri'], ['ル', 'ru'], ['レ', 're'], ['ロ', 'ro']] },
          { label: 'ワ行', cells: [['ワ', 'wa'], null, null, null, ['ヲ', 'wo']] },
          { label: '拨音', cells: [['ン', 'n'], null, null, null, null] }
        ]
      },
      {
        id: 'dakuon', name: '浊音',
        cols: ['a', 'i', 'u', 'e', 'o'],
        rows: [
          { label: 'ガ行', cells: [['ガ', 'ga'], ['ギ', 'gi'], ['グ', 'gu'], ['ゲ', 'ge'], ['ゴ', 'go']] },
          { label: 'ザ行', cells: [['ザ', 'za'], ['ジ', 'ji'], ['ズ', 'zu'], ['ゼ', 'ze'], ['ゾ', 'zo']] },
          { label: 'ダ行', cells: [['ダ', 'da'], ['ヂ', 'ji'], ['ヅ', 'zu'], ['デ', 'de'], ['ド', 'do']] },
          { label: 'バ行', cells: [['バ', 'ba'], ['ビ', 'bi'], ['ブ', 'bu'], ['ベ', 'be'], ['ボ', 'bo']] }
        ]
      },
      {
        id: 'handakuon', name: '半浊音',
        cols: ['a', 'i', 'u', 'e', 'o'],
        rows: [
          { label: 'パ行', cells: [['パ', 'pa'], ['ピ', 'pi'], ['プ', 'pu'], ['ペ', 'pe'], ['ポ', 'po']] }
        ]
      },
      {
        id: 'yoon', name: '拗音',
        cols: ['ya', 'yu', 'yo'],
        rows: [
          { label: 'キャ行', cells: [['キャ', 'kya'], ['キュ', 'kyu'], ['キョ', 'kyo']] },
          { label: 'シャ行', cells: [['シャ', 'sha'], ['シュ', 'shu'], ['ショ', 'sho']] },
          { label: 'チャ行', cells: [['チャ', 'cha'], ['チュ', 'chu'], ['チョ', 'cho']] },
          { label: 'ニャ行', cells: [['ニャ', 'nya'], ['ニュ', 'nyu'], ['ニョ', 'nyo']] },
          { label: 'ヒャ行', cells: [['ヒャ', 'hya'], ['ヒュ', 'hyu'], ['ヒョ', 'hyo']] },
          { label: 'ミャ行', cells: [['ミャ', 'mya'], ['ミュ', 'myu'], ['ミョ', 'myo']] },
          { label: 'リャ行', cells: [['リャ', 'rya'], ['リュ', 'ryu'], ['リョ', 'ryo']] },
          { label: 'ギャ行', cells: [['ギャ', 'gya'], ['ギュ', 'gyu'], ['ギョ', 'gyo']] },
          { label: 'ジャ行', cells: [['ジャ', 'ja'], ['ジュ', 'ju'], ['ジョ', 'jo']] },
          { label: 'ビャ行', cells: [['ビャ', 'bya'], ['ビュ', 'byu'], ['ビョ', 'byo']] },
          { label: 'ピャ行', cells: [['ピャ', 'pya'], ['ピュ', 'pyu'], ['ピョ', 'pyo']] }
        ]
      },
      {
        id: 'gaikoku', name: '外来音',
        cols: ['', '', ''],
        rows: [
          { label: 'ファ行', cells: [['ファ', 'fa'], ['フィ', 'fi'], ['フェ', 'fe']] },
          { label: 'フォ', cells: [['フォ', 'fo'], ['ウィ', 'wi'], ['ウェ', 'we']] },
          { label: 'ティ', cells: [['ティ', 'ti'], ['ディ', 'di'], ['トゥ', 'tu']] },
          { label: 'ヴ', cells: [['ヴ', 'vu'], ['シェ', 'she'], ['ジェ', 'je']] },
          { label: 'チェ', cells: [['チェ', 'che'], ['ツァ', 'tsa'], ['ツォ', 'tso']] }
        ]
      }
    ]
  }
};

/* 五十音练习用的读音↔假名对照（含拗音） */
window.YQ_KANA_FLAT = (function () {
  const out = { hira: [], kata: [] };
  ['hira', 'kata'].forEach(function (type) {
    YQ_KANA[type].groups.forEach(function (g) {
      g.rows.forEach(function (row) {
        row.cells.forEach(function (cell) {
          if (!cell) return;
          out[type].push({ k: cell[0], r: cell[1], group: g.id, groupName: g.name });
        });
      });
    });
  });
  return out;
})();

/* 罗马字 → 假名 转换（输入练习用） */
window.YQ_ROMAJI = {
  kana: 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん',
  map: {
    a: 'あ', i: 'い', u: 'う', e: 'え', o: 'お',
    ka: 'か', ki: 'き', ku: 'く', ke: 'け', ko: 'こ',
    sa: 'さ', shi: 'し', si: 'し', su: 'す', se: 'せ', so: 'そ',
    ta: 'た', chi: 'ち', ti: 'ち', tsu: 'つ', tu: 'つ', te: 'て', to: 'と',
    na: 'な', ni: 'に', nu: 'ぬ', ne: 'ね', no: 'の',
    ha: 'は', hi: 'ひ', fu: 'ふ', hu: 'ふ', he: 'へ', ho: 'ほ',
    ma: 'ま', mi: 'み', mu: 'む', me: 'め', mo: 'も',
    ya: 'や', yu: 'ゆ', yo: 'よ',
    ra: 'ら', ri: 'り', ru: 'る', re: 'れ', ro: 'ろ',
    wa: 'わ', wo: 'を', n: 'ん',
    ga: 'が', gi: 'ぎ', gu: 'ぐ', ge: 'げ', go: 'ご',
    za: 'ざ', ji: 'じ', zu: 'ず', ze: 'ぜ', zo: 'ぞ',
    da: 'だ', di: 'ぢ', du: 'づ', de: 'で', do: 'ど',
    ba: 'ば', bi: 'び', bu: 'ぶ', be: 'べ', bo: 'ぼ',
    pa: 'ぱ', pi: 'ぴ', pu: 'ぷ', pe: 'ぺ', po: 'ぽ',
    kya: 'きゃ', kyu: 'きゅ', kyo: 'きょ',
    sha: 'しゃ', shu: 'しゅ', sho: 'しょ', sya: 'しゃ', syu: 'しゅ', syo: 'しょ',
    cha: 'ちゃ', chu: 'ちゅ', cho: 'ちょ', tya: 'ちゃ', tyu: 'ちゅ', tyo: 'ちょ',
    nya: 'にゃ', nyu: 'にゅ', nyo: 'にょ',
    hya: 'ひゃ', hyu: 'ひゅ', hyo: 'ひょ',
    mya: 'みゃ', myu: 'みゅ', myo: 'みょ',
    rya: 'りゃ', ryu: 'りゅ', ryo: 'りょ',
    gya: 'ぎゃ', gyu: 'ぎゅ', gyo: 'ぎょ',
    ja: 'じゃ', ju: 'じゅ', jo: 'じょ', zya: 'じゃ', zyu: 'じゅ', zyo: 'じょ',
    bya: 'びゃ', byu: 'びゅ', byo: 'びょ',
    pya: 'ぴゃ', pyu: 'ぴゅ', pyo: 'ぴょ'
  }
};
/* 常见外来语 — 供片假名详情页举例 */
window.YQ_KATA_WORDS = [
  { w: 'コーヒー', r: 'こーひー', m: '咖啡' },
  { w: 'パン', r: 'ぱん', m: '面包' },
  { w: 'テレビ', r: 'てれび', m: '电视' },
  { w: 'カメラ', r: 'かめら', m: '相机' },
  { w: 'バス', r: 'ばす', m: '公交车' },
  { w: 'タクシー', r: 'たくしー', m: '出租车' },
  { w: 'ホテル', r: 'ほてる', m: '酒店' },
  { w: 'レストラン', r: 'れすとらん', m: '餐厅' },
  { w: 'メニュー', r: 'めにゅー', m: '菜单' },
  { w: 'クラス', r: 'くらす', m: '班级' },
  { w: 'ニュース', r: 'にゅーす', m: '新闻' },
  { w: 'シャワー', r: 'しゃわー', m: '淋浴' },
  { w: 'ジュース', r: 'じゅーす', m: '果汁' },
  { w: 'ビール', r: 'びーる', m: '啤酒' },
  { w: 'ワイン', r: 'わいん', m: '葡萄酒' },
  { w: 'パソコン', r: 'ぱそこん', m: '电脑' },
  { w: 'ゲーム', r: 'げーむ', m: '游戏' },
  { w: 'アニメ', r: 'あにめ', m: '动画' },
  { w: 'マンガ', r: 'まんが', m: '漫画' },
  { w: 'サッカー', r: 'さっかー', m: '足球' },
  { w: 'ピアノ', r: 'ぴあの', m: '钢琴' },
  { w: 'ベッド', r: 'べっど', m: '床' },
  { w: 'トイレ', r: 'といれ', m: '厕所' },
  { w: 'エレベーター', r: 'えれべーたー', m: '电梯' },
  { w: 'チケット', r: 'ちけっと', m: '票' },
  { w: 'デザート', r: 'でざーと', m: '甜点' },
  { w: 'カレー', r: 'かれー', m: '咖喱' },
  { w: 'ラーメン', r: 'らーめん', m: '拉面' },
  { w: 'テニス', r: 'てにす', m: '网球' },
  { w: 'プール', r: 'ぷーる', m: '游泳池' }
];
