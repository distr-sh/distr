// Messages between the page (src/scripts/stage.ts) and the render worker (src/engine/worker.ts).
// The page owns the timeline: it turns scroll position, the products' clock and the pointer into
// "draw the morph from keyframe a to keyframe b at fraction f". The worker owns the engine: it
// builds the keyframes, interpolates the tiles and draws them into the transferred canvas.
import type {BoardPoint, Label, Ripple} from './engine';

export interface FrameRequest {
  type: 'frame';
  /** keyframe names, see buildKeyframes() in storyboard.js */
  a: string;
  b: string;
  f: number;
  /** seconds, for the ambient loops (packets on links) and the ripples */
  time: number;
  dt: number;
  ambient: boolean;
  pointer: BoardPoint;
  ripples: Ripple[];
  /** strength of the pointer glow and ripples, 0 outside the cube and the products */
  interaction: number;
}

export type Theme = 'light' | 'dark';

export type ToWorker =
  | {
      type: 'init';
      canvas: OffscreenCanvas;
      width: number;
      height: number;
      theme: Theme;
    }
  | {type: 'resize'; width: number; height: number}
  | {type: 'theme'; theme: Theme}
  | FrameRequest;

export type FromWorker =
  | {type: 'ready'; names: string[]; ms: number}
  | {type: 'fail'; reason: string}
  /** labels is null when they did not change since the last frame; alive: tiles move at rest */
  | {type: 'drawn'; labels: Label[] | null; alive: boolean};
