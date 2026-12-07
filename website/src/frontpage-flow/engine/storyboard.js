// Distr front page storyboard, draft 2.
// Builds every keyframe of the scroll story from one tile model and renders it as SVG:
// - the Distr logo is a real 3x3x3 Rubik's cube (3 layer slabs + 54 stickers) seen through an
//   orthographic camera (azimuth 45 deg, elevation -22 deg), which reproduces distr.svg
// - every other shape is a "tile": a rounded rectangle (one radius per corner) with a 3D
//   position and orientation
// - panels are built from many small fragments that sit seamless at rest and scatter into
//   rounded tiles between keyframes
// - lucide icons are converted into pill tiles (one pill per stroke segment)
// - tiles keep stable slots across keyframes, so the morph is a pure function of T
// This is a preview of the production engine (WebGL2 instancing), written for clarity.
(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';

  // ---------- math ----------
  var add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  var sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  var scl = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  var dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  var cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  var nrm = a => scl(a, 1 / Math.hypot(a[0], a[1], a[2]));
  var mix = (a, b, t) => a + (b - a) * t;
  var mix3 = (a, b, t) => [
    mix(a[0], b[0], t),
    mix(a[1], b[1], t),
    mix(a[2], b[2], t),
  ];
  var clamp01 = x => (x < 0 ? 0 : x > 1 ? 1 : x);
  var smooth = (e0, e1, x) => {
    var t = clamp01((x - e0) / (e1 - e0));
    return t * t * (3 - 2 * t);
  };
  var ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  var rad = d => (d * Math.PI) / 180;
  var cyc = (t, period) => (((t / period) % 1) + 1) % 1;

  function qFromBasis(U, W, N) {
    var m00 = U[0],
      m01 = W[0],
      m02 = N[0],
      m10 = U[1],
      m11 = W[1],
      m12 = N[1],
      m20 = U[2],
      m21 = W[2],
      m22 = N[2];
    var tr = m00 + m11 + m22,
      s;
    if (tr > 0) {
      s = Math.sqrt(tr + 1) * 2;
      return [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, 0.25 * s];
    }
    if (m00 > m11 && m00 > m22) {
      s = Math.sqrt(1 + m00 - m11 - m22) * 2;
      return [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
    }
    if (m11 > m22) {
      s = Math.sqrt(1 + m11 - m00 - m22) * 2;
      return [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s];
    }
    s = Math.sqrt(1 + m22 - m00 - m11) * 2;
    return [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
  }
  function qMul(a, b) {
    return [
      a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
      a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
      a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
      a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
    ];
  }
  var qAxis = (ax, ang) => {
    var s = Math.sin(ang / 2);
    return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(ang / 2)];
  };
  var qAxisY = ang => [0, Math.sin(ang / 2), 0, Math.cos(ang / 2)];
  function qRot(q, v) {
    var x = q[0],
      y = q[1],
      z = q[2],
      w = q[3];
    var tx = 2 * (y * v[2] - z * v[1]),
      ty = 2 * (z * v[0] - x * v[2]),
      tz = 2 * (x * v[1] - y * v[0]);
    return [
      v[0] + w * tx + (y * tz - z * ty),
      v[1] + w * ty + (z * tx - x * tz),
      v[2] + w * tz + (x * ty - y * tx),
    ];
  }
  function qSlerp(a, b, t) {
    var d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    if (d < 0) {
      d = -d;
      b = [-b[0], -b[1], -b[2], -b[3]];
    }
    var wa, wb;
    if (d > 0.9995) {
      wa = 1 - t;
      wb = t;
    } else {
      var th = Math.acos(d),
        s = Math.sin(th);
      wa = Math.sin((1 - t) * th) / s;
      wb = Math.sin(t * th) / s;
    }
    var r = [
      a[0] * wa + b[0] * wb,
      a[1] * wa + b[1] * wb,
      a[2] * wa + b[2] * wb,
      a[3] * wa + b[3] * wb,
    ];
    var l = Math.hypot(r[0], r[1], r[2], r[3]);
    return [r[0] / l, r[1] / l, r[2] / l, r[3] / l];
  }

  // ---------- camera: orthographic, matches distr.svg ----------
  var EL = rad(22);
  var D = nrm([
    Math.cos(EL) * Math.SQRT1_2,
    -Math.sin(EL),
    Math.cos(EL) * Math.SQRT1_2,
  ]); // toward viewer
  var R = nrm([Math.SQRT1_2, 0, -Math.SQRT1_2]); // screen right
  var UP = cross(D, R); // screen up
  var PX = 100; // board px per world unit; the board is 1000 x 1000
  var proj = p => [500 + PX * dot(p, R), 500 - PX * dot(p, UP)];
  var b2w = (x, y, z) =>
    add(add(scl(R, (x - 500) / PX), scl(UP, (500 - y) / PX)), scl(D, z || 0));
  var bvec = (dx, dy) => add(scl(R, dx / PX), scl(UP, -dy / PX)); // board offset as a world vector
  function qScreen(theta) {
    var c = Math.cos(theta),
      s = Math.sin(theta);
    return qFromBasis(
      sub(scl(R, c), scl(UP, s)),
      add(scl(R, s), scl(UP, c)),
      D,
    );
  }
  var Q0 = qScreen(0);

  // ---------- colors ----------
  var C = {
    ink: '#0f1a24',
    muted: '#5b6b7a',
    line: '#9fb0c0',
    panel: '#eef3f7',
    node: '#ffffff',
    fill: '#eef3f7',
    term: '#0f1b26',
    termInk: '#e6eef5',
    termMuted: '#7f93a6',
    green: '#22a06b',
    red: '#e5484d',
    amber: '#e8a33d',
    cyan: '#51c6e1',
    blue: '#3c8dcc',
    deep: '#2f6eb5',
    navy: '#174c76',
    tint: '#e6f2fb',
    ghost: '#f3f6f9',
    // white with a role, the same on screen in the light theme: onInk sits on ink and inverts with
    // it in the dark theme, onColor sits on a saturated color and stays white in every theme
    onInk: '#fffffe',
    onColor: '#fefefe',
  };
  // Atlas AI, the example vendor: its own brand on everything its customers see
  var BRAND = {mark: '#0f1a24'}; // Atlas AI's logo: neutral ink, no brand color needed
  // cube palette: colors by face direction, like the logo
  var PAL = {
    distr: {
      left: '#51c6e1',
      right: '#3c8dcc',
      down: '#2f6eb5',
      up: '#8fdcf0',
      body: '#174c76',
    },
  };
  var colCache = {};
  function col(h) {
    if (Array.isArray(h)) return h;
    return (
      colCache[h] ||
      (colCache[h] = [
        parseInt(h.slice(1, 3), 16) / 255,
        parseInt(h.slice(3, 5), 16) / 255,
        parseInt(h.slice(5, 7), 16) / 255,
      ])
    );
  }
  var toHex = c =>
    '#' +
    c
      .map(v =>
        Math.round(clamp01(v) * 255)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('');
  function shadeColor(N, pal) {
    var P = PAL[pal || 'distr'],
      nx = dot(N, R),
      ny = dot(N, UP);
    var c = mix3(col(P.left), col(P.right), smooth(-0.45, 0.45, nx));
    c = mix3(c, col(P.down), smooth(0.35, 0.8, -ny));
    return mix3(c, col(P.up), smooth(0.35, 0.8, ny));
  }

  // ---------- keyframe builders ----------
  var K = null; // keyframe being built
  var AMB = null; // ambient loop spec for the tiles built inside amb(spec, fn)
  function amb(spec, fn) {
    var prev = AMB;
    AMB = spec;
    fn();
    AMB = prev;
  }
  function kf(name, meta) {
    K = {name: name, meta: meta, els: [], labels: [], actors: {}};
    return K;
  }
  var radii = (r, w, h) =>
    (Array.isArray(r) ? r : [r || 0, r || 0, r || 0, r || 0]).map(v =>
      Math.min(v, w / 2, h / 2),
    );

  function tile(x, y, w, h, o) {
    o = o || {};
    K.els.push({
      id: o.id,
      g: o.g || 'misc',
      bx: x,
      by: y,
      st: {
        p: b2w(x, y, 0),
        q: o.rot ? qScreen(rad(o.rot)) : Q0,
        w: w / PX,
        h: h / PX,
        r: radii(o.r, w, h).map(v => v / PX),
        c: col(o.c || C.node),
        s: 1,
        shade: 0,
        z: o.z || 100,
        flow: o.flow,
        frag: !!o.frag,
        swirl: !!o.swirl,
        fixed: !!o.fixed,
        amb: o.amb !== undefined ? o.amb : AMB,
      },
    });
  }
  function pill(x1, y1, x2, y2, t, o) {
    var dx = x2 - x1,
      dy = y2 - y1;
    tile(
      (x1 + x2) / 2,
      (y1 + y2) / 2,
      Math.hypot(dx, dy) + t,
      t,
      Object.assign({}, o, {
        r: t / 2,
        rot: (Math.atan2(dy, dx) * 180) / Math.PI,
      }),
    );
  }
  function disc(x, y, d, o) {
    tile(x, y, d, d, Object.assign({}, o, {r: d / 2}));
  }
  // A box larger than a chip is built from fragments of about 40 px: they overlap by a hair at
  // rest (so the panel looks solid) and only the outer corners are rounded.
  function box(x, y, w, h, o) {
    o = o || {};
    if (o.solid || w * h < 9000 || Math.min(w, h) < 50) {
      tile(x, y, w, h, o);
      return;
    }
    var cell = o.cell || 40,
      nx = Math.max(1, Math.round(w / cell)),
      ny = Math.max(1, Math.round(h / cell));
    var cw = w / nx,
      ch = h / ny,
      lim = Math.min(nx === 1 ? cw / 2 : cw, ny === 1 ? ch / 2 : ch);
    var rr = (
        Array.isArray(o.r) ? o.r : [o.r || 0, o.r || 0, o.r || 0, o.r || 0]
      ).map(v => Math.min(v, lim)),
      ov = 0.8;
    for (var j = 0; j < ny; j++)
      for (var i = 0; i < nx; i++) {
        tile(
          x - w / 2 + cw * (i + 0.5),
          y - h / 2 + ch * (j + 0.5),
          cw + ov,
          ch + ov,
          {
            r: [
              i === 0 && j === 0 ? rr[0] : 0,
              i === nx - 1 && j === 0 ? rr[1] : 0,
              i === nx - 1 && j === ny - 1 ? rr[2] : 0,
              i === 0 && j === ny - 1 ? rr[3] : 0,
            ],
            c: o.c,
            z: o.z,
            g: 'frag',
            frag: true,
          },
        );
      }
  }
  function dashed(x, y, w, h, o) {
    var x0 = x - w / 2,
      y0 = y - h / 2,
      dash = 20,
      gap = 12,
      t = 3,
      inset = 26;
    var edge = function (ax, ay, bx, by) {
      var len = Math.hypot(bx - ax, by - ay),
        n = Math.floor((len + gap) / (dash + gap)),
        used = n * dash + (n - 1) * gap,
        s0 = (len - used) / 2;
      for (var i = 0; i < n; i++) {
        var a = (s0 + i * (dash + gap)) / len,
          b = (s0 + i * (dash + gap) + dash) / len;
        pill(
          mix(ax, bx, a),
          mix(ay, by, a),
          mix(ax, bx, b),
          mix(ay, by, b),
          t,
          {c: o.c || C.line, z: 80, g: o.g || 'dash'},
        );
      }
    };
    edge(x0 + inset, y0, x0 + w - inset, y0);
    edge(x0 + w, y0 + inset, x0 + w, y0 + h - inset);
    edge(x0 + w - inset, y0 + h, x0 + inset, y0 + h);
    edge(x0, y0 + h - inset, x0, y0 + inset);
    [
      [x0, y0, 1, 1],
      [x0 + w, y0, -1, 1],
      [x0 + w, y0 + h, -1, -1],
      [x0, y0 + h, 1, -1],
    ].forEach(function (c) {
      pill(
        c[0] + c[2] * 6,
        c[1] + c[3] * 16,
        c[0] + c[2] * 16,
        c[1] + c[3] * 6,
        t,
        {c: o.c || C.line, z: 80, g: o.g || 'dash'},
      );
    });
  }
  function arrow(x1, y1, x2, y2, o) {
    var t = o.t || 4,
      a = Math.atan2(y2 - y1, x2 - x1),
      L = 16;
    pill(x1, y1, x2, y2, t, o);
    [-0.6, 0.6].forEach(function (d) {
      pill(x2, y2, x2 - Math.cos(a + d) * L, y2 - Math.sin(a + d) * L, t, o);
    });
  }
  function chevron(x, y, o) {
    pill(x, y - 8, x + 9, y, 4, o);
    pill(x + 9, y, x, y + 8, 4, o);
  }
  function check(x, y, o) {
    pill(x, y, x + 6, y + 6, 4, o);
    pill(x + 6, y + 6, x + 17, y - 6, 4, o);
  }
  function label(text, x, y, o) {
    o = o || {};
    K.labels.push({
      text: text,
      x: x,
      y: y,
      size: o.size || 14,
      weight: o.weight || 400,
      font: o.font || 'sans',
      color: o.color || C.ink,
      anchor: o.anchor || 'start',
    });
  }

  // ---------- lucide icons as pill tiles ----------
  // In the browser the icons are converted on first use (SVG geometry API). In a worker there is
  // no DOM, so the site passes the converted pills in as globalThis.GLYPHS (src/engine/glyphs.json,
  // written by scripts/build-stage-assets.mjs from this very function).
  var glyphCache = {};
  function glyphPrims(name) {
    if (glyphCache[name]) return glyphCache[name];
    if (globalThis.GLYPHS && globalThis.GLYPHS[name])
      return (glyphCache[name] = globalThis.GLYPHS[name]);
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.style.cssText =
      'position:absolute;width:24px;height:24px;visibility:hidden;left:-100px';
    svg.innerHTML = globalThis.LUCIDE[name];
    document.body.appendChild(svg);
    var prims = [];
    svg
      .querySelectorAll('path,line,polyline,polygon,circle,rect,ellipse')
      .forEach(function (el, ei) {
        var tag = el.tagName,
          a = n => parseFloat(el.getAttribute(n) || '0');
        if (tag === 'circle') {
          prims.push({
            t: a('r') <= 1.2 ? 'dot' : 'ring',
            cx: a('cx'),
            cy: a('cy'),
            r: a('r'),
            el: ei,
            run: 0,
          });
          return;
        }
        if (tag === 'rect') {
          prims.push({
            t: 'frame',
            x: a('x'),
            y: a('y'),
            w: a('width'),
            h: a('height'),
            rx: a('rx') || a('ry'),
            el: ei,
            run: 0,
          });
          return;
        }
        var L = el.getTotalLength(),
          runs = [],
          run = [],
          prev = null;
        for (var s = 0; s <= L + 1e-6; s += 0.2) {
          var pt = el.getPointAtLength(Math.min(s, L));
          if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) > 0.6) {
            runs.push(run);
            run = [];
          }
          run.push([pt.x, pt.y]);
          prev = pt;
        }
        runs.push(run);
        runs.forEach(function (r, ri) {
          var p = rdp(r, 0.3);
          for (var i = 1; i < p.length; i++)
            prims.push({
              t: 'seg',
              x1: p[i - 1][0],
              y1: p[i - 1][1],
              x2: p[i][0],
              y2: p[i][1],
              el: ei,
              run: ri,
            });
        });
      });
    svg.remove();
    var counts = {};
    prims.forEach(p => {
      p.i = counts[p.el] || 0;
      counts[p.el] = p.i + 1;
    });
    prims.forEach(p => {
      p.n = counts[p.el];
    });
    return (glyphCache[name] = prims);
  }
  function rdp(pts, eps) {
    if (pts.length < 3) return pts;
    var a = pts[0],
      b = pts[pts.length - 1],
      dmax = 0,
      idx = 0;
    for (var i = 1; i < pts.length - 1; i++) {
      var d = segDist(pts[i], a, b);
      if (d > dmax) {
        dmax = d;
        idx = i;
      }
    }
    if (dmax > eps)
      return rdp(pts.slice(0, idx + 1), eps)
        .slice(0, -1)
        .concat(rdp(pts.slice(idx), eps));
    return [a, b];
  }
  function segDist(p, a, b) {
    var dx = b[0] - a[0],
      dy = b[1] - a[1],
      l2 = dx * dx + dy * dy;
    var t = l2 ? clamp01(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2) : 0;
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  }
  function glyph(name, x, y, size, o) {
    var k = size / 24,
      ox = x - 12 * k,
      oy = y - 12 * k,
      z = o.z || 120,
      g = o.g || 'glyph:' + name,
      bg = o.bg || C.node;
    // optional ambient animation: every pill knows its icon, element and place in the stroke
    var amb = p =>
      o.anim
        ? Object.assign(
            {
              icon: name,
              cx: x,
              cy: y,
              k: k,
              el: p.el,
              run: p.run,
              i: p.i,
              n: p.n,
              p: p,
            },
            o.anim,
          )
        : undefined;
    glyphPrims(name).forEach(function (p, i) {
      var zr = z + 0.01 * i;
      if (p.t === 'seg')
        pill(
          ox + p.x1 * k,
          oy + p.y1 * k,
          ox + p.x2 * k,
          oy + p.y2 * k,
          2 * k,
          {c: o.c, z: z + 0.6, g: g, amb: amb(p)},
        );
      else if (p.t === 'dot')
        disc(ox + p.cx * k, oy + p.cy * k, (2 * p.r + 2) * k, {
          c: o.c,
          z: z + 0.6,
          g: g,
          amb: amb(p),
        });
      else if (p.t === 'ring') {
        disc(ox + p.cx * k, oy + p.cy * k, (2 * p.r + 2) * k, {
          c: o.c,
          z: zr,
          g: g,
          amb: amb(p),
        });
        disc(ox + p.cx * k, oy + p.cy * k, (2 * p.r - 2) * k, {
          c: bg,
          z: zr + 0.005,
          g: g + ':in',
          amb: amb(p),
        });
      } else {
        var cx = ox + (p.x + p.w / 2) * k,
          cy = oy + (p.y + p.h / 2) * k;
        tile(cx, cy, (p.w + 2) * k, (p.h + 2) * k, {
          r: (p.rx + 1) * k,
          c: o.c,
          z: zr,
          g: g,
          amb: amb(p),
        });
        tile(cx, cy, (p.w - 2) * k, (p.h - 2) * k, {
          r: Math.max(p.rx - 1, 0) * k,
          c: bg,
          z: zr + 0.005,
          g: g + ':in',
          amb: amb(p),
        });
      }
    });
  }
  // Atlas AI's logo: an "A" of three pills on a rounded square in the brand color
  function brandMark(x, y, s) {
    tile(x, y, s, s, {r: s * 0.26, c: BRAND.mark, z: 120, g: 'brand-mark'});
    var t = s * 0.11,
      w = {c: C.onInk, z: 125, g: 'brand-a'};
    pill(x, y - s * 0.27, x - s * 0.2, y + s * 0.25, t, w);
    pill(x, y - s * 0.27, x + s * 0.2, y + s * 0.25, t, w);
    pill(x - s * 0.1, y + s * 0.06, x + s * 0.1, y + s * 0.06, t, w);
  }

  // ---------- the cube: per-layer slabs plus stickers, attached to an actor ----------
  var FACES = [
    {N: [0, 0, 1], U: [1, 0, 0], W: [0, 1, 0]},
    {N: [1, 0, 0], U: [0, 0, -1], W: [0, 1, 0]},
    {N: [0, 0, -1], U: [-1, 0, 0], W: [0, 1, 0]},
    {N: [-1, 0, 0], U: [0, 0, 1], W: [0, 1, 0]},
  ];
  var TOP = {N: [0, 1, 0], U: [1, 0, 0], W: [0, 0, -1]},
    BOT = {N: [0, -1, 0], U: [1, 0, 0], W: [0, 0, 1]};
  function cubeTemplates(name, n) {
    var els = [],
      h = n / 2,
      e = 0.03,
      SS = 0.76,
      SR = 0.15,
      PR = 0.22,
      HR = 0.12,
      eps = 0.012,
      BW = 0.07,
      EW = 0.2;
    var push = (id, L, kind, lp, f, w, hh, r) =>
      els.push({
        id: name + ':' + id,
        actor: name,
        L: L,
        n: n,
        kind: kind,
        lp: lp,
        lq: qFromBasis(f.U, f.W, f.N),
        // draw order: slabs from far to near (top layer first, the camera looks from below); a
        // layer's stickers come after the next nearer slab but before that slab's stickers, so a
        // twisted layer's stickers stay whole instead of being cut by the slab below them
        w: w,
        h: hh,
        r: r,
        c: col(C.blue),
        shade: kind === 'sticker' ? 1 : 0,
        zl:
          (n - 1 - L) * 4 +
          (kind === 'sticker'
            ? 1
            : kind === 'border'
              ? 0.8
              : kind === 'edge'
                ? 0.6
                : 0),
      });
    for (var L = 0; L < n; L++) {
      // the logo's middle row sits a little higher than an even spacing (measured against distr.svg)
      var yc = -h + L + 0.5 + (n === 3 && L === 1 ? 0.06 : 0);
      FACES.forEach(function (f, fi) {
        // side faces reach a little under the layer below (hides the seam between slabs) but
        // never past the top and bottom of the cube, so the silhouette corners stay round
        var ext = L > 0 ? 0.16 : 0;
        push(
          'p:' + L + ':' + fi,
          L,
          'plate',
          add(scl(f.N, h), [0, yc - ext / 2, 0]),
          f,
          n + 2 * e,
          1 + ext,
          PR,
        );
        for (var i = 0; i < n; i++) {
          var sp0 = add(add(scl(f.N, h + eps), scl(f.U, -h + i + 0.5)), [
            0,
            yc,
            0,
          ]);
          // every sticker sits on its own dark border, so stickers of neighboring layers never
          // merge where a twisted layer overlaps the next one
          push(
            'b:' + L + ':' + fi + ':' + i,
            L,
            'border',
            add(sp0, scl(f.N, -0.004)),
            f,
            SS + 2 * BW,
            SS + 2 * BW,
            SR + BW,
          );
          push('s:' + L + ':' + fi + ':' + i, L, 'sticker', sp0, f, SS, SS, SR);
        }
      });
      // A twisted layer's side face is seen almost edge-on, so its outermost sticker loses its
      // navy margin and the edge looks sharp. Each vertical edge of a slab therefore has a navy
      // column facing the camera that only appears (smoothly, per frame) when a visible face next
      // to it is turned that far: today that is the logo's middle row, nowhere else.
      [
        [-1, -1],
        [-1, 1],
        [1, -1],
        [1, 1],
      ].forEach(function (c, ci) {
        var top = yc + 0.5 - (L === n - 1 ? EW / 2 : 0),
          bot = yc - 0.5 - (L > 0 ? 0.16 : -EW / 2);
        push(
          'e:' + L + ':' + ci,
          L,
          'edge',
          [c[0] * h, (top + bot) / 2, c[1] * h],
          FACES[0],
          EW,
          top - bot,
          EW / 2,
        );
        els[els.length - 1].cs = c;
        els[els.length - 1].yc = yc;
      });
      // horizontal faces only on the outside of the cube: the top face forms the logo's top tip
      // and the bottom face carries the bottom stickers. The faces between layers are hidden
      // anyway (the gaps of the twisted layer stay open, as in the logo) and have no outer border.
      if (L === n - 1)
        push('p:' + L + ':t', L, 'hplate', [0, yc + 0.5, 0], TOP, n, n, HR);
      if (L === 0)
        push('p:' + L + ':d', L, 'hplate', [0, yc - 0.5, 0], BOT, n, n, HR);
      [
        [L === n - 1, TOP, 't'],
        [L === 0, BOT, 'd'],
      ].forEach(function (c) {
        if (!c[0]) return;
        var f = c[1];
        for (var u = 0; u < n; u++)
          for (var v = 0; v < n; v++) {
            var hp = add(
              add(scl(f.N, h + eps), scl(f.U, -h + u + 0.5)),
              scl(f.W, -h + v + 0.5),
            );
            push(
              'b:' + L + ':' + c[2] + ':' + u + v,
              L,
              'border',
              add(hp, scl(f.N, -0.004)),
              f,
              SS + 2 * BW,
              SS + 2 * BW,
              SR + BW,
            );
            push(
              's:' + L + ':' + c[2] + ':' + u + v,
              L,
              'sticker',
              hp,
              f,
              SS,
              SS,
              SR,
            );
          }
      });
    }
    return els;
  }
  var templates = {};
  function cube(name, n, P) {
    K.actors[name] = Object.assign({yaw: 0, z: 200, n: n, pal: 'distr'}, P);
    (templates[name] || (templates[name] = cubeTemplates(name, n))).forEach(
      el => K.els.push(el),
    );
  }
  function actorState(el, P) {
    var qt = qAxisY(rad((P.tw && P.tw[el.L]) || 0)),
      qy = qAxisY(rad(P.yaw || 0));
    var q = el.kind === 'edge' ? Q0 : qMul(qy, qMul(qt, el.lq)); // edge columns always face the camera
    var p = add(b2w(P.cx, P.cy, 0), scl(qRot(qy, qRot(qt, el.lp)), P.s));
    if (el.kind === 'edge') {
      var qyt = qMul(qy, qt),
        na = qRot(qyt, [el.cs[0], 0, 0]),
        nb = qRot(qyt, [0, 0, el.cs[1]]);
      var fronts = [dot(na, D), dot(nb, D)].filter(v => v > 0);
      var need = smooth(
          0.42,
          0.2,
          fronts.length ? Math.min.apply(null, fronts) : 1,
        ),
        ew = el.w * need * P.s;
      // on the outline the column sits under the stickers and widens the outline; between two
      // visible faces (columns 3 and 4 of the logo's middle row) it is drawn over the stickers'
      // edges, so the two sides get a real dark border between them
      // only between two visible faces (columns 3 and 4 of the logo's middle row); the outline
      // keeps its normal margin
      var inner = fronts.length === 2,
        hh = el.h * P.s;
      if (!inner) need = 0;
      if (inner) {
        // only across the layer's own sticker band, so it never reaches into the next row
        // seen from below, a twisted layer's front corner sits higher on screen than its stickers,
        // so the border stops a little below the band's top and never touches the row above
        p = add(
          b2w(P.cx, P.cy, 0),
          scl(
            qRot(
              qy,
              qRot(qt, [
                (el.cs[0] * el.n) / 2,
                el.yc - 0.06,
                (el.cs[1] * el.n) / 2,
              ]),
            ),
            P.s,
          ),
        );
        hh = 0.84 * dot(UP, [0, 1, 0]) * P.s;
        // behind both stickers, slightly toward the face that is seen more fully
        var thin = dot(na, D) < dot(nb, D) ? na : nb;
        p = add(p, scl(R, (dot(thin, R) < 0 ? 1 : -1) * 0.04 * P.s));
      }
      ew = el.w * need * P.s;
      var er = inner ? 0.03 * P.s : ew / 2; // nearly square ends: a clean cut, no knob
      return {
        p: p,
        q: q,
        w: ew,
        h: hh,
        r: [er, er, er, er],
        c: col(PAL[P.pal].body),
        s: need > 0.01 ? 1 : 0,
        shade: 0,
        pal: P.pal,
        z: (P.z || 200) + el.zl + (inner ? 0.1 : 0),
      };
    }
    // slabs are opaque: their faces are drawn from both sides (back faces first)
    var two = el.kind === 'plate' || el.kind === 'hplate',
      front = dot(qRot(q, [0, 0, 1]), D) > 0,
      r = el.r * P.s,
      rr = [r, r, r, r];
    if (el.kind === 'hplate') {
      // Seen from this camera a horizontal face is a flat rhombus: its corners pointing left and
      // right are very narrow and would poke out past the side faces, so they get a large radius
      // that pulls them inside the outline. The front and back corners (the logo's top and
      // bottom tips) keep the small radius. Decided per frame, so it also holds while twisting.
      rr = [
        [-1, 1],
        [1, 1],
        [1, -1],
        [-1, -1],
      ].map(function (c) {
        var o = qRot(q, [c[0], c[1], 0]),
          side = Math.abs(dot(o, R)) / Math.hypot(o[0], o[1], o[2]);
        return (el.r + (0.6 - el.r) * smooth(0.55, 0.9, side)) * P.s;
      });
    }
    var thinFace = el.kind === 'sticker' && dot(qRot(q, [0, 0, 1]), D) < 0.4;
    return {
      p: p,
      q: q,
      w: el.w * P.s,
      h: el.h * P.s,
      r: rr,
      c: el.kind === 'sticker' ? el.c : col(PAL[P.pal].body),
      s: 1,
      shade: el.shade,
      pal: P.pal,
      z: (P.z || 200) + el.zl + (two && front ? 0.5 : 0) + (thinFace ? 0.1 : 0),
      two: two,
    };
  }

  // ---------- ambient loops (only while a keyframe rests) ----------
  function tr(st, dx, dy) {
    return Object.assign({}, st, {p: add(st.p, bvec(dx, dy))});
  }
  function rotAbout(st, px, py, axis, ang) {
    var q = qAxis(axis, ang),
      pv = b2w(px, py, 0);
    return Object.assign({}, st, {
      p: add(pv, qRot(q, sub(st.p, pv))),
      q: qMul(q, st.q),
    });
  }
  function scaleAbout(st, px, py, k) {
    var pv = b2w(px, py, 0);
    return Object.assign({}, st, {
      p: add(pv, scl(sub(st.p, pv), k)),
      w: st.w * k,
      h: st.h * k,
      r: st.r.map(v => v * k),
    });
  }
  var vis = (st, v) => Object.assign({}, st, {s: st.s * v});
  var bump = (c, a, b, c2, d) => smooth(a, b, c) * (1 - smooth(c2, d, c)); // rise a..b, hold, fall c2..d
  // spin: one turn around (px, py); swing: rock around (px, py); turn: 3D turn around an in-plane
  // axis; bob: hop; sweep: slide back and forth; pulse: grow briefly; blink: dim; seq: appear
  // one after another (tile i of n)
  function ambient(st, t, ampl) {
    var a = st.amb,
      c = cyc(t + (a.ph || 0), a.period || 2.6),
      out = st,
      w = 2 * Math.PI * c;
    if (a.fx === 'spin')
      out = rotAbout(
        st,
        a.px,
        a.py,
        D,
        (-2 * Math.PI * ease(clamp01((c - 0.15) / 0.6))) / (a.div || 1),
      );
    else if (a.fx === 'swing')
      out = rotAbout(
        st,
        a.px,
        a.py,
        D,
        rad(a.deg || 14) *
          Math.sin(w * (a.freq || 1)) *
          (a.env ? (c < 0.5 ? Math.sin(2 * Math.PI * c) : 0) : 1),
      );
    else if (a.fx === 'turn')
      out = rotAbout(
        st,
        a.px,
        a.py,
        nrm(bvec(a.ax == null ? 1 : a.ax, a.ay || 0)),
        rad(a.deg || 60) * Math.sin(w),
      );
    else if (a.fx === 'bob')
      out = tr(st, 0, -(a.dy || 10) * Math.pow(Math.max(0, Math.sin(w)), 2));
    else if (a.fx === 'sweep')
      out = tr(st, (a.dx || 0) * Math.sin(w), (a.dy || 0) * Math.sin(w));
    else if (a.fx === 'pulse')
      out = scaleAbout(
        st,
        a.px,
        a.py,
        1 + (a.k || 0.1) * bump(c, 0.1, 0.25, 0.35, 0.55),
      );
    else if (a.fx === 'blink')
      out = vis(st, c < (a.duty || 0.5) ? 1 : a.low == null ? 0.5 : a.low);
    else if (a.fx === 'seq')
      out = vis(
        st,
        clamp01(clamp01((c - 0.05) / 0.55) * a.n - a.i) *
          (1 - smooth(0.88, 0.97, c)),
      );
    if (ampl >= 1) return out;
    // blend toward the rest state when a morph starts
    return Object.assign({}, out, {
      p: mix3(st.p, out.p, ampl),
      q: qSlerp(st.q, out.q, ampl),
      w: mix(st.w, out.w, ampl),
      h: mix(st.h, out.h, ampl),
      s: mix(st.s, out.s, ampl),
    });
  }

  // ---------- hero: one high-fidelity symbol per product, built from tiles ----------
  // Source drawings for the hero mosaics (see mosaic() below): flat, multi-tone shapes in the logo's blues with navy drop shadows (the same depth as the
  // cube's slabs). All symbol tiles share one pool, so every symbol morphs into the next.
  var SY = {
    navy: '#174c76',
    deep: '#2f6eb5',
    blue: '#3c8dcc',
    cyan: '#51c6e1',
    light: '#bfe8f4',
    pale: '#e6f2fb',
    white: '#ffffff',
    term: '#0f1b26',
    gray: '#33475a',
    green: '#22a06b',
    red: '#e5484d',
    amber: '#e8a33d',
  };
  function sr(x, y, w, h, r, c, z, o) {
    tile(x, y, w, h, Object.assign({r: r, c: c, z: z || 110, g: 'sym'}, o));
  }
  function slab(x, y, w, h, r, c, z) {
    sr(x, y + 10, w, h, r, SY.navy, (z || 110) - 5);
    sr(x, y, w, h, r, c, z || 110);
  }
  function sp(x1, y1, x2, y2, t, c, z, o) {
    pill(x1, y1, x2, y2, t, Object.assign({c: c, z: z || 120, g: 'sym'}, o));
  }
  function sd(x, y, d, c, z, o) {
    disc(x, y, d, Object.assign({c: c, z: z || 120, g: 'sym'}, o));
  }
  function arcPills(cx, cy, r0, a0, a1, n, t, c, z) {
    // pills along a circle, angles in degrees (0 = right, 90 = down)
    for (var i = 0; i < n; i++) {
      var u = rad(a0 + ((a1 - a0) * i) / n),
        v = rad(a0 + ((a1 - a0) * (i + 1)) / n);
      sp(
        cx + r0 * Math.cos(u),
        cy + r0 * Math.sin(u),
        cx + r0 * Math.cos(v),
        cy + r0 * Math.sin(v),
        t,
        c,
        z,
      );
    }
  }
  function head(cx, cy, r0, ang, t, c, z) {
    // arrowhead at angle ang on a circle, pointing clockwise
    var a = rad(ang),
      px = cx + r0 * Math.cos(a),
      py = cy + r0 * Math.sin(a),
      tx = -Math.sin(a),
      ty = Math.cos(a),
      nx = Math.cos(a),
      ny = Math.sin(a);
    sp(px + tx * 36, py + ty * 36, px + nx * 36, py + ny * 36, t, c, z);
    sp(px + tx * 36, py + ty * 36, px - nx * 36, py - ny * 36, t, c, z);
  }
  function check2(x, y, k, t, c, z, seq) {
    // a check mark of two pills; seq = [index, count] for draw-in
    var o = seq
      ? {amb: {fx: 'seq', i: seq[0], n: seq[1], period: seq[2] || 3}}
      : undefined;
    sp(x - 16 * k, y, x - 4 * k, y + 12 * k, t, c, z, o);
    sp(
      x - 4 * k,
      y + 12 * k,
      x + 18 * k,
      y - 12 * k,
      t,
      c,
      z,
      seq
        ? {amb: {fx: 'seq', i: seq[0] + 0.5, n: seq[1], period: seq[2] || 3}}
        : undefined,
    );
  }
  var SYMBOLS = {
    // three servers (one bar and one status light each) under a controller's cog
    controllers: function (cx, cy) {
      for (var i = 0; i < 3; i++) {
        var y = cy - 90 + i * 110;
        slab(cx - 20, y, 380, 86, 20, i === 1 ? SY.blue : SY.deep);
        sp(cx - 170, y, cx + 40, y, 24, SY.light, 120);
        sd(cx + 130, y, 30, SY.green, 125);
      }
      var cog = (dy, c, z) => {
        sd(cx + 185, cy - 205 + dy, 104, c, z);
        for (var k = 0; k < 6; k++) {
          var a = (k * Math.PI) / 3 + Math.PI / 6;
          sp(
            cx + 185 + Math.cos(a) * 42,
            cy - 205 + dy + Math.sin(a) * 42,
            cx + 185 + Math.cos(a) * 52,
            cy - 205 + dy + Math.sin(a) * 52,
            30,
            c,
            z,
          );
        }
      };
      cog(10, SY.navy, 124);
      cog(0, SY.cyan, 126);
      sd(cx + 185, cy - 205, 38, SY.white, 130);
    },
    updates: function (cx, cy) {
      amb({fx: 'spin', px: cx, py: cy, period: 3, div: 2}, () => {
        arcPills(cx, cy, 155, 200, 325, 7, 38, SY.cyan, 115);
        head(cx, cy, 155, 330, 36, SY.cyan, 116);
        arcPills(cx, cy, 155, 20, 145, 7, 38, SY.blue, 115);
        head(cx, cy, 155, 150, 36, SY.blue, 116);
      });
      sd(cx, cy + 10, 170, SY.navy, 118);
      sd(cx, cy, 170, SY.white, 120);
      amb({fx: 'bob', dy: 10, period: 3}, () => {
        sp(cx, cy + 45, cx, cy - 35, 28, SY.deep, 125);
        sp(cx, cy - 48, cx - 32, cy - 16, 28, SY.deep, 125);
        sp(cx, cy - 48, cx + 32, cy - 16, 28, SY.deep, 125);
      });
    },
    portal: function (cx, cy) {
      slab(cx, cy, 460, 340, 26, SY.blue);
      sr(cx, cy - 145, 460, 50, [26, 26, 0, 0], SY.deep, 115);
      [0, 1, 2].forEach(i =>
        sd(cx - 200 + i * 24, cy - 145, 14, SY.light, 120),
      );
      sr(cx + 40, cy - 145, 250, 24, 12, SY.blue, 120);
      sr(cx, cy + 25, 420, 270, 16, SY.white, 115);
      sd(cx - 120, cy + 5, 128, SY.pale, 118);
      amb({fx: 'bob', dy: 6, period: 2.4}, () => {
        sd(cx - 120, cy - 18, 46, SY.cyan, 125);
        sr(cx - 120, cy + 35, 80, 42, [40, 40, 8, 8], SY.cyan, 125);
      });
      sp(cx - 10, cy - 40, cx + 160, cy - 40, 18, SY.deep);
      sp(cx - 10, cy - 5, cx + 110, cy - 5, 12, SY.light);
      sp(cx - 10, cy + 22, cx + 160, cy + 22, 12, SY.light);
      amb(
        {fx: 'pulse', px: cx + 60, py: cy + 100, k: 0.12, period: 2.4, ph: 0.6},
        () => sr(cx + 60, cy + 100, 160, 42, 21, SY.cyan, 120),
      );
      sp(cx - 175, cy + 100, cx - 80, cy + 100, 12, SY.light);
    },
    // three packages on a shelf, each with a band of tape
    registry: function (cx, cy) {
      sr(cx, cy + 165, 460, 28, 14, SY.navy, 104);
      [
        [cx - 100, cy + 65, SY.blue],
        [cx + 100, cy + 65, SY.deep],
        [cx, cy - 115, SY.cyan],
      ].forEach(function (b) {
        slab(b[0], b[1], 176, 160, 20, b[2]);
        sr(b[0], b[1], 40, 160, 0, SY.light, 115);
      });
    },
    licenses: function (cx, cy) {
      slab(cx, cy, 440, 280, 26, SY.blue);
      sr(cx, cy - 105, 440, 50, [26, 26, 0, 0], SY.deep, 115);
      sp(cx - 180, cy - 105, cx - 60, cy - 105, 14, SY.light);
      amb(
        {
          fx: 'turn',
          px: cx - 40,
          py: cy + 30,
          ax: 1,
          ay: 0,
          deg: 65,
          period: 3,
        },
        () => {
          sd(cx - 120, cy + 30, 106, SY.white, 125);
          sd(cx - 120, cy + 30, 42, SY.blue, 126);
          sp(cx - 75, cy + 30, cx + 50, cy + 30, 26, SY.white, 125);
          sp(cx + 18, cy + 30, cx + 18, cy + 64, 20, SY.white, 125);
          sp(cx + 46, cy + 30, cx + 46, cy + 56, 20, SY.white, 125);
        },
      );
      sp(cx + 100, cy - 30, cx + 180, cy - 30, 14, SY.light);
      sp(cx + 100, cy + 5, cx + 160, cy + 5, 14, SY.light);
      sr(cx + 140, cy + 80, 112, 38, 19, SY.green, 120);
      check2(cx + 140, cy + 80, 0.8, 7, SY.white, 125);
    },
    alerts: function (cx, cy) {
      amb(
        {
          fx: 'swing',
          px: cx,
          py: cy - 150,
          deg: 13,
          freq: 3,
          env: true,
          period: 2.6,
        },
        () => {
          sr(cx, cy - 150, 46, 46, 23, SY.blue, 112);
          sr(cx, cy, 240, 250, [120, 120, 26, 26], SY.navy, 106);
          sr(cx, cy - 10, 240, 250, [120, 120, 26, 26], SY.blue, 110);
          sp(cx - 62, cy - 75, cx - 62, cy + 40, 18, SY.light, 115);
          sp(cx - 150, cy + 120, cx + 150, cy + 120, 44, SY.deep, 120);
          sd(cx, cy + 162, 58, SY.deep, 104);
        },
      );
      amb(
        {
          fx: 'pulse',
          px: cx + 130,
          py: cy - 120,
          k: 0.16,
          period: 2.6,
          ph: 0.4,
        },
        () => {
          sd(cx + 130, cy - 120, 92, SY.red, 130);
          sp(cx + 130, cy - 142, cx + 130, cy - 118, 14, SY.white, 135);
          sd(cx + 130, cy - 96, 14, SY.white, 135);
        },
      );
      sp(cx - 190, cy - 80, cx - 208, cy - 30, 14, SY.cyan);
      sp(cx - 228, cy - 98, cx - 252, cy - 22, 14, SY.light);
      sp(cx + 188, cy - 20, cx + 206, cy + 30, 14, SY.cyan);
      sp(cx + 226, cy - 34, cx + 250, cy + 42, 14, SY.light);
    },
    notifications: function (cx, cy) {
      amb({fx: 'bob', dy: 8, period: 2.6}, () => {
        slab(cx - 10, cy + 20, 420, 280, 26, SY.blue);
        sp(cx - 195, cy - 95, cx - 10, cy + 45, 24, SY.light);
        sp(cx + 175, cy - 95, cx - 10, cy + 45, 24, SY.light);
        sp(cx - 195, cy + 135, cx - 60, cy + 40, 14, SY.deep, 118);
        sp(cx + 175, cy + 135, cx + 40, cy + 40, 14, SY.deep, 118);
      });
      amb(
        {
          fx: 'pulse',
          px: cx + 190,
          py: cy - 130,
          k: 0.15,
          period: 2.6,
          ph: 0.3,
        },
        () => {
          sd(cx + 190, cy - 120, 108, SY.navy, 125);
          sd(cx + 190, cy - 130, 108, SY.cyan, 130);
          sp(cx + 190, cy - 100, cx + 190, cy - 158, 16, SY.white, 135);
          sp(cx + 190, cy - 162, cx + 168, cy - 138, 16, SY.white, 135);
          sp(cx + 190, cy - 162, cx + 212, cy - 138, 16, SY.white, 135);
        },
      );
      [0, 1, 2].forEach(i =>
        amb({fx: 'sweep', dx: 10, period: 1.6, ph: i * 0.2}, () =>
          sp(
            cx - 330 + i * 12,
            cy - 30 + i * 40,
            cx - 262,
            cy - 30 + i * 40,
            12,
            SY.light,
          ),
        ),
      );
    },
    logs: function (cx, cy) {
      slab(cx, cy, 480, 340, 24, SY.deep);
      [70, 110, 90, 150, 120, 180].forEach(function (h, i) {
        var x = cx - 180 + i * 50;
        amb(
          {fx: 'pulse', px: x, py: cy + 40, k: 0.14, period: 2.4, ph: i * 0.18},
          () =>
            sr(x, cy + 40 - h / 2, 34, h, 8, i % 2 ? SY.cyan : SY.light, 115),
        );
      });
      var pts = [
        [cx - 180, cy - 40],
        [cx - 130, cy - 78],
        [cx - 80, cy - 58],
        [cx - 30, cy - 112],
        [cx + 20, cy - 92],
        [cx + 70, cy - 145],
      ];
      for (var i = 1; i < pts.length; i++)
        sp(
          pts[i - 1][0],
          pts[i - 1][1],
          pts[i][0],
          pts[i][1],
          8,
          SY.white,
          125,
          {amb: {fx: 'seq', i: i - 1, n: pts.length - 1, period: 2.8}},
        );
      sd(pts[5][0], pts[5][1], 20, SY.white, 126);
      sr(cx + 170, cy - 95, 100, 64, 12, SY.blue, 115);
      sp(cx + 140, cy - 105, cx + 200, cy - 105, 10, SY.white);
      sp(cx + 140, cy - 80, cx + 180, cy - 80, 8, SY.light);
      sr(cx + 170, cy - 15, 100, 64, 12, SY.blue, 115);
      sp(cx + 140, cy - 25, cx + 190, cy - 25, 10, SY.white);
      sp(cx + 140, cy, cx + 170, cy, 8, SY.light);
      [210, 140, 260].forEach(function (len, i) {
        var y = cy + 85 + i * 27;
        sp(cx - 205, y, cx - 160, y, 10, SY.navy, 118);
        sp(cx - 140, y, cx - 140 + len, y, 10, SY.light, 118, {
          amb: {fx: 'seq', i: i, n: 3, period: 2.8},
        });
      });
    },
    // a terminal with a prompt, a tunnel of three dashes and the customer's server behind a lock
    remote: function (cx, cy) {
      slab(cx - 100, cy, 300, 240, 24, SY.term);
      sp(cx - 200, cy - 50, cx - 160, cy - 10, 26, SY.cyan);
      sp(cx - 160, cy - 10, cx - 200, cy + 30, 26, SY.cyan);
      sr(cx - 100, cy + 20, 50, 22, 6, SY.light, 122);
      [0, 1, 2].forEach(i => sd(cx + 82 + i * 32, cy, 20, SY.cyan));
      slab(cx + 215, cy, 106, 220, 20, SY.blue);
      sp(cx + 200, cy - 34, cx + 200, cy - 56, 13, SY.white, 126);
      sp(cx + 230, cy - 34, cx + 230, cy - 56, 13, SY.white, 126);
      sp(cx + 200, cy - 60, cx + 230, cy - 60, 13, SY.white, 126);
      sr(cx + 215, cy - 8, 64, 50, 10, SY.white, 127);
      sd(cx + 215, cy - 8, 16, SY.blue, 130);
      sd(cx + 215, cy + 70, 26, SY.green, 125);
    },
    matrix: function (cx, cy) {
      var n = 4,
        cs = 78,
        gap = 12,
        x0 = cx - (n * cs + (n - 1) * gap) / 2 + cs / 2,
        y0 = cy - (n * cs + (n - 1) * gap) / 2 + cs / 2,
        k = 0;
      for (var r = 0; r < n; r++)
        for (var c = 0; c < n; c++) {
          var x = x0 + c * (cs + gap),
            y = y0 + r * (cs + gap);
          if (r === 0 || c === 0) {
            sr(x, y + 8, cs, cs, 14, SY.navy, 104);
            sr(x, y, cs, cs, 14, r === 0 && c === 0 ? SY.navy : SY.deep, 110);
            if (r + c > 0) sp(x - 16, y, x + 16, y, 10, SY.light, 115);
          } else if (r === 2 && c === 3) {
            sr(x, y + 8, cs, cs, 14, SY.navy, 104);
            sr(x, y, cs, cs, 14, SY.blue, 110);
            [-16, 0, 16].forEach((d, i) =>
              amb(
                {fx: 'blink', period: 0.9, ph: i * 0.3, duty: 0.5, low: 0.4},
                () => sd(x + d, y, 10, SY.white, 115),
              ),
            );
          } else {
            sr(x, y + 8, cs, cs, 14, SY.navy, 104);
            sr(x, y, cs, cs, 14, (r + c) % 2 ? SY.cyan : SY.blue, 110);
            check2(x, y, 1, 9, SY.white, 115, [k, 8, 3]);
            k++;
          }
        }
    },
    preflight: function (cx, cy) {
      slab(cx, cy + 20, 340, 400, 26, SY.blue);
      sr(cx, cy + 30, 290, 340, 16, SY.white, 115);
      sr(cx, cy - 175, 150, 46, 16, SY.navy, 125);
      sr(cx, cy - 175, 70, 16, 8, SY.light, 130);
      for (var i = 0; i < 4; i++) {
        var y = cy - 80 + i * 75;
        sr(cx - 95, y, 46, 46, 11, SY.pale, 120);
        sp(
          cx - 45,
          y,
          cx + 110 - i * 15,
          y,
          14,
          i < 3 ? SY.light : SY.pale,
          120,
        );
        if (i < 3) check2(cx - 95, y, 0.9, 9, SY.green, 125, [i, 3, 3]);
        else
          amb({fx: 'spin', px: cx - 95, py: y, period: 1, div: 1}, () =>
            arcPills(cx - 95, y, 12, 0, 270, 3, 6, SY.cyan, 125),
          );
      }
    },
    scanning: function (cx, cy) {
      var shield = (k, c, z, dy) => {
        sr(
          cx,
          cy - 45 * k + dy,
          300 * k,
          220 * k,
          [40 * k, 40 * k, 10, 10],
          c,
          z,
        );
        sr(cx, cy + 50 * k + dy, 212 * k, 212 * k, 30 * k, c, z, {rot: 45});
      };
      // a shield with a check, and the lens that scans it
      shield(1, SY.navy, 104, 10);
      shield(1, SY.deep, 110, 0);
      sp(cx - 70, cy - 10, cx - 20, cy + 40, 32, SY.white, 120);
      sp(cx - 20, cy + 40, cx + 70, cy - 55, 32, SY.white, 120);
      sp(cx + 205, cy + 175, cx + 240, cy + 210, 34, SY.navy, 124);
      sd(cx + 170, cy + 140, 120, SY.cyan, 125);
      sd(cx + 170, cy + 140, 72, SY.pale, 126);
    },
    secrets: function (cx, cy) {
      slab(cx, cy, 400, 360, 30, SY.deep);
      sr(cx, cy, 340, 300, 22, SY.blue, 115);
      sr(cx - 182, cy - 85, 22, 56, 8, SY.navy, 112);
      sr(cx - 182, cy + 85, 22, 56, 8, SY.navy, 112);
      sd(cx - 20, cy, 172, SY.white, 120);
      sd(cx - 20, cy, 134, SY.deep, 122);
      amb({fx: 'spin', px: cx - 20, py: cy, period: 3.4, div: 3}, () => {
        [0, 120, 240].forEach(a =>
          sp(
            cx - 20,
            cy,
            cx - 20 + 54 * Math.cos(rad(a - 90)),
            cy + 54 * Math.sin(rad(a - 90)),
            16,
            SY.white,
            125,
          ),
        );
        sd(cx - 20, cy, 38, SY.white, 126);
      });
      sp(cx + 120, cy - 50, cx + 120, cy + 50, 24, SY.white, 120);
    },
    byoc: function (cx, cy) {
      [
        [cx - 95, cy - 10, 170],
        [cx + 10, cy - 60, 220],
        [cx + 115, cy, 160],
      ].forEach(d => {
        sd(d[0], d[1] + 12, d[2], SY.navy, 104);
      });
      sr(cx + 5, cy + 62, 400, 130, 65, SY.navy, 104);
      [
        [cx - 95, cy - 10, 170],
        [cx + 10, cy - 60, 220],
        [cx + 115, cy, 160],
      ].forEach(d => {
        sd(d[0], d[1], d[2], SY.cyan, 110);
      });
      sr(cx + 5, cy + 50, 400, 130, 65, SY.cyan, 110);
      [-100, 5, 110].forEach(function (dx, i) {
        var x = cx + dx,
          y = cy + 45;
        amb({fx: 'bob', dy: 8, period: 2.4, ph: i * 0.25}, () => {
          sr(x, y, 74, 74, 16, SY.white, 120);
          if (i === 0) {
            sd(x, y, 40, SY.deep, 125);
            sd(x, y, 16, SY.white, 126);
          }
          if (i === 1)
            [-12, 0, 12].forEach(o =>
              sp(x - 18, y + o, x + 18, y + o, 9, SY.deep, 125),
            );
          if (i === 2) {
            sr(x, y + 5, 34, 30, [4, 4, 10, 10], SY.deep, 125);
            sp(x - 20, y - 14, x + 20, y - 14, 8, SY.deep, 125);
          }
        });
      });
    },
    airgap: function (cx, cy) {
      var bx = cx + 60,
        half = 165;
      for (var i = 0; i < 5; i++) {
        var a = -half + 20 + i * 70;
        sp(bx - half, cy + a, bx - half, cy + a + 36, 8, SY.light, 105);
        sp(bx + half, cy + a, bx + half, cy + a + 36, 8, SY.light, 105);
        sp(bx + a, cy - half, bx + a + 36, cy - half, 8, SY.light, 105);
        sp(bx + a, cy + half, bx + a + 36, cy + half, 8, SY.light, 105);
      }
      slab(bx, cy - 50, 220, 80, 16, SY.blue);
      slab(bx, cy + 45, 220, 80, 16, SY.deep);
      [cy - 50, cy + 45].forEach((y, i) => {
        amb({fx: 'blink', period: 1.4, ph: i * 0.5, duty: 0.6, low: 0.4}, () =>
          sd(bx + 75, y, 16, SY.green, 125),
        );
        sp(bx - 80, y, bx - 20, y, 10, SY.light, 120);
      });
      sp(cx - 330, cy, cx - 210, cy, 18, SY.deep);
      sr(cx - 192, cy, 36, 44, 8, SY.deep, 120);
      sp(cx - 172, cy - 10, cx - 160, cy - 10, 6, SY.light, 121);
      sp(cx - 172, cy + 10, cx - 160, cy + 10, 6, SY.light, 121);
      sp(cx - 140, cy - 14, cx - 116, cy + 14, 8, SY.red);
      sp(cx - 140, cy + 14, cx - 116, cy - 14, 8, SY.red);
      amb({fx: 'sweep', dx: 26, period: 2.6}, () => {
        sr(cx - 150, cy + 130, 56, 56, 12, SY.cyan, 120);
        sr(cx - 150, cy + 130, 12, 56, 0, SY.light, 121);
      });
    },
  };

  // The hero shows each symbol as a mosaic, the way mazemail.dev builds its shapes from dots:
  // the vector drawing above is rasterized once and sampled on a 9 px grid; every filled
  // cell becomes a small rounded pane in that spot's color. Small details (LEDs, checks, badges)
  // weigh more than the body they sit on, so they survive the sampling.
  var CELL = 9,
    PANE = 7.5,
    PANE_R = 2.2,
    mosaicCache = {};
  // white and the palest tints would vanish on the page, so their panes are a light blue-gray
  var PANE_SHOW = {
    '#ffffff': '#d6e6f2',
    '#e6f2fb': '#c4dcee',
    '#bfe8f4': '#a6d8ec',
  };
  var MOSAIC_COLORS = [
    [SY.navy, 1],
    [SY.deep, 1],
    [SY.blue, 1],
    [SY.term, 1],
    [SY.gray, 1.6],
    [SY.pale, 1],
    [SY.cyan, 2.2],
    [SY.light, 2.2],
    [SY.white, 2.2],
    [SY.green, 3],
    [SY.red, 3],
    [SY.amber, 3],
  ].map(c => ({hex: c[0], rgb: col(c[0]).map(v => v * 255), w: c[1]}));
  function sampleSymbol(name, cx, cy) {
    var saved = K,
      savedAmb = AMB,
      half = 270,
      S = 3,
      N = 2 * half * S;
    K = {els: [], labels: [], actors: {}};
    AMB = null;
    SYMBOLS[name](cx, cy);
    var els = K.els.slice().sort((a, b) => a.st.z - b.st.z);
    K = saved;
    AMB = savedAmb;
    // a plain canvas in the page, an OffscreenCanvas in the site's render worker
    var cv =
      typeof document !== 'undefined'
        ? document.createElement('canvas')
        : new OffscreenCanvas(N, N);
    cv.width = cv.height = N;
    var ctx = cv.getContext('2d', {willReadFrequently: true});
    els.forEach(function (el) {
      var g = tileGeom(el.st);
      ctx.setTransform(
        S * g.m[0],
        S * g.m[1],
        S * g.m[2],
        S * g.m[3],
        S * (g.m[4] - (cx - half)),
        S * (g.m[5] - (cy - half)),
      );
      ctx.beginPath();
      ctx.roundRect(0, 0, g.w, g.h, g.rr);
      ctx.fillStyle = toHex(el.st.c);
      ctx.fill();
    });
    var data = ctx.getImageData(0, 0, N, N).data,
      cells = [],
      n = Math.floor(half / CELL);
    for (var j = -n; j <= n; j++)
      for (var i = -n; i <= n; i++) {
        var votes = new Map(),
          empty = 0;
        for (var sy = 0; sy < 4; sy++)
          for (var sx = 0; sx < 4; sx++) {
            var px = Math.round(
                (half + i * CELL + ((sx + 0.5) / 4 - 0.5) * CELL) * S,
              ),
              py = Math.round(
                (half + j * CELL + ((sy + 0.5) / 4 - 0.5) * CELL) * S,
              );
            if (px < 0 || py < 0 || px >= N || py >= N) {
              empty++;
              continue;
            }
            var o = (py * N + px) * 4;
            if (data[o + 3] < 128) {
              empty++;
              continue;
            }
            var best = null,
              bd = 1e9;
            MOSAIC_COLORS.forEach(function (c) {
              var d =
                (c.rgb[0] - data[o]) ** 2 +
                (c.rgb[1] - data[o + 1]) ** 2 +
                (c.rgb[2] - data[o + 2]) ** 2;
              if (d < bd) {
                bd = d;
                best = c;
              }
            });
            votes.set(best, (votes.get(best) || 0) + best.w);
          }
        var win = null,
          wv = empty * 1.2;
        votes.forEach(function (v, c) {
          if (v > wv) {
            wv = v;
            win = c;
          }
        });
        if (win)
          cells.push({
            x: cx + i * CELL,
            y: cy + j * CELL,
            c: PANE_SHOW[win.hex] || win.hex,
          });
      }
    return cells;
  }
  // Every product uses the same number of panes (like mazemail.dev's dots): a composition with
  // fewer cells stacks the spare panes exactly on top of existing ones, invisible at rest. So
  // every morph is a pure one-to-one flow: each pane travels from its spot in one product to
  // its spot in the next; nothing has to appear or vanish.
  var heroPanes = 0;
  function mosaicCells(name, cx, cy) {
    if (!mosaicCache[name])
      mosaicCache[name] = sampleSymbol(name, cx, cy).sort(
        (a, b) => morton(a.x, a.y) - morton(b.x, b.y),
      );
    return mosaicCache[name];
  }
  function mosaic(name, cx, cy) {
    var cells = mosaicCells(name, cx, cy),
      n = Math.max(heroPanes, cells.length);
    for (var k = 0; k < n; k++) {
      var c = cells[Math.floor((k * cells.length) / n)];
      tile(c.x, c.y, PANE, PANE, {
        r: PANE_R,
        c: c.c,
        z: 110,
        g: 'sym',
        swirl: true,
      });
    }
  }

  // ---------- story content (in-stage text follows STORY.md, draft 2) ----------
  var APP = 'Atlas AI',
    VER = 'Atlas AI 1.0.0',
    REPO = 'atlas-ai/atlas',
    DOMAIN = 'portal.atlas-ai.example';
  // the 15 products of the mega menu, in order, with captions from STORY.md and their symbols
  var HERO = [
    [
      'Deployment Controllers',
      'Docker and Helm deployments on VMs or Kubernetes.',
      'controllers',
    ],
    [
      'Automatic Updates',
      'Deployments stay on the latest eligible version.',
      'updates',
    ],
    [
      'Customer Portal',
      'Where customers download artifacts and manage applications.',
      'portal',
    ],
    [
      'Artifact Registry',
      'OCI registry for images, charts and LLM models.',
      'registry',
    ],
    [
      'License Management',
      'Time-based entitlements for applications and artifacts.',
      'licenses',
    ],
    ['Alerts', 'Know when a deployment errors or goes stale.', 'alerts'],
    [
      'Update Notifications',
      'Emails selected users about new versions.',
      'notifications',
    ],
    [
      'Logs and Metrics',
      'Live logs and metrics, downloadable as a bundle.',
      'logs',
    ],
    [
      'Remote Access',
      'Debug through a tunnel the customer approves.',
      'remote',
    ],
    [
      'Compatibility Matrix',
      'Test your app across a matrix of environments.',
      'matrix',
    ],
    [
      'Pre-flight Checks',
      'Check resources, run pre and post install scripts.',
      'preflight',
    ],
    [
      'Vulnerability Scanning',
      'Scan dependencies and images, share reports with customers.',
      'scanning',
    ],
    [
      'Secrets',
      'Store sensitive values once, reference them in deployments.',
      'secrets',
    ],
    [
      'BYOC & Terraform',
      'Provision customer cloud infrastructure from OpenTofu or Terraform.',
      'byoc',
    ],
    [
      'Air-gapped',
      'Ship air-gapped bundles into isolated environments.',
      'airgap',
    ],
  ];
  // the Distr cube does one quarter turn per step (alternating top and bottom layer). In the
  // finale all three layers turn one last quarter, which lands exactly on the logo pose again.
  var TW = {
    logo: [0, -25, 0],
    s1: [0, -25, 0],
    s2: [0, -25, 90],
    s4a: [-90, -25, 90],
    s4b: [-90, -25, 180],
    s5a: [-180, -25, 180],
    s5b: [-180, -25, 270],
    s5c: [-270, -25, 270],
    s6: [-270, -25, 360],
    fin: [-360, -115, 360],
  };

  function node(key, x, y, icon, text, o) {
    o = o || {};
    var w = o.w || 190,
      h = o.h || 70,
      gy0 = o.top ? y - h / 2 + 32 : y,
      fill = o.c || C.node;
    box(x, y, w, h, {r: 16, c: fill, z: o.z || 110});
    glyph(icon, x - w / 2 + 34, gy0, o.gs || 30, {
      c: o.gc || C.ink,
      bg: fill,
      g: 'glyph:node:' + key,
      z: (o.z || 110) + 10,
    });
    if (text)
      label(text, x - w / 2 + 58, gy0 + 5, {
        size: o.ts || 15,
        weight: 600,
        color: o.tc || C.ink,
      });
  }
  function chip(key, x, y, icon, text, o) {
    o = o || {};
    var w = o.w || 110,
      h = o.h || 44,
      fill = o.c || C.fill;
    tile(x, y, w, h, {id: 'chip:' + key, r: 12, c: fill, z: o.z || 130});
    glyph(icon, x - w / 2 + 20, y, 18, {
      c: C.ink,
      bg: fill,
      g: 'glyph:node:' + key,
      z: (o.z || 130) + 5,
    });
    if (text) label(text, x - w / 2 + 34, y + 4, {size: 12, weight: 600});
  }
  // The controller at a customer is a generic node (a server with a cog): neutral like the
  // customer's own services, one shade darker so it reads as infrastructure, not as the app.
  var CTRL = '#dde4ec';
  function controller(x, y, w, sub) {
    node('ctrl', x, y, 'server-cog', 'Controller', {w: w, c: CTRL, ts: 14});
    if (sub) label(sub, x + w / 2 + 12, y + 5, {size: 12.5, color: C.muted});
  }
  function status(x, y, st, key) {
    disc(x, y, 12, {
      c: st === 'ok' ? C.green : st === 'wait' ? C.amber : C.red,
      z: 140,
      g: 'status:' + key,
    });
  }
  function hub(P, version) {
    cube('cube', 3, P);
    label('Distr', P.cx, P.cy + 86, {
      size: 16,
      weight: 600,
      anchor: 'middle',
      font: 'display',
    });
    if (version) {
      tile(P.cx, P.cy + 134, 200, 44, {
        id: 'version',
        r: 22,
        c: C.deep,
        z: 110,
      });
      label(version, P.cx, P.cy + 139, {
        size: 15,
        weight: 600,
        font: 'mono',
        color: '#ffffff',
        anchor: 'middle',
      });
    }
  }
  function link(x1, y1, x2, y2, packets) {
    arrow(x1, y1, x2, y2, {c: C.deep, t: 4, z: 90, g: 'link'});
    label('outbound HTTPS', (x1 + x2) / 2, Math.min(y1, y2) - 14, {
      size: 12,
      font: 'mono',
      color: C.muted,
      anchor: 'middle',
    });
    // packets run on the line itself, from just past its start to just before the arrowhead
    var len = Math.hypot(x2 - x1, y2 - y1),
      ux = (x2 - x1) / len,
      uy = (y2 - y1) / len,
      a = {x: x1 + ux * 8, y: y1 + uy * 8},
      b = {x: x2 - ux * 14, y: y2 - uy * 14};
    (packets || []).forEach(function (p, i) {
      var fwd = p === 'status' || p === 'error';
      var fl = fwd
        ? {x1: a.x, y1: a.y, x2: b.x, y2: b.y}
        : {x1: b.x, y1: b.y, x2: a.x, y2: a.y};
      fl.speed = 0.45;
      fl.phase = (i + 0.5) / packets.length;
      tile(mix(fl.x1, fl.x2, fl.phase), mix(fl.y1, fl.y2, fl.phase), 12, 12, {
        r: 3,
        c: p === 'error' ? C.red : p === 'status' ? C.green : C.cyan,
        z: 95,
        g: 'packet',
        flow: fl,
      });
    });
  }
  function customerEnv(x, y, w, h, title, sub) {
    dashed(x, y, w, h, {c: C.line});
    label(title, x - w / 2 + 24, y - h / 2 + 38, {size: 15, weight: 600});
    if (sub)
      label(sub, x - w / 2 + 24, y - h / 2 + 60, {size: 13, color: C.muted});
  }
  var WORKER = 'agent sandbox / worker';
  var SERVICES = [
    ['frontend', 'app-window', 'frontend'],
    ['backend', 'server', 'backend'],
    ['postgres', 'database', 'postgres'],
    ['worker', 'box', WORKER],
  ];

  function buildKeyframes() {
    var kfs = [];

    // K0: the logo
    kfs.push(
      kf('logo', {
        step: '00 / HERO',
        headline: 'Ship self-hosted software.',
        beat: 'The Distr cube: move the pointer over it, click for a ripple',
      }),
    );
    cube('cube', 3, {cx: 500, cy: 500, s: 1.05, tw: TW.logo});
    var k0 = K;

    // K2: step 01, the skills CLI installs the Distr skill into the coding agent
    kfs.push(
      kf('start', {
        step: '01 / START',
        headline: 'Give your coding agent the Distr skill.',
        beat: 'Skill verified, agents found, distr skill installed',
      }),
    );
    box(500, 330, 840, 440, {r: 20, c: C.term, z: 100});
    [0, 1, 2].forEach(i =>
      disc(118 + i * 24, 144, 13, {c: '#33475a', z: 110, g: 'term-dots'}),
    );
    pill(100, 174, 900, 174, 2, {c: '#22374a', z: 105, g: 'term-rule'});
    label('~/atlas', 500, 149, {
      font: 'mono',
      size: 13,
      color: C.termMuted,
      anchor: 'middle',
    });
    chevron(118, 222, {c: C.cyan, z: 110, g: 'prompt'});
    label('npx skills add https://distr.sh --skill distr --global', 142, 229, {
      font: 'mono',
      size: 19,
      color: C.termInk,
    });
    [
      'Verified skill "distr" from distr.sh',
      'Found Claude Code, Codex, Cursor',
      'Installed skill "distr" in 3 agents',
    ].forEach(function (t, i) {
      var y = 284 + i * 46;
      check(116, y, {c: C.green, z: 110, g: 'term-check'});
      label(t, 148, y + 6, {font: 'mono', size: 16, color: '#c9d6e2'});
    });
    for (var i = 0; i < 15; i++)
      tile(149 + i * 50, 450, 42, 10, {r: 5, c: C.cyan, z: 110, g: 'progress'});
    label('15 products, one skill', 128, 498, {
      font: 'mono',
      size: 13,
      color: C.termMuted,
    });
    box(500, 752, 840, 250, {r: 20, c: '#f3f5f8', z: 100});
    tile(176, 752, 104, 104, {id: 'agent', r: 24, c: '#e6ebf1', z: 105});
    glyph('sparkles', 176, 752, 56, {
      c: C.deep,
      bg: '#e6ebf1',
      g: 'glyph:agent',
    });
    label('Claude Code', 254, 738, {size: 22, weight: 600, font: 'display'});
    label('~/atlas · skill: distr', 254, 770, {
      size: 15,
      color: C.muted,
      font: 'mono',
    });
    cube('cube', 3, {cx: 792, cy: 750, s: 0.32, tw: TW.s1});
    label('distr skill', 792, 841, {
      font: 'mono',
      size: 13,
      color: C.muted,
      anchor: 'middle',
    });

    // step 01, second stop: the example the rest of the page follows, the vendor Atlas AI and its
    // customer Globex Bank
    kfs.push(
      kf('start-b', {
        step: '01 / START',
        headline: 'Give your coding agent the Distr skill.',
        beat: 'The example: Atlas AI ships to Globex Bank',
      }),
    );
    box(500, 170, 840, 64, {r: 32, c: '#f1f4f8', z: 100});
    label('EXAMPLE', 112, 175, {
      font: 'mono',
      size: 12,
      weight: 600,
      color: C.muted,
    });
    label(APP + ' delivers its agent platform to Globex Bank', 196, 176, {
      size: 16,
      weight: 600,
    });
    box(250, 545, 360, 520, {r: 20, c: '#f3f5f8', z: 100});
    brandMark(114, 331, 40);
    label(APP, 146, 326, {size: 15, weight: 600});
    label('the vendor: you', 146, 347, {size: 13, color: C.muted});
    SERVICES.forEach(function (sv, i) {
      node(sv[0], 250, 440 + i * 88, sv[1], sv[2], {w: 300});
    });
    cube('cube', 3, {cx: 500, cy: 450, s: 0.22, tw: TW.s1});
    label('Distr', 500, 512, {
      font: 'mono',
      size: 13,
      color: C.muted,
      anchor: 'middle',
    });
    arrow(450, 575, 550, 575, {c: C.deep, t: 5, z: 100, g: 'push'});
    label('self-hosted', 500, 607, {
      font: 'mono',
      size: 12,
      color: C.muted,
      anchor: 'middle',
    });
    customerEnv(750, 545, 360, 520, 'Globex Bank', 'the customer: a bank');
    tile(750, 450, 96, 96, {id: 'bank', r: 24, c: C.tint, z: 105});
    glyph('landmark', 750, 450, 52, {c: C.deep, bg: C.tint, g: 'glyph:bank'});
    [
      ['server', 'Runs it on its own servers'],
      ['lock', 'No access for Atlas AI'],
      ['shield-check', 'Reviews every release'],
    ].forEach(function (r, i) {
      var y = 570 + i * 56;
      tile(750, y, 300, 44, {r: 12, c: C.fill, z: 110, g: 'need'});
      glyph(r[0], 624, y, 20, {c: C.ink, bg: C.fill, g: 'glyph:need:' + r[0]});
      label(r[1], 646, y + 5, {size: 13, weight: 600});
    });

    // K3: step 02, the terminal and agent card break apart and reassemble as the diagram boxes
    kfs.push(
      kf('package', {
        step: '02 / PACKAGE',
        headline: 'One prompt to Atlas AI 1.0.0.',
        beat: 'Compose file and Helm chart, images pushed, 1.0.0 created',
      }),
    );
    box(500, 104, 840, 64, {r: 32, c: '#f1f4f8', z: 100});
    glyph('sparkles', 136, 104, 30, {
      c: C.deep,
      bg: '#f1f4f8',
      g: 'glyph:agent',
    });
    label('> Bring ' + APP + ' into Distr.', 164, 110, {
      font: 'mono',
      size: 17,
    });
    dashed(330, 520, 540, 620, {c: C.line});
    label(REPO, 84, 248, {font: 'mono', size: 14, color: C.muted});
    node('frontend', 330, 320, 'app-window', 'frontend', {w: 210, c: C.fill});
    node('backend', 330, 470, 'server', 'backend', {w: 210, c: C.fill});
    node('postgres', 190, 630, 'database', 'postgres', {w: 190, c: C.fill});
    node('worker', 448, 630, 'box', WORKER, {w: 256, c: C.fill});
    [
      [330, 355, 330, 435],
      [330, 505, 330, 560],
      [190, 560, 448, 560],
      [190, 560, 190, 595],
      [448, 560, 448, 595],
    ].forEach(s =>
      pill(s[0], s[1], s[2], s[3], 4, {c: C.line, z: 100, g: 'conn'}),
    );
    [
      [330, 320, 105],
      [330, 470, 105],
      [190, 630, 95],
      [448, 630, 128],
    ].forEach(p =>
      disc(p[0] + p[2] - 12, p[1] - 23, 12, {c: C.cyan, z: 140, g: 'badge'}),
    );
    [
      ['compose.yaml', 190],
      ['chart/', 448],
    ].forEach(function (f) {
      tile(f[1], 770, 200, 48, {r: 12, c: C.tint, z: 110, g: 'file'});
      glyph('file-code', f[1] - 72, 770, 22, {
        c: C.deep,
        bg: C.tint,
        g: 'glyph:file:' + f[0],
      });
      label(f[0], f[1] - 54, 775, {font: 'mono', size: 13});
    });
    arrow(612, 400, 696, 400, {c: C.deep, t: 5, z: 100, g: 'push'});
    cube('cube', 3, {cx: 800, cy: 385, s: 0.36, tw: TW.s2});
    label('Distr registry', 800, 486, {
      size: 16,
      weight: 600,
      anchor: 'middle',
      font: 'display',
    });
    label('registry.atlas-ai.example/atlas', 800, 508, {
      size: 12,
      font: 'mono',
      color: C.muted,
      anchor: 'middle',
    });
    ['frontend', 'backend', 'worker'].forEach(function (n, i) {
      var y = 568 + i * 54;
      tile(800, y, 260, 44, {r: 22, c: C.tint, z: 110, g: 'image'});
      glyph('package', 698, y, 22, {
        c: C.deep,
        bg: C.tint,
        g: 'glyph:image:' + n,
      });
      label(n + ':1.0.0', 720, y + 5, {font: 'mono', size: 14});
    });
    box(800, 756, 260, 56, {r: 28, c: C.deep, z: 110});
    label(VER, 800, 762, {
      font: 'mono',
      size: 15,
      weight: 600,
      color: '#ffffff',
      anchor: 'middle',
    });
    label('GitHub Action for every release', 800, 818, {
      font: 'mono',
      size: 12,
      color: C.muted,
      anchor: 'middle',
    });

    // K4: step 03, white label: the Distr cube becomes Atlas AI's own customer portal
    // Distr's customer portal layout with Atlas AI's logo, title and domain. Distr has no color
    // setting, so the portal stays neutral; Atlas AI's logo is the only brand element.
    function portalFrame(title) {
      box(240, 500, 380, 780, {r: 18, c: '#f4f6f9', z: 90});
      box(240, 140, 380, 60, {r: [18, 18, 0, 0], c: '#e7ebf0', z: 95});
      [0, 1, 2].forEach(i =>
        disc(76 + i * 20, 140, 11, {c: '#c9d2dc', z: 100, g: 'portal-dots'}),
      );
      tile(276, 140, 220, 28, {r: 14, c: '#ffffff', z: 100, g: 'address'});
      label(DOMAIN, 276, 145, {
        font: 'mono',
        size: 11.5,
        color: C.muted,
        anchor: 'middle',
      });
      brandMark(96, 222, 48);
      label(title || 'Customer Portal', 132, 229, {
        size: 19,
        weight: 600,
        font: 'display',
      });
    }
    function portal(state) {
      portalFrame();
      label('Deployments › New deployment', 70, 296, {
        size: 13,
        color: C.muted,
      });
      [
        ['Application', VER],
        ['Target', 'globex-vm-01 (Docker)'],
      ].forEach(function (v, i) {
        var y = 336 + i * 44;
        tile(240, y, 340, 36, {r: 8, c: '#ffffff', z: 100, g: 'field'});
        label(v[0], 84, y + 4, {size: 12, color: C.muted});
        label(v[1], 396, y + 4, {font: 'mono', size: 12, anchor: 'end'});
      });
      label('Run this on the target host:', 70, 444, {size: 13});
      box(240, 500, 340, 84, {r: 10, c: C.term, z: 100});
      label('curl "https://' + DOMAIN + '/api/v1/connect', 82, 482, {
        font: 'mono',
        size: 10,
        color: C.termInk,
      });
      label('?targetId=8f3c2a71-…&targetSecret=••••••••"', 82, 503, {
        font: 'mono',
        size: 10,
        color: C.termInk,
      });
      label('| docker compose -f - up -d', 82, 524, {
        font: 'mono',
        size: 10,
        color: C.termInk,
      });
      tile(130, 572, 120, 36, {r: 18, c: C.ink, z: 100, g: 'copy'});
      label('Copy', 130, 577, {
        size: 13,
        weight: 600,
        color: C.onInk,
        anchor: 'middle',
      });
      if (state !== 'a') {
        tile(240, 650, 340, 1.5, {c: '#d5dde5', z: 100, g: 'portal-rule'});
        label('globex-vm-01 · Docker', 70, 690, {size: 13, weight: 600});
        label(VER, 70, 716, {font: 'mono', size: 12.5});
        status(326, 712, state === 'b' ? 'wait' : 'ok', 'portal');
        label(state === 'b' ? 'Progressing' : 'Healthy', 340, 717, {
          size: 12.5,
          weight: 600,
          color: state === 'b' ? C.amber : C.green,
        });
      }
      if (state === 'c')
        SERVICES.forEach(function (sv, i) {
          var y = 752 + i * 30;
          label(sv[0] + '-1', 84, y + 4, {font: 'mono', size: 12});
          status(326, y, 'ok', 'portal-' + sv[0]);
          label('healthy', 340, y + 4, {size: 12, color: C.green});
        });
      customerEnv(695, 500, 470, 780, 'Globex Bank', 'globex-vm-01 · Docker');
    }
    kfs.push(
      kf('deliver-a', {
        step: '03 / DELIVER',
        headline: 'Your portal. Your domain. One command.',
        beat: 'Your portal shows one command',
      }),
    );
    portal('a');
    box(695, 300, 420, 130, {r: 14, c: C.term, z: 100});
    label('admin@globex:~$ curl "https://' + DOMAIN + '/…" \\', 504, 270, {
      font: 'mono',
      size: 10,
      color: C.termInk,
    });
    label('>   | docker compose -f - up -d', 504, 294, {
      font: 'mono',
      size: 10,
      color: C.termInk,
    });
    label('[+] Running 3/3', 504, 330, {
      font: 'mono',
      size: 11.5,
      color: C.green,
    });

    kfs.push(
      kf('deliver-b', {
        step: '03 / DELIVER',
        headline: 'Your portal. Your domain. One command.',
        beat: 'Controller connects outbound to your domain',
      }),
    );
    portal('b');
    controller(610, 250, 180, 'pulls, runs, reports');
    link(516, 250, 440, 300, ['status', 'deploy', 'status']);

    kfs.push(
      kf('deliver-c', {
        step: '03 / DELIVER',
        headline: 'Your portal. Your domain. One command.',
        beat: 'Four services healthy, status reported',
      }),
    );
    portal('c');
    controller(610, 250, 180, 'pulls, runs, reports');
    link(516, 250, 440, 300, ['status', 'status', 'status']);
    [
      [610, 290, 610, 400],
      [590, 400, 810, 400],
      [590, 400, 590, 432],
      [810, 400, 810, 432],
    ].forEach(s =>
      pill(s[0], s[1], s[2], s[3], 4, {c: C.line, z: 100, g: 'bus'}),
    );
    SERVICES.forEach(function (sv, i) {
      var x = i % 2 ? 810 : 590,
        y = i < 2 ? 470 : 590;
      node(sv[0], x, y, sv[1], sv[2], {
        w: 210,
        c: C.fill,
        ts: sv[0] === 'worker' ? 12.5 : 15,
      });
      status(x + 87, y - 17, 'ok', sv[0]);
    });

    // K5: step 04, license: entitlements plus a signed license key, verified offline
    // white label: the license is a page in Atlas AI's own portal, next to Globex Bank's deployment
    function licensePortal(withToken) {
      portalFrame('Atlas AI'); // Atlas AI's own view of the customer, on its own domain
      label('Licenses › Globex Bank', 70, 296, {size: 13, color: C.muted});
      [
        ['Application', 'Atlas AI 1.x'],
        ['Artifacts', 'frontend, backend, worker'],
        ['License key', 'GLOBEX_BANK'],
        ['Payload', '{"workers": 20, "plan": "enterprise"}'],
        ['Valid', '2026-11-06 → 2027-11-06'],
      ].forEach(function (v, i) {
        var y = 336 + i * 44;
        tile(240, y, 340, 36, {r: 8, c: '#ffffff', z: 100, g: 'field'});
        label(v[0], 84, y + 4, {size: 12, color: C.muted});
        label(v[1], 396, y + 4, {
          font: 'mono',
          size: v[0] === 'Payload' ? 10.5 : 12,
          anchor: 'end',
        });
      });
      label('Token', 70, 572, {size: 12.5, color: C.muted});
      if (withToken) {
        tile(240, 608, 340, 48, {id: 'token', r: 10, c: C.term, z: 110});
        label('eyJhbGciOiJFZERTQSJ9…', 86, 613, {
          font: 'mono',
          size: 13,
          color: C.termInk,
        });
      } else
        label("in the deployment's env file", 70, 602, {
          size: 12.5,
          color: C.muted,
        });
    }
    kfs.push(
      kf('license-a', {
        step: '04 / LICENSE',
        headline: 'Sign the license. Check it offline.',
        beat: 'Signed license in your own portal',
      }),
    );
    licensePortal(true);
    customerEnv(695, 500, 470, 780, 'Globex Bank', 'globex-vm-01 · Docker');
    controller(610, 250, 180, 'pulls, runs, reports');
    link(516, 250, 440, 300, ['status', 'deploy']);
    [
      [610, 290, 610, 400],
      [590, 400, 810, 400],
      [590, 400, 590, 432],
      [810, 400, 810, 432],
    ].forEach(s =>
      pill(s[0], s[1], s[2], s[3], 4, {c: C.line, z: 100, g: 'bus'}),
    );
    SERVICES.forEach(function (sv, i) {
      var x = i % 2 ? 810 : 590,
        y = i < 2 ? 470 : 590;
      node(sv[0], x, y, sv[1], sv[2], {
        w: 210,
        c: C.fill,
        ts: sv[0] === 'worker' ? 12.5 : 15,
      });
      status(x + 87, y - 17, 'ok', sv[0]);
    });

    kfs.push(
      kf('license-b', {
        step: '04 / LICENSE',
        headline: 'Sign the license. Check it offline.',
        beat: 'Verified offline, no call home',
      }),
    );
    licensePortal(false);
    customerEnv(695, 500, 470, 780, 'Globex Bank', 'globex-vm-01 · offline');
    controller(570, 220, 150);
    // the cable to the portal is cut for this beat: the license is checked without a connection
    pill(436, 262, 452, 256, 4, {c: C.line, z: 90, g: 'cable'});
    pill(474, 248, 495, 240, 4, {c: C.line, z: 90, g: 'cable'});
    pill(457, 244, 469, 260, 3.5, {c: C.red, z: 95, g: 'cut'});
    pill(457, 260, 469, 244, 3.5, {c: C.red, z: 95, g: 'cut'});
    label('offline', 662, 226, {font: 'mono', size: 12, color: C.red});
    tile(695, 320, 410, 50, {id: 'token', r: 10, c: C.term, z: 110});
    label('LICENSE_TOKEN=eyJhbGciOiJFZERTQSJ9…', 508, 325, {
      font: 'mono',
      size: 12.5,
      color: C.termInk,
    });
    tile(695, 388, 410, 46, {r: 10, c: C.fill, z: 105, g: 'pubkey'});
    glyph('key', 518, 388, 20, {c: C.deep, bg: C.fill, g: 'glyph:pubkey'});
    label('Public key, built into the image', 538, 393, {
      size: 13,
      weight: 600,
    });
    box(695, 530, 410, 170, {r: 14, c: C.term, z: 100});
    [
      'backend-1  checking license with embedded public key',
      'backend-1  EdDSA signature ok',
      'backend-1  workers=20 plan=enterprise exp=2027-11-06',
    ].forEach(function (t, i) {
      label(t, 504, 488 + i * 30, {font: 'mono', size: 11.5, color: '#c9d6e2'});
    });
    check(500, 670, {c: C.green, z: 110, g: 'ok-check'});
    label('Verified offline, no call home', 528, 676, {
      size: 15,
      weight: 600,
      color: C.green,
    });

    // K6: step 05, debugging with an agent pointed at the Distr logs (back at Globex Bank)
    function operateTop(tw, version, backendOk) {
      hub({cx: 230, cy: 250, s: 0.32, tw: tw}, version);
      customerEnv(695, 262, 470, 330, 'Globex Bank', 'globex-vm-01 · Docker');
      controller(548, 290, 150);
      link(
        470,
        290,
        312,
        250,
        backendOk ? ['status', 'status'] : ['error', 'error'],
      );
      SERVICES.forEach(function (sv, i) {
        var x = i % 2 ? 834 : 712,
          y = i < 2 ? 250 : 316,
          ok = sv[0] !== 'backend' || backendOk;
        chip(sv[0], x, y, sv[1], sv[0], {w: 110});
        status(x + 43, y - 10, ok ? 'ok' : 'err', sv[0]);
      });
    }
    kfs.push(
      kf('operate-a', {
        step: '05 / OPERATE',
        headline: 'From alert to 1.0.1 without SSH.',
        beat: 'Alert: backend unhealthy at Globex Bank',
      }),
    );
    operateTop(TW.s5a, VER, false);
    disc(297, 174, 50, {id: 'alert', c: C.red, z: 230});
    glyph('bell', 297, 174, 28, {
      c: C.onColor,
      bg: C.red,
      g: 'glyph:alert',
      z: 240,
    });
    label('Alert: backend unhealthy', 230, 444, {
      size: 14,
      weight: 600,
      color: C.red,
      anchor: 'middle',
    });

    function logRows(errorRow) {
      box(500, 755, 840, 370, {r: 18, c: '#f4f6f9', z: 100});
      label('GET /api/v1/deployments/7d1e…/logs?resource=backend-1', 110, 606, {
        font: 'mono',
        size: 13,
        color: C.muted,
      });
      var lens = [520, 380, 610, 300, 450, 0, 560, 340, 470];
      lens.forEach(function (len, i) {
        var y = 644 + i * 31;
        pill(112, y, 186, y, 8, {c: '#d9e1e8', z: 110, g: 'log-ts'});
        if (i === errorRow) {
          tile(500, y, 812, 28, {id: 'errband', r: 8, c: '#fde3e3', z: 105});
          label(
            'ERROR: column "quota" of relation "runs" already exists',
            206,
            y + 5,
            {font: 'mono', size: 12.5, color: C.red},
          );
        } else
          pill(206, y, 206 + len, y, 8, {c: '#e3e9ef', z: 110, g: 'log-msg'});
      });
    }
    kfs.push(
      kf('operate-b', {
        step: '05 / OPERATE',
        headline: 'From alert to 1.0.1 without SSH.',
        beat: 'Agent finds the cause in logs',
      }),
    );
    operateTop(TW.s5b, VER, false);
    box(500, 498, 840, 60, {r: 30, c: '#f1f4f8', z: 100});
    glyph('sparkles', 136, 498, 28, {
      c: C.deep,
      bg: '#f1f4f8',
      g: 'glyph:agent',
    });
    label(
      '> The backend at Globex Bank is unhealthy. Find out why.',
      164,
      504,
      {font: 'mono', size: 15},
    );
    logRows(5);
    pill(96, 789, 96, 811, 5, {id: 'cursor', c: C.deep, z: 120});
    glyph('sparkles', 890, 799, 22, {
      c: C.deep,
      g: 'glyph:agent-note',
      bg: '#fde3e3',
      z: 120,
    });

    kfs.push(
      kf('operate-c', {
        step: '05 / OPERATE',
        headline: 'From alert to 1.0.1 without SSH.',
        beat: '1.0.1 rolled out, status healthy',
      }),
    );
    operateTop(TW.s5c, APP + ' 1.0.1', true);
    box(500, 498, 840, 60, {r: 30, c: '#f1f4f8', z: 100});
    glyph('sparkles', 136, 498, 28, {
      c: C.deep,
      bg: '#f1f4f8',
      g: 'glyph:agent',
    });
    label('Tagged 1.0.1. Globex Bank: 1.0.0 → 1.0.1', 164, 504, {
      font: 'mono',
      size: 15,
    });
    box(500, 690, 840, 200, {r: 18, c: '#f4f6f9', z: 100});
    label('migrations/0007_add_run_quota.sql', 110, 626, {
      font: 'mono',
      size: 13,
      color: C.muted,
    });
    tile(500, 676, 800, 34, {id: 'errband', r: 8, c: '#fde3e3', z: 105});
    label('- ALTER TABLE runs ADD COLUMN quota int', 116, 681, {
      font: 'mono',
      size: 13,
      color: C.red,
    });
    tile(500, 718, 800, 34, {id: 'okband', r: 8, c: '#dff3e8', z: 105});
    label('+ ALTER TABLE runs ADD COLUMN IF NOT EXISTS quota int', 116, 723, {
      font: 'mono',
      size: 13,
      color: C.green,
    });
    pill(96, 708, 96, 730, 5, {id: 'cursor', c: C.green, z: 120});
    label('Recovered · ' + APP + ' 1.0.1 · Healthy', 484, 418, {
      font: 'mono',
      size: 12.5,
      color: C.green,
    });

    // K11: step 06, scale: a new release reaches every customer, on every cloud, in government
    // regions, on-prem and in air-gapped sites, worldwide (Atlas AI's view in Distr)
    kfs.push(
      kf('scale', {
        step: '06 / SCALE',
        headline: 'One release, twelve environments.',
        beat: '12 of 12 customers on 1.1.0',
      }),
    );
    hub({cx: 500, cy: 470, s: 0.32, tw: TW.s6}, APP + ' 1.1.0');
    // labels from STORY.md; "On-prem · VM" is Globex Bank from steps 03 to 05. Air-gapped sites
    // get their release as a bundle: no live link and no health status behind the gap
    var ENVS = [
      ['AWS · eu-central-1', 'cloud'],
      ['Azure · westeurope', 'cloud'],
      ['Air-gapped · defense', 'server-off', true],
      ['GCP · us-central1', 'cloud'],
      ['AWS GovCloud · us-gov-west-1', 'shield-check', false, false, 208],
      ['On-prem · VM', 'server', false, true],
      ['Kubernetes · data center', 'ship-wheel'],
      ['AWS · ap-northeast-1', 'cloud'],
      ['Air-gapped · utility', 'server-off', true],
      ['Azure Gov · usgovvirginia', 'shield-check'],
      ['Bare metal · factory', 'server'],
      ['GCP · southamerica-east1', 'cloud', false, false, 180],
    ];
    ENVS.forEach(function (env, k) {
      var a = rad(-90 + k * 30),
        w = env[4] || 176,
        ex = 500 + 345 * Math.cos(a),
        // a wider chip (a long label) grows away from the hub, so it keeps its gap to the others
        x = ex + (Math.sign(Math.round(Math.cos(a) * 10)) * (w - 176)) / 2,
        y = 470 + 305 * Math.sin(a),
        gap = env[2];
      // connection to the hub: a live link with status traffic or a dashed bundle line for air-gapped sites
      var x1 = ex - Math.cos(a) * 95,
        y1 = y - Math.sin(a) * 32,
        x2 = 500 + Math.cos(a) * 92,
        y2 = 470 + Math.sin(a) * 92;
      if (gap) {
        for (var d = 0; d < 5; d++) {
          var u0 = d / 5,
            u1 = u0 + 0.11;
          pill(
            mix(x2, x1, u0),
            mix(y2, y1, u0),
            mix(x2, x1, u1),
            mix(y2, y1, u1),
            3,
            {c: C.line, z: 88, g: 'scale-dash'},
          );
        }
        glyph('package', mix(x2, x1, 0.62), mix(y2, y1, 0.62) - 14, 18, {
          c: C.deep,
          bg: '#ffffff',
          g: 'glyph:bundle:' + k,
          z: 96,
        });
        label('bundle 1.1.0', mix(x2, x1, 0.62) + 14, mix(y2, y1, 0.62) - 9, {
          font: 'mono',
          size: 10.5,
          color: C.muted,
        });
      } else {
        pill(x1, y1, x2, y2, 2.5, {c: C.line, z: 88, g: 'scale-link'});
        tile(mix(x1, x2, 0.5), mix(y1, y2, 0.5), 9, 9, {
          r: 2.5,
          c: C.green,
          z: 95,
          g: 'packet',
          flow: {
            x1: x1,
            y1: y1,
            x2: x2,
            y2: y2,
            speed: 0.4,
            phase: (k * 0.37) % 1,
          },
        });
      }
      var fill = gap ? '#e9edf2' : env[3] ? C.tint : C.fill;
      tile(x, y, w, 46, {r: 12, c: fill, z: 110, g: 'env'});
      glyph(env[1], x - w / 2 + 20, y, 18, {
        c: gap ? C.muted : C.deep,
        bg: fill,
        g: 'glyph:env:' + k,
        z: 115,
      });
      label(env[0], x - w / 2 + 34, y + 6, {
        size: env[0].length > 22 ? 10.5 : 11.5,
        weight: 600,
      });
      if (!gap) status(x + w / 2 - 11, y - 12, 'ok', 'env:' + k);
    });
    label('12 of 12 on 1.1.0 · 2 by bundle', 500, 850, {
      font: 'mono',
      size: 13,
      color: C.muted,
      anchor: 'middle',
    });

    // The product section before the finale (time-driven while it is on screen): the tiles of
    // step 05 become the first product's mosaic, then all panes flow from one product into the
    // next; visitors can step through with the buttons, the arrow keys and the dots
    heroPanes = Math.max.apply(
      null,
      HERO.map(hp => mosaicCells(hp[2], 500, 420).length),
    );
    HERO.forEach(function (hp, i) {
      kfs.push(
        kf('product-' + hp[2], {
          step: '07 / PRODUCT',
          headline: 'Everything in the cube.',
          beat:
            'Product ' +
            (i + 1) +
            ' of 15: ' +
            hp[0] +
            ' (on its own clock, about 2.7 s each)',
          product: i + 1,
        }),
      );
      mosaic(hp[2], 500, 420);
      label(String(i + 1).padStart(2, '0') + ' / 15', 500, 712, {
        font: 'mono',
        size: 12,
        color: C.muted,
        anchor: 'middle',
      });
      label(hp[0], 500, 756, {
        font: 'display',
        size: 30,
        weight: 600,
        anchor: 'middle',
      });
      label(hp[1], 500, 792, {size: 16, color: C.muted, anchor: 'middle'});
      // the slider (dots, previous and next) is a control: no pointer glow or ripple on it (fixed)
      for (var j = 0; j < 15; j++)
        tile(290 + j * 30, 860, j === i ? 34 : 12, 8, {
          id: 'dot:' + j,
          r: 4,
          c: j === i ? C.deep : '#d5dee7',
          z: 100,
          fixed: true,
        });
      // previous and next buttons beside the dots: visitors set their own pace
      [
        [244, -1],
        [756, 1],
      ].forEach(function (b) {
        disc(b[0], 860, 40, {
          id: 'nav:' + b[1],
          c: '#eef3f7',
          z: 100,
          fixed: true,
        });
        pill(b[0] - 3 * b[1], 852, b[0] + 4 * b[1], 860, 4, {
          id: 'nav:' + b[1] + ':a',
          c: C.ink,
          z: 105,
          fixed: true,
        });
        pill(b[0] + 4 * b[1], 860, b[0] - 3 * b[1], 868, 4, {
          id: 'nav:' + b[1] + ':b',
          c: C.ink,
          z: 105,
          fixed: true,
        });
      });
    });

    // K7: finale, everything returns into the cube and it clicks back into the logo pose
    kfs.push(
      kf('finale', {
        step: '08 / FINALE',
        headline: 'Every step ran through Distr.',
        beat: 'Every tile returns, all layers turn once more: the logo again',
      }),
    );
    cube('cube', 3, {cx: 500, cy: 500, s: 1.05, tw: TW.fin});

    kfs.forEach(k => {
      positions(k);
    });
    return kfs;
  }

  // projected board positions of all elements of a keyframe
  function positions(k) {
    if (k.pos) return k.pos;
    k.pos = k.els.map(function (el) {
      var st = el.actor ? actorState(el, k.actors[el.actor]) : el.st;
      var pp = proj(st.p),
        w = Math.max(st.w, 0.02) * PX,
        h = Math.max(st.h, 0.02) * PX;
      return {
        el: el,
        x: pp[0],
        y: pp[1],
        front: dot(qRot(st.q, [0, 0, 1]), D) > 0.03,
        area: w * h,
        aspect: w / h,
      };
    });
    return k.pos;
  }
  // Greedy matching after normalizing both point sets to the unit square: dst[i] gets src index.
  function matchShape(src, dst) {
    var nb = pts => {
      var x0 = Math.min.apply(
          null,
          pts.map(p => p[0]),
        ),
        x1 = Math.max.apply(
          null,
          pts.map(p => p[0]),
        );
      var y0 = Math.min.apply(
          null,
          pts.map(p => p[1]),
        ),
        y1 = Math.max.apply(
          null,
          pts.map(p => p[1]),
        );
      return pts.map(p => [
        (p[0] - x0) / (x1 - x0 || 1),
        (p[1] - y0) / (y1 - y0 || 1),
      ]);
    };
    var a = nb(src),
      b = nb(dst),
      pairs = [];
    b.forEach((q, i) =>
      a.forEach((p, j) =>
        pairs.push([Math.hypot(p[0] - q[0], p[1] - q[1]), i, j]),
      ),
    );
    pairs.sort((u, v) => u[0] - v[0]);
    var out = new Array(dst.length),
      used = new Set();
    pairs.forEach(function (p) {
      if (out[p[1]] == null && !used.has(p[2])) {
        out[p[1]] = p[2];
        used.add(p[2]);
      }
    });
    return out;
  }
  // Morton (Z-order) code: sorting fragments by it keeps neighbors together, so fragment i of
  // one keyframe lands near fragment i of the next and the swarm reads as one flow
  function morton(x, y) {
    var xi = Math.max(0, Math.min(1023, Math.round(x))),
      yi = Math.max(0, Math.min(1023, Math.round(y))),
      z = 0;
    for (var b = 0; b < 10; b++)
      z |= (((xi >> b) & 1) << (2 * b)) | (((yi >> b) & 1) << (2 * b + 1));
    return z >>> 0;
  }

  // a panel fragment's place, size, corners, color and layer: equal keys in two keyframes mean
  // the fragment does not change between them
  var fragKey = el =>
    [el.bx, el.by, el.st.w, el.st.h, el.st.z]
      .concat(el.st.r, el.st.c)
      .map(v => v.toFixed(3))
      .join(',');

  // ---------- slots: stable tile identities across keyframes ----------
  function assignSlots(kfs) {
    var slotOfId = new Map(),
      n = 0,
      anonSlots = [],
      prevGroups = new Map(),
      prevPos = new Map(),
      prevM = {frag: [], sym: []},
      prevFrag = new Map(),
      prevActor = [];
    kfs.forEach(function (k) {
      var taken = new Set(),
        slots = new Array(k.els.length),
        pending = [],
        groups = new Map();
      k.els.forEach(function (el, j) {
        if (el.id) {
          var s = slotOfId.get(el.id);
          if (s == null) {
            s = n++;
            slotOfId.set(el.id, s);
          }
          slots[j] = s;
          taken.add(s);
        } else (groups.get(el.g) || groups.set(el.g, []).get(el.g)).push(j);
      });
      // panel fragments and hero symbol tiles: proportional mapping in Morton order between the
      // two keyframes. The tiles of an actor that disappears (the Distr cube in the hero and in
      // step 03) join the pool, so the cube itself breaks apart into the next shape; those
      // tiles turn back into the cube when it returns.
      var vanish = prevActor.filter(sl => !k.actors[sl[1]]).map(sl => sl[0]),
        curM = {};
      ['frag', 'sym'].forEach(function (gname) {
        var list = (groups.get(gname) || [])
          .slice()
          .sort(
            (a, b) =>
              morton(k.pos[a].x, k.pos[a].y) - morton(k.pos[b].x, k.pos[b].y),
          );
        groups.delete(gname);
        curM[gname] = list;
        if (!list.length) return;
        // a panel that stays where it was (the customer portal from step 03 to 04) keeps its
        // fragments: they rest while the rest of the scene morphs around them
        if (gname === 'frag')
          list = list.filter(function (j) {
            var s = prevFrag.get(fragKey(k.els[j]));
            if (s == null || taken.has(s)) return true;
            slots[j] = s;
            taken.add(s);
            return false;
          });
        // a pool that was empty in the previous keyframe takes over the other pool: the hero's
        // panes stream straight into step 01's fragments
        var prevPool = prevM[gname].length
          ? prevM[gname]
          : prevM[gname === 'frag' ? 'sym' : 'frag'];
        var pool = prevPool.concat(vanish).filter(sl => !taken.has(sl));
        pool.sort(
          (a, b) =>
            morton(prevPos.get(a)[0], prevPos.get(a)[1]) -
            morton(prevPos.get(b)[0], prevPos.get(b)[1]),
        );
        list.forEach(function (j, idx) {
          var s = pool.length
            ? pool[Math.floor((idx * pool.length) / list.length)]
            : null;
          if (s != null && !taken.has(s)) {
            slots[j] = s;
            taken.add(s);
          } else pending.push(j);
        });
      });
      groups.forEach(function (js, g) {
        var prev = prevGroups.get(g) || [];
        js.forEach(function (j, idx) {
          if (idx < prev.length && !taken.has(prev[idx])) {
            slots[j] = prev[idx];
            taken.add(prev[idx]);
          } else pending.push(j);
        });
      });
      // the rest: nearest free anonymous slot that was visible in the previous keyframe; cost is
      // distance plus a penalty for very different size or aspect (a chip should not become a dash)
      var cand = anonSlots.filter(s => !taken.has(s) && prevPos.has(s)),
        pairs = [];
      pending.forEach(j =>
        cand.forEach(s => {
          var p = prevPos.get(s),
            q = k.pos[j];
          pairs.push([
            Math.hypot(p[0] - q.x, p[1] - q.y) +
              120 * Math.abs(Math.log(p[2] / q.area)) +
              80 * Math.abs(Math.log(p[3] / q.aspect)),
            j,
            s,
          ]);
        }),
      );
      pairs.sort((u, v) => u[0] - v[0]);
      var done = new Set();
      pairs.forEach(function (p) {
        if (!done.has(p[1]) && !taken.has(p[2])) {
          slots[p[1]] = p[2];
          taken.add(p[2]);
          done.add(p[1]);
        }
      });
      pending.forEach(function (j) {
        if (done.has(j)) return;
        var s = anonSlots.find(x => !taken.has(x));
        if (s == null) {
          s = n++;
          anonSlots.push(s);
        }
        slots[j] = s;
        taken.add(s);
      });
      k.slotEl = new Map();
      slots.forEach((s, j) => k.slotEl.set(s, j));
      prevGroups = new Map();
      groups.forEach((js, g) =>
        prevGroups.set(
          g,
          js.map(j => slots[j]),
        ),
      );
      prevM = {
        frag: curM.frag.map(j => slots[j]),
        sym: curM.sym.map(j => slots[j]),
      };
      prevFrag = new Map();
      curM.frag.forEach(j => prevFrag.set(fragKey(k.els[j]), slots[j]));
      prevActor = [];
      k.els.forEach((el, j) => {
        if (el.actor && k.pos[j].front) prevActor.push([slots[j], el.actor]);
      });
      prevPos = new Map();
      slots.forEach((s, j) =>
        prevPos.set(s, [
          k.pos[j].x,
          k.pos[j].y,
          k.pos[j].area,
          k.pos[j].aspect,
        ]),
      );
    });
    return n;
  }

  // ---------- interpolation ----------
  function lerpActor(a, b, t) {
    return {
      cx: mix(a.cx, b.cx, t),
      cy: mix(a.cy, b.cy, t),
      s: mix(a.s, b.s, t),
      yaw: mix(a.yaw || 0, b.yaw || 0, t),
      z: mix(a.z, b.z, t),
      n: a.n,
      pal: t < 0.5 ? a.pal : b.pal,
      tw: a.tw.map((v, i) => mix(v, b.tw[i], t)),
    };
  }
  function displayColor(st) {
    if (!st.shade) return st.c;
    return mix3(st.c, shadeColor(qRot(st.q, [0, 0, 1]), st.pal), st.shade);
  }
  function nearest(k, x, y) {
    var best = -1,
      bd = 1e9;
    k.pos.forEach(function (p, j) {
      if (!p.front) return;
      var d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
      if (d < bd) {
        bd = d;
        best = j;
      }
    });
    return best;
  }
  var hash = s => ((s * 2654435761) >>> 0) / 4294967296;

  function frame(kfs, nSlots, T, time, ambientOn, base) {
    base = base || 0;
    var k = Math.min(Math.floor(T), kfs.length - 1),
      f = T - k;
    if (k >= kfs.length - 1) {
      k = kfs.length - 1;
      f = 0;
    }
    var A = kfs[k],
      B = kfs[Math.min(k + 1, kfs.length - 1)];
    var ta = ease(clamp01((f - 0.12) / 0.72)),
      tt = ease(clamp01((f - 0.18) / 0.7));
    var act = {};
    Object.keys(A.actors).forEach(n => {
      act[n] = B.actors[n]
        ? lerpActor(A.actors[n], B.actors[n], ta)
        : A.actors[n];
    });
    Object.keys(B.actors).forEach(n => {
      if (!act[n]) act[n] = B.actors[n];
    });
    if (act.cube && B.actors.cube && A.actors.cube)
      act.cube.tw = A.actors.cube.tw.map((v, i) =>
        mix(v, B.actors.cube.tw[i], tt),
      );
    var stOf = el => (el.actor ? actorState(el, act[el.actor]) : el.st);
    var emit = B.actors.cube
      ? [B.actors.cube.cx, B.actors.cube.cy]
      : [500, 500];
    var amp = ambientOn ? 1 - smooth(0, 0.1, Math.min(f, 1 - f)) : 0;
    var out = [];
    for (var s = base; s < base + nSlots; s++) {
      var ja = A.slotEl.get(s),
        jb = B.slotEl.get(s),
        ea = ja != null ? A.els[ja] : null,
        eb = jb != null ? B.els[jb] : null,
        st;
      if (f === 0 || A === B) {
        if (!ea) continue;
        st = stOf(ea);
        if (st.amb && amp > 0) st = ambient(st, time, amp);
      } else if (ea && eb && ea.actor && ea.actor === eb.actor) st = stOf(eb);
      else {
        if (!ea && !eb) continue;
        var role = ea && eb ? 'move' : ea ? 'out' : 'in';
        var sa, sb, pos;
        if (ea) sa = stOf(ea);
        if (eb) sb = stOf(eb);
        // a tile that leaves is absorbed by the nearest tile of the next keyframe, a tile that
        // arrives splits off the nearest tile of the previous one: it keeps its own shape and
        // only scales, so nothing pops and nothing smears
        if (!eb) {
          var pa = A.pos[ja],
            an = nearest(B, pa.x, pa.y),
            anB = stOf(B.els[an]);
          sb = Object.assign({}, sa, {
            p: anB.p,
            c: displayColor(sa),
            shade: 0,
            s: 0,
            z: anB.z - 0.1,
            amb: null,
          });
          pos = [B.pos[an].x, B.pos[an].y];
        } else pos = [B.pos[jb].x, B.pos[jb].y];
        if (!ea) {
          var pb = B.pos[jb],
            an2 = nearest(A, pb.x, pb.y),
            anA = stOf(A.els[an2]);
          sa = Object.assign({}, sb, {
            p: anA.p,
            c: displayColor(anA),
            shade: 0,
            s: 0,
            z: anA.z - 0.1,
            amb: null,
          });
        }
        // the rest-state animations of A fade out and those of B fade in with the morph
        if (sa.amb && amp > 0) sa = ambient(sa, time, amp);
        if (sb.amb && amp > 0) sb = ambient(sb, time, amp);
        var rank = clamp01(
          Math.hypot(pos[0] - emit[0], pos[1] - emit[1]) / 800,
        );
        var w0 =
          role === 'out'
            ? 0.15 * rank
            : role === 'move'
              ? 0.05 + 0.25 * rank
              : 0.2 + 0.2 * rank;
        if (ea && ea.kind && ea.kind !== 'sticker' && !eb) w0 += 0.12; // absorbed slabs follow their stickers
        if (sa.frag || sb.frag) w0 += 0.12 * hash(s * 13 + 5) - 0.04; // fragments scatter unevenly
        if (sa.swirl || sb.swirl)
          w0 = 0.04 + 0.22 * rank + 0.14 * hash(s * 17 + 3); // hero panes leave in a loose wave
        var t = ease(clamp01((f - Math.max(0, w0)) / 0.6));
        st = interp(sa, sb, t, s, role === 'move');
      }
      if (st.flow && amp > 0) {
        var u = (time * st.flow.speed + st.flow.phase) % 1;
        var fp = b2w(
          mix(st.flow.x1, st.flow.x2, u),
          mix(st.flow.y1, st.flow.y2, u),
          0,
        );
        st = Object.assign({}, st, {
          p: mix3(st.p, fp, amp),
          s: st.s * mix(1, smooth(0, 0.12, u) * smooth(1, 0.88, u), amp),
        });
      }
      if (st.s < 0.003) continue;
      var N = qRot(st.q, [0, 0, 1]);
      if (dot(N, D) < 0.03 && !st.two) continue;
      out.push({slot: s, st: st, color: displayColor(st)});
    }
    out.sort((a, b) => a.st.z - b.st.z);
    // a label in both keyframes stays on through the morph instead of fading out and back in
    var labelKey = l =>
      [l.text, l.x, l.y, l.size, l.weight, l.font, l.color, l.anchor].join('|');
    var inA = new Set(A.labels.map(labelKey)),
      inB = new Set(B.labels.map(labelKey));
    var labels = [];
    A.labels.forEach(function (l) {
      var o = inB.has(labelKey(l)) ? 1 : clamp01((0.25 - f) * 4);
      if (o > 0) labels.push(Object.assign({o: o}, l));
    });
    if (A !== B)
      B.labels.forEach(function (l) {
        var o = clamp01((f - 0.75) * 4);
        if (o > 0 && !inA.has(labelKey(l)))
          labels.push(Object.assign({o: o}, l));
      });
    return {
      tiles: out,
      labels: labels,
      key: A.name + (f ? ' → ' + B.name : ''),
      meta: f < 0.5 ? A.meta : B.meta,
    };
  }
  var near = (u, v) => u.every((x, i) => Math.abs(x - v[i]) < 1e-6);
  var sameTile = (a, b) =>
    !a.shade &&
    !b.shade &&
    a.s === b.s &&
    a.z === b.z &&
    Math.abs(a.w - b.w) < 1e-6 &&
    Math.abs(a.h - b.h) < 1e-6 &&
    near(a.p, b.p) &&
    near(a.q, b.q) &&
    near(a.r, b.r) &&
    near(a.c, b.c);
  function interp(a, b, t, slot, moving) {
    // a tile that is the same in both keyframes rests: no burst, no flight layer
    if (sameTile(a, b)) return a;
    var d = sub(b.p, a.p),
      len = Math.hypot(d[0], d[1], d[2]),
      p = mix3(a.p, b.p, t),
      sn = Math.sin(Math.PI * t);
    var frag = a.frag || b.frag,
      q = qSlerp(a.q, b.q, t);
    if (frag) {
      // fragments scatter: a burst in a random direction, a spin, then they come together again
      var ang = hash(slot * 3 + 1) * 2 * Math.PI,
        dist = (0.5 + 1.1 * hash(slot * 5 + 2)) * sn;
      p = add(
        p,
        add(scl(R, Math.cos(ang) * dist), scl(UP, Math.sin(ang) * dist)),
      );
      q = qMul(qAxis(D, (hash(slot * 7 + 3) - 0.5) * 1.8 * sn), q);
    } else if (len > 0.01) {
      // hero panes all curve the same way round, so a morph turns like a slow vortex (mazemail.dev)
      var swirl = a.swirl || b.swirl;
      var perp = nrm(cross(D, d)),
        bend =
          sn *
          len *
          (swirl ? 0.16 + 0.06 * hash(slot) : 0.06 + 0.12 * hash(slot)) *
          (swirl || hash(slot + 7) > 0.5 ? 1 : -1);
      p = add(p, scl(perp, bend));
    }
    // travel small: flights dip in size mid-air; shrinking tiles shrink early, growing late
    var dip = frag
      ? 1 - 0.45 * sn
      : a.swirl || b.swirl
        ? 1 - 0.18 * sn
        : moving
          ? 1 - Math.min(0.5, (len * PX) / 900) * sn
          : 1;
    var shrinking = b.w * b.h * b.s * b.s < a.w * a.h * a.s * a.s;
    var ts = !moving
      ? t
      : frag
        ? shrinking
          ? ease(clamp01(t / 0.5))
          : t
        : shrinking
          ? ease(clamp01(t / 0.6))
          : ease(clamp01((t - 0.4) / 0.6));
    var w = mix(a.w, b.w, ts),
      h = mix(a.h, b.h, ts);
    var r = a.r.map((v, i) => {
      var x = mix(v, b.r[i], ts);
      return frag ? Math.max(x, 0.3 * Math.min(w, h) * sn) : x;
    });
    return {
      p: p,
      q: q,
      w: w,
      h: h,
      r: r,
      c: mix3(displayColor(a), displayColor(b), t),
      shade: 0,
      s: mix(a.s, b.s, ts) * dip,
      // tiles in flight travel on a raised layer, so they pass over the scene instead of under it
      z: moving ? (t < 0.5 ? a.z : b.z) + 60 * sn : mix(a.z, b.z, t),
      frag: frag,
      swirl: a.swirl || b.swirl,
      fixed: a.fixed || b.fixed,
      flow: t < 0.5 ? a.flow : b.flow,
    };
  }

  // ---------- pointer glow and click ripples (hero only, after mazemail.dev's dots) ----------
  // Tiles near the pointer light up, swell a little and move aside; a click sends a ring that
  // pushes tiles outward and lights them as it passes. Each tile's offset is a damped spring,
  // so the reaction feels physical and settles by itself. Purely additive: the keyframe state
  // stays a function of T, the interaction is a short-lived offset on top.
  var springs = new Map();
  var RIPPLE = 1.1; // seconds a ripple lives
  function interact(fr, pointer, ripples, now, dt, k) {
    var rings = [];
    for (var i = ripples.length - 1; i >= 0; i--) {
      var age = (now - ripples[i].t) / RIPPLE;
      if (age >= 1) {
        ripples.splice(i, 1);
        continue;
      }
      rings.push({
        x: ripples[i].x,
        y: ripples[i].y,
        at: age * 900,
        w: 70,
        f: (1 - age) * (1 - age),
      });
    }
    fr.tiles = fr.tiles.map(function (t) {
      if (t.st.fixed) return t; // controls drawn on the stage stay put
      var pp = proj(t.st.p),
        sp = springs.get(t.slot) || {x: 0, y: 0, vx: 0, vy: 0, g: 0};
      var gx = pp[0] - pointer.x,
        gy = pp[1] - pointer.y,
        gd = Math.hypot(gx, gy),
        gt = 0,
        ax = 0,
        ay = 0,
        rg = 0;
      if (gd < 200) {
        var u = gd / 200;
        gt = (1 - u) * (1 - u) * (1 + 2 * u);
      }
      if (gd < 120 && gd > 0.01) {
        var f = (1 - gd / 120) * 22;
        ax += (gx / gd) * f;
        ay += (gy / gd) * f;
      }
      rings.forEach(function (R) {
        var rx = pp[0] - R.x,
          ry = pp[1] - R.y,
          rd = Math.hypot(rx, ry) || 1,
          band = 1 - Math.abs(rd - R.at) / R.w;
        if (band <= 0) return;
        band *= band * R.f;
        rg = Math.max(rg, band);
        ax += (rx / rd) * band * 46;
        ay += (ry / rd) * band * 46;
      });
      ax *= k;
      ay *= k;
      gt *= k;
      rg *= k;
      sp.vx += ((ax - sp.x) * 140 - sp.vx * 16) * dt;
      sp.vy += ((ay - sp.y) * 140 - sp.vy * 16) * dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.g = Math.max(rg, sp.g + (gt - sp.g) * Math.min(1, dt * 10));
      springs.set(t.slot, sp);
      if (Math.abs(sp.x) + Math.abs(sp.y) < 0.05 && sp.g < 0.005) return t;
      return {
        slot: t.slot,
        color: mix3(t.color, [1, 1, 1], 0.4 * sp.g),
        st: Object.assign({}, t.st, {
          p: add(t.st.p, bvec(sp.x, sp.y)),
          s: t.st.s * (1 + 0.14 * sp.g),
        }),
      };
    });
    return fr;
  }

  // ---------- SVG output ----------
  // a tile as a rounded rectangle (w, h, corner radii) in its own plane plus the 2D matrix that
  // places that plane on the board
  function tileGeom(st) {
    var w = st.w * st.s,
      h = st.h * st.s,
      rr = st.r.map(v => Math.max(0, Math.min(v * st.s, w / 2, h / 2)));
    var U = qRot(st.q, [1, 0, 0]),
      W = qRot(st.q, [0, 1, 0]),
      c = proj(st.p);
    var a = PX * dot(U, R),
      b = -PX * dot(U, UP),
      cc = PX * dot(W, R),
      dd = -PX * dot(W, UP);
    return {
      w: w,
      h: h,
      rr: rr,
      m: [
        a,
        b,
        -cc,
        -dd,
        c[0] - (a * w) / 2 + (cc * h) / 2,
        c[1] - (b * w) / 2 + (dd * h) / 2,
      ],
    };
  }
  function tileMarkup(t) {
    var g = tileGeom(t.st),
      w = g.w,
      h = g.h,
      rr = g.rr;
    var m = g.m.map(v => +v.toFixed(3)).join(' '),
      f = v => +v.toFixed(4);
    // rounded rectangle with one radius per corner (top-left, top-right, bottom-right, bottom-left)
    var d =
      'M' +
      f(rr[0]) +
      ' 0H' +
      f(w - rr[1]) +
      (rr[1]
        ? 'A' + f(rr[1]) + ' ' + f(rr[1]) + ' 0 0 1 ' + f(w) + ' ' + f(rr[1])
        : '') +
      'V' +
      f(h - rr[2]) +
      (rr[2]
        ? 'A' +
          f(rr[2]) +
          ' ' +
          f(rr[2]) +
          ' 0 0 1 ' +
          f(w - rr[2]) +
          ' ' +
          f(h)
        : '') +
      'H' +
      f(rr[3]) +
      (rr[3]
        ? 'A' + f(rr[3]) + ' ' + f(rr[3]) + ' 0 0 1 0 ' + f(h - rr[3])
        : '') +
      'V' +
      f(rr[0]) +
      (rr[0]
        ? 'A' + f(rr[0]) + ' ' + f(rr[0]) + ' 0 0 1 ' + f(rr[0]) + ' 0'
        : '') +
      'Z';
    return (
      '<path transform="matrix(' +
      m +
      ')" d="' +
      d +
      '" fill="' +
      toHex(t.color) +
      '"/>'
    );
  }
  var esc = s =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  var FONTS = {
    sans: 'Inter, system-ui, sans-serif',
    display: 'Poppins, Inter, sans-serif',
    mono: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  };
  function labelMarkup(l) {
    return (
      '<text x="' +
      l.x +
      '" y="' +
      l.y +
      '" font-family="' +
      FONTS[l.font] +
      '" font-size="' +
      l.size +
      '" font-weight="' +
      l.weight +
      '" fill="' +
      l.color +
      '" text-anchor="' +
      l.anchor +
      '"' +
      (l.o < 1 ? ' opacity="' + l.o.toFixed(3) + '"' : '') +
      '>' +
      esc(l.text) +
      '</text>'
    );
  }
  var DEFS = '';
  function svgMarkup(fr) {
    return (
      '<svg viewBox="0 0 1000 1000" xmlns="' +
      NS +
      '"><g>' +
      fr.tiles.map(tileMarkup).join('') +
      '</g><g>' +
      fr.labels.map(labelMarkup).join('') +
      '</g></svg>'
    );
  }

  // ---------- direct morphs between any two keyframes ----------
  // frame() morphs a keyframe into the next one. The site also jumps: a product dot goes straight
  // from product 2 to product 9; leaving the products goes from whichever product is showing
  // to the finale. For such a pair the slots are matched again, exactly as if the two keyframes
  // were neighbors (matching only ever looks at the previous keyframe). Slot numbers of a pair
  // start at 100000 times the pair's number, so pointer springs never mix two numberings.
  var pairCache = new Map(),
    pairSeq = 0;
  function pair(kfs, a, b) {
    var key = a + '>' + b,
      hit = pairCache.get(key);
    if (hit) {
      pairCache.delete(key);
      pairCache.set(key, hit);
      return hit;
    }
    var two = [kfs[a], kfs[b]].map(k => Object.assign({}, k, {slotEl: null})),
      n = assignSlots(two),
      base = 100000 * ++pairSeq;
    two.forEach(function (k) {
      var m = new Map();
      k.slotEl.forEach((j, s) => m.set(s + base, j));
      k.slotEl = m;
      k.base = base;
    });
    hit = {kfs: two, n: n, base: base};
    pairCache.set(key, hit);
    if (pairCache.size > 12) pairCache.delete(pairCache.keys().next().value);
    return hit;
  }
  // the frame at fraction f of the morph from keyframe a to keyframe b
  function frameBetween(kfs, nSlots, a, b, f, time, ambientOn) {
    if (a === b || f <= 0) return frame(kfs, nSlots, a, time, ambientOn);
    if (f >= 1) return frame(kfs, nSlots, b, time, ambientOn);
    if (b === a + 1) return frame(kfs, nSlots, a + f, time, ambientOn);
    var P = pair(kfs, a, b);
    return frame(P.kfs, P.n, f, time, ambientOn, P.base);
  }

  // ---------- themes ----------
  // The keyframes are drawn for a light page. The dark theme maps every stored tile and label color
  // once, after the keyframes are built: surfaces keep their order (white is the most raised),
  // lines and ink flip, terminals stay dark, the brand blues and the status colors stay. The cube
  // computes its colors from the logo's palette (actorState), so it looks the same in both themes.
  // Product mosaics have their own map: their light panes turn dark, their dark details light.
  var THEMES = {
    dark: {
      tile: {
        '#ffffff': '#1d2834',
        '#fffffe': '#0f1a24',
        '#fefefe': '#fefefe',
        '#f4f6f9': '#18222d',
        '#f3f6f9': '#17212b',
        '#f3f5f8': '#17212b',
        '#f1f4f8': '#17212b',
        '#eef3f7': '#151e28',
        '#e9edf2': '#243141',
        '#e7ebf0': '#243141',
        '#e6ebf1': '#243141',
        '#e3e9ef': '#27364a',
        '#dde4ec': '#26333f',
        '#d9e1e8': '#2c3b4b',
        '#d5dee7': '#34465a',
        '#d5dde5': '#34465a',
        '#c9d6e2': '#3d5166',
        '#c9d2dc': '#3d5166',
        '#9fb0c0': '#566b80',
        '#7f93a6': '#7f93a6',
        '#5b6b7a': '#93a4b5',
        '#33475a': '#a9bacb',
        '#0f1a24': '#e6edf3',
        '#0f1b26': '#060a0e',
        '#22374a': '#1b2a38',
        '#e6eef5': '#e6eef5',
        '#e6f2fb': '#13283a',
        '#bfe8f4': '#174257',
        '#fde3e3': '#3b1a20',
        '#dff3e8': '#12302a',
      },
      pane: {
        '#d6e6f2': '#263a4d',
        '#c4dcee': '#2b4862',
        '#a6d8ec': '#2a6683',
        '#0f1b26': '#d2dde8',
        '#33475a': '#93a8bc',
        '#174c76': '#2563a0',
      },
      label: {
        '#0f1a24': '#e6edf3',
        '#5b6b7a': '#8fa0b2',
        '#fffffe': '#0f1a24',
        '#22a06b': '#3fcf8e',
        '#e5484d': '#ff6b6f',
        '#2f6eb5': '#6aaef0',
      },
    },
  };
  // a color no map knows: neutrals and pale tints flip their lightness, saturated colors stay
  function flip(c) {
    var mx = Math.max(c[0], c[1], c[2]),
      mn = Math.min(c[0], c[1], c[2]),
      l = (mx + mn) / 2;
    var s = mx === mn ? 0 : (mx - mn) / (1 - Math.abs(2 * l - 1));
    if (s > 0.35 && l < 0.8) return c;
    var k =
      (l > 0.5 ? 0.09 + (1 - l) * 0.75 : 0.92 - l * 0.4) / Math.max(l, 1e-3);
    return c.map(v => clamp01(v * k));
  }
  // theme: "light" or "dark"; returns the colors that had no entry in the maps
  function applyTheme(kfs, theme) {
    var T = THEMES[theme],
      unknown = new Set();
    kfs.forEach(function (k) {
      k.els.forEach(function (el) {
        var st = el.st;
        if (!st || !st.c) return;
        if (!st.c0) st.c0 = st.c;
        if (!T) {
          st.c = st.c0;
          return;
        }
        var h = toHex(st.c0),
          m = (el.g === 'sym' ? T.pane : T.tile)[h];
        if (m) st.c = col(m);
        else if (el.g === 'sym') st.c = st.c0;
        else {
          st.c = flip(st.c0);
          if (st.c !== st.c0) unknown.add(h);
        }
      });
      k.labels.forEach(function (l) {
        if (!l.color0) l.color0 = l.color;
        l.color = (T && T.label[l.color0.toLowerCase()]) || l.color0;
      });
    });
    return Array.from(unknown);
  }

  globalThis.Storyboard = {
    applyTheme: applyTheme,
    tileGeom: tileGeom,
    interact: interact,
    buildKeyframes: buildKeyframes,
    assignSlots: assignSlots,
    frame: frame,
    frameBetween: frameBetween,
    svgMarkup: svgMarkup,
    tileMarkup: tileMarkup,
    labelMarkup: labelMarkup,
    DEFS: DEFS,
    glyphPrims: glyphPrims,
  };
})();
