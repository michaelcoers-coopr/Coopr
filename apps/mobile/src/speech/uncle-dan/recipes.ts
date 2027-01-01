/** Slot recipes reconstructed from the line-sheet tags (C01:1, C01:2, …). */

export type SlotName =
  | 'yards'
  | 'club'
  | 'club2'
  | 'clubYour'
  | 'playsLike'
  | 'gap'
  | 'leave'
  | 'hazard'
  | 'side'
  | 'carry'
  | 'wind'
  | 'mph'
  | 'elevation'
  | 'feet'
  | 'hole'
  | 'par'
  | 'scoreName'
  | 'strokes'
  | 'scoreToPar'
  | 'longerShorter';

export type RecipeToken = string | { slot: SlotName };

export interface Recipe {
  id: string;
  tokens: RecipeToken[];
}

export const CALL_RECIPES: Recipe[] = [
  { id: 'C01', tokens: ['TPLCALL-0001a', { slot: 'yards' }, 'TPLCALL-0001b', 'TPLCALL-0002', { slot: 'club' }] },
  { id: 'C02', tokens: ['TPLCALL-0003', { slot: 'yards' }, { slot: 'club' }, 'TPLCALL-0004'] },
  { id: 'C03', tokens: [{ slot: 'yards' }, 'TPLCALL-0005', { slot: 'club' }, 'TPLCALL-0006'] },
  { id: 'C04', tokens: ['TPLCALL-0007', { slot: 'yards' }, 'TPLCALL-0008', { slot: 'club' }, 'TPLCALL-0009'] },
  { id: 'C05', tokens: ['TPLCALL-0010', { slot: 'yards' }, { slot: 'club' }, 'TPLCALL-0011'] },
  { id: 'C06', tokens: ['TPLCALL-0012', { slot: 'yards' }, 'TPLCALL-0013', { slot: 'club' }] },
  { id: 'C07', tokens: ['TPLCALL-0014', { slot: 'yards' }, 'TPLCALL-0015', { slot: 'club' }, 'TPLCALL-0016'] },
  { id: 'C08', tokens: [{ slot: 'yards' }, 'TPLCALL-0017', { slot: 'club' }, 'TPLCALL-0018'] },
  { id: 'C09', tokens: ['TPLCALL-0019', { slot: 'yards' }, { slot: 'club' }, 'TPLCALL-0020'] },
  { id: 'C10', tokens: [{ slot: 'yards' }, { slot: 'club' }, 'TPLCALL-0021'] },
  { id: 'C11', tokens: ['TPLCALL-0022', { slot: 'yards' }, 'TPLCALL-0023', { slot: 'club' }, 'TPLCALL-0024'] },
  { id: 'C12', tokens: ['TPLCALL-0025', { slot: 'yards' }, { slot: 'club' }, 'TPLCALL-0026'] },
  { id: 'C13', tokens: ['TPLCALL-0027', { slot: 'yards' }, 'TPLCALL-0028', { slot: 'club' }, 'TPLCALL-0029'] },
  { id: 'C14', tokens: [{ slot: 'yards' }, 'TPLCALL-0030', 'TPLCALL-0031', { slot: 'club' }] },
  { id: 'C15', tokens: ['TPLCALL-0032', { slot: 'yards' }, { slot: 'club' }, 'TPLCALL-0033'] },
  { id: 'C16', tokens: [{ slot: 'yards' }, { slot: 'club' }, 'TPLCALL-0034'] },
  { id: 'C17', tokens: [{ slot: 'yards' }, 'TPLCALL-0035', { slot: 'club' }, 'TPLCALL-0036'] },
  { id: 'C18', tokens: ['TPLCALL-0037', { slot: 'yards' }, { slot: 'club' }, 'TPLCALL-0038'] },
  { id: 'C19', tokens: ['TPLCALL-0039', { slot: 'yards' }, { slot: 'club' }, 'TPLCALL-0040'] },
  { id: 'C20', tokens: [{ slot: 'yards' }, 'TPLCALL-0041', { slot: 'club' }, 'TPLCALL-0042'] },
  { id: 'C21', tokens: ['TPLCALL-0043', { slot: 'yards' }, 'TPLCALL-0044', { slot: 'club' }, 'TPLCALL-0045'] },
  { id: 'C22', tokens: [{ slot: 'yards' }, 'TPLCALL-0046', { slot: 'club' }, 'TPLCALL-0047'] },
  { id: 'C23', tokens: ['TPLCALL-0048', { slot: 'yards' }, 'TPLCALL-0049', { slot: 'club' }] },
  { id: 'C24', tokens: [{ slot: 'yards' }, { slot: 'club' }, 'TPLCALL-0050'] },
  { id: 'C25', tokens: ['TPLCALL-0051', { slot: 'yards' }, { slot: 'club' }, 'TPLCALL-0052'] },
  { id: 'C26', tokens: [{ slot: 'yards' }, 'TPLCALL-0053', 'TPLCALL-0054', { slot: 'club' }, 'TPLCALL-0055'] },
  { id: 'C27', tokens: ['TPLCALL-0056', { slot: 'yards' }, 'TPLCALL-0057', { slot: 'club' }, 'TPLCALL-0058'] },
  { id: 'C28', tokens: [{ slot: 'yards' }, 'TPLCALL-0059', { slot: 'club' }, 'TPLCALL-0060'] },
  { id: 'C29', tokens: ['TPLCALL-0061', { slot: 'yards' }, { slot: 'club' }, 'TPLCALL-0062', 'TPLCALL-0063'] },
  { id: 'C30', tokens: [{ slot: 'yards' }, { slot: 'club' }, 'TPLCALL-0064', 'TPLCALL-0065'] },
];

