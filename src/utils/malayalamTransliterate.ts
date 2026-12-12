// Client-side Manglish (Roman) to Malayalam Unicode phonetic transliterator & keypad dataset

const WORD_DICTIONARY: Record<string, string> = {
  // Common task actions & verbs
  cheyyuka: 'ചെയ്യുക',
  cheyyanam: 'ചെയ്യണം',
  cheyyendathu: 'ചെയ്യേണ്ടത്',
  cheythu: 'ചെയ്തു',
  cheyyunnu: 'ചെയ്യുന്നു',
  cheyyunnundu: 'ചെയ്യുന്നുണ്ട്',
  cheyyam: 'ചെയ്യാം',
  cheyyan: 'ചെയ്യാൻ',
  kodukkuka: 'കൊടുക്കുക',
  kodukkanam: 'കൊടുക്കണം',
  koduthu: 'കൊടുത്തു',
  vekkuka: 'വെക്കുക',
  vekkanam: 'വെക്കണം',
  vechu: 'വെച്ചു',
  adikkuka: 'അടിക്കുക',
  adikkanam: 'അടിക്കണം',
  adichu: 'അടിച്ചു',
  kettuka: 'കെട്ടുക',
  kettanam: 'കെട്ടണം',
  ketti: 'കെട്ടി',
  nokkuka: 'നോക്കുക',
  nokkanam: 'നോക്കണം',
  nokki: 'നോക്കി',
  varuka: 'വരുക',
  varanam: 'വരണം',
  vannu: 'വന്നു',
  pokuka: 'പോകുക',
  pokanam: 'പോകണം',
  poyi: 'പോയി',
  edukkuka: 'എടുക്കുക',
  edukkanam: 'എടുക്കണം',
  eduthu: 'എടുത്തു',
  parayuka: 'പറയുക',
  parayanam: 'പറയണം',
  paranju: 'പറഞ്ഞു',
  kazhiyuka: 'കഴിയുക',
  kazhinju: 'കഴിഞ്ഞു',
  kazhiyum: 'കഴിയും',
  theeruka: 'തീരുക',
  theernnu: 'തീർന്നു',
  theerkkanam: 'തീർക്കണം',
  vaanguka: 'വാങ്ങുക',
  vaanganam: 'വാങ്ങണം',
  vaangi: 'വാങ്ങി',
  ezhuthuka: 'എഴുതുക',
  ezhuthanam: 'എഴുതണം',
  vettuka: 'വെട്ടുക',
  vettanam: 'വെട്ടണം',
  vetti: 'വെട്ടി',
  vettu: 'വെട്ട്',
  ozhikkuka: 'ഒഴിക്കുക',
  ozhikkanam: 'ഒഴിക്കണം',
  nirathuka: 'നിരത്തുക',
  nirathanam: 'നിരത്തണം',
  aakkanam: 'ആക്കണം',
  ariyikkanam: 'അറിയിക്കണം',
  arivikkanam: 'അറിയിക്കണം',
  vilikkanam: 'വിളിക്കണം',
  vilichu: 'വിളിച്ചു',
  shraddhikkanam: 'ശ്രദ്ധിക്കണം',
  shraddha: 'ശ്രദ്ധ',
  venam: 'വേണം',
  venda: 'വേണ്ട',
  mathi: 'മതി',
  mathiyakum: 'മതിയാകും',
  undo: 'ഉണ്ടോ',
  undu: 'ഉണ്ട്',
  und: 'ഉണ്ട്',
  illa: 'ഇല്ല',
  alla: 'അല്ല',
  aanu: 'ആണ്',
  aayi: 'ആയി',
  kittum: 'കിട്ടും',
  kitti: 'കിട്ടി',
  kittanam: 'കിട്ടണം',
  tharanam: 'തരണം',
  thannu: 'തന്നു',

  // Time, place, quantity, pronouns
  innu: 'ഇന്ന്',
  innum: 'ഇന്നും',
  nale: 'നാളെ',
  naale: 'നാളെ',
  innale: 'ഇന്നലെ',
  ippol: 'ഇപ്പോൾ',
  appol: 'അപ്പോൾ',
  ravile: 'രാവിലെ',
  raavile: 'രാവിലെ',
  uchakku: 'ഉച്ചയ്ക്ക്',
  vaikittu: 'വൈകിട്ട്',
  rathri: 'രാത്രി',
  raathri: 'രാത്രി',
  ella: 'എല്ലാ',
  ellam: 'എല്ലാം',
  ellavarum: 'എല്ലാവരും',
  ivide: 'ഇവിടെ',
  avide: 'അവിടെ',
  evide: 'എവിടെ',
  mukalil: 'മുകളിൽ',
  thazhe: 'താഴെ',
  ullil: 'ഉള്ളിൽ',
  purathu: 'പുറത്ത്',
  aduthu: 'അടുത്ത്',
  munpu: 'മുൻപ്',
  shesham: 'ശേഷം',
  koode: 'കൂടെ',
  kooduthal: 'കൂടുതൽ',
  kuravu: 'കുറവ്',
  kurachu: 'കുറച്ച്',
  nalla: 'നല്ല',
  nallathu: 'നല്ലത്',
  valiya: 'വലിയ',
  cheriya: 'ചെറിയ',
  puthiya: 'പുതിയ',
  pazhaya: 'പഴയ',
  mathram: 'മാത്രം',
  pinne: 'പിന്നെ',
  athu: 'അത്',
  ithu: 'ഇത്',
  enthu: 'എന്ത്',
  enthinu: 'എന്തിന്',
  engane: 'എങ്ങനെ',
  aaru: 'ആര്',
  aarum: 'ആരും',
  njan: 'ഞാൻ',
  nammude: 'നമ്മുടെ',
  avan: 'അവൻ',
  aval: 'അവൾ',
  avar: 'അവർ',
  ningal: 'നിങ്ങൾ',
  oru: 'ഒരു',
  randu: 'രണ്ട്',
  moonnu: 'മൂന്ന്',
  naalu: 'നാല്',
  anchu: 'അഞ്ച്',
  ezhu: 'ഏഴ്',
  ettu: 'എട്ട്',
  onpathu: 'ഒൻപത്',
  pathu: 'പത്ത്',
  nooru: 'നൂറ്',
  aayiram: 'ആയിരം',
  muzhuvan: 'മുഴുവൻ',
  pakuthi: 'പകുതി',
  kuranjathu: 'കുറഞ്ഞത്',
  koodiyathu: 'കൂടിയത്',
  vyakthamayi: 'വ്യക്തമായി',
  vegathil: 'വേഗത്തിൽ',
  vegam: 'വേഗം',
  urappu: 'ഉറപ്പ്',
  nirbandham: 'നിർബന്ധം',

  // Plantation, office & estate vocabulary
  maram: 'മരം',
  marangal: 'മരങ്ങൾ',
  thottam: 'തോട്ടം',
  paal: 'പാൽ',
  ottupal: 'ഒട്ടുപാൽ',
  rubber: 'റബ്ബർ',
  sheet: 'ഷീറ്റ്',
  rainguard: 'റെയിൻഗാർഡ്',
  shade: 'ഷെയ്ഡ്',
  valam: 'വളം',
  marunnu: 'മരുന്ന്',
  vellam: 'വെള്ളം',
  mazha: 'മഴ',
  veyil: 'വെയിൽ',
  kadu: 'കാട്',
  kaadu: 'കാട്',
  pullu: 'പുല്ല്',
  pani: 'പണി',
  joli: 'ജോലി',
  kooli: 'കൂലി',
  shambalam: 'ശമ്പളം',
  kanakku: 'കണക്ക്',
  bill: 'ബിൽ',
  vandi: 'വണ്ടി',
  lorry: 'ലോറി',
  auto: 'ഓട്ടോ',
  driver: 'ഡ്രൈവർ',
  tapper: 'ടാപ്പർ',
  tapping: 'ടാപ്പിംഗ്',
  supervisor: 'സൂപ്പർവൈസർ',
  office: 'ഓഫീസ്',
  store: 'സ്റ്റോർ',
  shed: 'ഷെഡ്',
  koora: 'കൂര',
  road: 'റോഡ്',
  gate: 'ഗേറ്റ്',
  line: 'ലൈൻ',
  block: 'ബ്ലോക്ക്',
  site: 'സൈറ്റ്',
  check: 'ചെക്ക്',
  clean: 'ക്ലീൻ',
  plastic: 'പ്ലാസ്റ്റിക്',
  cup: 'കപ്പ്',
  wire: 'വയർ',
  kathi: 'കത്തി',
  acid: 'ആസിഡ്',
  smoke: 'സ്മോക്ക്',
  puka: 'പുക',
  machine: 'മെഷീൻ',
  roller: 'റോളർ',
  tank: 'ടാങ്ക്',
  thookkam: 'തൂക്കം',
  samayam: 'സമയം',
  divasam: 'ദിവസം',
  aazhcha: 'ആഴ്ച',
  masam: 'മാസം',
  maasam: 'മാസം',
  photo: 'ഫോട്ടോ',
  ready: 'റെഡി',
  finish: 'ഫിനിഷ്',
  pending: 'പെൻഡിങ്',
  urgent: 'അടിയന്തരം',
  adiyantharam: 'അടിയന്തരം',
  namaskaram: 'നമസ്കാരം',
  nanni: 'നന്ദി',
  malayalam: 'മലയാളം',
  kerala: 'കേരള',
  kollam: 'കൊല്ലം',
  kottayam: 'കോട്ടയം',
  punalur: 'പുനലൂർ',
  manoj: 'മനോജ്',
  subhash: 'സുഭാഷ്'
};

