// The stage: one sticky canvas that tells the whole story while the page scrolls.
//
// The page owns the timeline. Every keyframe of the engine is anchored to the copy: the first
// keyframe of a section to the section itself, later keyframes of the same section to their beat
// in the copy ([data-stop]). Scrolling only picks the target: a keyframe becomes the target when
// its anchor passes the trigger line, a little below the middle of the viewport. The stage then
// plays the morph over time at a steady pace, like the storyboard, never scrubbed by the scroll
// position: no frozen half-way states, no speed that depends on the scroll wheel. Scrolling back
// during a morph plays it backwards from where it is; a target further away waits for the running
// morph, which then finishes faster; then the stage morphs straight to it. The products section
// has its own clock (one product every few seconds, previous/next, dots, pause) that picks the
// target the same way.
//
// Rendering happens in a worker (src/frontpage-flow/engine/worker.ts) on an OffscreenCanvas, so
// building the keyframes and interpolating about 2,000 tiles never blocks scrolling. Without a
// worker, OffscreenCanvas or WebGL2 (and with prefers-reduced-motion) the stage shows the
// keyframe stills (public/stills/) instead and crossfades between them.
import type {BoardPoint, Label, Ripple} from '~/frontpage-flow/engine/engine';
import type {
  FromWorker,
  Theme,
  ToWorker,
} from '~/frontpage-flow/engine/protocol';

// ---------- tuning ----------
const MORPH = 1.3; // seconds per morph between story keyframes (the storyboard's pace)
const PRODUCT_MORPH = 1.0; // seconds per morph between two products
const RUSH = 2.5; // speed-up of a running morph when a newer target waits
const TRIGGER = 0.68; // the trigger line, as a share of the viewport height (desktop)
const HYSTERESIS = 24; // px an anchor must pass the trigger line, so the target never flickers
const TICKS = 0.6; // share of a single-keyframe section over which its checklist ticks off
const PRODUCT_HOLD = 2400; // ms a product stays before the next one
const RIPPLE_LIFE = 1.1; // seconds, as in the engine
const SETTLE = 0.9; // seconds the pointer springs need to come to rest

// ---------- helpers ----------
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (e0: number, e1: number, x: number) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const interactive = (name: string) =>
  name === 'logo' || name === 'finale' || name.startsWith('product-');
const docTop = (el: Element) => el.getBoundingClientRect().top + window.scrollY;

// ---------- DOM ----------
const stage = document.querySelector<HTMLElement>('[data-stage]');
if (stage) start(stage);

interface Section {
  el: HTMLElement;
  id: string;
  names: string[];
  clock: boolean;
  beats: HTMLElement[];
  timeline: boolean;
  beatState: string;
}
interface Stop {
  section: Section;
  /** keyframe name; empty for the products' clock stop */
  name: string;
  /** index of the stop inside its section */
  local: number;
  anchor: HTMLElement;
  y: number;
  /** px from the top of the viewport where this stop's anchor triggers it (0: the trigger line) */
  trig: number;
}

