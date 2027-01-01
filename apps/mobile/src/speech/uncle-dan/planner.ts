import {
  clubAtom,
} from './clubs';
import { clipOf, poolIds } from './catalog';
import {
  elevationAtom,
  feetAtom,
  hazardAtom,
  holeAtom,
  longerShorterAtom,
  mphAtom,
  numberAtom,
  parAtom,
  scoreNameAtom,
  sideAtom,
  strokesAtom,
  windAtom,
  yardsAtom,
} from './atoms';
import {
  CALL_RECIPES,
  CORRECT_RECIPES,
  EASE_RECIPES,
  ELEV_RECIPES,
  HAZARD_RECIPES,
  HOLE_INTRO,
  LAYUP_RECIPES,
  PLAYS_LIKE_RECIPES,
  SCORE_RECIPES,
  SHORT_RECIPES,
  WIND_RECIPES,
  type Recipe,
  type RecipeToken,
  type SlotName,
} from './recipes';
import {
  loadHistory,
  pickCallTemplate,
  pickFromPool,
  pickJab,
  saveHistory,
  shouldAttachJab,
  type PickerHistory,
  type Rng,
} from './picker';
import { golfCallsOn, reactionsOn, roastsOn, type CaddieTalk } from './talk-mode';
import { scoreReaction } from './reactions';
import type { Recap } from '../../hole/recap';

export interface ShotFacts {
  roundId: string;
  hole: number;
  par: number | null;
  yards: number | null;
  rawYards?: number | null;
  playsLike?: number | null;
  clubLabel: string | null;
  clubYards?: number | null;
  club2Label?: string | null;
  leaveYards?: number | null;
  layup?: boolean;
  hazardKind?: string | null;
  hazardSide?: string | null;
  hazardCarry?: number | null;
  headwindMph?: number | null;
  windMph?: number | null;
  elevationFt?: number | null;
  correction?: 'gps' | 'weather' | null;
  atTee?: boolean | null;
}

export interface PlannedUtterance {
  clipIds: string[];
  fallbackText: string;
  recipeId: string | null;
}

function fill(recipe: Recipe, slots: Partial<Record<SlotName, string | null>>): string[] | null {
  const ids: string[] = [];
  for (const token of recipe.tokens) {
    if (typeof token === 'string') {
      if (!clipOf(token)) return null;
      ids.push(token);
      continue;
    }
    const id = slots[token.slot];
    if (!id) return null;
    ids.push(id);
  }
  return ids;
}

function comparisonTopic(id: string): string {
  const tags = clipOf(id)?.tags ?? '';
  const match = /topic=([a-z]+)/.exec(tags);
  return match?.[1] ?? 'bad';
}

function addOn(
  history: PickerHistory,
  pool: string,
  rng: Rng,
): { id: string | null; history: PickerHistory } {
  return pickFromPool(history, pool, rng);
}

