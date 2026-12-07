/// <reference lib="webworker" />
// The render worker: builds every keyframe of the story once (about half a second of work that
// must not block the page), then draws whatever frame the page asks for into the canvas it
// transferred (OffscreenCanvas, WebGL2, one draw call per frame).
import type {Keyframe, Label, TileRenderer} from './engine';
import './gl.js';
import glyphs from './glyphs.json';
import type {FrameRequest, FromWorker, Theme, ToWorker} from './protocol';
import './storyboard.js';

// Lucide icons, already converted into pills by scripts/build-stage-assets.mjs (a worker has no
// SVG geometry API); read by glyphPrims() when the keyframes are built
globalThis.GLYPHS = glyphs as Record<string, unknown[]>;

const scope = self as unknown as DedicatedWorkerGlobalScope;
const post = (m: FromWorker) => scope.postMessage(m);

let canvas: OffscreenCanvas | null = null;
let renderer: TileRenderer | null = null;
let kfs: Keyframe[] = [];
let nSlots = 0;
let index = new Map<string, number>();
let lastLabels = '';
let lastTime = 0;

function init(c: OffscreenCanvas, width: number, height: number, theme: Theme) {
  canvas = c;
  canvas.width = width;
  canvas.height = height;
  try {
    renderer = TileGL.create(canvas, {clear: [0, 0, 0, 0]});
  } catch (e) {
    post({type: 'fail', reason: String(e)});
    return;
  }
  if (!renderer) {
    post({type: 'fail', reason: 'no WebGL2 in workers'});
    return;
  }
  renderer.gl.canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    post({type: 'fail', reason: 'context lost'});
  });
  const t0 = performance.now();
  kfs = Storyboard.buildKeyframes();
  nSlots = Storyboard.assignSlots(kfs);
  Storyboard.applyTheme(kfs, theme);
  index = new Map(kfs.map((k, i) => [k.name, i]));
  post({
    type: 'ready',
    names: kfs.map(k => k.name),
    ms: Math.round(performance.now() - t0),
  });
}

const labelKey = (labels: Label[]) =>
  labels.map(l => `${l.text}@${l.x},${l.y}:${l.o.toFixed(2)}`).join('|');

function draw(m: FrameRequest) {
  if (!renderer) return;
  const a = index.get(m.a),
    b = index.get(m.b);
  if (a === undefined || b === undefined) return;
  // the pointer springs integrate over the time since the last drawn frame (the page skips
  // frames at rest and while a frame is in flight)
  const dt = Math.min(
    0.05,
    Math.max(0.001, lastTime ? m.time - lastTime : m.dt),
  );
  lastTime = m.time;
  let fr = Storyboard.frameBetween(kfs, nSlots, a, b, m.f, m.time, m.ambient);
  fr = Storyboard.interact(fr, m.pointer, m.ripples, m.time, dt, m.interaction);
  renderer.draw(fr.tiles, Storyboard.tileGeom);
  const key = labelKey(fr.labels);
  const changed = key !== lastLabels;
  lastLabels = key;
  // at rest, some keyframes keep moving on their own (packets along links)
  const alive = m.ambient && fr.tiles.some(t => t.st.amb || t.st.flow);
  post({type: 'drawn', labels: changed ? fr.labels : null, alive});
}

scope.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  if (m.type === 'init') init(m.canvas, m.width, m.height, m.theme);
  else if (m.type === 'theme') {
    // recolor the keyframes in place; the page sends a new frame right after, labels included
    if (kfs.length) Storyboard.applyTheme(kfs, m.theme);
    lastLabels = '';
  } else if (m.type === 'resize') {
    // resizing clears the canvas, the page sends a new frame right after
    if (canvas && (canvas.width !== m.width || canvas.height !== m.height)) {
      canvas.width = m.width;
      canvas.height = m.height;
    }
  } else draw(m);
};