interface VowelSpec {
  independent: string;
  sign: string;
}

const VOWEL_MAP: Record<string, VowelSpec> = {
  aa: { independent: 'ആ', sign: 'ാ' },
  A: { independent: 'ആ', sign: 'ാ' },
  ee: { independent: 'ഈ', sign: 'ീ' },
  ii: { independent: 'ഈ', sign: 'ീ' },
  I: { independent: 'ഈ', sign: 'ീ' },
  oo: { independent: 'ഊ', sign: 'ൂ' },
  uu: { independent: 'ഊ', sign: 'ൂ' },
  U: { independent: 'ഊ', sign: 'ൂ' },
  ai: { independent: 'ഐ', sign: 'ൈ' },
  au: { independent: 'ഔ', sign: 'ൗ' },
  ou: { independent: 'ഔ', sign: 'ൗ' },
  ae: { independent: 'ഏ', sign: 'േ' },
  ey: { independent: 'ഏ', sign: 'േ' },
  E: { independent: 'ഏ', sign: 'േ' },
  oa: { independent: 'ഓ', sign: 'ോ' },
  O: { independent: 'ഓ', sign: 'ോ' },
  ru: { independent: 'ഋ', sign: 'ൃ' },
  R: { independent: 'ഋ', sign: 'ൃ' },
  a: { independent: 'അ', sign: '' },
  i: { independent: 'ഇ', sign: 'ി' },
  u: { independent: 'ഉ', sign: 'ു' },
  e: { independent: 'എ', sign: 'െ' },
  o: { independent: 'ഒ', sign: 'ൊ' }
};

