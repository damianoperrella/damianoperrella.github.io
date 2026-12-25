/* ======================================================================
   engine.js — the shared drawing code for the rooms (plain WebGL2, no libraries).
   The table room and the All Cards hall both use this. It draws surfaces as ink
   strokes on tan paper lit by candles, then softens the picture like pencil on paper.
   ====================================================================== */
(() => {
  "use strict";
  window.RoomEngine = function (canvas) {
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "high-performance" });
  if (!gl) return null;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------------- matrices (column-major) ---------------- */
  const M = {
    mul(a, b) { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; },
    persp(f, asp, n, fa) { return new Float32Array([f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, (fa + n) / (n - fa), -1, 0, 0, 2 * fa * n / (n - fa), 0]); },
    trans(x, y, z) { return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]); },
    scale(x, y, z) { return new Float32Array([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]); },
    rotX(t) { const c = Math.cos(t), s = Math.sin(t); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); },
    rotY(t) { const c = Math.cos(t), s = Math.sin(t); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); }
  };

  /* ---------------- shaders ---------------- */
  function program(vs, fs) {
    const mk = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }
  const NL = 32;
  const hatch = program(`#version 300 es
    in vec3 aPos, aNrm, aS, aU, aInk; in float aMode, aFreq; in vec4 aC;
    uniform mat4 uVP, uModel;
    out vec3 vP, vN, vS, vU, vInk; out float vMode, vFreq; out vec4 vC;
    void main() { vec4 w = uModel * vec4(aPos, 1.); vP = w.xyz; vN = mat3(uModel) * aNrm; vS = mat3(uModel) * aS; vU = mat3(uModel) * aU; vInk = aInk; vMode = aMode; vFreq = aFreq;
                  vC = vec4((uModel * vec4(aC.xyz, 1.)).xyz, aC.w); gl_Position = uVP * w; }`,
  `#version 300 es
    precision highp float;
    in vec3 vP, vN, vS, vU, vInk; in float vMode, vFreq; in vec4 vC;
    uniform vec3 uCam; uniform vec4 uL[${NL}]; uniform int uN; uniform float uGain;
    out vec4 o;
    float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y); }
    void main() {
      vec3 n = normalize(vN);
      float L = 0.03;
      for (int i = 0; i < ${NL}; i++) {
        if (i >= uN) break;
        vec3 d = uL[i].xyz - vP; float d2 = dot(d, d);
        float ndl = clamp(dot(n, d * inversesqrt(d2)) * .8 + .2, 0., 1.);
        L += uL[i].w * ndl / (1. + 1.7 * d2);
      }
      float b = clamp(L * uGain, 0., 1.);
      float s0, u0;
      if (vMode < .5)       { s0 = dot(vP, vS); u0 = dot(vP, vU); }
      else if (vMode < 1.5) { s0 = atan(vP.z - vC.z, vP.x - vC.x) * vC.w; u0 = vP.y; }
      else                  { s0 = atan(vP.y - vC.y, vP.x - vC.x) * vC.w; u0 = vP.z; }
      float s = s0 * vFreq;
      float fw = fwidth(s);
      /* ink strokes: uneven spacing, wandering, pressing harder and lighter along their length */
      float id = floor(s), h = hash(vec2(id, 7.));
      float sj = s + (h - .5) * .65 + (vnoise(vec2(u0 * vFreq * .035, id * .21)) - .5) * .8;
      float press = .3 + 1.0 * vnoise(vec2(u0 * vFreq * .1 + id * 5.3, id * 1.3));
      float w = mix(.075, .5, pow(1. - b, 1.8)) * press * (.65 + .7 * hash(vec2(id, 3.)));
      w = max(w, min(fw * 1.05, .5));
      float d = abs(fract(sj) - .5) * 2.;
      float aa = fw * 1.2 + 1e-4;
      float line = 1. - smoothstep(w - aa, w + aa, d);
      line = mix(line, min(w, 1.), smoothstep(.3, .85, fw));
      /* drawn stone: joints in a staggered bond, and now and then a crack */
      float rowH = .55, stoneW = 1.15;
      float row = floor(u0 / rowH), off = fract(row * .37) * stoneW;
      vec2 g = vec2(fract((s0 + off) / stoneW), fract(u0 / rowH));
      float wob = (vnoise(vec2(u0 * 2.2, row + s0 * .7)) - .5) * .02;
      float jd = min(min(g.y, 1. - g.y) * rowH, min(g.x, 1. - g.x) * stoneW) + wob;
      float jw = fwidth(jd) * 1.5 + 1e-4;
      float joint = (1. - smoothstep(.004, .012 + jw, jd)) * (.55 + .45 * hash(vec2(row, floor((s0 + off) / stoneW))));
      vec2 cell = vec2(floor((s0 + off) / stoneW), row); float rc = hash(cell + 3.1);
      float crack = 0.;
      if (rc < .16) { float yy = fract(rc * 91.) * rowH, xs = fract(rc * 17.) * .6; float dd = abs(fract(u0 / rowH) * rowH - yy - (vnoise(vec2(s0 * 5., rc * 9.)) - .5) * .03);
                      crack = (1. - smoothstep(.001, .004 + jw, dd)) * step(xs, g.x) * step(g.x, xs + .22); }
      float fog = exp(-length(vP - uCam) * .03);
      vec3 paper = vInk * (.07 + .93 * b);
      vec3 col = paper * (1. - line * .92) * (1. - .8 * joint * (1. - smoothstep(.0, .5, fw))) * (1. - .75 * crack) * fog;
      col *= .96 + .08 * hash(floor(vP.xz * 90.) + floor(vP.y * 90.));            // paper tooth
      o = vec4(col, 1.);
    }`);

  const flameP = program(`#version 300 es
    in vec3 aCen; in vec2 aCor, aSz; in float aPh;
    uniform mat4 uVP; uniform vec3 uRight; uniform float uTime;
    out vec2 vC; out float vPh;
    float flick(float t, float ph) { return .5 * sin(t * 11. + ph) * sin(t * 5.3 + ph * 1.7) + .5 * sin(t * 19. + ph * 2.3) * sin(t * 3.1 + ph); }
    void main() {
      float fl = flick(uTime, aPh);
      vec3 p = aCen + uRight * aCor.x * aSz.x * .5 * (1. - .16 * fl) + vec3(0., 1., 0.) * aCor.y * aSz.y * (1. + .3 * fl);
      vC = aCor; vPh = aPh; gl_Position = uVP * vec4(p, 1.);
    }`,
  `#version 300 es
    precision highp float;
    in vec2 vC; in float vPh; uniform float uTime; out vec4 o;
    void main() {
      float y = clamp(vC.y, 0., 1.), x = vC.x;
      x += (.24 * sin(uTime * 2.4 + vPh + y * 3.) + .2 * sin(uTime * 9. + vPh * 2. + y * 6.) + .12 * sin(uTime * 17. + vPh)) * y * y;
      float hw = pow(max(sin(pow(y, .55) * 3.14159), 0.), .85) * (1. - .4 * y) * .95;
      float m = 1. - smoothstep(hw - .07, hw, abs(x));
      if (m < .02) discard;
      float v = x / (hw + .03);
      float ln = abs(fract(v * 1.6 + .5 + y * .4) - .5);
      float dark = (1. - smoothstep(.03, .075, ln)) * smoothstep(.14, .32, y) * (1. - smoothstep(.72, .93, y));
      o = vec4(mix(vec3(1., .97, .88), vec3(.06, .045, .03), dark * .85), m);
    }`);

  const cardP = program(`#version 300 es
    in vec3 aPos; in vec2 aUV; uniform mat4 uVP, uM; out vec2 vUV;
    void main() { vUV = aUV; gl_Position = uVP * uM * vec4(aPos, 1.); }`,
  `#version 300 es
    precision highp float;
    in vec2 vUV; uniform sampler2D uTex; uniform float uB, uShadow, uEdge; out vec4 o;
    void main() {
      if (uShadow > .5) {                       // soft shadow under the card
        vec2 q = abs(vUV - .5) * 2.;
        float a = (1. - smoothstep(.55, 1., max(q.x * .9, q.y * .95))) * .6;
        o = vec4(0., 0., 0., a); return;
      }
      vec4 c = texture(uTex, vUV);
      if (uEdge > .5) { o = vec4(vec3(.24, .23, .20) * uB, c.a); return; }          // the thickness of the card
      float tone = uB * (.86 + .14 * (1. - vUV.y));      // the near end of the card catches a little more light
      o = vec4(c.rgb * tone * vec3(1., .975, .93), c.a);
    }`);

  /* the sketch pass: the scene is drawn first, then softened, as if the lines were pencil on paper */
  const postP = program(`#version 300 es
    out vec2 vUv;
    void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); vUv = p; gl_Position = vec4(p * 2. - 1., 0., 1.); }`,
  `#version 300 es
    precision highp float;
    in vec2 vUv; uniform sampler2D uS; uniform vec2 uPx; out vec4 o;
    float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y); }
    void main() {
      vec2 w = (vec2(vnoise(vUv * vec2(70., 40.)), vnoise(vUv * vec2(70., 40.) + 7.3)) - .5) * 1.5 * uPx;   // the page is not perfectly flat: lines drift a pixel or two
      vec2 c = vUv + w;
      vec3 a = texture(uS, c).rgb * .5;
      a += (texture(uS, c + vec2(uPx.x, 0.) * 1.1).rgb + texture(uS, c - vec2(uPx.x, 0.) * 1.1).rgb + texture(uS, c + vec2(0., uPx.y) * 1.1).rgb + texture(uS, c - vec2(0., uPx.y) * 1.1).rgb) * .08;
      a += (texture(uS, c + uPx * .7).rgb + texture(uS, c - uPx * .7).rgb + texture(uS, c + vec2(uPx.x, -uPx.y) * .7).rgb + texture(uS, c + vec2(-uPx.x, uPx.y) * .7).rgb) * .04;
      vec3 g = vec3(0.);                                                                                    // a soft glow where lines are bright
      for (int i = 0; i < 8; i++) { float an = float(i) * .7854; g += texture(uS, c + vec2(cos(an), sin(an)) * uPx * 3.6).rgb; }
      a += g * .02;
      a += (hash(gl_FragCoord.xy) - .5) * .025;                                                             // paper grain
      o = vec4(max(a, 0.), 1.);
    }`);

  /* ---------------- geometry: one big buffer of hatched surfaces ---------------- */
  const V = [];
  const CREAM = [.97, .95, .90], RED = [.92, .11, .14];
  function vert(p, n, pr) { V.push(p[0], p[1], p[2], n[0], n[1], n[2], pr.S[0], pr.S[1], pr.S[2], pr.U[0], pr.U[1], pr.U[2], pr.mode, pr.freq * .6, pr.C[0], pr.C[1], pr.C[2], pr.C[3], pr.ink[0], pr.ink[1], pr.ink[2]); }
  function quad(a, b, c, d, n, pr) { vert(a, n, pr); vert(b, n, pr); vert(c, n, pr); vert(a, n, pr); vert(c, n, pr); vert(d, n, pr); }
  const planar = (S, U, freq, ink) => ({ S, U, mode: 0, freq, C: [0, 0, 0, 0], ink });
  function box(x0, y0, z0, x1, y1, z1, freq, ink, cloth) {
    const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
    quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0], planar(X, Z, freq, ink));
    quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], planar(X, Z, freq, ink));
    quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], planar(X, Y, freq, ink));
    quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1], planar(X, Y, freq, ink));
    quad([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [1, 0, 0], planar(Z, Y, freq, ink));
    quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], planar(Z, Y, freq, ink));
  }
  function cylinder(cx, y0, y1, cz, r, seg, freq, ink, cap) {
    const pr = { S: [0, 0, 0], U: [0, 0, 0], mode: 1, freq, C: [cx, 0, cz, r], ink };
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * 6.28319, a1 = (i + 1) / seg * 6.28319;
      const p0 = [cx + Math.cos(a0) * r, 0, cz + Math.sin(a0) * r], p1 = [cx + Math.cos(a1) * r, 0, cz + Math.sin(a1) * r];
      const n0 = [Math.cos(a0), 0, Math.sin(a0)], n1 = [Math.cos(a1), 0, Math.sin(a1)];
      vert([p0[0], y0, p0[2]], n0, pr); vert([p1[0], y0, p1[2]], n1, pr); vert([p1[0], y1, p1[2]], n1, pr);
      vert([p0[0], y0, p0[2]], n0, pr); vert([p1[0], y1, p1[2]], n1, pr); vert([p0[0], y1, p0[2]], n0, pr);
      if (cap) { const c = planar([1, 0, 0], [0, 0, 1], freq, ink); vert([cx, y1, cz], [0, 1, 0], c); vert([p0[0], y1, p0[2]], [0, 1, 0], c); vert([p1[0], y1, p1[2]], [0, 1, 0], c); }
    }
  }


  const STONE = [.93, .91, .85], FLOORC = [.79, .77, .70], CLOTH = [.99, .98, .94];
  const Y3 = [0, 1, 0];
  const SP = 1.7, HW = 7.5, THICK = .75, WFRAC = .68;
  const archYof = w => u => { const a = Math.abs(u); return SP + Math.sqrt(Math.max(0, w * w - (a + w / 2) * (a + w / 2))); };

  /* one gothic bay in any wall: piers, a pointed arch, its depth, and mouldings. O is the middle of the wall's face,
     T runs along the wall, Nn points out of the wall into the room. */
  function bayAt(O, T, Nn, c, keep) {
    const w = c * WFRAC;
    const P = (u, y, d = 0) => [O[0] + T[0] * u - Nn[0] * d, y, O[2] + T[2] * u - Nn[2] * d];
    const f = { O, T, Nn, c, w, P };
    if (keep) keep.push(f);
    const front = planar(T, Y3, 38, STONE), reveal = planar(Nn, Y3, 38, STONE), soffit = planar(T, Nn, 34, STONE), band = planar(T, Y3, 44, STONE);
    const archY = archYof(w);
    quad(P(-c / 2, 0), P(-w / 2, 0), P(-w / 2, HW), P(-c / 2, HW), Nn, front);
    quad(P(w / 2, 0), P(c / 2, 0), P(c / 2, HW), P(w / 2, HW), Nn, front);
    const K = 18;
    for (let k = 0; k < K; k++) {
      const u0 = -w / 2 + w * k / K, u1 = -w / 2 + w * (k + 1) / K, y0 = archY(u0), y1 = archY(u1);
      quad(P(u0, y0), P(u1, y1), P(u1, HW), P(u0, HW), Nn, front);
      const nrm = (u, y) => { const cx = u < 0 ? w / 2 : -w / 2, nu = (cx - u) / w, ny = (SP - y) / w; return [T[0] * nu, ny, T[2] * nu]; };
      const nn = nrm((u0 + u1) / 2, (y0 + y1) / 2);
      quad(P(u0, y0, 0), P(u1, y1, 0), P(u1, y1, THICK), P(u0, y0, THICK), nn, soffit);
    }
    quad(P(-w / 2, 0, 0), P(-w / 2, 0, THICK), P(-w / 2, SP, THICK), P(-w / 2, SP, 0), T, reveal);
    quad(P(w / 2, 0, 0), P(w / 2, 0, THICK), P(w / 2, SP, THICK), P(w / 2, SP, 0), [-T[0], 0, -T[2]], reveal);
    [[-c / 2, -w / 2], [w / 2, c / 2]].forEach(([ua, ub]) => [[0, .32, .1], [SP - .14, SP + .14, .13]].forEach(([y0, y1, out]) => {
      quad(P(ua, y0, -out), P(ub, y0, -out), P(ub, y1, -out), P(ua, y1, -out), Nn, band);
      quad(P(ua, y1, 0), P(ub, y1, 0), P(ub, y1, -out), P(ua, y1, -out), Y3, planar(T, Nn, 44, STONE));
      quad(P(ua, y0, 0), P(ub, y0, 0), P(ub, y0, -out), P(ua, y0, -out), [0, -1, 0], planar(T, Nn, 44, STONE));
    }));
    return f;
  }
  /* a bay of a round room, at angle theta (0 = straight ahead) on a ring of radius R with N bays */
  function ringBay(theta, R, p, keep) {
    const c = 2 * R * Math.sin(p / 2), mid = R * Math.cos(p / 2);
    const f = bayAt([mid * Math.sin(theta), 0, -mid * Math.cos(theta)], [Math.cos(theta), 0, Math.sin(theta)], [-Math.sin(theta), 0, Math.cos(theta)], c, keep);
    f.theta = theta; return f;
  }
  /* a heavy wooden door that fills the arch of a bay. Returns the corners of its face, for clicking. */
  function door(f) {
    const { P, w, T, Nn } = f, d = .32, archY = archYof(w), WOOD = [.52, .36, .22], IRON = [.17, .16, .15];
    const plank = planar(T, Y3, 26, WOOD), K = 18;
    for (let k = 0; k < K; k++) {
      const u0 = -w / 2 + w * k / K, u1 = -w / 2 + w * (k + 1) / K;
      quad(P(u0, 0, d), P(u1, 0, d), P(u1, archY(u1), d), P(u0, archY(u0), d), Nn, plank);
    }
    const half = y => y <= SP ? w / 2 : Math.min(w / 2, Math.sqrt(Math.max(0, w * w - (y - SP) * (y - SP))) - w / 2);
    [[.45, .62], [1.25, 1.42], [2.05, 2.2]].forEach(([y0, y1]) => { const h = half(y1) - .02; quad(P(-h, y0, d - .03), P(h, y0, d - .03), P(h, y1, d - .03), P(-h, y1, d - .03), Nn, planar(Y3, T, 70, IRON)); });
    quad(P(-.02, 0, d - .015), P(.02, 0, d - .015), P(.02, archY(0) - .05, d - .015), P(-.02, archY(0) - .05, d - .015), Nn, planar(Y3, T, 70, [.05, .05, .05]));
    quad(P(-.5, 1.0, d - .04), P(-.3, 1.0, d - .04), P(-.3, 1.28, d - .04), P(-.5, 1.28, d - .04), Nn, planar(Y3, T, 70, IRON));
    return [P(-w / 2, 0, d), P(w / 2, 0, d), P(w / 2, SP + 1.6, d), P(-w / 2, SP + 1.6, d)];
  }

  /* ---------- upload the surfaces, flames and lights ---------- */
  let hvao = null, nVerts = 0;
  function makeVao(floats) {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const hb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, hb); gl.bufferData(gl.ARRAY_BUFFER, floats, gl.STATIC_DRAW);
    [["aPos", 3, 0], ["aNrm", 3, 3], ["aS", 3, 6], ["aU", 3, 9], ["aMode", 1, 12], ["aFreq", 1, 13], ["aC", 4, 14], ["aInk", 3, 18]].forEach(([nm, sz, off]) => {
      const l = gl.getAttribLocation(hatch, nm); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, sz, gl.FLOAT, false, 84, off * 4);
    });
    return vao;
  }
  function upload() { const vbuf = new Float32Array(V); nVerts = vbuf.length / 21; hvao = makeVao(vbuf); }
  /* a separate piece of the scene that can be moved and turned: build() draws it around the origin, facing +z */
  const objects = [], IDENT = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  function addObject(build) {
    const start = V.length; build(); const part = new Float32Array(V.splice(start));
    const o = { vao: makeVao(part), n: part.length / 21, model: IDENT }; objects.push(o); return o;
  }
  /* a matrix that puts something built at the origin at (x, 0, z), turned by phi (its +z end points towards (sin phi, cos phi)) */
  const place = (x, z, phi) => { const c = Math.cos(phi), s = Math.sin(phi); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, x, 0, z, 1]); };

  /* a red hooded figure with a dark, empty hood, holding a staff. Built at the origin, facing +z. */
  function hooded(withStaff) {
    return addObject(() => {
      const prof = [[0, .56, .50, 0], [.35, .47, .40, 0], [.9, .36, .27, 0], [1.3, .34, .24, 0], [1.52, .38, .25, 0], [1.62, .25, .22, 0], [1.72, .25, .27, .02], [1.85, .23, .27, .04], [1.98, .13, .17, .07], [2.12, .03, .05, .1]];
      const at = y => { for (let k = 0; k < prof.length - 1; k++) if (y <= prof[k + 1][0]) { const a = prof[k], b = prof[k + 1], t = (y - a[0]) / (b[0] - a[0]); return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t]; } return prof[prof.length - 1].slice(1); };
      const seg = 28, pr = { S: [0, 0, 0], U: [0, 0, 0], mode: 1, freq: 90, C: [0, 0, 0, .3], ink: [.80, .10, .12] };
      const pt = (th, y) => { const [rx, rz, zo] = at(y); return [rx * Math.sin(th), y, zo + rz * Math.cos(th)]; };
      const nm = (th, y) => { const [rx, rz] = at(y), v = [Math.sin(th) / rx, .35, Math.cos(th) / rz], l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
      const ys = []; for (let k = 0; k <= 40; k++) ys.push(2.12 * k / 40);
      for (let k = 0; k < ys.length - 1; k++) for (let i = 0; i < seg; i++) {
        const a0 = i / seg * 6.28319, a1 = (i + 1) / seg * 6.28319, y0 = ys[k], y1 = ys[k + 1];
        vert(pt(a0, y0), nm(a0, y0), pr); vert(pt(a1, y0), nm(a1, y0), pr); vert(pt(a1, y1), nm(a1, y1), pr);
        vert(pt(a0, y0), nm(a0, y0), pr); vert(pt(a1, y1), nm(a1, y1), pr); vert(pt(a0, y1), nm(a0, y1), pr);
      }
      const void_ = { S: [0, 0, 0], U: [0, 0, 0], mode: 1, freq: 10, C: [0, 0, 0, .3], ink: [0, 0, 0] };
      const vp = (s, f) => pt(.78 * s * Math.cos(f), 1.79 + .2 * s * Math.sin(f));
      const vn = (s, f) => nm(.78 * s * Math.cos(f), 1.79 + .2 * s * Math.sin(f));
      for (let r = 0; r < 5; r++) for (let i = 0; i < 22; i++) {
        const s0 = r / 5, s1 = (r + 1) / 5, f0 = i / 22 * 6.28319, f1 = (i + 1) / 22 * 6.28319;
        quad(vp(s0, f0), vp(s1, f0), vp(s1, f1), vp(s0, f1), vn(s1, f0), void_);
      }
      if (withStaff) cylinder(0, 0, 2.0, .7, .028, 10, 90, [.2, .19, .17], true);
    });
  }
  /* a sign board's face: ink on pale paper, with a rough double border */
  function signFace(text) {
    const W = 512, H = 270, c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d");
    x.fillStyle = "#f4f1e8"; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 1200; i++) { x.strokeStyle = `rgba(60,55,45,${.02 + Math.random() * .05})`; x.lineWidth = .6 + Math.random(); const a = Math.random() * W, b = Math.random() * H, l = 3 + Math.random() * 14, t = Math.random() * 6.28; x.beginPath(); x.moveTo(a, b); x.lineTo(a + Math.cos(t) * l, b + Math.sin(t) * l); x.stroke(); }
    const INK = "#1b1812"; x.strokeStyle = INK; x.lineWidth = 7; x.strokeRect(6, 6, W - 12, H - 12); x.lineWidth = 2; x.strokeRect(22, 22, W - 44, H - 44);
    x.fillStyle = INK; x.textAlign = "center"; x.textBaseline = "middle";
    let size = 78; const f = n => "500 " + n + "px 'Helvetica Neue', Helvetica, Arial, sans-serif"; x.font = f(size); if (x.letterSpacing !== undefined) x.letterSpacing = "10px";
    while (x.measureText(text.toUpperCase()).width > W - 90 && size > 30) { size -= 4; x.font = f(size); }
    x.fillText(text.toUpperCase(), W / 2 + 5, H / 2 + 4);
    return c;
  }
  /* the round room: a floor, and rings of pointed arches with more rings seen through them, going on and on */
  function buildRoom() {
    quad([-45, 0, 45], [45, 0, 45], [45, 0, -45], [-45, 0, -45], [0, 1, 0], planar([1, 0, 0], [0, 0, 1], 40, FLOORC));
    const frames0 = [];
    for (let k = 0; k < 5; k++) {
      const R = 6.5 + 4.3 * k, N = Math.round(2 * Math.PI * R / 3.9), p = 2 * Math.PI / N, off = (k % 2) * p / 2;
      for (let i = -N; i <= N; i++) { const th = off + i * p; if (Math.abs(th) < 1.5) ringBay(th, R, p, k === 0 ? frames0 : null); }
    }
    return frames0;
  }
  let flames = [], fvao = null, nFlameVerts = 0;
  function setFlames(list) {                            // {x,y,z,w,h,ph}
    flames = list; const fd = [];
    flames.forEach(f => [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]].forEach(c => fd.push(f.x, f.y, f.z, c[0], c[1], f.w, f.h, f.ph)));
    fvao = gl.createVertexArray(); gl.bindVertexArray(fvao);
    const fb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, fb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(fd), gl.STATIC_DRAW);
    [["aCen", 3, 0], ["aCor", 2, 3], ["aSz", 2, 5], ["aPh", 1, 7]].forEach(([nm, sz, off]) => {
      const l = gl.getAttribLocation(flameP, nm); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, sz, gl.FLOAT, false, 32, off * 4);
    });
    nFlameVerts = fd.length / 8;
  }
  const lights = new Float32Array(NL * 4); let nLights = 0, baseL = [], amps = [], phs = [];
  function setLights(list) {                            // {x,y,z,i,amp,ph}; amp > 0 means it flickers with its flame
    nLights = Math.min(NL, list.length); baseL = []; amps = []; phs = [];
    list.slice(0, NL).forEach((l, i) => { lights.set([l.x, l.y, l.z, l.i], i * 4); baseL.push(l.i); amps.push(l.amp || 0); phs.push(l.ph || 0); });
  }
  const flick = (t, ph) => .5 * Math.sin(t * 11 + ph) * Math.sin(t * 5.3 + ph * 1.7) + .5 * Math.sin(t * 19 + ph * 2.3) * Math.sin(t * 3.1 + ph);

  /* a unit quad for cards and their shadows, and an empty array for the full-screen pass */
  const pvao = gl.createVertexArray();
  const cvao = gl.createVertexArray(); gl.bindVertexArray(cvao);
  { const cb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, cb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-.5, 0, -.5, 0, 0, .5, 0, -.5, 1, 0, .5, 0, .5, 1, 1, -.5, 0, -.5, 0, 0, .5, 0, .5, 1, 1, -.5, 0, .5, 0, 1]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(cardP, "aPos"), b = gl.getAttribLocation(cardP, "aUV");
    gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 20, 0); gl.enableVertexAttribArray(b); gl.vertexAttribPointer(b, 2, gl.FLOAT, false, 20, 12); }
  const aniso = gl.getExtension("EXT_texture_filter_anisotropic");

  function cardFace(p, img) {
    const W = 512, H = 878, c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d");
    const rr = (x0, y0, w, h, r) => { x.beginPath(); x.moveTo(x0 + r, y0); x.arcTo(x0 + w, y0, x0 + w, y0 + h, r); x.arcTo(x0 + w, y0 + h, x0, y0 + h, r); x.arcTo(x0, y0 + h, x0, y0, r); x.arcTo(x0, y0, x0 + w, y0, r); x.closePath(); };
    const INK = "#1d1710", font = "'Helvetica Neue', Helvetica, Arial, sans-serif";
    /* aged paper, with rounded corners */
    x.clearRect(0, 0, W, H); rr(0, 0, W, H, 34); x.save(); x.clip();
    const g = x.createRadialGradient(W / 2, H / 2, 120, W / 2, H / 2, 560); g.addColorStop(0, "#f6f3ea"); g.addColorStop(1, "#e3ddcb");
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 2600; i++) { x.strokeStyle = `rgba(${70 + Math.random() * 40 | 0},${50 + Math.random() * 30 | 0},30,${.02 + Math.random() * .05})`; x.lineWidth = .6 + Math.random(); const a = Math.random() * W, b = Math.random() * H, l = 3 + Math.random() * 12, t = Math.random() * 6.28; x.beginPath(); x.moveTo(a, b); x.lineTo(a + Math.cos(t) * l, b + Math.sin(t) * l); x.stroke(); }
    x.strokeStyle = "rgba(50,45,35,.2)"; x.lineWidth = 10; rr(2, 2, W - 4, H - 4, 32); x.stroke();            // worn, darker edge
    x.restore();
    /* a double ruled frame with small corner flourishes, drawn like an engraving */
    x.strokeStyle = INK; x.lineWidth = 2.2; rr(18, 18, W - 36, H - 36, 20); x.stroke();
    x.lineWidth = 1; rr(26, 26, W - 52, H - 52, 14); x.stroke();
    const diamond = (cx, cy, r) => { x.beginPath(); x.moveTo(cx, cy - r); x.lineTo(cx + r, cy); x.lineTo(cx, cy + r); x.lineTo(cx - r, cy); x.closePath(); x.fill(); };
    x.fillStyle = INK; x.textAlign = "center";
    [[26, 26], [W - 26, 26], [26, H - 26], [W - 26, H - 26]].forEach(([cx, cy]) => diamond(cx, cy, 6));
    x.font = "500 30px " + font; if (x.letterSpacing !== undefined) x.letterSpacing = "9px";
    x.fillText(toRoman(p.index + 1), 256 + 4, 84);
    x.fillRect(92, 74, 90, 1.4); x.fillRect(W - 182, 74, 90, 1.4); diamond(82, 74.5, 5); diamond(W - 82, 74.5, 5);
    /* the picture, unchanged, in a plain ink frame */
    const ax = 44, ay = 112, aw = 424, ah = 640;
    x.fillStyle = "#000"; x.fillRect(ax, ay, aw, ah);
    if (img && img.naturalWidth) { const k = Math.max(aw / img.naturalWidth, ah / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k; x.save(); x.beginPath(); x.rect(ax, ay, aw, ah); x.clip(); x.drawImage(img, ax + (aw - w) / 2, ay + (ah - h) / 2, w, h); x.restore(); }
    x.strokeStyle = INK; x.lineWidth = 3; x.strokeRect(ax - 2, ay - 2, aw + 4, ah + 4); x.lineWidth = 1; x.strokeRect(ax - 8, ay - 8, aw + 16, ah + 16);
    /* the name, in the same type as before */
    x.fillStyle = INK; x.font = "500 25px " + font; if (x.letterSpacing !== undefined) x.letterSpacing = "5px";
    const words = p.title.toUpperCase().split(" "), lines = []; let cur = "";
    words.forEach(w => { const t = cur ? cur + " " + w : w; if (x.measureText(t).width > 380 && cur) { lines.push(cur); cur = w; } else cur = t; });
    lines.push(cur);
    const nl = Math.min(2, lines.length);
    lines.slice(0, 2).forEach((l, i) => x.fillText(l, 256 + 3, nl === 1 ? 814 : 804 + i * 28));
    x.fillRect(206, 774, 100, 1.2); diamond(256, 774.5, 4);
    return c;
  }
  function makeTexture(canvasEl) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvasEl); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return t;
  }
  const absUrl = s => /^(https?:|data:|\/)/.test(s) ? s : "/" + s;


  /* ---------- screen, targets, and drawing ---------- */
  let ms = null, rs = null, rsTex = null, crb = null, drb = null;
  function makeTargets(w, h) {
    if (ms) { gl.deleteFramebuffer(ms); gl.deleteFramebuffer(rs); gl.deleteTexture(rsTex); gl.deleteRenderbuffer(crb); gl.deleteRenderbuffer(drb); }
    const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    ms = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, ms);
    crb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, crb); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, crb);
    drb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, drb); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, drb);
    rs = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, rs);
    rsTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, rsTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, rsTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; makeTargets(w, h); }
    gl.viewport(0, 0, w, h);
  }
  addEventListener("resize", resize); resize();

  const U = (p, n) => gl.getUniformLocation(p, n);
  const uH = { model: U(hatch, "uModel"), vp: U(hatch, "uVP"), cam: U(hatch, "uCam"), L: U(hatch, "uL[0]"), n: U(hatch, "uN"), gain: U(hatch, "uGain") };
  const uF = { vp: U(flameP, "uVP"), right: U(flameP, "uRight"), t: U(flameP, "uTime") };
  const uC = { vp: U(cardP, "uVP"), m: U(cardP, "uM"), tex: U(cardP, "uTex"), b: U(cardP, "uB"), sh: U(cardP, "uShadow"), edge: U(cardP, "uEdge") };
  const uP = { s: U(postP, "uS"), px: U(postP, "uPx") };

  /* the camera: position, yaw (turn right) and pitch (look up), and a field of view that widens on tall screens */
  function camera(pos, yaw, pitch) {
    const aspect = canvas.width / canvas.height, fovY = Math.min(2.0, 2 * Math.atan(Math.tan(.6) * Math.max(1, 1.5 / aspect)));
    return M.mul(M.persp(1 / Math.tan(fovY / 2), aspect, .1, 80), M.mul(M.rotX(-pitch), M.mul(M.rotY(yaw), M.trans(-pos[0], -pos[1], -pos[2]))));
  }
  /* where a flat rectangle (corners in model space, run through matrix m) lands on the screen, in CSS pixels */
  function project(VP, m, corners) {
    const a = m ? M.mul(VP, m) : VP;
    return corners.map(([x, y, z]) => { const cx = a[0] * x + a[4] * y + a[8] * z + a[12], cy = a[1] * x + a[5] * y + a[9] * z + a[13], cw = a[3] * x + a[7] * y + a[11] * z + a[15]; return [(cx / cw * .5 + .5) * innerWidth, (1 - (cy / cw * .5 + .5)) * innerHeight]; });
  }
  function inQuad(px, py, pts) {
    let sgn = 0; for (let i = 0; i < 4; i++) { const a = pts[i], b = pts[(i + 1) % 4], cr = (b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0]); const s = Math.sign(cr); if (s && sgn && s !== sgn) return false; if (s) sgn = s; } return true;
  }
  /* cards: the scene gives a function that calls drawShadow / drawCard for each one */
  const api = {
    drawShadow(m) { gl.depthMask(false); gl.uniform1f(uC.sh, 1); gl.uniformMatrix4fv(uC.m, false, m); gl.drawArrays(gl.TRIANGLES, 0, 6); gl.depthMask(true); },
    drawEdge(m, tex, thick, cardH) { gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1f(uC.sh, 0); gl.uniform1f(uC.b, .5); gl.uniform1f(uC.edge, 1); gl.uniformMatrix4fv(uC.m, false, M.mul(m, M.trans(0, -thick, .012 / cardH))); gl.drawArrays(gl.TRIANGLES, 0, 6); },
    drawCard(m, tex, b, thick, cardH) {
      gl.uniform1f(uC.sh, 0); gl.uniform1f(uC.b, b); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1f(uC.edge, 1); gl.uniformMatrix4fv(uC.m, false, M.mul(m, M.trans(0, -thick, .012 / cardH))); gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.uniform1f(uC.edge, 0); gl.uniformMatrix4fv(uC.m, false, m); gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
  };
  function render(VP, pos, yaw, clock, cardPass) {
    for (let i = 0; i < nLights; i++) if (amps[i]) lights[i * 4 + 3] = baseL[i] * (1 + amps[i] * flick(clock, phs[i]));
    /* 1. the room and the flames, into an off-screen picture */
    gl.bindFramebuffer(gl.FRAMEBUFFER, ms); gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.useProgram(hatch); gl.bindVertexArray(hvao);
    gl.uniformMatrix4fv(uH.vp, false, VP); gl.uniform3fv(uH.cam, pos); gl.uniform4fv(uH.L, lights); gl.uniform1i(uH.n, nLights); gl.uniform1f(uH.gain, 1.4);
    gl.uniformMatrix4fv(uH.model, false, IDENT); gl.drawArrays(gl.TRIANGLES, 0, nVerts);
    objects.forEach(o => { gl.bindVertexArray(o.vao); gl.uniformMatrix4fv(uH.model, false, o.model); gl.drawArrays(gl.TRIANGLES, 0, o.n); });
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(flameP); gl.bindVertexArray(fvao); gl.depthMask(false);
    gl.uniformMatrix4fv(uF.vp, false, VP); gl.uniform3f(uF.right, Math.cos(yaw), 0, Math.sin(yaw)); gl.uniform1f(uF.t, clock);
    gl.drawArrays(gl.TRIANGLES, 0, nFlameVerts); gl.depthMask(true);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, rs);
    gl.blitFramebuffer(0, 0, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    /* 2. soften it onto the screen, like pencil on paper */
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.useProgram(postP); gl.bindVertexArray(pvao); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, rsTex);
    gl.uniform1i(uP.s, 0); gl.uniform2f(uP.px, 1 / canvas.width, 1 / canvas.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    /* 3. the cards go on top, sharp and clean */
    gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.BLEND);
    gl.useProgram(cardP); gl.bindVertexArray(cvao); gl.uniformMatrix4fv(uC.vp, false, VP); gl.uniform1i(uC.tex, 0);
    cardPass(api);
  }

  return { gl, reduce, M, V, vert, quad, box, cylinder, planar, STONE, FLOORC, CLOTH, CREAM, RED, Y3, SP, HW, bayAt, ringBay, door, upload, addObject, hooded, signFace, place, buildRoom, setFlames, setLights, lights,
           cardFace, makeTexture, absUrl, flick, NL, camera, project, inQuad, render, resize };
  };
})();
