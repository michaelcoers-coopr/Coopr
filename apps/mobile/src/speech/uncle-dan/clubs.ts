import { hasClip } from './catalog';

const BARE: Record<string, string> = {
  driver: 'ATOMCLUB-0001',
  '2 wood': 'ATOMCLUB-0005',
  '3 wood': 'ATOMCLUB-0007',
  '4 wood': 'ATOMCLUB-0009',
  '5 wood': 'ATOMCLUB-0011',
  '7 wood': 'ATOMCLUB-0013',
  '9 wood': 'ATOMCLUB-0015',
  '2 hybrid': 'ATOMCLUB-0017',
  '3 hybrid': 'ATOMCLUB-0019',
  '4 hybrid': 'ATOMCLUB-0021',
  '5 hybrid': 'ATOMCLUB-0023',
  '6 hybrid': 'ATOMCLUB-0025',
  '2 iron': 'ATOMCLUB-0027',
  '3 iron': 'ATOMCLUB-0029',
  '4 iron': 'ATOMCLUB-0031',
  '5 iron': 'ATOMCLUB-0033',
  '6 iron': 'ATOMCLUB-0035',
  '7 iron': 'ATOMCLUB-0037',
  '8 iron': 'ATOMCLUB-0039',
  '9 iron': 'ATOMCLUB-0041',
  '3 iron utility': 'ATOMCLUB-0043',
  'pitching wedge': 'ATOMCLUB-0045',
  'gap wedge': 'ATOMCLUB-0047',
  'approach wedge': 'ATOMCLUB-0049',
  'sand wedge': 'ATOMCLUB-0051',
  'lob wedge': 'ATOMCLUB-0053',
  putter: 'ATOMCLUB-0075',
};

const YOUR: Record<string, string> = {
  driver: 'ATOMCLUB-0002',
  '2 wood': 'ATOMCLUB-0006',
  '3 wood': 'ATOMCLUB-0008',
  '4 wood': 'ATOMCLUB-0010',
  '5 wood': 'ATOMCLUB-0012',
  '7 wood': 'ATOMCLUB-0014',
  '9 wood': 'ATOMCLUB-0016',
  '2 hybrid': 'ATOMCLUB-0018',
  '3 hybrid': 'ATOMCLUB-0020',
  '4 hybrid': 'ATOMCLUB-0022',
  '5 hybrid': 'ATOMCLUB-0024',
  '6 hybrid': 'ATOMCLUB-0026',
  '2 iron': 'ATOMCLUB-0028',
  '3 iron': 'ATOMCLUB-0030',
  '4 iron': 'ATOMCLUB-0032',
  '5 iron': 'ATOMCLUB-0034',
  '6 iron': 'ATOMCLUB-0036',
  '7 iron': 'ATOMCLUB-0038',
  '8 iron': 'ATOMCLUB-0040',
  '9 iron': 'ATOMCLUB-0042',
  '3 iron utility': 'ATOMCLUB-0044',
  'pitching wedge': 'ATOMCLUB-0046',
  'gap wedge': 'ATOMCLUB-0048',
  'approach wedge': 'ATOMCLUB-0050',
  'sand wedge': 'ATOMCLUB-0052',
  'lob wedge': 'ATOMCLUB-0054',
};

const DEGREE: Record<number, { bare: string; your: string }> = {
  46: { bare: 'ATOMCLUB-0055', your: 'ATOMCLUB-0056' },
  48: { bare: 'ATOMCLUB-0057', your: 'ATOMCLUB-0058' },
  50: { bare: 'ATOMCLUB-0059', your: 'ATOMCLUB-0060' },
  52: { bare: 'ATOMCLUB-0061', your: 'ATOMCLUB-0062' },
  54: { bare: 'ATOMCLUB-0063', your: 'ATOMCLUB-0064' },
  56: { bare: 'ATOMCLUB-0065', your: 'ATOMCLUB-0066' },
  58: { bare: 'ATOMCLUB-0067', your: 'ATOMCLUB-0068' },
  60: { bare: 'ATOMCLUB-0069', your: 'ATOMCLUB-0070' },
  62: { bare: 'ATOMCLUB-0071', your: 'ATOMCLUB-0072' },
  64: { bare: 'ATOMCLUB-0073', your: 'ATOMCLUB-0074' },
};

/** Spoken club name from a bag label. Brand and model stay off the microphone. */
export function spokenClubName(label: string): string {
  const raw = label.split('·')[0]?.trim() || label;
  const text = raw
    .replace(/\b([1-9])\s*[-]?i\b/gi, '$1 iron')
    .replace(/\b([1-9])[- ]?w\b/gi, '$1 wood')
    .replace(/\b([1-9])[- ]?h\b/gi, '$1 hybrid')
    .replace(/\bPW\b/gi, 'pitching wedge')
    .replace(/\bSW\b/g, 'sand wedge')
    .replace(/\bGW\b/gi, 'gap wedge')
    .replace(/\bLW\b/gi, 'lob wedge')
    .replace(/\bAW\b/gi, 'approach wedge')
    .replace(/(\d+)\s*°/g, '$1 degree')
    .toLowerCase();
  const degree = /(\d+)\s*degree/.exec(text);
  if (degree) return degree[1] + ' degree';
  if (/\bdriver\b/.test(text)) return 'driver';
  if (/\bputter\b/.test(text)) return 'putter';
  if (/\butility\b/.test(text) && /\b3\b/.test(text)) return '3 iron utility';
  const numbered = /\b([2-9])\s*(wood|hybrid|iron)\b/.exec(text);
  if (numbered) return numbered[1] + ' ' + numbered[2];
  if (/\bpitching wedge\b/.test(text) || /\bpw\b/.test(text)) return 'pitching wedge';
  if (/\bgap wedge\b/.test(text)) return 'gap wedge';
  if (/\bsand wedge\b/.test(text)) return 'sand wedge';
  if (/\blob wedge\b/.test(text)) return 'lob wedge';
  if (/\bapproach wedge\b/.test(text)) return 'approach wedge';
  return text;
}

export function clubAtom(label: string, yours = false): string | null {
  const name = spokenClubName(label);
  const degree = /^(\d+) degree$/.exec(name);
  if (degree) {
    const row = DEGREE[Number(degree[1])];
    const id = row ? (yours ? row.your : row.bare) : null;
    return id && hasClip(id) ? id : null;
  }
  const id = yours ? YOUR[name] ?? BARE[name] : BARE[name];
  return id && hasClip(id) ? id : null;
}