const CONSONANT_MAP: Record<string, string> = {
  // Three-letter clusters
  cch: 'ച്ച',
  tth: 'ത്ത',
  nch: 'ഞ്ച',
  nth: 'ന്ത',
  shh: 'ഷ',
  // Two-letter clusters & aspirated consonants
  kh: 'ഖ',
  gh: 'ഘ',
  ng: 'ങ്ങ',
  ch: 'ച',
  jh: 'ഝ',
  nj: 'ഞ',
  Th: 'ഠ',
  Dh: 'ഢ',
  th: 'ത',
  dh: 'ധ',
  ph: 'ഫ',
  bh: 'ഭ',
  sh: 'ശ',
  Sh: 'ഷ',
  zh: 'ഴ',
  rh: 'റ',
  rr: 'റ്റ',
  tt: 'ട്ട',
  kk: 'ക്ക',
  pp: 'പ്പ',
  nn: 'ന്ന',
  mm: 'മ്മ',
  ll: 'ല്ല',
  vv: 'വ്വ',
  yy: 'യ്യ',
  ss: 'സ്സ',
  LL: 'ള്ള',
  NN: 'ണ്ണ',
  dd: 'ഡ്ഡ',
  gg: 'ഗ്ഗ',
  jj: 'ജ്ജ',
  bb: 'ബ്ബ',
  nd: 'ണ്ട',
  nt: 'ന്റ',
  mp: 'മ്പ',
  mb: 'മ്പ',
  nk: 'ങ്ക',
  // Single consonants
  k: 'ക',
  g: 'ഗ',
  c: 'ച',
  j: 'ജ',
  T: 'ട',
  t: 'ട',
  D: 'ഡ',
  d: 'ദ',
  N: 'ണ',
  n: 'ന',
  p: 'പ',
  f: 'ഫ',
  b: 'ബ',
  m: 'മ',
  y: 'യ',
  r: 'ര',
  l: 'ല',
  L: 'ള',
  v: 'വ',
  w: 'വ',
  S: 'ശ',
  s: 'സ',
  h: 'ഹ',
  z: 'ഴ',
  x: 'ക്സ',
  q: 'ക'
};

const FINAL_CHILLU_MAP: Record<string, string> = {
  m: 'ം',
  n: 'ൻ',
  r: 'ർ',
  l: 'ൽ',
  L: 'ൾ',
  N: 'ൺ'
};

const VOWEL_KEYS = Object.keys(VOWEL_MAP).sort((a, b) => b.length - a.length);
const CONSONANT_KEYS = Object.keys(CONSONANT_MAP).sort((a, b) => b.length - a.length);

function matchToken(word: string, index: number, keys: string[]): string | null {
  for (const key of keys) {
    if (word.startsWith(key, index)) {
      return key;
    }
  }
  return null;
}

/**
 * Transliterates a single Roman/Manglish token into Malayalam Unicode.
 * Preserves pure numbers, Malayalam text, punctuation, and short uppercase acronyms (e.g. GST, A1).
 */