export const PLAYS_LIKE_RECIPES: Recipe[] = [
  { id: 'P01', tokens: ['TPLPLAYSLI-0001', { slot: 'yards' }, 'TPLPLAYSLI-0002', { slot: 'playsLike' }] },
  { id: 'P03', tokens: ['TPLPLAYSLI-0006', 'TPLPLAYSLI-0007', { slot: 'playsLike' }] },
  { id: 'P04', tokens: ['TPLPLAYSLI-0008', { slot: 'playsLike' }, 'TPLPLAYSLI-0009'] },
  { id: 'P05', tokens: ['TPLPLAYSLI-0010', { slot: 'yards' }, 'TPLPLAYSLI-0011', { slot: 'playsLike' }, 'TPLPLAYSLI-0012'] },
  { id: 'P06', tokens: ['TPLPLAYSLI-0013', { slot: 'playsLike' }, 'TPLPLAYSLI-0014'] },
  { id: 'P07', tokens: ['TPLPLAYSLI-0015', { slot: 'yards' }, 'TPLPLAYSLI-0016', { slot: 'playsLike' }, 'TPLPLAYSLI-0017'] },
];

export const SHORT_RECIPES: Recipe[] = [
  { id: 'S01', tokens: [{ slot: 'club' }, 'TPLSHORT-0001', { slot: 'gap' }, 'TPLSHORT-0002'] },
  { id: 'S02', tokens: ['TPLSHORT-0003', { slot: 'club' }, 'TPLSHORT-0004', { slot: 'gap' }, 'TPLSHORT-0005', 'TPLSHORT-0006'] },
  { id: 'S03', tokens: ['TPLSHORT-0007', { slot: 'gap' }, 'TPLSHORT-0008', { slot: 'club' }, 'TPLSHORT-0009', 'TPLSHORT-0010'] },
];

export const EASE_RECIPES: Recipe[] = [
  { id: 'E01', tokens: [{ slot: 'club' }, 'TPLEASE-0001', { slot: 'gap' }, 'TPLEASE-0002', 'TPLEASE-0003'] },
  { id: 'E02', tokens: [{ slot: 'club' }, 'TPLEASE-0004', 'TPLEASE-0005'] },
];

