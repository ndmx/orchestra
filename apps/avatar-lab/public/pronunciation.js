const shapes = {
  AA:['aa'], AE:['aa'], AH:['aa'], AO:['O'], AW:['aa','U'], AY:['aa','I'],
  EH:['E'], ER:['RR'], EY:['E','I'], IH:['I'], IY:['I'], OW:['O','U'], OY:['O','I'], UH:['U'], UW:['U'],
  B:['PP'], P:['PP'], M:['PP'], F:['FF'], V:['FF'], TH:['TH'], DH:['TH'],
  T:['DD'], D:['DD'], K:['kk'], G:['kk'], CH:['CH'], JH:['CH'], S:['SS'], Z:['SS'],
  SH:['CH'], ZH:['CH'], N:['nn'], NG:['nn'], L:['nn'], R:['RR'], W:['U'], Y:['I'], HH:['aa'],
};
export function parseDictionary(text) {
  const dictionary = new Map();
  for (const line of text.split('\n')) {
    const [word, ...phones] = line.split('#')[0].trim().split(/\s+/);
    if (word && !word.includes('(') && phones.length) dictionary.set(word, phones);
  }
  return dictionary;
}
export function dictionaryPronunciation(word, dictionary) {
  const key = word.toLowerCase().replaceAll('’', "'").replace(/^[^a-z']+|[^a-z']+$/g, '');
  const phones = dictionary.get(key);
  if (!phones) return null;
  const visemes = [], times = [], durations = [];
  let time = 0;
  for (const phone of phones) {
    const id = phone.replace(/[012]/g, '');
    if (!shapes[id]) return null;
    const vowel = /[012]$/.test(phone);
    const duration = vowel ? (phone.endsWith('1') ? 1.5 : 1.1) : ['P','B','T','D','K','G'].includes(id) ? .55 : .8;
    for (const shape of shapes[id]) {
      visemes.push(shape); times.push(time); durations.push(duration / shapes[id].length);
      time += duration / shapes[id].length;
    }
  }
  return { visemes, times, durations };
}
