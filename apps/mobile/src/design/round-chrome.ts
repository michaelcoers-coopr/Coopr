import { actionDockHeight } from './responsive';

/** Layout for the hole screen and the home wordmark. Pure numbers, no view. */

export const MARKED_TOAST_MS = 1500;
export const SCORE_TOAST_MS = 4000;
export const MIN_TAP = 44;
export const COACH_PEEK_RATIO = 0.16;
export const COACH_OPEN_RATIO = 0.45;

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export function boxesOverlap(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function insideFrame(box: Box, width: number, height: number, safe: Insets): boolean {
  return (
    box.w > 0 &&
    box.h > 0 &&
    box.x >= safe.left - 0.5 &&
    box.y >= safe.top - 0.5 &&
    box.x + box.w <= width - safe.right + 0.5 &&
    box.y + box.h <= height - safe.bottom + 0.5
  );
}

/** Running score against par for the holes that have a stroke and a par. */
export function thruHud(strokes: readonly (number | null)[], pars: readonly (number | null)[]): string | null {
  let count = 0;
  let diff = 0;
  for (let index = 0; index < strokes.length; index += 1) {
    const score = strokes[index];
    const par = pars[index];
    if (score == null || par == null) continue;
    count += 1;
    diff += score - par;
  }
  if (count === 0) return null;
  const versus = diff === 0 ? 'E' : diff > 0 ? `+${diff}` : String(diff);
  return `Thru ${count} · ${versus}`;
}

/** Confirm copy. A draft on this hole is what End will save. A null draft leaves that hole out. */
export function thruPreview(
  strokes: readonly (number | null)[],
  pars: readonly (number | null)[],
  hole: number,
  draft: number | null,
): string | null {
  const next = draft == null ? strokes : strokes.map((value, index) => (index === hole - 1 ? draft : value));
  return thruHud(next, pars);
}

/** Landscape club row stops before the ASK button. */
export function clubStripBox(input: { screenWidth: number; screenHeight: number; safe: Insets }): Box {
  const chrome = playChrome({ screenWidth: input.screenWidth, screenHeight: input.screenHeight, safe: input.safe });
  const landscape = input.screenWidth > input.screenHeight;
  if (!landscape) {
    return { x: 8, y: input.screenHeight - 200, w: input.screenWidth - 16, h: 56 };
  }
  const x = chrome.pill.x + chrome.pill.w + 8;
  const right = chrome.menu.x - 8;
  return { x, y: chrome.pill.y, w: Math.max(0, right - x), h: 56 };
}

/** The big center number sits in the top of the yardage plate. ASK must not cover it. */
export function yardageCenterBox(plate: Box): Box {
  return { x: plate.x, y: plate.y, w: plate.w, h: Math.min(64, plate.h) };
}

/** Closed coach sheet, the caddie line inside it, and the save dock. They do not share a pixel. */
export function coachDockLayout(input: { screenWidth: number; screenHeight: number; safeBottom?: number }): {
  coach: Box;
  line: Box;
  dock: Box;
} {
  const width = Number.isFinite(input.screenWidth) && input.screenWidth > 0 ? input.screenWidth : 393;
  const height = Number.isFinite(input.screenHeight) && input.screenHeight > 0 ? input.screenHeight : 852;
  const bottom = Math.max(input.safeBottom ?? 0, 8);
  const dockH = actionDockHeight(width, height);
  const peek = coachPeekHeight(height);
  const dock: Box = { x: 0, y: height - bottom - dockH, w: width, h: dockH };
  const coach: Box = { x: 12, y: dock.y - 12 - peek, w: width - 24, h: peek };
  const line: Box = { x: coach.x + 12, y: coach.y + 8, w: Math.max(40, coach.w - 24), h: 36 };
  return { coach, line, dock };
}

export function coachPeekHeight(screenHeight: number): number {
  const height = Number.isFinite(screenHeight) && screenHeight > 0 ? screenHeight : 852;
  return Math.round(height * COACH_PEEK_RATIO);
}

export function coachOpenHeight(screenHeight: number, screenWidth = 393): number {
  const height = Number.isFinite(screenHeight) && screenHeight > 0 ? screenHeight : 852;
  const width = Number.isFinite(screenWidth) && screenWidth > 0 ? screenWidth : 393;
  if (width > height) {
    const dock = actionDockHeight(width, height) + 8;
    const plateBottom = 8 + 56 + 8 + 72;
    return Math.max(80, height - plateBottom - dock - 8);
  }
  const ratio = height <= 420 ? 0.48 : COACH_OPEN_RATIO;
  return Math.round(height * ratio);
}

export function homeWordmark(input: { screenWidth: number; screenHeight?: number; safeTop: number; safeLeft: number }): {
  top: number;
  left: number;
  fontSize: number;
  lineHeight: number;
  maxWidth: number;
} {
  const left = Math.max(16, (Number.isFinite(input.safeLeft) ? input.safeLeft : 0) + 12);
  const width = Number.isFinite(input.screenWidth) && input.screenWidth > 0 ? input.screenWidth : 393;
  const height = Number.isFinite(input.screenHeight) && (input.screenHeight ?? 0) > 0 ? (input.screenHeight as number) : 852;
  const landscape = width > height;
  const top = (Number.isFinite(input.safeTop) ? input.safeTop : 0) + (landscape ? 52 : 68);
  const fontSize = landscape ? 28 : width < 390 ? 44 : 52;
  return { top, left, fontSize, lineHeight: fontSize + 6, maxWidth: Math.max(140, width - left - 16) };
}

export interface PlayChrome {
  pill: Box;
  plate: Box;
  toast: Box;
  menu: Box;
  yardageFont: number;
  coachPeek: number;
  coachOpen: number;
  actionHeight: number;
}

/**
 * Hole pill and yardage plate sit in the safe area and do not share a pixel.
 * The marked toast is a short chip under that row, not a card over the middle of the map.
 */
export function playChrome(input: { screenWidth: number; screenHeight: number; safe: Insets }): PlayChrome {
  const width = Number.isFinite(input.screenWidth) && input.screenWidth > 0 ? input.screenWidth : 393;
  const height = Number.isFinite(input.screenHeight) && input.screenHeight > 0 ? input.screenHeight : 852;
  const safe = input.safe;
  const gap = 8;
  const askW = 56;
  const menu: Box = { x: width - safe.right - 8 - askW, y: safe.top + 8, w: askW, h: askW };
  const pillH = 56;
  const maxPill = menu.x - gap - (safe.left + 12);
  const pill: Box = { x: safe.left + 12, y: safe.top + 8, w: Math.max(160, Math.min(320, maxPill)), h: pillH };
  const plate: Box = {
    x: pill.x,
    y: pill.y + pill.h + gap,
    w: Math.min(168, width - safe.left - safe.right - 24),
    h: width > height ? 72 : 118,
  };
  let toast: Box = { x: safe.left + 12, y: plate.y + plate.h + gap, w: 128, h: 32 };
  if (boxesOverlap(toast, plate) || boxesOverlap(toast, pill) || boxesOverlap(toast, menu)) {
    const beside = plate.x + plate.w + gap;
    if (beside + toast.w <= width - safe.right - 8 && beside >= menu.x + menu.w) {
      toast = { ...toast, x: beside, y: plate.y };
    } else {
      toast = { ...toast, y: Math.max(pill.y + pill.h, plate.y + plate.h) + gap };
    }
  }
  return {
    pill,
    plate,
    toast,
    menu,
    yardageFont: width < 380 ? 28 : 32,
    coachPeek: coachPeekHeight(height),
    coachOpen: coachOpenHeight(height, width),
    actionHeight: actionDockHeight(width, height),
  };
}

/** A 56px Cart glance beside the yardage plate, clear of Ask, the plate, and the par dock. */
export function cartGlanceBox(input: { screenWidth: number; screenHeight: number; safe: Insets }): Box {
  const chrome = playChrome(input);
  const width = Number.isFinite(input.screenWidth) && input.screenWidth > 0 ? input.screenWidth : 393;
  const size = 56;
  const x = Math.min(chrome.plate.x + chrome.plate.w + 8, width - input.safe.right - 8 - size);
  let y = chrome.plate.y;
  const box = { x, y, w: size, h: size };
  if (boxesOverlap(box, chrome.menu)) y = chrome.menu.y + chrome.menu.h + 8;
  const placed = { x, y, w: size, h: size };
  if (boxesOverlap(placed, chrome.plate)) {
    return { x: chrome.pill.x, y: chrome.plate.y + chrome.plate.h + 8, w: size, h: size };
  }
  return placed;
}

/** Closed club-chip stack: the hint plus one 56px row. */
export const CLUB_CHIP_STACK = 88;

/** Club chips sit on top of the closed coach sheet. */
export function clubChipBox(input: { screenWidth: number; screenHeight: number; safe: Insets }): Box {
  const chrome = playChrome(input);
  const width = Number.isFinite(input.screenWidth) && input.screenWidth > 0 ? input.screenWidth : 393;
  const height = Number.isFinite(input.screenHeight) && input.screenHeight > 0 ? input.screenHeight : 852;
  const bottom = Math.max(input.safe.bottom, 8) + chrome.actionHeight + chrome.coachPeek + 8;
  return {
    x: input.safe.left + 8,
    y: height - bottom - CLUB_CHIP_STACK,
    w: Math.max(120, width - input.safe.left - input.safe.right - 16),
    h: CLUB_CHIP_STACK,
  };
}

/** Sponsor line and mulligan, above the club chips. Clear of Cart glance and Coach AI. */
export function eventMarkBox(input: { screenWidth: number; screenHeight: number; safe: Insets }): Box {
  const chrome = playChrome(input);
  const width = Number.isFinite(input.screenWidth) && input.screenWidth > 0 ? input.screenWidth : 393;
  const chips = clubChipBox(input);
  const h = 56;
  const x = input.safe.left + 12;
  let box: Box = { x, y: chips.y - 8 - h, w: Math.max(120, width - input.safe.left - input.safe.right - 24), h };
  const glance = cartGlanceBox(input);
  if (boxesOverlap(box, glance) || boxesOverlap(box, chrome.plate) || boxesOverlap(box, chrome.menu)) {
    const beside = glance.x - 8 - x;
    if (beside >= 140) box = { x, y: Math.max(input.safe.top + 8, glance.y + glance.h + 8), w: beside, h };
  }
  if (box.y < input.safe.top + 8) box = { ...box, y: input.safe.top + 8 };
  return box;
}
