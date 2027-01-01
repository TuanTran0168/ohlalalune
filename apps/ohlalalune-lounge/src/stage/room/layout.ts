export interface Rectangle {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Layout {
  width: number;
  height: number;
  /** Room for the title and the mute button, which must never cover the player. */
  headerHeight: number;
  actionBarHeight: number;
  hasTwoRows: boolean;
  /** Height above the row of actions. */
  usable: number;
  centerX: number;
  stageY: number;
  lipY: number;
  halfStage: number;
  singerSize: number;
  tableY: number;
  tableRadius: number;
}

const BARS = { headerHeight: 56, actionBarHeight: 76 };
/** A phone held sideways has no room to spare. */
const SHORT_BARS = { headerHeight: 44, actionBarHeight: 56 };
const SHORT_BELOW = 400;
/** A phone held upright has height to spare and no width: actions above, panels below. */
const TWO_ROW_BARS = { headerHeight: 56, actionBarHeight: 120 };
const TWO_ROWS_BELOW_WIDTH = 480;
const TWO_ROWS_FROM_HEIGHT = 560;
/** A singer as tall as this share of a narrow window still has both arms in it. */
const WIDEST_SINGER = 0.74;
/** Without a screen the singer stands in front of the band, and looks taller. */
const LEAD_SIZE = 1.16;

export function layOut(width: number, height: number, mayHaveTwoRows = false): Layout {
  const hasTwoRows = mayHaveTwoRows && width < TWO_ROWS_BELOW_WIDTH && height >= TWO_ROWS_FROM_HEIGHT;
  const bars = hasTwoRows ? TWO_ROW_BARS : height < SHORT_BELOW ? SHORT_BARS : BARS;
  const usable = Math.max(120, height - bars.actionBarHeight);
  return {
    ...bars,
    hasTwoRows,
    width,
    height,
    usable,
    centerX: width / 2,
    stageY: usable * 0.66,
    lipY: usable * 0.715,
    halfStage: Math.min(width * 0.52, usable * 0.84),
    singerSize: Math.min(usable * 0.37, width * WIDEST_SINGER),
    tableY: usable * 0.975,
    tableRadius: Math.min(width * 0.47, 520),
  };
}

export type StageArrangement = "singer_only" | "screen_only" | "singer_beside_screen" | "singer_first";

/** Where everything on stage goes. What is absent is not on stage. */
export interface StagePlaces {
  screen: Rectangle | null;
  singer: { x: number; size: number } | null;
  /** The band makes room for a screen, or plays below it on a narrow window. */
  band: { size: number } | null;
}

/** YouTube asks for at least 200 by 200 pixels. */
export const SMALLEST_SCREEN = 200;
const ASPECT = 16 / 9;
/** Below this width the screen uses the full width, edge to edge. */
const FULL_BLEED_BELOW = 480;
/** Below this width the singer stands under the screen instead of beside it. */
const STACKED_BELOW = 760;
const SCREEN_MARGIN = 14;
const SMALLEST_PERFORMER = 60;
/** The singer's width with room to move, in singer sizes. */
const SINGER_WIDTH = 0.7;
/** Half of that without room to move. */
const SINGER_REACH = 0.22;
/** The widest a player beside the singer gets, as a share of the window. */
const SIDE_SCREEN_SHARE = 0.3;
/** Who plays under that player sits, or stands no taller than this many singer sizes. */
const SEATED_HEIGHT = 0.75;
const HEAD_ROOM = 8;

export function arrange(layout: Layout, arrangement: StageArrangement): StagePlaces {
  const { centerX, headerHeight, singerSize, stageY, width } = layout;
  if (arrangement === "singer_only") {
    const size = Math.min(singerSize * LEAD_SIZE, width * WIDEST_SINGER);
    return { screen: null, singer: { x: centerX, size }, band: { size: singerSize } };
  }

  if (arrangement === "singer_first") return arrangeSingerFirst(layout);
  const hasSinger = arrangement === "singer_beside_screen";
  if (width < STACKED_BELOW) {
    const isFullBleed = width < FULL_BLEED_BELOW;
    const available = Math.max(SMALLEST_SCREEN, stageY - headerHeight - SCREEN_MARGIN - singerSize * 0.7);
    const screen = fit(centerX, headerHeight, isFullBleed ? width : width * 0.94, available, isFullBleed);
    const room = Math.min(singerSize, stageY - screen.y - screen.height - SCREEN_MARGIN);
    // Without room under the screen they would stand behind the player.
    if (room < SMALLEST_PERFORMER) return { screen, singer: null, band: null };
    return { screen, singer: hasSinger ? { x: centerX, size: room } : null, band: { size: room } };
  }

  const available = Math.max(SMALLEST_SCREEN, stageY - headerHeight - SCREEN_MARGIN);
  if (!hasSinger) {
    return { screen: fit(centerX, headerHeight, width * 0.8, available, false), singer: null, band: null };
  }
  const singerWidth = singerSize * SINGER_WIDTH;
  const screen = fit(centerX - singerWidth / 2, headerHeight, width * 0.94 - singerWidth, available * 0.92, false);
  return { screen, singer: { x: screen.x + screen.width + singerWidth / 2 + SCREEN_MARGIN, size: singerSize }, band: null };
}

/** The player stays whole in the corner, and the stage belongs to the singer and the band. */
function arrangeSingerFirst({ centerX, headerHeight, singerSize, stageY, width }: Layout): StagePlaces {
  const above = stageY - headerHeight - HEAD_ROOM - singerSize * SEATED_HEIGHT;
  const height = Math.max(SMALLEST_SCREEN, Math.min(above, (width * SIDE_SCREEN_SHARE) / ASPECT));
  const screen = {
    x: SCREEN_MARGIN,
    y: headerHeight,
    width: Math.round(Math.max(SMALLEST_SCREEN, Math.min(height * ASPECT, width * SIDE_SCREEN_SHARE))),
    height: Math.round(height),
  };
  const right = screen.x + screen.width;
  const below = stageY - screen.y - screen.height - HEAD_ROOM;
  const isClear = below >= singerSize || centerX - singerSize * SINGER_REACH > right;
  const singer = { x: isClear ? centerX : (right + width) / 2, size: singerSize };
  const room = Math.min(singerSize, below / SEATED_HEIGHT);
  return { screen, singer, band: room < SMALLEST_PERFORMER ? null : { size: room } };
}

/** Whether a band of this size plays under the screen instead of behind it. */
export const isBelow = (band: { size: number }, screen: Rectangle, stageY: number): boolean =>
  stageY - band.size * SEATED_HEIGHT >= screen.y + screen.height;

/** A head and what it needs around it, in the size of its owner. */
const HEAD_SIZE = 0.1;

/** Whether the player hangs in front of the face of somebody who stands here. */
export function hidesFace(screen: Rectangle | null, feet: { x: number; y: number }, size: number): boolean {
  if (!screen) return false;
  const isBeside = feet.x + size * HEAD_SIZE <= screen.x || feet.x - size * HEAD_SIZE >= screen.x + screen.width;
  return !isBeside && feet.y - size < screen.y + screen.height;
}

/** One line of words above the actions, with air around it. */
const LINE_OF_WORDS = 64;

/** Whether words above the actions stay clear of the player. */
export const hasRoomForWords = ({ usable }: Layout, screen: Rectangle | null): boolean =>
  screen === null || usable - screen.y - screen.height >= LINE_OF_WORDS;

/** The largest 16:9 rectangle; a very narrow one becomes taller than 16:9. */
function fit(centerX: number, top: number, maximumWidth: number, maximumHeight: number, isFullBleed: boolean): Rectangle {
  const width = isFullBleed ? maximumWidth : Math.min(maximumWidth, maximumHeight * ASPECT);
  const height = Math.max(SMALLEST_SCREEN, width / ASPECT);
  return { x: Math.round(centerX - width / 2), y: top, width: Math.round(width), height: Math.round(height) };
}