export function transliterateManglishWord(rawWord: string): string {
  if (!rawWord) return rawWord;
  if (!/[a-zA-Z]/.test(rawWord)) return rawWord;
  // Preserve short uppercase codes/acronyms (e.g., OK, GST, KL, PVC, AC)
  if (/^[A-Z0-9]{2,5}$/.test(rawWord)) return rawWord;

  const lower = rawWord.toLowerCase();
  if (WORD_DICTIONARY[lower]) {
    return WORD_DICTIONARY[lower];
  }

  let out = '';
  let i = 0;

  while (i < rawWord.length) {
    const ch = rawWord[i];
    if (!/[a-zA-Z]/.test(ch)) {
      out += ch;
      i += 1;
      continue;
    }

    const consKey = matchToken(rawWord, i, CONSONANT_KEYS);
    if (consKey) {
      const consGlyph = CONSONANT_MAP[consKey];
      const nextIdx = i + consKey.length;
      const vowelKey = nextIdx < rawWord.length ? matchToken(rawWord, nextIdx, VOWEL_KEYS) : null;

      if (vowelKey) {
        out += consGlyph + VOWEL_MAP[vowelKey].sign;
        i = nextIdx + vowelKey.length;
      } else if (nextIdx >= rawWord.length) {
        // Word-final consonant without trailing vowel: apply chillu/anusvara where appropriate
        out += FINAL_CHILLU_MAP[consKey] || `${consGlyph}്`;
        i = nextIdx;
      } else {
        // Consonant cluster: check for 'm' followed by consonant -> anusvara 'ം'
        if (consKey === 'm') {
          out += 'ം';
        } else {
          out += `${consGlyph}്`;
        }
        i = nextIdx;
      }
      continue;
    }

    const vowelKey = matchToken(rawWord, i, VOWEL_KEYS);
    if (vowelKey) {
      out += VOWEL_MAP[vowelKey].independent;
      i += vowelKey.length;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

/**
 * Transliterates all Roman/Manglish words inside a full text block into Malayalam Unicode,
 * preserving whitespace, punctuation, numbers, and existing Malayalam text.
 */
export function transliterateManglishText(text: string): string {
  if (!text) return '';
  return text.replace(/[A-Za-z]+/g, word => transliterateManglishWord(word));
}

export const MALAYALAM_QUICK_PHRASES: Array<{ label: string; text: string }> = [
  { label: 'നാളെ ചെയ്യണം', text: 'നാളെ ചെയ്യണം' },
  { label: 'ഇന്ന് തീർക്കണം', text: 'ഇന്ന് തീർക്കണം' },
  { label: 'ശ്രദ്ധിക്കണം', text: 'ശ്രദ്ധിക്കണം' },
  { label: 'ചെക്ക് ചെയ്യണം', text: 'ചെക്ക് ചെയ്യണം' },
  { label: 'ടാപ്പിംഗ്', text: 'ടാപ്പിംഗ്' },
  { label: 'റെയിൻഗാർഡ്', text: 'റെയിൻഗാർഡ്' },
  { label: 'വളം ഇടണം', text: 'വളം ഇടണം' },
  { label: 'കാട് വെട്ട്', text: 'കാട് വെട്ട്' },
  { label: 'ഷീറ്റ് പണി', text: 'ഷീറ്റ് പണി' },
  { label: 'പൂർത്തിയായി', text: 'പൂർത്തിയായി' }
];

export const MALAYALAM_VOWELS: string[] = [
  'അ', 'ആ', 'ഇ', 'ഈ', 'ഉ', 'ഊ', 'ഋ', 'എ', 'ഏ', 'ഐ', 'ഒ', 'ഓ', 'ഔ', 'അം'
];

export const MALAYALAM_SIGNS: string[] = [
  'ാ', 'ി', 'ീ', 'ു', 'ൂ', 'ൃ', 'െ', 'േ', 'ൈ', 'ൊ', 'ോ', 'ൗ', 'ം', '്'
];

export const MALAYALAM_CONSONANTS: string[] = [
  'ക', 'ഖ', 'ഗ', 'ഘ', 'ങ',
  'ച', 'ഛ', 'ജ', 'ഝ', 'ഞ',
  'ട', 'ഠ', 'ഡ', 'ഢ', 'ണ',
  'ത', 'ഥ', 'ദ', 'ധ', 'ന',
  'പ', 'ഫ', 'ബ', 'ഭ', 'മ',
  'യ', 'ര', 'ല', 'വ', 'ശ',
  'ഷ', 'സ', 'ഹ', 'ള', 'ഴ',
  'റ', 'ൻ', 'ർ', 'ൽ', 'ൾ', 'ൺ'
];