export function planCall(
  facts: ShotFacts,
  mode: CaddieTalk,
  fallbackText: string,
  rng: Rng = Math.random,
  history: PickerHistory = loadHistory(),
): { plan: PlannedUtterance | null; history: PickerHistory } {
  if (!golfCallsOn(mode)) return { plan: null, history };
  const yards = facts.yards != null ? yardsAtom(facts.yards) : null;
  const club = facts.clubLabel ? clubAtom(facts.clubLabel) : null;
  if (!yards || !club) return { plan: { clipIds: [], fallbackText, recipeId: null }, history };

  let next = history;
  const clipIds: string[] = [];

  if (facts.hole === 1 && facts.atTee !== false) {
    const start = addOn(next, 'round_start', rng);
    next = start.history;
    if (start.id) clipIds.push(start.id);
  }
  if (facts.hole === 10) {
    const turn = addOn(next, 'back_nine', rng);
    next = turn.history;
    if (turn.id) clipIds.push(turn.id);
  }
  if (facts.hole === 18) {
    const last = addOn(next, 'hole_18', rng);
    next = last.history;
    if (last.id) clipIds.push(last.id);
  }

  const hole = holeAtom(facts.hole);
  const par = facts.par != null ? parAtom(facts.par) : null;
  if (hole) clipIds.push(hole);
  if (par) clipIds.push(par);

  if (facts.correction) {
    const recipes = CORRECT_RECIPES[facts.correction];
    const picked = pickCallTemplate(next, facts.roundId + ':correct', recipes.map((recipe) => recipe.id), rng);
    next = picked.history;
    const recipe = recipes.find((item) => item.id === picked.id) ?? recipes[0]!;
    const filled = fill(recipe, { yards, club });
    if (filled) clipIds.push(...filled);
    else return { plan: { clipIds: [], fallbackText, recipeId: null }, history: next };
  } else if (facts.layup && facts.clubLabel) {
    const picked = pickCallTemplate(next, facts.roundId + ':layup', LAYUP_RECIPES.map((recipe) => recipe.id), rng);
    next = picked.history;
    const recipe = LAYUP_RECIPES.find((item) => item.id === picked.id) ?? LAYUP_RECIPES[0]!;
    const filled = fill(recipe, {
      club,
      club2: facts.club2Label ? clubAtom(facts.club2Label) : club,
      leave: facts.leaveYards != null ? yardsAtom(facts.leaveYards) : yards,
      yards,
    });
    if (filled) clipIds.push(...filled);
  } else {
    const picked = pickCallTemplate(next, facts.roundId, CALL_RECIPES.map((recipe) => recipe.id), rng);
    next = picked.history;
    const recipe = CALL_RECIPES.find((item) => item.id === picked.id) ?? CALL_RECIPES[0]!;
    const filled = fill(recipe, { yards, club, clubYour: facts.clubLabel ? clubAtom(facts.clubLabel, true) : club });
    if (!filled) return { plan: { clipIds: [], fallbackText, recipeId: null }, history: next };
    clipIds.push(...filled);

    const raw = facts.rawYards ?? facts.yards;
    const plays = facts.playsLike;
    if (raw != null && plays != null && Math.round(plays) !== Math.round(raw)) {
      const playYards = yardsAtom(plays);
      const rawAtom = yardsAtom(raw);
      if (playYards && rawAtom) {
        const playPick = pickCallTemplate(next, facts.roundId + ':plays', PLAYS_LIKE_RECIPES.map((recipe) => recipe.id), rng);
        next = playPick.history;
        const playRecipe = PLAYS_LIKE_RECIPES.find((item) => item.id === playPick.id) ?? PLAYS_LIKE_RECIPES[0]!;
        const playFilled = fill(playRecipe, { yards: rawAtom, playsLike: playYards, club });
        if (playFilled) clipIds.push(...playFilled);
      }
    }

    if (facts.clubYards != null && facts.yards != null) {
      const gap = Math.round(facts.yards) - Math.round(facts.clubYards);
      if (gap > 3) {
        const gapAtom = numberAtom(gap) ?? yardsAtom(gap);
        const shortPick = pickCallTemplate(next, facts.roundId + ':short', SHORT_RECIPES.map((recipe) => recipe.id), rng);
        next = shortPick.history;
        const shortRecipe = SHORT_RECIPES.find((item) => item.id === shortPick.id) ?? SHORT_RECIPES[0]!;
        const shortFilled = fill(shortRecipe, { club, gap: gapAtom, yards });
        if (shortFilled) clipIds.push(...shortFilled);
      } else if (facts.clubYards - facts.yards > 15) {
        const over = Math.round(facts.clubYards - facts.yards);
        const gapAtom = numberAtom(over) ?? yardsAtom(over);
        const easePick = pickCallTemplate(next, facts.roundId + ':ease', EASE_RECIPES.map((recipe) => recipe.id), rng);
        next = easePick.history;
        const easeRecipe = EASE_RECIPES.find((item) => item.id === easePick.id) ?? EASE_RECIPES[0]!;
        const easeFilled = fill(easeRecipe, { club, gap: gapAtom, yards });
        if (easeFilled) clipIds.push(...easeFilled);
      }
    }
  }

  const hazard = hazardAtom(facts.hazardKind);
  const side = sideAtom(facts.hazardSide);
  if (hazard) {
    const hazardPick = pickCallTemplate(next, facts.roundId + ':hazard', HAZARD_RECIPES.map((recipe) => recipe.id), rng);
    next = hazardPick.history;
    const hazardRecipe = HAZARD_RECIPES.find((item) => item.id === hazardPick.id) ?? HAZARD_RECIPES[0]!;
    const hazardFilled = fill(hazardRecipe, {
      hazard,
      side: side ?? hazard,
      carry: facts.hazardCarry != null ? yardsAtom(facts.hazardCarry) : yards,
    });
    if (hazardFilled) clipIds.push(...hazardFilled);
    else {
      const linePool =
        facts.hazardKind?.toLowerCase().includes('water')
          ? 'hazard_water'
          : facts.hazardKind?.toLowerCase().includes('bunker')
            ? 'hazard_bunker'
            : facts.hazardKind?.toLowerCase().includes('tree')
              ? 'hazard_trees'
              : null;
      if (linePool) {
        const line = addOn(next, linePool, rng);
        next = line.history;
        if (line.id) clipIds.push(line.id);
      }
    }
  }

  if (facts.windMph != null || facts.headwindMph != null) {
    const wind = windAtom(facts.headwindMph ?? null, facts.windMph ?? null);
    const mph = facts.windMph != null ? mphAtom(facts.windMph) : null;
    if (wind) {
      const windPick = pickCallTemplate(next, facts.roundId + ':wind', WIND_RECIPES.map((recipe) => recipe.id), rng);
      next = windPick.history;
      const windRecipe = WIND_RECIPES.find((item) => item.id === windPick.id) ?? WIND_RECIPES[0]!;
      const windFilled = fill(windRecipe, { wind, mph: mph ?? wind });
      if (windFilled) clipIds.push(...windFilled);
      else {
        const line = addOn(next, 'wind', rng);
        next = line.history;
        if (line.id) clipIds.push(line.id);
      }
    }
  }

  if (facts.elevationFt != null && Number.isFinite(facts.elevationFt) && Math.abs(facts.elevationFt) >= 3) {
    const elevation = elevationAtom(facts.elevationFt);
    const feet = feetAtom(facts.elevationFt);
    const longer = facts.playsLike != null && facts.rawYards != null ? longerShorterAtom(facts.playsLike, facts.rawYards) : facts.elevationFt > 0 ? 'ATOMLONGER-0001' : 'ATOMLONGER-0002';
    if (elevation && feet) {
      const elevPick = pickCallTemplate(next, facts.roundId + ':elev', ELEV_RECIPES.map((recipe) => recipe.id), rng);
      next = elevPick.history;
      const elevRecipe = ELEV_RECIPES.find((item) => item.id === elevPick.id) ?? ELEV_RECIPES[0]!;
      const elevFilled = fill(elevRecipe, { elevation, feet, longerShorter: longer });
      if (elevFilled) clipIds.push(...elevFilled);
    } else {
      const line = addOn(next, facts.elevationFt > 0 ? 'uphill' : 'downhill', rng);
      next = line.history;
      if (line.id) clipIds.push(line.id);
    }
  }

  if (roastsOn(mode) && shouldAttachJab(next, false)) {
    const jab = pickJab(next, facts.layup ? 'decision' : 'bad', rng, {
      openers: poolIds('jab_opener'),
      comparisons: poolIds('jab_comparison'),
      closers: poolIds('jab_closer'),
      comparisonTopic,
    });
    next = jab.history;
    clipIds.push(...jab.ids);
  }

  saveHistory(next);
  return { plan: { clipIds, fallbackText, recipeId: clipIds[0] ?? null }, history: next };
}

