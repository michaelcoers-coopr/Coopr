/** One hole-screen control. Every box is a 56px target with an explicit origin, so a wrap cannot cover the next control. */
export interface ChromeBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const HOLE_HIT = 56;

const EDGE = 10;
const GAP = 6;

export interface HoleChrome {
  plate: ChromeBox;
  home: ChromeBox;
  prev: ChromeBox;
  tee: ChromeBox;
  weather: ChromeBox;
  ask: ChromeBox;
  tools: ChromeBox;
  undo: ChromeBox;
}

/** Plate on its own row. Home, Prev, and Tee on the next. Ask and Tools down the left. Undo sits on the right of Ask. */
export function holeChromeLayout(input: { screenWidth: number; insetTop: number }): HoleChrome {
  const top = input.insetTop + 8;
  const rowY = top + HOLE_HIT + GAP;
  const askY = rowY + HOLE_HIT + GAP;
  const weatherWidth = 112;
  const askRight = EDGE + HOLE_HIT;
  const undoWidth = Math.min(220, input.screenWidth - EDGE - (askRight + GAP) - EDGE);
  return {
    plate: { x: EDGE, y: top, width: Math.max(HOLE_HIT, input.screenWidth - EDGE * 2), height: HOLE_HIT },
    home: { x: EDGE, y: rowY, width: HOLE_HIT, height: HOLE_HIT },
    prev: { x: EDGE + HOLE_HIT + GAP, y: rowY, width: HOLE_HIT, height: HOLE_HIT },
    tee: { x: EDGE + (HOLE_HIT + GAP) * 2, y: rowY, width: HOLE_HIT, height: HOLE_HIT },
    weather: { x: input.screenWidth - EDGE - weatherWidth, y: rowY, width: weatherWidth, height: HOLE_HIT },
    ask: { x: EDGE, y: askY, width: HOLE_HIT, height: HOLE_HIT },
    tools: { x: EDGE, y: askY + HOLE_HIT + GAP, width: HOLE_HIT, height: HOLE_HIT },
    undo: { x: input.screenWidth - EDGE - undoWidth, y: askY, width: undoWidth, height: HOLE_HIT },
  };
}

export function chromeOverlaps(a: ChromeBox, b: ChromeBox): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}
