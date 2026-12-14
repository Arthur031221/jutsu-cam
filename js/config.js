export const REST = 'rest';

// Simplified seals: every finger that matters stays visible to the camera.
export const SEALS = {
  tora: { kanji: '寅', name: '寅印', hint: '雙手食指、中指併攏伸直，其餘手指收起。兩手並排靠攏，指尖朝上。' },
  mi:   { kanji: '巳', name: '巳印', hint: '雙手握拳，兩個拳頭左右並排靠在一起。' },
  uma:  { kanji: '午', name: '午印', hint: '雙手只伸出食指與拇指。兩手食指指尖在上方相碰、拇指指尖在下方相碰，圍出一個三角形。' },
  inu:  { kanji: '戌', name: '戌印', hint: '一手握拳放在胸前，另一手四指併攏伸直，手掌朝下平放在拳頭上方。' },
  i:    { kanji: '亥', name: '亥印', hint: '雙手四指併攏伸直、手掌朝下，指尖朝向對方，在胸前讓兩手中指指尖相碰。' },
};

export const SEAL_ORDER = ['tora', 'mi', 'uma', 'inu', 'i'];

// A sequence must not be the tail of another one, or the shorter jutsu fires first.
export const JUTSU = [
  {
    id: 'fire',
    element: '火遁',
    name: '火遁・爆炎球之術',
    seals: ['mi', 'uma', 'tora'],
    color: '#ff7a1a',
    desc: '在雙手前方凝聚火球，朝鏡頭爆發。',
  },
  {
    id: 'lightning',
    element: '雷遁',
    name: '雷遁・紫電之術',
    seals: ['i', 'inu', 'uma'],
    color: '#8fb8ff',
    desc: '雷電纏繞在手上 6 秒，會跟著手移動。',
  },
  {
    id: 'water',
    element: '水遁',
    name: '水遁・怒濤之術',
    seals: ['tora', 'i', 'mi'],
    color: '#3fb6ff',
    desc: '浪潮從畫面下方湧起，水花從手中噴出。',
  },
  {
    id: 'clone',
    element: '忍法',
    name: '忍法・幻影分身之術',
    seals: ['inu', 'tora'],
    color: '#e8e2d0',
    desc: '煙霧散開後，畫面中出現你的分身。',
  },
];
