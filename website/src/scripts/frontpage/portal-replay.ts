// Plays the portal in the hero (src/components/PortalReplay.astro): three chapters in a loop, each
// a sequence of state changes on the [data-app] element and pointer moves to [data-target]
// elements. Time only runs while the portal is on screen, the tab is visible and the visitor has
// not paused it. The markup renders STILL, the end of the first chapter: that is what shows
// without JavaScript and with reduced motion, and where the first round of the loop starts.

type Key =
  | 'page'
  | 'prod'
  | 'staging'
  | 'toast'
  | 'modal'
  | 'menu'
  | 'drawer'
  | 'activity';
type State = Partial<Record<Key, string>>;

const CHAPTERS = ['release', 'update', 'history'] as const;
type Chapter = (typeof CHAPTERS)[number];

// every duration below is multiplied by this, so the whole loop speeds up or slows down evenly
const PACE = 0.85;

const START: Record<Chapter, State> = {
  release: {
    page: 'home',
    prod: 'current',
    staging: 'current',
    toast: 'off',
    modal: 'off',
    menu: 'off',
    drawer: 'off',
    activity: '0',
  },
  update: {
    page: 'home',
    prod: 'available',
    staging: 'updated',
    toast: 'off',
    modal: 'off',
    menu: 'off',
    drawer: 'off',
    activity: '2',
  },
  history: {
    page: 'deployments',
    prod: 'updated',
    staging: 'updated',
    toast: 'off',
    modal: 'off',
    menu: 'off',
    drawer: 'off',
    activity: '2',
  },
};

const STILL: State = {...START.update, toast: 'on'};

class Aborted extends Error {}

