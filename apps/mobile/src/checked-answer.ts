import { type TalkContext } from '@coopr/engine';
import type { CourseWeather } from './auburn-weather';

function wind(sky?: CourseWeather) {
  const unavailable = "I don't have a recent wind reading. Check the flag at your target.";
  if (!sky?.available || !Number.isFinite(sky.observedAt) || sky.observedAt == null) return unavailable;
  const age = Date.now() - sky.observedAt;
  if (
    age < -60000 ||
    age > 90 * 60000 ||
    !Number.isFinite(sky.windMph) ||
    sky.windMph < 0 ||
    !Number.isFinite(sky.windFromDeg) ||
    sky.windFromDeg < 0 ||
    sky.windFromDeg > 360
  )
    return unavailable;
  const place = 'station' in sky ? 'The nearby station' : 'Apple Weather';
  const direction = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][
    Math.round(sky.windFromDeg / 45) % 8
  ];
  const condition = sky.windMph < 0.5 ? 'calm winds' : `${Math.round(sky.windMph)} mph from the ${direction}`;
  const minutes = Math.floor(age / 60000);
  return `${place} reported ${condition} ${minutes < 1 ? 'just now' : minutes === 1 ? 'a minute ago' : minutes + ' minutes ago'}. Check the flag at your target.`;
}

function normalizeQuestion(text: string) {
  return text.trim().toLowerCase().replace(/’/g, "'").replace(/[.?!]+$/, '').trim().replace(/\s+/g, ' ');
}

const NUMBER_WORDS: Record<string, string> = {
  one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9',
  ten: '10', eleven: '11', twelve: '12',
};

function expandClubNumbers(text: string) {
  const small: Record<string, number> = {
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
    ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
    seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
    sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  };
  return text
    .replace(/\b(?:one|two|three|four|five|six|seven|eight|nine)?\s*hundred(?:\s+and)?(?:\s+(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety))?(?:\s+(?:one|two|three|four|five|six|seven|eight|nine))?\b/g, (phrase) => {
      const parts = phrase.replace(/\band\b/g, ' ').trim().split(/\s+/);
      let total = 0;
      for (const part of parts) {
        if (part === 'hundred') total = (total || 1) * 100;
        else total += small[part] ?? 0;
      }
      return String(total);
    })
    .replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/g, (word) => NUMBER_WORDS[word] ?? word);
}

const OBSTACLE =
  /\b(?:water(?! bottle)|ponds?|lakes?|creeks?|streams?|rivers?|canals?|ditch(?:es)?|ravines?|gull(?:y|ies)|marsh(?:es)?|swamps?|swales?|arroyos?|wash(?:es)?|bunkers?|sand(?! wedge)|traps?|hazards?|penalty areas?|trees?|ridges?|fences?|trouble|obstacles?|waste areas?|(?:front |far |other |opposite )?(?:edge|side|bank|lip)|(?:the )?gap|drink|splash)\b/;
const CROSSING =
  /\b(?:clears?|clearance|cross(?:es|ing)?|across|over|beyond|fly|flies|flying|carry|carries|carrying|reach(?:es|ing)?|get(?:s|ting)? (?:me |us |it )?(?:over|across|past|there)|make(?:s|ing)? it|stay dry|get(?:ting)? wet|in play|avoid|worry|risk|land(?:s|ing)?|end up|be in|put me in|splash|short of)\b/;
const RECOVERY_LIE =
  /\b(?:from|out of) (?:a |the |this |that )?(?:fairway |greenside )?(?:bunker|sand|trap)\b|\b(?:play|playing|shot|club).{0,24}\b(?:in|from) (?:a |the )?(?:fairway |greenside )?(?:bunker|sand|trap)\b/;
