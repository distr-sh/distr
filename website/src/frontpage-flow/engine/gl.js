// WebGL2 renderer of the tile engine, used by the storyboard (previews/) and the site's render worker.
// Every tile is one instance of a quad. The vertex shader places the quad with the tile's 2D
// matrix (the projection of its 3D plane), the fragment shader draws a rounded rectangle with
// one radius per corner as a signed distance field, antialiased with fwidth. A frame is one
// buffer upload and one draw call, whatever the tile count. Tiles arrive sorted back to front,
// so premultiplied alpha blending gives the right overlap without a depth buffer.
(function () {
  'use strict';

  var VS = `#version 300 es
layout(location = 0) in vec2 a_corner; // quad corner, 0..1
layout(location = 1) in vec4 a_m;      // 2D matrix a, b, c, d: board px per local unit
layout(location = 2) in vec2 a_t;      // 2D matrix e, f: board px
layout(location = 3) in vec2 a_size;   // tile width and height, local units
layout(location = 4) in vec4 a_r;      // corner radii: top-left, top-right, bottom-right, bottom-left
layout(location = 5) in vec3 a_col;    // color, sRGB 0..1 (as in the SVG output)
uniform float u_px;                    // device px per board px
out vec2 v_p;
out vec2 v_half;
out vec4 v_r;
out vec3 v_col;
void main() {
  // grow the quad by about 1.5 device px so the antialiased edge is never clipped
  vec2 pad = vec2(1.5 / max(length(a_m.xy) * u_px, 1e-4), 1.5 / max(length(a_m.zw) * u_px, 1e-4));
  vec2 local = mix(-pad, a_size + pad, a_corner);
  v_p = local - 0.5 * a_size;
  v_half = 0.5 * a_size;
  v_r = a_r;
  v_col = a_col;
  vec2 board = vec2(a_m.x * local.x + a_m.z * local.y + a_t.x, a_m.y * local.x + a_m.w * local.y + a_t.y);
  gl_Position = vec4(board.x / 500.0 - 1.0, 1.0 - board.y / 500.0, 0.0, 1.0);
}`;

  var FS = `#version 300 es
precision highp float;
in vec2 v_p;
in vec2 v_half;
in vec4 v_r;
in vec3 v_col;
out vec4 o_color;
void main() {
  // local y points down, so the top corners have p.y < 0
  float r = v_p.x > 0.0 ? (v_p.y < 0.0 ? v_r.y : v_r.z) : (v_p.y < 0.0 ? v_r.x : v_r.w);
  r = min(r, min(v_half.x, v_half.y));
  vec2 q = abs(v_p) - v_half + r;
  float d = min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
  float a = clamp(0.5 - d / max(fwidth(d), 1e-6), 0.0, 1.0);
  if (a <= 0.0) discard;
  o_color = vec4(v_col * a, a);
}`;

  var FLOATS = 16; // per instance: 4 + 2 + 2 + 4 + 3, padded to 16

  function shader(gl, type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
      throw new Error(gl.getShaderInfoLog(s));
    return s;
  }

  function create(canvas, opts) {
    opts = opts || {};
    // low-power: a decoration must not wake the discrete GPU of a dual-GPU laptop
    var gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
      preserveDrawingBuffer: !!opts.preserve,
    });
    if (!gl) return null;
    var prog = gl.createProgram();
    gl.attachShader(prog, shader(gl, gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, shader(gl, gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(prog));
    var uPx = gl.getUniformLocation(prog, 'u_px');

    var vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    var quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    var inst = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    [
      [1, 4, 0],
      [2, 2, 4],
      [3, 2, 6],
      [4, 4, 8],
      [5, 3, 12],
    ].forEach(function (a) {
      gl.enableVertexAttribArray(a[0]);
      gl.vertexAttribPointer(a[0], a[1], gl.FLOAT, false, FLOATS * 4, a[2] * 4);
      gl.vertexAttribDivisor(a[0], 1);
    });
    gl.bindVertexArray(null);

    var cap = 0,
      data = new Float32Array(0),
      clear = opts.clear || [0, 0, 0, 0];

    return {
      gl: gl,
      // tiles: [{ st, color }] sorted back to front; geom(st) -> { m: [a, b, c, d, e, f], w, h, rr }
      draw: function (tiles, geom) {
        // a canvas in the page follows its CSS size; an OffscreenCanvas (the site's render worker)
        // has no layout and is sized by its owner
        if (canvas.getBoundingClientRect) {
          var dpr = Math.min(globalThis.devicePixelRatio || 1, 2),
            rect = canvas.getBoundingClientRect();
          var w = Math.max(1, Math.round(rect.width * dpr)),
            h = Math.max(1, Math.round(rect.height * dpr));
          if (rect.width && (canvas.width !== w || canvas.height !== h)) {
            canvas.width = w;
            canvas.height = h;
          }
        }
        var n = tiles.length;
        if (n > cap) {
          cap = Math.max(n, cap * 2, 256);
          data = new Float32Array(cap * FLOATS);
        }
        for (var i = 0; i < n; i++) {
          var g = geom(tiles[i].st),
            c = tiles[i].color,
            o = i * FLOATS;
          data[o] = g.m[0];
          data[o + 1] = g.m[1];
          data[o + 2] = g.m[2];
          data[o + 3] = g.m[3];
          data[o + 4] = g.m[4];
          data[o + 5] = g.m[5];
          data[o + 6] = g.w;
          data[o + 7] = g.h;
          data[o + 8] = g.rr[0];
          data[o + 9] = g.rr[1];
          data[o + 10] = g.rr[2];
          data[o + 11] = g.rr[3];
          data[o + 12] = c[0];
          data[o + 13] = c[1];
          data[o + 14] = c[2];
          data[o + 15] = 0;
        }
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(clear[0], clear[1], clear[2], clear[3]);
        gl.clear(gl.COLOR_BUFFER_BIT);
        if (!n) return;
        gl.useProgram(prog);
        gl.uniform1f(uPx, canvas.width / 1000);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.bindBuffer(gl.ARRAY_BUFFER, inst);
        gl.bufferData(
          gl.ARRAY_BUFFER,
          data.subarray(0, n * FLOATS),
          gl.DYNAMIC_DRAW,
        );
        gl.bindVertexArray(vao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
        gl.bindVertexArray(null);
      },
    };
  }

  globalThis.TileGL = {create: create};
})();
