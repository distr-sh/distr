// Types for the tile engine's globals. storyboard.js and gl.js are plain scripts: the storyboard
// (previews/storyboard.html) loads them with <script> tags, the render worker imports them for
// their side effects. Only what the site uses is typed here.

export type Font = 'sans' | 'display' | 'mono';

/** Text on the stage, in board px (the board is 1000 x 1000). */
export interface Label {
  text: string;
  x: number;
  y: number;
  size: number;
  weight: number;
  font: Font;
  color: string;
  anchor: 'start' | 'middle' | 'end';
  /** opacity, labels fade in only when the morph is nearly at rest */
  o: number;
}

export interface Meta {
  step: string;
  beat: string;
  headline: string;
  product?: number;
}

/** A tile's 3D state (position, orientation, size, radii, color, scale, depth). */
export interface TileState {
  amb?: unknown;
  flow?: unknown;
}

export interface Tile {
  slot: number;
  st: TileState;
  color: number[];
}

export interface Keyframe {
  name: string;
  meta: Meta;
}

export interface Frame {
  tiles: Tile[];
  labels: Label[];
  key: string;
  meta: Meta;
}

export interface BoardPoint {
  x: number;
  y: number;
}

export interface Ripple extends BoardPoint {
  /** start time, seconds on the same clock as `now` in interact() */
  t: number;
}

export interface Geometry {
  m: number[];
  w: number;
  h: number;
  rr: number[];
}

export interface StoryboardApi {
  buildKeyframes(): Keyframe[];
  /** maps the stored colors for a theme ("light" restores the originals); returns unmapped colors */
  applyTheme(kfs: Keyframe[], theme: 'light' | 'dark'): string[];
  assignSlots(kfs: Keyframe[]): number;
  frame(
    kfs: Keyframe[],
    nSlots: number,
    T: number,
    time: number,
    ambientOn: boolean,
  ): Frame;
  frameBetween(
    kfs: Keyframe[],
    nSlots: number,
    a: number,
    b: number,
    f: number,
    time: number,
    ambientOn: boolean,
  ): Frame;
  interact(
    fr: Frame,
    pointer: BoardPoint,
    ripples: Ripple[],
    now: number,
    dt: number,
    k: number,
  ): Frame;
  tileGeom(st: TileState): Geometry;
}

export interface TileRenderer {
  gl: WebGL2RenderingContext;
  draw(tiles: Tile[], geom: (st: TileState) => Geometry): void;
}

export interface TileGLApi {
  create(
    canvas: HTMLCanvasElement | OffscreenCanvas,
    opts?: {clear?: number[]; preserve?: boolean},
  ): TileRenderer | null;
}

declare global {
  var Storyboard: StoryboardApi;
  var TileGL: TileGLApi;
  var GLYPHS: Record<string, unknown[]> | undefined;
}