function start(stage: HTMLElement) {
  const canvas = stage.querySelector<HTMLCanvasElement>('canvas')!;
  const labelLayer = stage.querySelector<SVGSVGElement>('[data-labels]')!;
  const stillSvg = stage.querySelector<HTMLElement>('[data-still-svg]')!;
  const pause = stage.querySelector<HTMLButtonElement>('[data-pause]');
  // two image layers for crossfading stills, created on demand (no requests while the canvas runs)
  const stillImgs = [0, 1].map(() => {
    const img = document.createElement('img');
    img.alt = '';
    img.decoding = 'async';
    return img;
  });
  let stillMounted = false;
  const railLinks = Array.from(
    document.querySelectorAll<HTMLAnchorElement>('[data-rail] a'),
  );
  const progress = Array.from(
    document.querySelectorAll<HTMLElement>('[data-progress] i'),
  );

  const sections: Section[] = Array.from(
    document.querySelectorAll<HTMLElement>('section[data-scene]'),
  ).map(el => {
    const beats = Array.from(el.querySelectorAll<HTMLElement>('[data-beat]'));
    const names = (el.dataset['scene'] ?? '').split(/\s+/).filter(Boolean);
    return {
      el,
      id: el.id,
      names,
      clock: el.hasAttribute('data-clock'),
      beats,
      timeline: names.length > 1 && !el.hasAttribute('data-clock'),
      beatState: '',
    };
  });
  const stops: Stop[] = [];
  for (const s of sections) {
    if (s.clock)
      stops.push({section: s, name: '', local: 0, anchor: s.el, y: 0, trig: 0});
    else
      s.names.forEach((name, i) => {
        const anchor =
          i === 0
            ? s.el
            : (s.el.querySelector<HTMLElement>(`[data-stop="${name}"]`) ??
              s.el);
        stops.push({section: s, name, local: i, anchor, y: 0, trig: 0});
      });
  }
  const productSection = sections.find(s => s.clock);
  const products = productSection?.names ?? [];

  // ---------- mode ----------
  // below 1000 px there is no stage (Stage.astro): the sections show their pictures, the worker
  // waits until the window is wide enough
  const wide = window.matchMedia('(min-width: 1000px)');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const canWorker =
    typeof Worker !== 'undefined' &&
    'transferControlToOffscreen' in canvas &&
    (navigator.hardwareConcurrency || 4) > 2;
  let mode: 'gl' | 'still' = !reduced.matches && canWorker ? 'gl' : 'still';
  let worker: Worker | null = null;
  let ready = false;
  let live = false; // the canvas shows a frame
  let busy = false; // a frame is on its way to the worker
  let alive = false; // the current frame moves at rest
  let lastSent = '';
  let lastPost = 0;

  // ---------- geometry ----------
  let readLine = 0;
  let triggerLine = 0;
  let viewH = window.innerHeight;
  function measure() {
    viewH = window.innerHeight;
    const header =
      document.querySelector('header.header')?.getBoundingClientRect().height ??
      0;
    readLine = viewH * 0.5;
    triggerLine = viewH * TRIGGER;
    for (const s of stops) s.y = docTop(s.anchor);
    // the hero has no stage: the stage scrolls in with the first step showing the cube. The first
    // step's picture only takes over once the stage is mostly on screen
    const entry = stops[1];
    if (entry) entry.trig = header + viewH * 0.22;
    if (mode === 'gl' && worker && wide.matches) {
      const {width, height} = canvasSize();
      if (width !== sizeW || height !== sizeH) {
        sizeW = width;
        sizeH = height;
        const msg: ToWorker = {type: 'resize', width, height};
        worker.postMessage(msg);
        lastSent = '';
      }
    }
  }
  // device px of the canvas: at most 2x, 1.5x on small CPUs
  let sizeW = 0,
    sizeH = 0;
  function canvasSize() {
    const r = stage.getBoundingClientRect(),
      dpr = Math.min(
        window.devicePixelRatio || 1,
        (navigator.hardwareConcurrency || 4) <= 4 ? 1.5 : 2,
      );
    return {
      width: Math.max(1, Math.round(r.width * dpr)),
      height: Math.max(1, Math.round(r.height * dpr)),
    };
  }

  // ---------- scroll position ----------
  const readNow = () => window.scrollY + readLine;
  // the stop under the reading line and how far the line is through it (rail, beats)
  function locate(pos: number) {
    let i = 0;
    while (i + 1 < stops.length && pos >= stops[i + 1]!.y) i++;
    const y0 = stops[i]!.y,
      next = stops[i + 1];
    return {i, v: next ? clamp01((pos - y0) / Math.max(1, next.y - y0)) : 0};
  }
  // the target stop: the last one whose anchor passed the trigger line (with hysteresis)
  let target = 0;
  const passed = (k: number, h: number) =>
    window.scrollY + (stops[k]!.trig || triggerLine) > stops[k]!.y + h;
  function retarget(snap: boolean) {
    const h = snap ? 0 : HYSTERESIS;
    while (target + 1 < stops.length && passed(target + 1, h)) target++;
    while (target > 0 && !passed(target, -h)) target--;
  }

  // ---------- products clock ----------
  const productName = (k: number) => products[k] ?? products[0] ?? 'logo';
  const clock = {
    cur: 0,
    shown: -1,
    holdUntil: 0,
    hover: 0,
    paused: false,
    active: false,
  };
  const autoplay = () => !reduced.matches && !clock.paused && clock.hover === 0;
  function go(j: number) {
    const n = products.length;
    if (!n) return;
    clock.cur = ((j % n) + n) % n;
    clock.shown = -1; // the hold starts again once the stage arrives
    wake();
  }

  // ---------- the player: plays the morph from keyframe a to b over time ----------
  // p runs from 0 (at a) to 1 (at b); at rest a === b. Story order decides the direction of travel.
  const order = new Map<string, number>();
  for (const st of stops)
    (st.section.clock ? products : [st.name]).forEach(
      n => order.has(n) || order.set(n, order.size),
    );
  const ord = (n: string) => order.get(n) ?? 0;
  const player = {a: 'logo', b: 'logo', p: 0, dur: MORPH};
  const stopName = (st: Stop) =>
    st.section.clock ? productName(clock.cur) : st.name;
  function steer(goal: string, dt: number) {
    if (player.a === player.b) {
      if (goal === player.a) return;
      player.b = goal;
      player.p = 0;
      player.dur =
        products.includes(player.a) && products.includes(goal)
          ? PRODUCT_MORPH
          : MORPH;
    }
    const step = dt / player.dur;
    const forward = Math.sign(ord(player.b) - ord(player.a)) || 1;
    if (goal === player.b) player.p += step;
    else if (goal === player.a)
      player.p -= step; // back where it came from: the same morph, backwards
    else if (Math.sign(ord(goal) - ord(player.a)) === forward)
      player.p += step * RUSH; // further on: finish quickly
    else player.p -= step * RUSH; // further back: return quickly, then go on from there
    if (player.p >= 1) {
      player.a = player.b;
      player.p = 0;
    } else if (player.p <= 0) {
      player.b = player.a;
      player.p = 0;
    }
  }

  // ---------- pointer ----------
  const FAR = {x: -1e4, y: -1e4};
  let pointer: BoardPoint = FAR;
  let ripples: Ripple[] = [];
  let interactUntil = 0;
  let strength = 0;
  const board = (e: MouseEvent): BoardPoint => {
    const r = stage.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * 1000,
      y: ((e.clientY - r.top) / r.height) * 1000,
    };
  };
  // the previous/next buttons and the dots the engine draws under each product, and the product
  // itself (its symbol, name and caption), which opens its docs
  function productHit(p: BoardPoint): number | 'prev' | 'next' | 'open' | null {
    if (!clock.active) return null;
    if (Math.abs(p.y - 860) < 28 && Math.abs(p.x - 244) < 28) return 'prev';
    if (Math.abs(p.y - 860) < 28 && Math.abs(p.x - 756) < 28) return 'next';
    if (Math.abs(p.y - 860) < 16 && p.x > 275 && p.x < 725)
      return Math.max(
        0,
        Math.min(products.length - 1, Math.round((p.x - 290) / 30)),
      );
    if (p.y > 140 && p.y < 810 && p.x > 150 && p.x < 850) return 'open';
    return null;
  }
  // a press on the pause button belongs to the button, not to the tiles under it
  const onPause = (e: Event) =>
    !!pause && e.target instanceof Node && pause.contains(e.target);
  stage.addEventListener('pointermove', e => {
    pointer = board(e);
    interactUntil = performance.now() + SETTLE * 1000;
    stage.classList.toggle('is-pointing', productHit(pointer) !== null);
    wake();
  });
  stage.addEventListener('pointerleave', () => {
    pointer = FAR;
    interactUntil = performance.now() + SETTLE * 1000;
    wake();
  });
  stage.addEventListener('pointerdown', e => {
    if (onPause(e)) return;
    const p = board(e),
      hit = productHit(p);
    if (hit === 'prev') go(clock.cur - 1);
    else if (hit === 'next') go(clock.cur + 1);
    else if (typeof hit === 'number') go(hit);
    else if (hit === 'open') return;
    else if (strength > 0.2 && mode === 'gl') {
      ripples.push({x: p.x, y: p.y, t: performance.now() / 1000});
      if (ripples.length > 3) ripples.shift();
      interactUntil = performance.now() + (RIPPLE_LIFE + SETTLE) * 1000;
      wake();
    }
  });
  // a click, not pointerdown, so a drag or a scroll that starts on the stage opens nothing
  stage.addEventListener('click', e => {
    if (onPause(e)) return;
    const href =
      productHit(board(e)) === 'open'
        ? items[clock.cur]?.getAttribute('href')
        : null;
    if (!href) return;
    if (e.metaKey || e.ctrlKey) window.open(href, '_blank', 'noopener');
    else location.assign(href);
  });

  // ---------- product list in the copy ----------
  const items = Array.from(
    document.querySelectorAll<HTMLElement>('[data-product]'),
  );
  items.forEach((item, i) => {
    // pointing at or focusing a product shows it on the stage; the link itself goes to the docs.
    // Only real movement counts: scrolling the list under a resting pointer changes nothing.
    item.addEventListener('pointermove', e => {
      if ((e.movementX || e.movementY) && i !== clock.cur) go(i);
    });
    item.addEventListener('focus', () => go(i));
  });
  // WCAG 2.2.2: the sequence holds while the pointer is on the stage or the list and while a control has focus
  const holders: Element[] = [
    stage,
    ...(productSection
      ? [
          productSection.el.querySelector('[data-products-list]') ??
            productSection.el,
        ]
      : []),
  ];
  for (const h of holders) {
    h.addEventListener('pointerenter', () => clock.hover++);
    h.addEventListener('pointerleave', () => {
      clock.hover = Math.max(0, clock.hover - 1);
      clock.holdUntil = Math.max(
        clock.holdUntil,
        performance.now() + PRODUCT_HOLD / 2,
      );
      wake();
    });
  }
  productSection?.el.addEventListener('focusin', () => clock.hover++);
  productSection?.el.addEventListener('focusout', () => {
    clock.hover = Math.max(0, clock.hover - 1);
    wake();
  });
  // and stops with the pause button until the visitor plays it again (touch screens have no hover)
  pause?.addEventListener('click', () => {
    clock.paused = !clock.paused;
    pause.setAttribute('aria-pressed', String(clock.paused));
    if (!clock.paused)
      clock.holdUntil = Math.max(
        clock.holdUntil,
        performance.now() + PRODUCT_HOLD / 2,
      );
    wake();
  });
  if (pause) {
    pause.hidden = reduced.matches;
    reduced.addEventListener('change', () => (pause.hidden = reduced.matches));
  }
  let shownProduct = -1;
  function updateProductsUi() {
    const cur = clock.cur;
    if (cur === shownProduct) return;
    shownProduct = cur;
    items.forEach((it, i) =>
      i === cur
        ? it.setAttribute('aria-current', 'true')
        : it.removeAttribute('aria-current'),
    );
  }
  document.addEventListener('keydown', e => {
    if (!clock.active || e.altKey || e.metaKey || e.ctrlKey) return;
    const t = e.target as HTMLElement | null;
    if (
      t &&
      (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
    )
      return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      go(clock.cur + (e.key === 'ArrowRight' ? 1 : -1));
      e.preventDefault();
    }
  });

  // ---------- copy: rail, progress and beats ----------
  let shownSection = -1;
  function updateCopy(ti: number) {
    const cur = stops[ti]!.section,
      ci = sections.indexOf(cur);
    const {i, v} = locate(readNow());
    if (ci !== shownSection) {
      shownSection = ci;
      railLinks.forEach((a, k) =>
        k === ci
          ? a.setAttribute('aria-current', 'step')
          : a.removeAttribute('aria-current'),
      );
      stage.dataset['at'] = cur.id;
    }
    // section progress for the rail line and the segmented bar on small screens
    const secStops = stops.filter(s => s.section === cur),
      first = secStops[0]!,
      after = stops[stops.indexOf(secStops[secStops.length - 1]!) + 1];
    const pos = readNow(),
      sp = after
        ? clamp01((pos - first.y) / Math.max(1, after.y - first.y))
        : 1;
    progress.forEach((el, k) =>
      el.style.setProperty(
        '--p',
        k < ci ? '1' : k === ci ? sp.toFixed(3) : '0',
      ),
    );
    railLinks.forEach((a, k) =>
      a.style.setProperty('--p', k < ci ? '1' : k === ci ? sp.toFixed(3) : '0'),
    );
    sections.forEach((s, k) => {
      if (!s.beats.length) return;
      const n = s.beats.length;
      let active = -1,
        done = -1;
      // without the stage the pictures show every sub-step at once
      if (k < ci || !wide.matches) done = n - 1;
      else if (k === ci) {
        // sub-steps: one beat per keyframe, active while the stage morphs into its picture and
        // ticked once it arrived; a checklist: the beats tick off while the reading line moves
        // through the section. Either way the list ends fully ticked.
        if (s.timeline) active = stops[ti]!.local;
        else
          active =
            stops[i]!.section === s
              ? Math.min(n - 1, Math.floor((v / TICKS) * n))
              : 0;
        done = active - 1;
        if (s.timeline && player.a === player.b && player.a === stops[ti]!.name)
          done = active;
        if (!s.timeline && stops[i]!.section === s && v >= TICKS)
          done = active = n - 1;
      }
      const state = `${active}:${done}`;
      if (state === s.beatState) return;
      s.beatState = state;
      s.beats.forEach(
        (b, j) =>
          (b.dataset['state'] =
            j <= done ? 'done' : j === active ? 'active' : 'todo'),
      );
    });
  }

  // ---------- theme ----------
  // Starlight keeps <html data-theme> on the theme in effect, also while the visitor's choice is auto
  const themeNow = (): Theme =>
    document.documentElement.dataset['theme'] === 'light' ? 'light' : 'dark';
  let theme = themeNow();
  new MutationObserver(() => {
    const next = themeNow();
    if (next === theme) return;
    theme = next;
    if (worker) {
      const msg: ToWorker = {type: 'theme', theme};
      worker.postMessage(msg);
    }
    lastSent = '';
    // reload the still in the new palette
    const name = still;
    still = '';
    if (wide.matches && (mode === 'still' || !live)) showStill(name);
    wake();
  }).observe(document.documentElement, {attributeFilter: ['data-theme']});

  // ---------- stills ----------
  let still = 'logo';
  let front = -1; // index into stillImgs, -1: the inline SVG of the cube
  function showStill(name: string) {
    if (name === still) return;
    still = name;
    if (name === 'logo') {
      stillSvg.classList.add('on');
      stillImgs.forEach(im => im.classList.remove('on'));
      front = -1;
      return;
    }
    if (!stillMounted) {
      stillSvg.after(...stillImgs);
      stillMounted = true;
    }
    const back = front === 0 ? 1 : 0,
      img = stillImgs[back]!;
    const src =
      theme === 'dark' ? `/stills/dark/${name}.webp` : `/stills/${name}.webp`;
    const reveal = () => {
      if (still !== name) return;
      img.classList.add('on');
      stillImgs.forEach((im, k) => k !== back && im.classList.remove('on'));
      stillSvg.classList.remove('on');
      front = back;
    };
    if (img.getAttribute('src') === src && img.complete) reveal();
    else {
      img.onload = reveal;
      img.src = src;
    }
  }

  // ---------- labels ----------
  const NS = 'http://www.w3.org/2000/svg';
  function drawLabels(labels: Label[]) {
    labelLayer.replaceChildren(
      ...labels.map(l => {
        const t = document.createElementNS(NS, 'text');
        t.setAttribute('x', String(l.x));
        t.setAttribute('y', String(l.y));
        t.setAttribute('font-size', String(l.size));
        t.setAttribute('font-weight', String(l.weight));
        t.setAttribute('fill', l.color);
        t.setAttribute('text-anchor', l.anchor);
        t.setAttribute('class', `l-${l.font}`);
        if (l.o < 1) t.setAttribute('opacity', l.o.toFixed(3));
        t.textContent = l.text;
        return t;
      }),
    );
  }

  // ---------- worker ----------
  function startWorker() {
    try {
      // Vite only bundles a worker from a relative URL literal, not from the ~/ alias
      worker = new Worker(
        new URL('../../frontpage-flow/engine/worker.ts', import.meta.url),
        {type: 'module'},
      );
    } catch {
      toStill();
      return;
    }
    const off = canvas.transferControlToOffscreen();
    const {width, height} = canvasSize();
    sizeW = width;
    sizeH = height;
    const init: ToWorker = {type: 'init', canvas: off, width, height, theme};
    worker.postMessage(init, [off]);
    worker.onmessage = (e: MessageEvent<FromWorker>) => {
      const m = e.data;
      if (m.type === 'ready') {
        ready = true;
        measure();
        wake();
      } else if (m.type === 'fail') toStill();
      else {
        busy = false;
        alive = m.alive;
        if (m.labels) drawLabels(m.labels);
        if (!live) {
          live = true;
          stage.classList.add('is-live');
        }
        wake();
      }
    };
    worker.onerror = () => toStill();
  }
  function toStill() {
    mode = 'still';
    worker?.terminate();
    worker = null;
    live = false;
    stage.classList.remove('is-live');
    labelLayer.replaceChildren();
    lastSent = '';
    wake();
  }
  reduced.addEventListener('change', () => reduced.matches && toStill());

  // ---------- the loop ----------
  let raf = 0,
    last = 0,
    holdTimer = 0,
    visible = true;
  function wake() {
    if (!raf) raf = requestAnimationFrame(tick);
  }
  function tick(now: number) {
    raf = 0;
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 1 / 60);
    last = now;

    // scroll picks the target; the products' clock picks the product while that section is the target
    retarget(false);
    const T = stops[target]!;
    const shown = wide.matches;
    clock.active = T.section.clock && shown;
    const goal = stopName(T);
    if (mode === 'still' || !shown) {
      player.a = player.b = goal;
      player.p = 0;
    } else steer(goal, dt);
    const settled = player.a === player.b;
    if (
      clock.active &&
      settled &&
      player.a === productName(clock.cur) &&
      clock.shown !== clock.cur
    ) {
      clock.shown = clock.cur;
      clock.holdUntil = now + PRODUCT_HOLD;
    }
    if (
      clock.active &&
      settled &&
      clock.shown === clock.cur &&
      autoplay() &&
      now >= clock.holdUntil &&
      products.length
    )
      go(clock.cur + 1);

    const a = player.a,
      b = player.b,
      ff = settled ? 0 : player.p;
    strength =
      (interactive(a) ? 1 - smooth(0, 0.35, ff) : 0) +
      (interactive(b) ? smooth(0.65, 1, ff) : 0);
    stage.classList.toggle('is-products', clock.active);

    updateCopy(target);
    updateProductsUi();

    let again = !settled || player.a !== goal;
    ripples = ripples.filter(r => now / 1000 - r.t < RIPPLE_LIFE);

    if (mode === 'gl' && shown) {
      const pointing = now < interactUntil || ripples.length > 0;
      const key = `${a}|${b}|${ff.toFixed(4)}|${strength.toFixed(3)}|${Math.round(pointer.x)},${Math.round(pointer.y)}`;
      const animate = pointing || (alive && visible);
      again = again || pointing || (alive && visible) || busy;
      // at rest only the packets move: 30 frames per second are plenty
      const due =
        key !== lastSent || (animate && (pointing || now - lastPost > 32));
      if (ready && !busy && due) {
        const msg: ToWorker = {
          type: 'frame',
          a,
          b,
          f: ff,
          time: now / 1000,
          dt,
          ambient: true,
          pointer,
          ripples,
          interaction: strength,
        };
        worker?.postMessage(msg);
        busy = true;
        lastSent = key;
        lastPost = now;
      }
    }
    // the stills stand in whenever the canvas does not draw: with the animation off and while the
    // worker still builds its keyframes as the visitor already scrolls
    if (shown && (mode === 'still' || !live))
      showStill(mode === 'still' ? goal : ff < 0.5 ? a : b);

    if (!again && clock.active && autoplay()) {
      clearTimeout(holdTimer);
      holdTimer = window.setTimeout(
        wake,
        Math.max(16, clock.holdUntil - now + 4),
      );
    }
    if (again && visible) wake();
  }

  // ---------- wiring ----------
  window.addEventListener('scroll', wake, {passive: true});
  window.addEventListener('resize', () => {
    measure();
    wake();
  });
  new ResizeObserver(() => {
    measure();
    wake();
  }).observe(document.body);
  new IntersectionObserver(entries => {
    visible = entries.some(e => e.isIntersecting);
    if (visible) wake();
  }).observe(stage);
  document.fonts?.ready.then(() => {
    measure();
    wake();
  });

  // a page opened further down (a link to a section) starts at rest on that section's keyframe
  measure();
  retarget(true);
  player.a = player.b = stopName(stops[target]!);
  if (mode === 'gl' && wide.matches) startWorker();
  wide.addEventListener('change', () => {
    if (wide.matches && mode === 'gl' && !worker) startWorker();
    measure();
    wake();
  });
  wake();
}