function setup(root: HTMLElement) {
  const app = root.querySelector<HTMLElement>('[data-app]');
  const cursor = root.querySelector<SVGElement>('[data-cursor]');
  const pause = root.querySelector<HTMLButtonElement>('[data-pause]');
  if (!app || !cursor || !pause) return;

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let run = 0;
  let paused = false;
  let onScreen = false;

  const scale = () => app.getBoundingClientRect().width / app.offsetWidth || 1;
  // for browsers without tan(atan2()) in CSS
  new ResizeObserver(() => {
    const screen = app.parentElement;
    if (screen)
      app.style.setProperty(
        '--scale',
        String(screen.clientWidth / app.offsetWidth),
      );
  }).observe(app.parentElement ?? app);

  const set = (state: State) => {
    for (const [k, v] of Object.entries(state)) app.dataset[k] = v;
  };

  const playing = () => !paused && onScreen && !document.hidden;
  const parked = new Set<() => void>();
  const resume = () => {
    if (!playing()) return;
    for (const wake of parked) wake();
    parked.clear();
  };

  // time that only passes while playing; no frames are requested while it does not
  const wait = (ms: number, id: number) =>
    new Promise<void>((resolve, reject) => {
      let left = ms * PACE;
      let last = performance.now();
      const schedule = () => {
        if (playing()) requestAnimationFrame(tick);
        else
          parked.add(() => {
            last = performance.now();
            requestAnimationFrame(tick);
          });
      };
      const tick = (now: number) => {
        if (id !== run) return reject(new Aborted());
        // some browsers throttle frames instead of stopping them, so a long gap is a pause
        left -= Math.min(now - last, 100);
        last = now;
        if (left <= 0) resolve();
        else schedule();
      };
      schedule();
    });

  const target = (name: string) =>
    app.querySelector<HTMLElement>(`[data-target="${name}"]`);

  let hovered: HTMLElement | null = null;
  const point = async (name: string, ms: number, id: number) => {
    const el = target(name);
    if (!el) return;
    // a target the layout hides (the side nav on narrow screens) has no box to point at
    if (!el.getClientRects().length) {
      cursor.classList.remove('is-on');
      return wait(ms, id);
    }
    const s = scale();
    const a = app.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const x = (r.left - a.left + r.width * 0.55) / s;
    const y = (r.top - a.top + r.height * 0.55) / s;
    hovered?.classList.remove('is-hover');
    cursor.style.transitionDuration = `${ms * PACE}ms, 0.3s, 0.12s`;
    cursor.style.translate = `${x}px ${y}px`;
    cursor.classList.add('is-on');
    await wait(ms, id);
    hovered = el;
    el.classList.add('is-hover');
  };

  const click = async (name: string, id: number) => {
    const el = target(name);
    cursor.classList.add('is-down');
    el?.classList.add('is-pressed');
    await wait(140, id);
    cursor.classList.remove('is-down');
    el?.classList.remove('is-pressed');
    el?.classList.remove('is-hover');
    hovered = null;
  };

  const park = () => {
    cursor.classList.remove('is-on');
    cursor.style.transitionDuration = '0s, 0.3s, 0.12s';
    cursor.style.translate = `${app.offsetWidth * 0.62}px ${app.offsetHeight * 0.78}px`;
    hovered?.classList.remove('is-hover');
    hovered = null;
  };

  // from STILL to the start of the update chapter
  const outro = async (ms: number, id: number) => {
    await wait(ms, id);
    set({toast: 'off'});
    await wait(500, id);
  };

  const play: Record<Chapter, (id: number) => Promise<void>> = {
    async release(id) {
      await wait(1000, id);
      set({toast: 'on', prod: 'available', activity: '1'});
      await wait(900, id);
      set({staging: 'updating'});
      await wait(2200, id);
      set({staging: 'updated', activity: '2'});
      await outro(1800, id);
    },
    async update(id) {
      await point('nav-deployments', 900, id);
      await click('nav-deployments', id);
      set({page: 'deployments'});
      await wait(700, id);
      await point('prod-update', 900, id);
      await click('prod-update', id);
      set({modal: 'open'});
      await wait(800, id);
      await point('version-select', 700, id);
      await click('version-select', id);
      set({modal: 'select'});
      await wait(600, id);
      await point('option-latest', 450, id);
      await click('option-latest', id);
      set({modal: 'picked'});
      await wait(600, id);
      await point('modal-submit', 700, id);
      await click('modal-submit', id);
      set({modal: 'off', prod: 'updating'});
      await wait(2400, id);
      set({prod: 'updated'});
      await wait(1000, id);
    },
    async history(id) {
      await point('prod-menu', 800, id);
      await click('prod-menu', id);
      set({menu: 'on'});
      await wait(500, id);
      await point('menu-history', 500, id);
      await click('menu-history', id);
      set({menu: 'off', drawer: 'on'});
      cursor.classList.remove('is-on');
      await wait(3600, id);
      set({drawer: 'off'});
      await wait(700, id);
    },
  };

  const loop = async () => {
    const id = ++run;
    let chapter: Chapter = 'update';
    try {
      set(STILL);
      park();
      // the first look at the email lasts a little longer than in later rounds
      await outro(3000, id);
      for (;;) {
        set(START[chapter]);
        if (chapter === 'release') park();
        await play[chapter](id);
        chapter = CHAPTERS[(CHAPTERS.indexOf(chapter) + 1) % CHAPTERS.length]!;
      }
    } catch (e) {
      if (!(e instanceof Aborted)) throw e;
    }
  };

  const still = () => {
    run++;
    park();
    set(STILL);
  };

  const start = () => (reduced.matches ? still() : loop());

  pause.addEventListener('click', () => {
    paused = !paused;
    pause.setAttribute('aria-pressed', String(paused));
    resume();
  });

  new IntersectionObserver(entries => {
    // a jump can batch an entry from before it: the last one is the current state
    onScreen = entries[entries.length - 1]!.isIntersecting;
    resume();
  }).observe(root);

  document.addEventListener('visibilitychange', resume);

  reduced.addEventListener('change', () => {
    pause.hidden = reduced.matches;
    start();
  });

  pause.hidden = reduced.matches;
  start();
}

for (const root of document.querySelectorAll<HTMLElement>('[data-replay]'))
  setup(root);