export const LAYUP_RECIPES: Recipe[] = [
  { id: 'L01', tokens: ['TPLLAYUP-0001', { slot: 'club' }, 'TPLLAYUP-0002', 'TPLLAYUP-0003', { slot: 'leave' }] },
  { id: 'L02', tokens: ['TPLLAYUP-0004', { slot: 'club' }, 'TPLLAYUP-0005', 'TPLLAYUP-0006', { slot: 'club2' }, 'TPLLAYUP-0007'] },
  { id: 'L03', tokens: ['TPLLAYUP-0008', { slot: 'club' }, 'TPLLAYUP-0009', 'TPLLAYUP-0010', { slot: 'leave' }, 'TPLLAYUP-0011'] },
  { id: 'L04', tokens: ['TPLLAYUP-0012', { slot: 'club' }, 'TPLLAYUP-0013', { slot: 'leave' }] },
];

export const HAZARD_RECIPES: Recipe[] = [
  { id: 'H01', tokens: ['TPLHAZARD-0001', { slot: 'hazard' }, { slot: 'side' }] },
  { id: 'H03', tokens: ['TPLHAZARD-0004', { slot: 'hazard' }, { slot: 'side' }, 'TPLHAZARD-0005'] },
  { id: 'H04', tokens: ['TPLHAZARD-0006', { slot: 'hazard' }, 'TPLHAZARD-0007', { slot: 'carry' }] },
  { id: 'H05', tokens: ['TPLHAZARD-0008', { slot: 'hazard' }, { slot: 'side' }] },
  { id: 'H06', tokens: ['TPLHAZARD-0009', { slot: 'hazard' }, { slot: 'side' }, 'TPLHAZARD-0010'] },
];

export const WIND_RECIPES: Recipe[] = [
  { id: 'W01', tokens: ['TPLWIND-0001', { slot: 'wind' }, 'TPLWIND-0002', { slot: 'mph' }] },
  { id: 'W03', tokens: ['TPLWIND-0005', { slot: 'wind' }, 'TPLWIND-0006'] },
];

export const ELEV_RECIPES: Recipe[] = [
  { id: 'V01', tokens: ['TPLELEV-0001', { slot: 'elevation' }, 'TPLELEV-0002', { slot: 'feet' }] },
  { id: 'V02', tokens: ['TPLELEV-0003', { slot: 'elevation' }, 'TPLELEV-0004', { slot: 'longerShorter' }] },
];

export const CORRECT_RECIPES: Record<'gps' | 'weather', Recipe[]> = {
  gps: [
    { id: 'X01', tokens: ['TPLCORRECT-0001', 'TPLCORRECT-0002', { slot: 'yards' }, { slot: 'club' }] },
    { id: 'X03', tokens: ['TPLCORRECT-0005', { slot: 'yards' }, 'TPLCORRECT-0006', { slot: 'club' }, 'TPLCORRECT-0007'] },
  ],
  weather: [
    { id: 'X02', tokens: ['TPLCORRECT-0003', 'TPLCORRECT-0004', { slot: 'yards' }, { slot: 'club' }] },
    { id: 'X03', tokens: ['TPLCORRECT-0005', { slot: 'yards' }, 'TPLCORRECT-0006', { slot: 'club' }, 'TPLCORRECT-0007'] },
  ],
};

export const HOLE_INTRO: Recipe = {
  id: 'I01',
  tokens: [{ slot: 'hole' }, { slot: 'par' }, 'TPLHOLE-0001'],
};

export const SCORE_RECIPES: Recipe[] = [
  { id: 'R01', tokens: ['TPLSCORE-0001', { slot: 'scoreName' }, 'TPLSCORE-0002', { slot: 'hole' }] },
  { id: 'R02', tokens: [{ slot: 'strokes' }, 'TPLSCORE-0003', { slot: 'hole' }, 'TPLSCORE-0004'] },
];
