export const REST = 'rest';

// Seal shapes follow the anime. Descriptions are written for doing them in front of a camera.
export const SEALS = {
  mi:      { kanji: '巳', name: '巳（蛇）', hint: '雙手合掌、十指交扣握緊，手掌立起、指尖朝上。' },
  hitsuji: { kanji: '未', name: '未（羊）', hint: '雙手食指、中指併攏朝上，其餘手指收起。兩手併在一起，右手比左手低一截。' },
  saru:    { kanji: '申', name: '申（猴）', hint: '雙手攤平，手掌上下相貼、與地面平行，一手在上一手在下，指尖朝向相反兩側。' },
  i:       { kanji: '亥', name: '亥（豬）', hint: '雙手半握、手背朝外，手腕在上、指節朝下，兩手併攏。' },
  uma:     { kanji: '午', name: '午（馬）', hint: '兩手食指伸直、指尖相抵朝上，其餘手指收起交疊，拇指向內彎。' },
  tora:    { kanji: '寅', name: '寅（虎）', hint: '雙手交握，兩手食指與中指併攏、一起朝上，高度對齊。' },
  ushi:    { kanji: '丑', name: '丑（牛）', hint: '雙手攤開、手指伸直，兩手斜向交叉疊在一起，像牛角。' },
  u:       { kanji: '卯', name: '卯（兔）', hint: '一手比出手槍、食指橫向伸直，另一手握住它的手指，小指可以伸出。' },
  juji:    { kanji: '十', name: '十字印', hint: '兩手各伸出食指與中指，一手直、一手橫，在中段交叉成十字。' },
  ball:    { kanji: '丸', name: '凝聚', hint: '雙手上下相對、手指微彎，像捧著一顆球，兩手之間留一個拳頭以上的空間。' },
};

export const SEAL_ORDER = ['mi', 'hitsuji', 'saru', 'i', 'uma', 'tora', 'ushi', 'u', 'juji', 'ball'];

// A sequence must not be the tail of another one, or the shorter jutsu fires first.
// `lenient`: how many seals may be missed and still count (long sequences only).
export const JUTSU = [
  {
    id: 'fire',
    name: '火遁・豪火球之術',
    seals: ['mi', 'hitsuji', 'saru', 'i', 'uma', 'tora'],
    lenient: 1,
    color: '#ff7a1a',
    desc: '從口中噴出巨大的火球。',
  },
  {
    id: 'chidori',
    name: '千鳥',
    seals: ['ushi', 'u', 'saru'],
    color: '#9cc4ff',
    desc: '雷電聚在手上，發出千鳥齊鳴般的聲響，會跟著手移動。',
  },
  {
    id: 'clone',
    name: '影分身之術',
    seals: ['juji'],
    color: '#f2efe6',
    desc: '白煙散開，分身出現在你身邊。接著放其他忍術，分身會跟著一起放。',
  },
  {
    id: 'rasengan',
    name: '螺旋丸',
    seals: ['ball'],
    color: '#5fb6ff',
    desc: '不用結印。雙手上下相對捧出查克拉球，上面的手繞圈搓動會越搓越大，拿球的手用力一甩就丟出去。',
  },
];