export function planReaction(
  input: {
    mode: CaddieTalk;
    scored: boolean;
    hole: number;
    card: Recap | null | undefined;
    forceJab?: boolean;
  },
  rng: Rng = Math.random,
  history: PickerHistory = loadHistory(),
): { plan: PlannedUtterance | null; history: PickerHistory } {
  if (!reactionsOn(input.mode)) return { plan: null, history };
  if (!input.scored) return { plan: null, history };
  const reaction = scoreReaction(input.card, input.hole);
  if (!reaction) return { plan: null, history };
  let next = history;
  const clipIds: string[] = [];
  const line = addOn(next, reaction.pool, rng);
  next = line.history;
  if (line.id) clipIds.push(line.id);
  const scoreRecipe = SCORE_RECIPES[0]!;
  const filled = fill(scoreRecipe, {
    scoreName: scoreNameAtom(reaction.strokes, reaction.par),
    hole: holeAtom(reaction.hole),
    strokes: strokesAtom(reaction.strokes),
  });
  if (filled) clipIds.push(...filled);
  const roast = reaction.pool === 'bogey' || reaction.pool === 'double_plus' || reaction.pool === 'blowup' || reaction.pool === 'streak_bogey';
  if (roastsOn(input.mode) && (roast || input.forceJab)) {
    const jab = pickJab(next, 'bad', rng, {
      openers: poolIds('jab_opener'),
      comparisons: poolIds('jab_comparison'),
      closers: poolIds('jab_closer'),
      comparisonTopic,
    });
    next = jab.history;
    clipIds.push(...jab.ids);
  }
  saveHistory(next);
  if (!clipIds.length) return { plan: null, history: next };
  return {
    plan: { clipIds, fallbackText: '', recipeId: reaction.pool },
    history: next,
  };
}

export function missingClips(ids: readonly string[]): string[] {
  return ids.filter((id) => !clipOf(id));
}
