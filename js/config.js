export const REST = 'rest';

export const SEALS = {
  rest: { kanji: '休', name: '休息（非手印）', hint: '雙手自然放鬆、隨意擺動。用來讓系統學會「這不是手印」，減少誤判。' },
  tora: { kanji: '寅', name: '虎印', hint: '雙手十指交扣，兩手食指與中指併攏朝上。' },
  mi:   { kanji: '巳', name: '蛇印', hint: '雙手十指交扣緊握，像合掌禱告但手指互扣。' },
  uma:  { kanji: '午', name: '馬印', hint: '兩手食指相抵朝上、兩拇指相抵朝下，形成倒三角，其餘手指交扣。' },
  inu:  { kanji: '戌', name: '戌印', hint: '左手握拳，右手攤平蓋在左拳上方。' },
  i:    { kanji: '亥', name: '亥印', hint: '雙手掌心朝下、手背朝上，兩手指尖互相觸碰。' },
};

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

export const TRAIN_SEALS = [REST, ...new Set(JUTSU.flatMap((j) => j.seals))];

export const MIN_SAMPLES = 20;
