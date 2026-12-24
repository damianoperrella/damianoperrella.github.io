/* ======================================================================
   THE ROOM — a vaulted crypt drawn in ink hatching, with a table and three cards.
   Plain WebGL2, no libraries. Everything is one hatching shader: light decides how
   thick each engraved line is, so lit stone is nearly solid cream and the dark is black.
   Moving the mouse turns the camera a little. Candles and one torch are the only light.
   ====================================================================== */
(() => {
  "use strict";
  const canvas = document.getElementById("gl");
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "high-performance" });
  if (!gl) { document.getElementById("nogl").style.display = "flex"; document.getElementById("fade").style.display = "none"; return; }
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
  const NL = 24;
  const hatch = program(`#version 300 es
    in vec3 aPos, aNrm, aS, aU, aInk; in float aMode, aFreq; in vec4 aC;
    uniform mat4 uVP;
    out vec3 vP, vN, vS, vU, vInk; out float vMode, vFreq; out vec4 vC;
    void main() { vP = aPos; vN = aNrm; vS = aS; vU = aU; vInk = aInk; vMode = aMode; vFreq = aFreq; vC = aC; gl_Position = uVP * vec4(aPos, 1.); }`,
  `#version 300 es
    precision highp float;
    in vec3 vP, vN, vS, vU, vInk; in float vMode, vFreq; in vec4 vC;
    uniform vec3 uCam; uniform vec4 uL[${NL}]; uniform int uN; uniform float uGain;
    out vec4 o;
    float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y); }
    void main() {
      vec3 n = normalize(vN);
      float L = 0.025;
      for (int i = 0; i < ${NL}; i++) {
        if (i >= uN) break;
        vec3 d = uL[i].xyz - vP; float d2 = dot(d, d);
        float ndl = clamp(dot(n, d * inversesqrt(d2)) * .8 + .2, 0., 1.);
        L += uL[i].w * ndl / (1. + 1.7 * d2);
      }
      float s, u;
      if (vMode < .5)      { s = dot(vP, vS); u = dot(vP, vU); }
      else if (vMode < 1.5) { s = atan(vP.z - vC.z, vP.x - vC.x) * vC.w; u = vP.y; }
      else if (vMode < 2.5) { s = atan(vP.y - vC.y, vP.x - vC.x) * vC.w; u = vP.z; }
      else                  { s = length(vP.xy - vC.xy); u = atan(vP.y - vC.y, vP.x - vC.x) * vC.w; }
      s *= vFreq;
      float id = floor(s), h = hash(vec2(id, 7.));
      float t = clamp(L * uGain, 0., 1.15), b = clamp(L * uGain, 0., 1.);
      s += (vnoise(vec2(u * vFreq * .05, id * .37)) - .5) * .12 + (h - .5) * .08;     // a hand wavers a little along every line
      float tl = (.035 + .66 * t) * (.8 + .4 * hash(vec2(id, 3.)));                   // every line runs the whole surface; light makes it thicker and brighter
      float d = abs(fract(s) - .5) * 2.;
      float fw = fwidth(s), aa = fw * 1.4 + 1e-4;
      float cov = 1. - smoothstep(tl - aa, tl + aa, d);
      cov = mix(cov, min(tl, 1.), smoothstep(.3, .85, fw));
      float fog = exp(-length(vP - uCam) * .04);
      vec3 col = vInk * cov * (.07 + .93 * b) * fog;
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
    in vec2 vUV; uniform sampler2D uTex; uniform float uB, uShadow; out vec4 o;
    void main() {
      if (uShadow > .5) {                       // soft shadow under the card
        vec2 q = abs(vUV - .5) * 2.;
        float a = (1. - smoothstep(.55, 1., max(q.x * .9, q.y * .95))) * .6;
        o = vec4(0., 0., 0., a); return;
      }
      vec4 c = texture(uTex, vUV);
      float edge = smoothstep(0., .1, min(min(vUV.x, 1. - vUV.x), min(vUV.y, 1. - vUV.y)));
      float tone = uB * (.86 + .14 * (1. - vUV.y));      // the near end of the card catches a little more light
      o = vec4(c.rgb * tone, 1.);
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
      vec3 a = texture(uS, c).rgb * .3;
      a += (texture(uS, c + vec2(uPx.x, 0.) * 1.1).rgb + texture(uS, c - vec2(uPx.x, 0.) * 1.1).rgb + texture(uS, c + vec2(0., uPx.y) * 1.1).rgb + texture(uS, c - vec2(0., uPx.y) * 1.1).rgb) * .1;
      a += (texture(uS, c + uPx * .7).rgb + texture(uS, c - uPx * .7).rgb + texture(uS, c + vec2(uPx.x, -uPx.y) * .7).rgb + texture(uS, c + vec2(-uPx.x, uPx.y) * .7).rgb) * .075;
      vec3 g = vec3(0.);                                                                                    // a soft glow where lines are bright
      for (int i = 0; i < 8; i++) { float an = float(i) * .7854; g += texture(uS, c + vec2(cos(an), sin(an)) * uPx * 3.6).rgb; }
      a += g * .022;
      a += (hash(gl_FragCoord.xy) - .5) * .025;                                                             // paper grain
      o = vec4(max(a, 0.), 1.);
    }`);

  /* ---------------- geometry: one big buffer of hatched surfaces ---------------- */
  const V = [];
  const CREAM = [.93, .86, .70], RED = [.92, .11, .14];
  function vert(p, n, pr) { V.push(p[0], p[1], p[2], n[0], n[1], n[2], pr.S[0], pr.S[1], pr.S[2], pr.U[0], pr.U[1], pr.U[2], pr.mode, pr.freq * .6, pr.C[0], pr.C[1], pr.C[2], pr.C[3], pr.ink[0], pr.ink[1], pr.ink[2]); }
  function quad(a, b, c, d, n, pr) { vert(a, n, pr); vert(b, n, pr); vert(c, n, pr); vert(a, n, pr); vert(c, n, pr); vert(d, n, pr); }
  const planar = (S, U, freq, ink) => ({ S, U, mode: 0, freq, C: [0, 0, 0, 0], ink });
  function box(x0, y0, z0, x1, y1, z1, freq, ink, topAcrossX) {
    const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
    quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0], topAcrossX ? planar(Z, X, freq, ink) : planar(X, Z, freq, ink));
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

  const HALL = { x: 4, z0: -26, z1: 4, spring: 5, r: 4 };
  /* floor, walls, end walls */
  quad([-4, 0, 4], [4, 0, 4], [4, 0, -26], [-4, 0, -26], [0, 1, 0], planar([1, 0, 0], [0, 0, 1], 26, CREAM));
  quad([-4, 0, 4], [-4, 0, -26], [-4, 5, -26], [-4, 5, 4], [1, 0, 0], planar([0, 0, 1], [0, 1, 0], 24, CREAM));
  quad([4, 0, 4], [4, 0, -26], [4, 5, -26], [4, 5, 4], [-1, 0, 0], planar([0, 0, 1], [0, 1, 0], 24, CREAM));
  quad([-4, 0, -26], [4, 0, -26], [4, 9, -26], [-4, 9, -26], [0, 0, 1], planar([1, 0, 0], [0, 1, 0], 24, CREAM));
  quad([-4, 0, 4], [4, 0, 4], [4, 9, 4], [-4, 9, 4], [0, 0, -1], planar([1, 0, 0], [0, 1, 0], 24, CREAM));
  /* barrel vault */
  (() => {
    const seg = 40, pr = { S: [0, 0, 0], U: [0, 0, 0], mode: 2, freq: 20, C: [0, 5, 0, 4], ink: CREAM };
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI, a1 = (i + 1) / seg * Math.PI;
      const p = (a, z) => [Math.cos(a) * 4, 5 + Math.sin(a) * 4, z], n = a => [-Math.cos(a), -Math.sin(a), 0];
      vert(p(a0, 4), n(a0), pr); vert(p(a1, 4), n(a1), pr); vert(p(a1, -26), n(a1), pr);
      vert(p(a0, 4), n(a0), pr); vert(p(a1, -26), n(a1), pr); vert(p(a0, -26), n(a0), pr);
    }
  })();
  /* ribs: stone arches that cross the vault, with pilasters down the walls */
  const RIBS = [-1, -5, -9, -13, -17, -21];
  RIBS.forEach(z0 => {
    const seg = 28, hw = .28;
    const inner = { S: [0, 0, 0], U: [0, 0, 0], mode: 2, freq: 34, C: [0, 5, 0, 3.6], ink: CREAM };
    const face = z => ({ S: [0, 0, 0], U: [0, 0, 0], mode: 3, freq: 26, C: [0, 5, 0, 3.8], ink: CREAM });
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI, a1 = (i + 1) / seg * Math.PI;
      const q = (a, r, z) => [Math.cos(a) * r, 5 + Math.sin(a) * r, z];
      const ni = a => [-Math.cos(a), -Math.sin(a), 0];
      quad(q(a0, 3.55, z0 - hw), q(a1, 3.55, z0 - hw), q(a1, 3.55, z0 + hw), q(a0, 3.55, z0 + hw), ni((a0 + a1) / 2), inner);
      quad(q(a0, 3.55, z0 + hw), q(a1, 3.55, z0 + hw), q(a1, 4, z0 + hw), q(a0, 4, z0 + hw), [0, 0, 1], face());
      quad(q(a0, 3.55, z0 - hw), q(a1, 3.55, z0 - hw), q(a1, 4, z0 - hw), q(a0, 4, z0 - hw), [0, 0, -1], face());
    }
    [-1, 1].forEach(sx => {                                  // the pilaster, down to the floor
      const x0 = sx * 3.55, x1 = sx * 4;
      quad([x0, 0, z0 - hw], [x0, 5, z0 - hw], [x0, 5, z0 + hw], [x0, 0, z0 + hw], [-sx, 0, 0], planar([0, 0, 1], [0, 1, 0], 34, CREAM));
      quad([x0, 0, z0 + hw], [x0, 5, z0 + hw], [x1, 5, z0 + hw], [x1, 0, z0 + hw], [0, 0, 1], planar([1, 0, 0], [0, 1, 0], 26, CREAM));
      quad([x0, 0, z0 - hw], [x0, 5, z0 - hw], [x1, 5, z0 - hw], [x1, 0, z0 - hw], [0, 0, -1], planar([1, 0, 0], [0, 1, 0], 26, CREAM));
    });
  });
  /* the table: a red cloth that reaches almost to the floor */
  const TABLE = { x: 1.8, z0: -.7, z1: .95, top: .95 };
  box(-TABLE.x, .22, TABLE.z0, TABLE.x, TABLE.top, TABLE.z1, 60, CREAM, true);

  /* candles and the torch */
  const qf = new URLSearchParams(location.search).get("figure");
  const SHOW_FIGURE = qf === null ? Math.random() < .1 : qf !== "0";
  const FIG = { x: (Math.random() < .5 ? -1 : 1) * (.6 + Math.random() * 1.6), z: -9.6 };
  const CANDLES = [];          // {x,z,h}
  [[-2.45, -.45, 1.25], [2.45, -.45, 1.25], [-1.6, 1.5, .26], [1.8, 1.55, .2], [-2.5, -1.2, .22], [2.4, -1.3, .3]].forEach(c => CANDLES.push({ x: c[0], z: c[1], h: c[2] }));
  for (let k = 0; k < 7; k++) [-1, 1].forEach(s => CANDLES.push({ x: s * 3.25, z: -3 - k * 3.2 + (s > 0 ? -.8 : 0), h: .35 + ((k * 7 + (s > 0 ? 3 : 0)) % 5) * .14 }));
  if (SHOW_FIGURE) CANDLES.push({ x: FIG.x - .8, z: FIG.z + .55, h: .3, fig: 1 }, { x: FIG.x + .85, z: FIG.z + .4, h: .24, fig: 1 });
  CANDLES.forEach(c => { cylinder(c.x, 0, c.h, c.z, .035 + (c.h > 1 ? .01 : 0), 10, 110, CREAM, true); });
  if (SHOW_FIGURE) {                                   // a red hooded figure, standing still at the far end of the hall
    const prof = [[.56, 0], [.5, .35], [.4, .9], [.33, 1.3], [.2, 1.52], [.17, 1.6], [.25, 1.74], [.24, 1.88], [.14, 2.02], [.03, 2.14]];
    const seg = 22, pr = { S: [0, 0, 0], U: [0, 0, 0], mode: 1, freq: 70, C: [FIG.x, 0, FIG.z, .35], ink: RED };
    for (let k = 0; k < prof.length - 1; k++) {
      const [r0, y0] = prof[k], [r1, y1] = prof[k + 1], sl = (r0 - r1) / (y1 - y0 || 1);
      for (let i = 0; i < seg; i++) {
        const a0 = i / seg * 6.28319, a1 = (i + 1) / seg * 6.28319, c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        const nn = (c, sn) => { const l = Math.hypot(1, sl); return [c / l, sl / l, sn / l]; };
        const P = (c, sn, r, y) => [FIG.x + c * r, y, FIG.z + sn * r];
        vert(P(c0, s0, r0, y0), nn(c0, s0), pr); vert(P(c1, s1, r0, y0), nn(c1, s1), pr); vert(P(c1, s1, r1, y1), nn(c1, s1), pr);
        vert(P(c0, s0, r0, y0), nn(c0, s0), pr); vert(P(c1, s1, r1, y1), nn(c1, s1), pr); vert(P(c0, s0, r1, y1), nn(c0, s0), pr);
      }
    }
  }
  const TORCH = { x: -3.78, y: 2.95, z: -1.3 };
  box(-4, 2.35, TORCH.z - .06, -3.82, 2.5, TORCH.z + .06, 40, CREAM);
  cylinder(TORCH.x, 2.2, TORCH.y, TORCH.z, .055, 12, 80, CREAM, true);
  /* a few things to read as stone in the dark: low plinths along the walls */
  [-1, 1].forEach(s => RIBS.forEach(z0 => box(Math.min(s * 3.48, s * 3.97), 0, z0 - .36, Math.max(s * 3.48, s * 3.97), .35, z0 + .36, 30, CREAM)));

  const vbuf = new Float32Array(V);
  const nVerts = vbuf.length / 21;
  const hvao = gl.createVertexArray(); gl.bindVertexArray(hvao);
  const hb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, hb); gl.bufferData(gl.ARRAY_BUFFER, vbuf, gl.STATIC_DRAW);
  [["aPos", 3, 0], ["aNrm", 3, 3], ["aS", 3, 6], ["aU", 3, 9], ["aMode", 1, 12], ["aFreq", 1, 13], ["aC", 4, 14], ["aInk", 3, 18]].forEach(([nm, sz, off]) => {
    const l = gl.getAttribLocation(hatch, nm); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, sz, gl.FLOAT, false, 84, off * 4);
  });

  /* flames: one billboard per candle plus the torch */
  const flames = CANDLES.map((c, i) => ({ x: c.x, y: c.h + .005, z: c.z, w: .075, h: .19, ph: i * 1.7 }));
  flames.push({ x: TORCH.x, y: TORCH.y, z: TORCH.z, w: .36, h: .8, ph: 9 });
  const fd = [];
  flames.forEach(f => [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]].forEach(c => fd.push(f.x, f.y, f.z, c[0], c[1], f.w, f.h, f.ph)));
  const fvao = gl.createVertexArray(); gl.bindVertexArray(fvao);
  const fb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, fb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(fd), gl.STATIC_DRAW);
  [["aCen", 3, 0], ["aCor", 2, 3], ["aSz", 2, 5], ["aPh", 1, 7]].forEach(([nm, sz, off]) => {
    const l = gl.getAttribLocation(flameP, nm); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, sz, gl.FLOAT, false, 32, off * 4);
  });
  const nFlameVerts = fd.length / 8;

  /* lights: every candle, and the torch, much stronger */
  const lights = new Float32Array(NL * 4); let nLights = 0;
  CANDLES.forEach(c => { if (nLights < NL - 1) { lights.set([c.x, c.h + .12, c.z, (c.fig ? 1.3 : nLights < 6 ? (c.h > 1 ? 1.5 : .9) : .5)], nLights * 4); nLights++; } });
  lights.set([TORCH.x + .35, TORCH.y + .05, TORCH.z, 2.0], nLights * 4); nLights++;
  const baseL = Array.from({ length: nLights }, (_, i) => lights[i * 4 + 3]);

  const pvao = gl.createVertexArray();
  /* a unit quad for cards and their shadows */
  const cvao = gl.createVertexArray(); gl.bindVertexArray(cvao);
  const cb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, cb);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-.5, 0, -.5, 0, 0, .5, 0, -.5, 1, 0, .5, 0, .5, 1, 1, -.5, 0, -.5, 0, 0, .5, 0, .5, 1, 1, -.5, 0, .5, 0, 1]), gl.STATIC_DRAW);
  { const a = gl.getAttribLocation(cardP, "aPos"), b = gl.getAttribLocation(cardP, "aUV");
    gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 20, 0); gl.enableVertexAttribArray(b); gl.vertexAttribPointer(b, 2, gl.FLOAT, false, 20, 12); }

  /* ---------------- the three cards ---------------- */
  const CARD_W = .6, CARD_H = 1.03, CARD_Y = TABLE.top + .004;
  const SLOTS = [{ x: -.95, z: .1, yaw: .09 }, { x: 0, z: .02, yaw: -.03 }, { x: .95, z: .12, yaw: -.1 }];
  const linksEl = document.getElementById("links"), redealBtn = document.getElementById("redeal");
  let cards = [];
  const aniso = gl.getExtension("EXT_texture_filter_anisotropic");

  function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  function drawHand(list, n) {
    const pool = list.map((p, i) => ({ ...p, index: i, w: p.weight > 0 ? p.weight : (p.weight === 0 ? 0 : 3) }));
    const out = [];
    while (out.length < n && pool.some(p => p.w > 0)) {
      let r = Math.random() * pool.reduce((s, p) => s + p.w, 0), k = pool.findIndex(p => (r -= p.w) < 0);
      if (k < 0) k = pool.length - 1; out.push(pool.splice(k, 1)[0]);
    }
    return shuffle(out);
  }
  function cardFace(p, img) {
    const c = document.createElement("canvas"); c.width = 512; c.height = 878; const x = c.getContext("2d");
    x.fillStyle = "#ece3cd"; x.fillRect(0, 0, 512, 878);
    x.strokeStyle = "rgba(30,24,16,.4)"; x.lineWidth = 2; x.strokeRect(16, 16, 480, 846);
    x.fillStyle = "#1b1610"; x.textAlign = "center"; x.font = "500 30px 'Helvetica Neue', Helvetica, Arial, sans-serif";
    if (x.letterSpacing !== undefined) x.letterSpacing = "9px";
    x.fillText(toRoman(p.index + 1), 256 + 4, 78);
    const ax = 40, ay = 106, aw = 432, ah = 650;
    x.fillStyle = "#000"; x.fillRect(ax, ay, aw, ah);
    if (img && img.naturalWidth) { const k = Math.max(aw / img.naturalWidth, ah / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k; x.save(); x.beginPath(); x.rect(ax, ay, aw, ah); x.clip(); x.drawImage(img, ax + (aw - w) / 2, ay + (ah - h) / 2, w, h); x.restore(); }
    x.strokeStyle = "rgba(30,24,16,.45)"; x.strokeRect(ax, ay, aw, ah);
    x.fillStyle = "#1b1610"; x.font = "500 27px 'Helvetica Neue', Helvetica, Arial, sans-serif"; if (x.letterSpacing !== undefined) x.letterSpacing = "6px";
    const words = p.title.toUpperCase().split(" "), lines = []; let cur = "";
    words.forEach(w => { const t = cur ? cur + " " + w : w; if (x.measureText(t).width > 420 && cur) { lines.push(cur); cur = w; } else cur = t; });
    lines.push(cur);
    lines.slice(0, 2).forEach((l, i, a) => x.fillText(l, 256 + 3, 806 + (i - (a.length - 1) / 2) * 34));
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

  function dealHand(delay) {
    cards.forEach(c => gl.deleteTexture(c.tex));
    linksEl.replaceChildren();
    const hand = drawHand(PROJECTS, 3);
    cards = hand.map((p, i) => {
      const a = document.createElement("a"); a.href = "/project/?p=" + encodeURIComponent(p.slug); a.textContent = p.title;
      const img = document.createElement("img"); img.alt = ""; img.src = absUrl(p.card || p.cover || placeholderCover(p.index)); a.appendChild(img); linksEl.appendChild(a);
      const card = { p, a, slot: SLOTS[i], tex: makeTexture(cardFace(p, null)), lift: 0, appear: -(delay + i * .28), focus: false, leaving: false };
      const redraw = () => { gl.deleteTexture(card.tex); card.tex = makeTexture(cardFace(p, img)); };
      if (img.complete && img.naturalWidth) redraw(); else img.addEventListener("load", redraw, { once: true });
      a.addEventListener("focus", () => { card.focus = true; }); a.addEventListener("blur", () => { card.focus = false; });
      return card;
    });
    redealBtn.disabled = false;
  }

  /* ---------------- camera and input ---------------- */
  const cam = { yaw: 0, pitch: -.54, x: 0 }, aim = { mx: 0, my: 0 };
  let lastMove = -1e9, hover = -1, mouse = { x: -1, y: -1 };
  addEventListener("pointermove", e => {
    mouse.x = e.clientX; mouse.y = e.clientY;
    if (e.pointerType === "mouse") { aim.mx = e.clientX / innerWidth * 2 - 1; aim.my = e.clientY / innerHeight * 2 - 1; lastMove = performance.now(); }
  });
  canvas.addEventListener("pointerleave", () => { mouse.x = mouse.y = -1; });
  canvas.addEventListener("click", e => { if (hover >= 0 && cards[hover] && !cards[hover].leaving) cards[hover].a.click(); });
  addEventListener("pointerdown", e => { if (e.pointerType !== "mouse") { mouse.x = e.clientX; mouse.y = e.clientY; pick(); } });
  redealBtn.addEventListener("click", () => {
    redealBtn.disabled = true; cards.forEach(c => { c.leaving = true; c.leaveAt = clock; });
    setTimeout(() => dealHand(.15), reduce ? 50 : 900);
  });

  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; makeTargets(w, h); }
    gl.viewport(0, 0, w, h);
  }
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
  addEventListener("resize", resize); resize();

  let VP = null, clock = 0;
  const cardMatrix = c => {
    const e = Math.min(1, Math.max(0, c.appear)), ease = 1 - Math.pow(1 - e, 3);
    let slide = 1 - ease; if (c.leaving) { const k = Math.min(1, (clock - c.leaveAt) / .8); slide = k * k; }
    const lift = c.lift;
    const tilt = lift * .5;
    return M.mul(M.trans(c.slot.x, CARD_Y + lift * ((CARD_H / 2) * Math.sin(.5) + .05), c.slot.z + slide * 1.9 + lift * .3),
           M.mul(M.rotY(c.slot.yaw + (1 - ease) * .5), M.mul(M.rotX(tilt), M.scale(CARD_W, 1, CARD_H))));
  };
  function inQuad(px, py, pts) {
    let sgn = 0; for (let i = 0; i < 4; i++) { const a = pts[i], b = pts[(i + 1) % 4], cr = (b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0]); const s = Math.sign(cr); if (s && sgn && s !== sgn) return false; if (s) sgn = s; } return true;
  }
  function pick() {
    hover = -1; if (!VP || mouse.x < 0) return;
    for (let i = cards.length - 1; i >= 0; i--) {
      const c = cards[i]; if (c.appear < .5 || c.leaving) continue;
      const m = M.mul(VP, cardMatrix(c)), pts = [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]].map(([x, z]) => {
        const cx = m[0] * x + m[8] * z + m[12], cy = m[1] * x + m[9] * z + m[13], cw = m[3] * x + m[11] * z + m[15];
        return [(cx / cw * .5 + .5) * innerWidth, (1 - (cy / cw * .5 + .5)) * innerHeight]; });
      if (inQuad(mouse.x, mouse.y, pts)) { hover = i; return; }
    }
  }

  /* ---------------- frame ---------------- */
  const U = (p, n) => gl.getUniformLocation(p, n);
  const uH = { vp: U(hatch, "uVP"), cam: U(hatch, "uCam"), L: U(hatch, "uL[0]"), n: U(hatch, "uN"), gain: U(hatch, "uGain") };
  const uF = { vp: U(flameP, "uVP"), right: U(flameP, "uRight"), t: U(flameP, "uTime") };
  const flick = (t, ph) => .5 * Math.sin(t * 11 + ph) * Math.sin(t * 5.3 + ph * 1.7) + .5 * Math.sin(t * 19 + ph * 2.3) * Math.sin(t * 3.1 + ph);
  const uC = { vp: U(cardP, "uVP"), m: U(cardP, "uM"), tex: U(cardP, "uTex"), b: U(cardP, "uB"), sh: U(cardP, "uShadow") };
  let prev = performance.now(), first = true;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(.05, (now - prev) / 1000); prev = now; clock += dt;
    resize();
    /* camera: follows the mouse a little; with no mouse (touch, or at rest) it drifts slowly by itself */
    if (!reduce && now - lastMove > 7000) { const t = now / 1000; aim.mx = .55 * Math.sin(t * .17) + .2 * Math.sin(t * .41 + 1); aim.my = .35 * Math.sin(t * .13 + 2); }
    const k = 1 - Math.exp(-dt * (reduce ? 20 : 2.6));
    const ty = aim.mx * .3, tp = -.54 - aim.my * .22, tx = aim.mx * .22;
    cam.yaw += (ty - cam.yaw) * k; cam.pitch += (tp - cam.pitch) * k; cam.x += (tx - cam.x) * k;
    const pos = [cam.x, 2.05, 1.75], aspect = canvas.width / canvas.height;
    const fovY = Math.min(2.0, 2 * Math.atan(Math.tan(.5) * Math.max(1, 1.5 / aspect)));
    VP = M.mul(M.persp(1 / Math.tan(fovY / 2), aspect, .1, 60), M.mul(M.rotX(-cam.pitch), M.mul(M.rotY(cam.yaw), M.trans(-pos[0], -pos[1], -pos[2]))));

    cards.forEach(c => { c.appear += dt / .9; });
    pick();
    cards.forEach((c, i) => { const want = (i === hover || c.focus) ? 1 : 0; c.lift += (want - c.lift) * (1 - Math.exp(-dt * 9)); });
    canvas.style.cursor = hover >= 0 ? "pointer" : "default";

    for (let i = 0; i < nLights; i++) lights[i * 4 + 3] = baseL[i] * (1 + (i === nLights - 1 ? .2 : .11) * flick(clock, flames[i].ph));
    /* 1. the room and the flames, into an off-screen picture */
    gl.bindFramebuffer(gl.FRAMEBUFFER, ms); gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.useProgram(hatch); gl.bindVertexArray(hvao);
    gl.uniformMatrix4fv(uH.vp, false, VP); gl.uniform3fv(uH.cam, pos); gl.uniform4fv(uH.L, lights); gl.uniform1i(uH.n, nLights); gl.uniform1f(uH.gain, 1.15);
    gl.drawArrays(gl.TRIANGLES, 0, nVerts);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(flameP); gl.bindVertexArray(fvao); gl.depthMask(false);
    gl.uniformMatrix4fv(uF.vp, false, VP); gl.uniform3f(uF.right, Math.cos(cam.yaw), 0, Math.sin(cam.yaw)); gl.uniform1f(uF.t, clock);
    gl.drawArrays(gl.TRIANGLES, 0, nFlameVerts); gl.depthMask(true);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, rs);
    gl.blitFramebuffer(0, 0, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    /* 2. soften it onto the screen, like pencil on paper */
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.useProgram(postP); gl.bindVertexArray(pvao); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, rsTex);
    gl.uniform1i(gl.getUniformLocation(postP, "uS"), 0); gl.uniform2f(gl.getUniformLocation(postP, "uPx"), 1 / canvas.width, 1 / canvas.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    /* 3. the cards go on top, sharp and clean */
    gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.BLEND);
    gl.useProgram(cardP); gl.bindVertexArray(cvao); gl.uniformMatrix4fv(uC.vp, false, VP); gl.uniform1i(uC.tex, 0);
    cards.forEach(c => {
      const m = cardMatrix(c);
      const sh = M.mul(M.trans(c.slot.x + .05 + c.lift * .14, CARD_Y - .001, m[14] + .03), M.mul(M.rotY(c.slot.yaw), M.scale(CARD_W * 1.12, 1, CARD_H * 1.06)));
      gl.depthMask(false); gl.uniform1f(uC.sh, 1); gl.uniformMatrix4fv(uC.m, false, sh); gl.drawArrays(gl.TRIANGLES, 0, 6); gl.depthMask(true);
      gl.uniform1f(uC.sh, 0); gl.uniform1f(uC.b, .58 + .42 * c.lift); gl.bindTexture(gl.TEXTURE_2D, c.tex); gl.uniformMatrix4fv(uC.m, false, m); gl.drawArrays(gl.TRIANGLES, 0, 6);
    });

    if (first) { first = false; requestAnimationFrame(() => document.getElementById("fade").classList.add("go")); }
  }

  const ready = () => { dealHand(1.4); requestAnimationFrame(frame); };
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(ready); else ready();
  window.__room = { cards: () => cards, setAim: (x, y) => { aim.mx = x; aim.my = y; lastMove = performance.now() + 1e9; } };
})();