const TIME_WINDOW =
  /\b(?:over|across|during|in|for)\s+(?:the\s+)?(?:last|past|previous|next)?\s*(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|few|several|a|an)?\s*(?:shots?|rounds?|holes?|days?|weeks?|months?|years?|weekends?|seasons?|summers?|winters?|springs?|falls?|autumns?|mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|saturdays?|sundays?|mornings?|afternoons?|evenings?|sessions?|practices?)\b|\b(?:yesterday|today|tonight|weekend|season|summer|winter|spring|autumn|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/;
const HISTORY =
  /\b(?:average|median|typical|usually|normally|best|farther|further|history|numbers|evidence|performance|yesterday|weekend|season|summer)\b/;
const NAMED_CROSSING =
  /\b(?:carry|carries|carrying|fly|flies|flying|clear|clears|cross|across)\s+(?:the|that|this|a|those|these)\s+(?!green\b|fairway\b|plan\b|ball\b|shot\b|club\b|numbers?\b|evidence\b|yards?\b)/;

export const CLEARANCE_LINE =
  "I can't confirm clearance. I don't know whether a hazard is in play. Check the landing area and measure from your ball to the far edge of any hazard.";

const HAZARD =
  /\b(?:water(?! bottle)|ponds?|lakes?|creeks?|streams?|rivers?|canals?|ditch(?:es)?|ravines?|gull(?:y|ies)|marsh(?:es)?|swamps?|swales?|washes|wash|bunkers?|sand(?! wedge)|traps?|hazards?|penalty areas?|trees?|trouble|obstacles?|waste areas?|banks?|lips?|gaps?|splash|drink)\b/;
const IMPLIED_HAZARD =
  /\b(?:banks?|lips?|gaps?|far side|other side|far bank|splash|drink)\b/;
const GREEN_EDGE =
  /\b(?:front|back|left|right) (?:edge|side)(?: of the green)?\b|\b(?:edge|side) of the green\b|\bfront of the green\b|\bback of the green\b|\bmiddle of the green\b|\bwhere does the green (?:start|end)\b|\b(?:distance|yardage) to the (?:pin|green|back of the green)\b/;
const LOCATION_ASK =
  /\b(?:where(?:'s| is| are| does)?|how far|how many yards|distance to|yardage to|is there|are there|which side|any hazards?|any water|left or right)\b/;
const CROSSING_MEANING =
  /\b(?:over|across|past|clear|clears|clearance|carryable|carry|carries|carrying|fly|flies|cross|get(?:s)? (?:me |us |it )?(?:over|across|past|there)|make it|stay dry|getting wet|in play|short of|reach(?:es)?)\b/;
const ABILITY = /\b(?:can|could|will|would|should|do|does|am|is|are|have)\b/;
const SHOT = /\b(?:i|we|it|this|that|shot|ball|club|driver|hybrid|iron|wood|wedge)\b/;
const CARRY_TO_GREEN = /\b(?:carry|carries).{0,24}\b(?:green|front edge|back edge)\b|\b(?:green|front edge|back edge).{0,24}\bcarry\b/;

/** Prior rounds already require these exact asks to keep the clearance warning. */
const PRIOR_CLEARANCE = new Set([
  "where's the creek", 'water in play', 'any hazards ahead', 'water on the left', 'hazards on this hole',
  'how far is it to the far bank', 'is there trouble in my landing zone',
]);

export type AskIntentKind = 'clearance' | 'location' | 'club' | 'unclear';

const HAZARD_WORDS = [
  'water', 'pond', 'lake', 'creek', 'stream', 'river', 'canal', 'ditch', 'ravine', 'gully', 'marsh',
  'swamp', 'swale', 'wash', 'bunker', 'sand', 'trap', 'hazard', 'tree', 'trouble', 'obstacle',
  'bank', 'lip', 'gap', 'splash', 'drink',
];
const CARRY_WORDS = ['carry', 'carryable', 'clear', 'clearance', 'across', 'cross', 'fly', 'reach', 'over', 'past'];
const MISHEARD: Record<string, string> = {
  watter: 'water', waiter: 'water', wader: 'water', wadder: 'water', watah: 'water',
  pawnd: 'pond', pounded: 'pond', crick: 'creek',
  cary: 'carry', carrie: 'carry', kerry: 'carry', layup: 'lay up',
};
const PROTECTED = new Set([
  'what', 'which', 'club', 'from', 'here', 'there', 'green', 'fairway', 'rough', 'tee', 'pin', 'hole',
  'driver', 'hybrid', 'iron', 'wood', 'wedge', 'putter', 'three', 'seven', 'fifty', 'four', 'degree',
  'wind', 'score', 'yards', 'yard', 'distance', 'center', 'middle', 'front', 'back', 'left', 'right',
  'play', 'shot', 'ball', 'the', 'and', 'for', 'with', 'short', 'lay', 'up', 'should', 'would',
  'can', 'could', 'will', 'is', 'my', 'i', 'a', 'to', 'of', 'on', 'in', 'it', 'that', 'this',
  'gapwedge', 'sandwedge',
  'much', 'average', 'weekend', 'season', 'summer', 'headwind', 'rounds', 'shots', 'later',
  // English words one edit away from a hazard or carry word. Leave them unchanged.
  'aitch', 'anal', 'and', 'ash', 'awash', 'back', 'bake', 'balk', 'ban', 'banal', 'banc', 'band',
  'bane', 'bang', 'bani', 'banka', 'banker', 'banks', 'bant', 'bap', 'bark', 'barry', 'bash', 'bask',
  'bast', 'beach', 'bitch', 'blake', 'blank', 'blear', 'blip', 'bond', 'bonk', 'breach', 'bree', 'brink',
  'bully', 'bunk', 'cabal', 'cake', 'camry', 'cana', 'canad', 'cantal', 'cap', 'carey', 'carly', 'carnal',
  'carny', 'carr', 'cash', 'cast', 'cater', 'cheek', 'clean', 'cleat', 'cleek', 'clip', 'coss', 'cover',
  'crap', 'crass', 'creak', 'cree', 'creed', 'creel', 'creep', 'cress', 'crosse', 'cully', 'curry', 'dank',
  'dap', 'dash', 'dater', 'dink', 'dip', 'diver', 'dover', 'drank', 'dree', 'drin', 'driver', 'dross',
  'drunk', 'dully', 'dunker', 'dutch', 'each', 'east', 'eater', 'ely', 'ever', 'fake', 'fash', 'fast',
  'fay', 'fey', 'fitch', 'fla', 'flake', 'flay', 'fld', 'fley', 'flip', 'flo', 'flt', 'flu',
  'fond', 'frap', 'free', 'fry', 'fully', 'fwy', 'gab', 'gad', 'gag', 'gal', 'gam', 'gamp',
  'gan', 'gand', 'gao', 'gape', 'gar', 'garry', 'gas', 'gash', 'gasp', 'gat', 'gawp', 'gay',
  'gaz', 'gdp', 'giver', 'gnp', 'golly', 'gond', 'gop', 'gpa', 'gree', 'greek', 'gross', 'gull',
  'gyp', 'hake', 'hand', 'hank', 'hap', 'harry', 'harsh', 'hash', 'hast', 'hater', 'hip', 'hitch',
  'hond', 'hover', 'hunker', 'itch', 'jake', 'jap', 'jarry', 'junker', 'kip', 'labe', 'lace', 'lade',
  'lakh', 'laky', 'lame', 'land', 'lane', 'lank', 'lap', 'larry', 'lase', 'lash', 'last', 'late',
  'latke', 'laue', 'lave', 'laze', 'leach', 'lear', 'lib', 'lid', 'lie', 'lii', 'like', 'limp',
  'lin', 'liq', 'lir', 'lisp', 'lit', 'liver', 'lix', 'liz', 'lond', 'lop', 'lover', 'luke',
  'lully', 'make', 'map', 'march', 'marish', 'marry', 'mars', 'marsha', 'marshy', 'mash', 'mast', 'mazard',
  'mitch', 'mover', 'nap', 'nash', 'nip', 'oast', 'oder', 'oven', 'overt', 'oyer', 'pabst', 'pact',
  'pant', 'pap', 'parry', 'part', 'pase', 'pash', 'pass', 'pasta', 'paste', 'pasto', 'pasty', 'pat',
  'payt', 'peach', 'pend', 'pest', 'pip', 'pitch', 'plash', 'ply', 'pod', 'pone', 'pong', 'pons',
  'pony', 'pood', 'post', 'pound', 'preach', 'prink', 'psst', 'pst', 'racine', 'rake', 'rand', 'rank',
  'rap', 'rapine', 'rash', 'rater', 'ravin', 'raving', 'react', 'reek', 'reich', 'retch', 'ricer', 'rider',
  'rink', 'rip', 'riser', 'rive', 'rivera', 'rivers', 'rivet', 'roach', 'ross', 'rover', 'sad', 'said',
  'sake', 'sale', 'san', 'sana', 'sandy', 'sane', 'sang', 'sank', 'sans', 'sap', 'sard', 'sash',
  'scale', 'scamp', 'scream', 'send', 'shale', 'sind', 'sip', 'slake', 'slash', 'slip', 'sly', 'splashy',
  'splosh', 'stale', 'stamp', 'stand', 'steam', 'strap', 'streak', 'streamy', 'sully', 'swage', 'swam', 'swami',
  'swampy', 'swap', 'swash', 'synd', 'take', 'tank', 'tap', 'tarp', 'tarry', 'tater', 'teach', 'tee',
  'thee', 'three', 'tip', 'titch', 'trad', 'tram', 'tramp', 'tran', 'tray', 'treen', 'trek', 'tres',
  'tret', 'trey', 'trip', 'troubled', 'true', 'tver', 'twee', 'tyree', 'vast', 'vip', 'wafer', 'wager',
  'wake', 'wale', 'walsh', 'walter', 'wand', 'wank', 'was', 'washy', 'wasp', 'wast', 'waster', 'waters',
  'watery', 'waver', 'wish', 'witch', 'wrap', 'yank', 'yap', 'yip', 'zap', 'zip',
]);

function editDistance(a: string, b: string) {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) rows[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      rows[i]![j] = Math.min(rows[i - 1]![j]! + 1, rows[i]![j - 1]! + 1, rows[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        rows[i]![j] = Math.min(rows[i]![j]!, rows[i - 2]![j - 2]! + 1);
    }
  }
  return rows[a.length]![b.length]!;
}

function nearest(word: string, choices: string[]) {
  let best: string | null = null;
  let score = 2;
  for (const choice of choices) {
    if (Math.abs(choice.length - word.length) > 1) continue;
    const distance = editDistance(word, choice);
    if (distance < score) { score = distance; best = choice; }
  }
  return score <= 1 ? best : null;
}

/** Correct small typos and common mishearings before the exact rules run. */
export function tolerateQuestion(question: string) {
  const text = question.toLowerCase().replace(/\bgap\s+wedge\b/g, 'gapwedge').replace(/\bsand\s+wedge\b/g, 'sandwedge');
  return text.replace(/[a-z]+/g, (word) => {
    if (MISHEARD[word]) return MISHEARD[word]!;
    if (PROTECTED.has(word) || word.length < 3) return word;
    if (HAZARD_WORDS.includes(word) || CARRY_WORDS.includes(word) || HAZARD_WORDS.includes(word.replace(/s$/, '')) || CARRY_WORDS.includes(word.replace(/s$/, '')))
      return word;
    return nearest(word, HAZARD_WORDS) ?? nearest(word, CARRY_WORDS) ?? word;
  }).replace(/\bgapwedge\b/g, 'gap wedge').replace(/\bsandwedge\b/g, 'sand wedge');
}

function unrecognizedClearance(q: string) {
  const known = new Set([
    ...HAZARD_WORDS, ...CARRY_WORDS, 'layup', 'gap', 'wedge', 'hazards', 'ponds', 'bunkers',
    'green', 'fairway', 'rough', 'tee', 'pin', 'hole', 'driver', 'hybrid', 'iron', 'wood', 'putter',
    'ball', 'shot', 'club', 'wind', 'score',
  ]);
  const slot = q.match(/\b(?:the|a|my)\s+([a-z]{3,})\s+(?:in play|carryable|reachable)\b/)
    ?? q.match(/\b(?:short of|before)\s+(?:the|a)\s+([a-z]{3,})\b/)
    ?? q.match(/\b(?:carry|clear|fly)\s+(?:the|a)\s+([a-z]{3,})\b/);
  const word = slot?.[1];
  return !!word && !known.has(word) && !MISHEARD[word];
}

function completeClubQuestion(q: string) {
  if (HAZARD.test(q) || IMPLIED_HAZARD.test(q)) return false;
  if (/\b(?:which club|what club|club from here|club should i (?:hit|play|use))\b/.test(q)) return true;
  if (/^(?:can|could) (?:i|we) (?:hit|use|play)\b/.test(q)) return true;
  if (/^what about my wedge$/.test(q)) return true;
  if (/^is it into the wind$/.test(q)) return true;
  return false;
}

function pureLocation(q: string) {
  const hazard = HAZARD.test(q) && !IMPLIED_HAZARD.test(q);
  const edge = GREEN_EDGE.test(q) || /\b(?:middle of the green|center of the green|distance to the pin|where does the green end|yardage is the green)\b/.test(q);
  if (!LOCATION_ASK.test(q) && !/\b(?:distance|yardage) to the\b/.test(q) && !/\bon the (?:left|right)\b/.test(q) && !/\byardage is the green\b/.test(q) && !(/\bcarry\b/.test(q) && /\b(?:green|pin|edge)\b/.test(q))) return false;
  if (/\b(?:over|across|past|clear|in play|splash|reach|lay up|layup|worry)\b/.test(q)) return false;
  if (/\bcarry\b/.test(q) && !/\b(?:green|pin|edge)\b/.test(q)) return false;
  return hazard || edge || (/\bcarry\b/.test(q) && /\b(?:green|pin|edge)\b/.test(q));
}

/** Old clearance rules stay as a floor. Location questions are handled before this floor. */
function legacyClearance(question: string, pending = false): boolean {
  const q = normalizeQuestion(question).replace(/[,;:]\s*/g, ' ').trim();
  if (!q || ordinaryQuestion(q) || pureLocation(q)) return false;
  const obstacle = OBSTACLE.test(q) || IMPLIED_HAZARD.test(q);
  const crossing = CROSSING.test(q) || NAMED_CROSSING.test(q);
  if (obstacle && crossing) return true;
  if (NAMED_CROSSING.test(q)) return true;
  if (obstacle && /\b(?:ahead|left|right|in play|reachable|within reach|put me in|be in|land|range|splash)\b/.test(q)) return true;
  if (obstacle && !RECOVERY_LIE.test(q) && !/\b(?:bunker shots?|rules?|penalty strokes?)\b/.test(q)) return true;
  if (/\b(?:clearance|forced carry|make the carry|stay dry|get(?:ting)? wet|carry anything|anything .*to carry|enough carry to cross|avoid a splash|out of the drink)\b/.test(q))
    return true;
  if (/\b(?:does it clear|will (?:it|this|that) clear|can i carry it|will i carry it|do i clear it|clear (?:it|that|this))\b/.test(q))
    return true;
  if (/\b(?:get(?:s|ting)? (?:me |us |it )?(?:across|over)|make it (?:over|across)|fly(?: it)? across|go(?:es)? across|long enough to get over|enough (?:club|distance) to clear|too far to carry)\b/.test(q))
    return true;
  if (/\b(?:is|are|am|will|would)\b.*\bsafe(?: shot| enough)?(?: to .+| here| from here)?$/.test(q) || /^safe to hit$/.test(q) || /^is it safe$/.test(q))
    return true;
  if (/\b(?:is (?:this|that|it)|have|there) enough(?: carry| club)?$/.test(q)) return true;
  if (/\b(?:enough|need|required|have to|must|how far to|how much)\b.*\b(?:carry|clear)\b/.test(q) && /\b(?:it|that|this|them|splash|drink|hazard)\b/.test(q))
    return true;
  if (/\b(?:can|could|will|would|does|do|should)\b.*\bcarry (?:it|that|this|them)\b/.test(q)) return true;
  if (/^(?:can|could|will|would|does|do|should)\b.*\b(?:i|we|it|this|that|shot|ball|club|driver|hybrid|iron|wood) carry$/.test(q))
    return true;
  if (/\b(?:other side|landing area safe|landing zone|without going in)\b/.test(q)) return true;
  if (pending && crossingFollowUp(q)) return true;
  return false;
}

export function askIntent(question: string, pending = false): AskIntentKind {
  const q = tolerateQuestion(normalizeQuestion(question).replace(/[,;:]\s*/g, ' ').trim());
  if (!q) return 'club';
  if (/\bgap wedge\b/.test(q) && !/\bcarry the gap\b/.test(q) && !HAZARD.test(q.replace(/\bgap wedge\b/g, ' ')))
    return pending && crossingFollowUp(q) ? 'clearance' : 'club';
  if (pureLocation(q) || PRIOR_CLEARANCE.has(q) && LOCATION_ASK.test(q) && !/\b(?:clear|carry|across|over|splash)\b/.test(q))
    return PRIOR_CLEARANCE.has(q) ? 'clearance' : 'location';
  if (PRIOR_CLEARANCE.has(q)) return 'clearance';
  if (/^(?:can|could|will|would) (?:i|we|that|this) (?:make it|get (?:us |me )?there)$/.test(q))
    return pending ? 'clearance' : 'club';
  if (/\b(?:distance|yardage).{0,24}\b(?:green|pin|center)\b/.test(q) || /\byardage is the green\b/.test(q)) return 'location';
  if (/^(?:\d{2,3}|(?:thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[-\s](?:one|two|three|four|five|six|seven|eight|nine))?)\s*(?:yards?|yds?)?$/.test(q))
    return 'club';
  if (pending && completeClubQuestion(q)) return 'club';
  if (ordinaryQuestion(q) || /\bdistance to the green\b/.test(q)) return 'club';
  if (legacyClearance(q, pending)) return 'clearance';
  if (/\b(?:carryable|pipe|bomb|fly|carry|past|cross)\b/.test(q) && /\b(?:over|across|past|it|that|this)\b/.test(q)) return 'clearance';
  if ((HAZARD.test(q) || IMPLIED_HAZARD.test(q)) && !RECOVERY_LIE.test(q) && !/\bgap wedge\b/.test(q)) return 'clearance';
  if (unrecognizedClearance(q)) return 'clearance';
  if (pending && /\b(?:lay(?:ing)? up|layup)\b/.test(q)) return 'clearance';
  if (pending && (crossingFollowUp(q) || /\b(?:bomb|send|rip|pipe|smash|flush|juice)\b/.test(q))) return 'clearance';
  if (pending && /^(?:can|could|will|would|what about|and|how much|is \d)/.test(q) && !/\b(?:club from here|distance|yardage|green|yards)\b/.test(q))
    return 'clearance';
  return 'club';
}

export function asksAboutLocation(question: string): boolean {
  return askIntent(question) === 'location';
}

export function locationAnswer(question: string, context?: TalkContext): string {
  const q = tolerateQuestion(normalizeQuestion(question));
  const green = GREEN_EDGE.test(q) || /\b(?:green|pin)\b/.test(q) || CARRY_TO_GREEN.test(q) || /\bcenter of the green\b/.test(q);
  if (green) {
    const front = context?.frontYards;
    const back = context?.backYards;
    const card = context?.decision?.rawYards;
    if (/\bfront\b/.test(q) && front != null && Number.isFinite(front))
      return `${Math.round(front)} yards to the front of the green.`;
    if (/\b(?:back|end)\b/.test(q) && back != null && Number.isFinite(back))
      return `${Math.round(back)} yards to the back of the green.`;
    if (/\b(?:front|back|edge|side|start|end|middle|center)\b/.test(q) || CARRY_TO_GREEN.test(q))
      return 'COOPR does not have a verified distance to that spot on the green.';
    if (card != null) return `${Math.round(card)} yards on the card.`;
    return 'COOPR does not have a verified distance to the green.';
  }
  if (/\b(?:water|pond|lake|creek)\b/.test(q))
    return 'COOPR does not have a verified water location for this hole. That does not mean water is absent.';
  return 'COOPR does not have a verified hazard location for this hole. That does not mean the hazard is absent.';
}

function ordinaryQuestion(q: string) {
  if (/^(?:i )?(?:hit it in|found) the hazard$/.test(q)) return true;
  if (/\b(?:sky|weather|wind|skies) (?:be |is )?clear$/.test(q)) return true;
  if (/\b(?:go|going) over (?:my |the )?(?:plan|score|yardage|distance|selection|settings|numbers|evidence|history|performance|practice|swings?|rounds?|shots?|last)\b/.test(q)) return true;
  if (/\bclear my tee plan\b/.test(q)) return true;
  if ((HISTORY.test(q) || TIME_WINDOW.test(q)) && /\b(?:carry|carries|average|median|typical|how far|how many)\b/.test(q) && !OBSTACLE.test(q))
    return true;
  if (/\b(?:how far|how many yards|how much carry|is my carry|does my carry|measured or estimated|include roll)\b/.test(q)
    && !OBSTACLE.test(q) && !/\b(?:need|required|to clear|clear it|to carry it)\b/.test(q))
    return true;
  if (/\bcarry(?: it)? (?:more than |less than |about |at least |up to |around |another |over )?(?:\d|one hundred|two hundred|three hundred)/.test(q) && !OBSTACLE.test(q))
    return true;
  if (/\b(?:hit it over|go over|goes over) (?:\d|one hundred|two hundred|three hundred)/.test(q) && !OBSTACLE.test(q))
    return true;
  if (/\b(?:enough club for the green|hybrid in play|safe club off the tee)\b/.test(q)) return true;
  if (RECOVERY_LIE.test(q) && !CROSSING.test(q.replace(RECOVERY_LIE, ' ')) && !NAMED_CROSSING.test(q)
    && !/\b(?:water|ponds?|lakes?|creeks?|streams?|canals?|ditch(?:es)?|hazards?|clear|carry|fly|in play)\b/.test(q.replace(/\b(?:bunker|sand|trap)s?\b/g, ' ')))
    return true;
  return false;
}

// A club's measured carry cannot locate an obstacle relative to the ball.
export function asksAboutClearance(question: string, pending = false): boolean {
  return askIntent(question, pending) === 'clearance';
}

// Only a continuing crossing topic gives these short questions an obstacle.
function crossingFollowUp(q: string): boolean {
  const follow = expandClubNumbers(q)
    .replace(/^(?:and |but |also )?(?:what about |how about |with |(?:what )?if i (?:hit|use|play) )?/, '')
    .replace(/\s+(?:from here|from the tee|into the wind|with a headwind|into a headwind|instead)$/g, '')
    .trim();
  if (/^(?:how many yards|how much(?: carry)?|how far)(?: (?:do (?:i|we) need|is required|to carry))?$/.test(follow)) return true;
  if (/^(?:into the wind|with a headwind|into a headwind|a headwind|headwind|from here|from the tee|which club|what club should i hit|why)$/.test(follow)) return true;
  if (/\b(?:headwind|tailwind|into the wind)\b/.test(follow) && follow.split(' ').length <= 6) return true;
  const option = follow
    .replace(/^(?:is|will|would|could|can|should) /, '')
    .replace(/^(?:a |my |the )/, '')
    .replace(/ (?:be )?(?:long enough|enough|work|do it|do the trick|make it|get (?:me |us )?there|instead|safe)$/, '');
  if (/^(?:driver|hybrid|wedge|putter|\d+\s*[-\s]?\s*(?:iron|wood)|(?:iron|wood)|that|it|this|\d+(?: yards?)?)$/.test(option))
    return true;
  if (/^(?:can|could|will|would|should) (?:i|we|it|that|this) (?:reach it|get (?:me )?there|make it|go for it)$/.test(follow))
    return true;
  if (/\b(?:bomb|send|rip|smash|flush)\b/.test(follow)) return true;
  return /^(?:is (?:that|it|this) in play|by .+ yards?|how much to carry|how much do i need|how far|how many yards)$/.test(follow)
    || /^(?:would|will|could|can|should) .+\b(?:do it|do the trick|be enough|get (?:me |us )?there|make it|work)\b/.test(follow);
}

// Only answer a whole question. Never reinterpret a command or choose a different club.
export function checkedAnswer(
  text: string, context: TalkContext, sky?: CourseWeather, crossing = asksAboutClearance(text),
): string | null {
  const d = context.decision;
  const q = normalizeQuestion(text);
  const scoped = !!(
    d &&
    d.scope.hole === context.hole &&
    d.scope.roundId &&
    d.scope.courseId &&
    d.scope.courseId !== 'unknown' &&
    Number.isInteger(context.hole) &&
    context.hole >= 1 &&
    context.hole <= 18
  );
  if (asksAboutLocation(text)) return locationAnswer(text, context);
  if (crossing) {
    // Invalid or missing scope still cannot answer a crossing with club advice.
    if (scoped && d?.teePlan && /^will (?:i|we) (?:clear|carry)\b/.test(q)) {
      return CLEARANCE_LINE + ' ' + d.action + '. ' + d.reason;
    }
    return CLEARANCE_LINE;
  }
  if (!scoped) return null;
  if (
    /^(?:wind|wind check|how(?:'s| is) the wind|what(?:'s| is) the wind(?: doing| like)?|which way is the wind blowing)$/.test(
      q,
    )
  )
    return wind(sky);
  if (
    /^(?:my score|what(?:'s| is) my score(?: here| on this hole)?|what did i score(?: here| on this hole)?)$/.test(
      q,
    )
  ) {
    const score = context.scoreStrokes;
    return score != null && Number.isInteger(score) && score > 0
      ? `You have ${score} ${score === 1 ? 'stroke' : 'strokes'} on hole ${context.hole}.`
      : `You haven't entered a score for hole ${context.hole} yet.`;
  }
  const why =
    /^(?:why(?: that club| this club| that pick)?|how confident are you|what(?:'s| is) my range|how far do i carry it)$/.test(
      q,
    );
  const pick =
    /^(?:club pick|what(?:'s| is) the play|what (?:club )?should i (?:hit|play|use)|which club(?: should i (?:hit|use))?|what would you hit)$/.test(
      q,
    );
  if (!why && !pick) return null;
  if (d.pick) {
    if (q === 'how far do i carry it' && d.pick.metric === 'total')
      return 'I only have a total. Measure where the ball lands for carry.';
    return d.action + '. ' + d.reason;
  }
  if (d.status === 'unavailable' || !d.clubLabel) {
    if (d.action === 'Set your shot distance')
      return 'Set your shot distance in COOPR Caddie. Use the yards from your ball to the spot you want to land it.';
    return `${d.action}. ${d.reason}`;
  }
  // Wedges, verified hazards and custom aiming instructions carry their own caveats.
  if (
    !d.sampleCount ||
    !d.rawYards ||
    d.aim ||
    d.reason.includes('not guaranteed') ||
    d.scope.targetId.endsWith(':card')
  )
    return null;
  const club = d.clubLabel.split(' · ')[0]?.trim() || d.clubLabel;
  const target = Math.round(d.adjustedYards ?? d.rawYards);
  const yardage = d.adjustedYards == null ? `${target} yards before adjustments` : `an estimated ${target} yards`;
  const tentative = d.status === 'preliminary';
  const choice = tentative ? "I'd lean toward your" : "I'd play your";
  const band = d.observedBand;
  if (why && band && d.sampleCount >= 5 && band.metric === 'carry') {
    return `Your ${club} has a median carry of ${Math.round(band.p50)} yards over ${d.sampleCount} shots. The middle range was ${Math.round(band.p20)} to ${Math.round(band.p80)} yards.${tentative ? ' This is a tentative pick.' : ''}`;
  }
  const lead = `For ${yardage}, ${choice} ${club}.`;
  if (!band || d.sampleCount < 5)
    return (
      lead +
      (d.sampleCount === 1 ? ' I only have one shot to go on.' : ` That's based on just ${d.sampleCount} shots.`)
    );
  return lead + (tentative ? ' Treat that as a starting point.' : '');
}
