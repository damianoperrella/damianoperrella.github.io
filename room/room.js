/* ======================================================================
   room.js — the table room. A tarot table in a round room of gothic arches.
   Three random project cards lie on the table. A heavy door in the arch ahead
   leads to the All Cards hall. Drawing code lives in engine.js.
   ====================================================================== */
(() => {
  "use strict";
  const CARDS_URL = "/room/cards/";           // where the door leads (change when the hall becomes /cards)
  const canvas = document.getElementById("gl");
  const E = window.RoomEngine && window.RoomEngine(canvas);
  if (!E) { document.getElementById("nogl").style.display = "flex"; document.getElementById("fade").classList.add("go"); return; }
  const { gl, M, reduce, quad, box, cylinder, planar, vert, CLOTH, FLOORC, SP } = E;
  const fromHall = new URLSearchParams(location.search).get("from") === "hall";

  /* the floor, and the round room: rings of pointed arches, and more rings seen through them, going on and on */
  quad([-45, 0, 45], [45, 0, 45], [45, 0, -45], [-45, 0, -45], [0, 1, 0], planar([1, 0, 0], [0, 0, 1], 40, FLOORC));
  const frames0 = [];
  for (let k = 0; k < 5; k++) {
    const R = 6.5 + 4.3 * k, N = Math.round(2 * Math.PI * R / 3.9), p = 2 * Math.PI / N, off = (k % 2) * p / 2;
    for (let i = -N; i <= N; i++) { const th = off + i * p; if (Math.abs(th) < 1.5) E.ringBay(th, R, p, k === 0 ? frames0 : null); }
  }
  /* the door, in the middle arch of the nearest ring */
  const df = frames0.reduce((a, f) => Math.abs(f.theta) < Math.abs(a.theta) ? f : a);
  const doorCorners = E.door(df);

  /* the table: a pale cloth that reaches almost to the floor */
  const TABLE = { x: 1.95, z0: -.7, z1: .95, top: .95 };
  box(-TABLE.x, .22, TABLE.z0, TABLE.x, TABLE.top, TABLE.z1, 110, CLOTH, true);

  /* candles, a torch, and sometimes a figure */
  const qf = new URLSearchParams(location.search).get("figure");
  const SHOW_FIGURE = qf === null ? Math.random() < .1 : qf !== "0";
  const FIG = { x: (Math.random() < .5 ? -1 : 1) * (.9 + Math.random() * 1.1), z: -5.0 };
  const CANDLES = [];
  [[-2.6, -.45, 1.25], [2.6, -.45, 1.25], [-1.8, 1.55, .26], [2.0, 1.6, .2], [-2.7, -1.2, .22], [2.6, -1.3, .3]].forEach(c => CANDLES.push({ x: c[0], z: c[1], h: c[2] }));
  [[-1.05, .45], [-.35, .9], [.3, .5], [.95, .75]].forEach(([th, h]) => CANDLES.push({ x: 5.7 * Math.sin(th), z: -5.7 * Math.cos(th), h }));
  [[.2, -8.6, .5], [-4.6, -9.3, .7], [4.8, -9.6, .5], [-1.5, -13, .9], [2.2, -13.4, .6], [0, -17.5, 1.1], [-6, -15, .6], [6.5, -15.5, .6]].forEach(c => CANDLES.push({ x: c[0], z: c[1], h: c[2] }));
  /* two small candles in front of the door */
  [-1, 1].forEach(sgn => { const P = df.P(sgn * (df.w / 2 + .05), 0, -.55); CANDLES.push({ x: P[0], z: P[2], h: .55 }); });
  const nCandles = CANDLES.length;
  CANDLES.forEach(c => cylinder(c.x, 0, c.h, c.z, .035 + (c.h > 1 ? .01 : 0), 10, 120, CLOTH, true));
  const tf = frames0.reduce((a, f) => Math.abs(f.theta + .63) < Math.abs(a.theta + .63) ? f : a), tu = -(tf.w / 2 + tf.c / 2) / 2;
  const TORCH = { x: tf.O[0] + tf.T[0] * tu + tf.Nn[0] * .22, y: 2.65, z: tf.O[2] + tf.T[2] * tu + tf.Nn[2] * .22 };
  cylinder(TORCH.x, 1.9, TORCH.y, TORCH.z, .055, 12, 90, [.18, .16, .13], true);
  const figLight = [];
  if (SHOW_FIGURE) {                                   // a red hooded figure, standing still, facing you. The inside of the hood is dark.
    const prof = [[0, .56, .50, 0], [.35, .47, .40, 0], [.9, .36, .27, 0], [1.3, .34, .24, 0], [1.52, .38, .25, 0], [1.62, .25, .22, 0], [1.72, .25, .27, .02], [1.85, .23, .27, .04], [1.98, .13, .17, .07], [2.12, .03, .05, .1]];
    const at = y => { for (let k = 0; k < prof.length - 1; k++) if (y <= prof[k + 1][0]) { const a = prof[k], b = prof[k + 1], t = (y - a[0]) / (b[0] - a[0]); return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t]; } return prof[prof.length - 1].slice(1); };
    const seg = 28, pr = { S: [0, 0, 0], U: [0, 0, 0], mode: 1, freq: 90, C: [FIG.x, 0, FIG.z, .3], ink: [.80, .10, .12] };
    const pt = (th, y, k = 1) => { const [rx, rz, zo] = at(y); return [FIG.x + rx * k * Math.sin(th), y, FIG.z + zo + rz * k * Math.cos(th)]; };
    const nm = (th, y) => { const [rx, rz] = at(y), v = [Math.sin(th) / rx, .35, Math.cos(th) / rz], l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
    const ys = []; for (let k = 0; k <= 40; k++) ys.push(2.12 * k / 40);
    for (let k = 0; k < ys.length - 1; k++) for (let i = 0; i < seg; i++) {
      const a0 = i / seg * 6.28319, a1 = (i + 1) / seg * 6.28319, y0 = ys[k], y1 = ys[k + 1];
      vert(pt(a0, y0), nm(a0, y0), pr); vert(pt(a1, y0), nm(a1, y0), pr); vert(pt(a1, y1), nm(a1, y1), pr);
      vert(pt(a0, y0), nm(a0, y0), pr); vert(pt(a1, y1), nm(a1, y1), pr); vert(pt(a0, y1), nm(a0, y1), pr);
    }
    const void_ = { S: [0, 0, 0], U: [0, 0, 0], mode: 1, freq: 10, C: [FIG.x, 0, FIG.z, .3], ink: [0, 0, 0] };
    const vp = (s, f) => pt(.78 * s * Math.cos(f), 1.79 + .2 * s * Math.sin(f), 1.012);
    const vn = (s, f) => nm(.78 * s * Math.cos(f), 1.79 + .2 * s * Math.sin(f));
    const rings = 5, pts = 22;
    for (let r = 0; r < rings; r++) for (let i = 0; i < pts; i++) {
      const s0 = r / rings, s1 = (r + 1) / rings, f0 = i / pts * 6.28319, f1 = (i + 1) / pts * 6.28319;
      quad(vp(s0, f0), vp(s1, f0), vp(s1, f1), vp(s0, f1), vn(s1, f0), void_);
    }
    figLight.push({ x: FIG.x, y: 1.3, z: FIG.z + 1.7, i: 1.5 });
  }
  E.upload();

  const flames = CANDLES.map((c, i) => ({ x: c.x, y: c.h + .005, z: c.z, w: .075, h: .19, ph: i * 1.7 }));
  flames.push({ x: TORCH.x, y: TORCH.y, z: TORCH.z, w: .26, h: .6, ph: 9 });
  E.setFlames(flames);
  const L = CANDLES.map((c, i) => ({ x: c.x, y: c.h + .12, z: c.z, i: i < 6 ? (c.h > 1 ? 2.3 : 1.5) : i < 10 ? .8 : .6, amp: .11, ph: flames[i].ph }));
  /* the two door candles are strong, so the door always reads */
  L[nCandles - 1].i = L[nCandles - 2].i = 1.3;
  { const l = Math.hypot(TORCH.x, TORCH.z) || 1; L.push({ x: TORCH.x - TORCH.x / l * .5, y: TORCH.y + .05, z: TORCH.z - TORCH.z / l * .5, i: 2.4, amp: .2, ph: 9 }); }
  const doorMid = df.P(0, 1.6, -.9);
  const DOOR_LIGHT = L.length; L.push({ x: doorMid[0], y: doorMid[1], z: doorMid[2], i: 0 });
  figLight.forEach(f => L.push(f));
  E.setLights(L.slice(0, E.NL));

  /* ---------------- the three cards ---------------- */
  const CARD_W = .66, CARD_H = 1.13, CARD_Y = TABLE.top + .004;
  const SLOTS = [{ x: -1.05, z: .12, yaw: .09 }, { x: 0, z: .04, yaw: -.03 }, { x: 1.05, z: .14, yaw: -.1 }];
  const linksEl = document.getElementById("links"), redealBtn = document.getElementById("redeal"), fade = document.getElementById("fade");
  let cards = [];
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
  function dealHand(delay) {
    cards.forEach(c => gl.deleteTexture(c.tex));
    linksEl.replaceChildren();
    const hand = drawHand(PROJECTS, 3);
    cards = hand.map((p, i) => {
      const a = document.createElement("a"); a.href = "/project/?p=" + encodeURIComponent(p.slug); a.textContent = p.title;
      const img = document.createElement("img"); img.alt = ""; img.src = E.absUrl(p.card || p.cover || placeholderCover(p.index)); a.appendChild(img); linksEl.appendChild(a);
      const card = { p, a, slot: SLOTS[i], tex: E.makeTexture(E.cardFace(p, null)), lift: 0, appear: -(delay + i * .28), focus: false, leaving: false };
      const redraw = () => { gl.deleteTexture(card.tex); card.tex = E.makeTexture(E.cardFace(p, img)); };
      if (img.complete && img.naturalWidth) redraw(); else img.addEventListener("load", redraw, { once: true });
      a.addEventListener("focus", () => { card.focus = true; }); a.addEventListener("blur", () => { card.focus = false; });
      return card;
    });
    redealBtn.disabled = false;
  }

  /* ---------------- input ---------------- */
  const cam = { yaw: 0, pitch: -.4, x: 0 }, aim = { mx: 0, my: 0 };
  let lastMove = -1e9, hover = -1, doorHover = false, mouse = { x: -1, y: -1 }, VP = null, clock = 0, walk = null, arrive = fromHall ? { t: 0 } : null, doorGlow = 0;
  addEventListener("pointermove", e => {
    mouse.x = e.clientX; mouse.y = e.clientY;
    if (e.pointerType === "mouse") { aim.mx = e.clientX / innerWidth * 2 - 1; aim.my = e.clientY / innerHeight * 2 - 1; lastMove = performance.now(); }
  });
  canvas.addEventListener("pointerleave", () => { mouse.x = mouse.y = -1; });
  canvas.addEventListener("click", () => {
    if (walk) return;
    if (hover >= 0 && cards[hover] && !cards[hover].leaving) cards[hover].a.click();
    else if (doorHover) enterDoor();
  });
  addEventListener("pointerdown", e => { if (e.pointerType !== "mouse") { mouse.x = e.clientX; mouse.y = e.clientY; pick(); } });
  redealBtn.addEventListener("click", () => {
    redealBtn.disabled = true; cards.forEach(c => { c.leaving = true; c.leaveAt = clock; });
    setTimeout(() => dealHand(.15), reduce ? 50 : 900);
  });
  const allLink = document.querySelector("a.all");
  allLink.addEventListener("click", e => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); enterDoor(); });
  addEventListener("pageshow", e => { if (e.persisted) { walk = null; fade.style.transition = ""; fade.classList.add("go"); } });

  /* walk to the door, through it, and on to the hall */
  function enterDoor() {
    if (walk) return;
    cards.forEach(c => { c.focus = false; });
    walk = { t: 0, x0: cam.x, y0: cam.yaw, p0: cam.pitch, fading: false };
    redealBtn.disabled = true;
    if (reduce) { navigate(); }
  }
  function navigate() { fade.style.transition = "opacity .8s ease"; fade.classList.remove("go"); setTimeout(() => location.assign(CARDS_URL + "?from=door"), 850); }

  const cardMatrix = c => {
    const e = Math.min(1, Math.max(0, c.appear)), ease = 1 - Math.pow(1 - e, 3);
    let slide = 1 - ease; if (c.leaving) { const k = Math.min(1, (clock - c.leaveAt) / .8); slide = k * k; }
    const lift = c.lift;
    return M.mul(M.trans(c.slot.x, CARD_Y + lift * ((CARD_H / 2) * Math.sin(.5) + .05), c.slot.z + slide * 1.9 + lift * .3),
           M.mul(M.rotY(c.slot.yaw + (1 - ease) * .5), M.mul(M.rotX(lift * .5), M.scale(CARD_W, 1, CARD_H))));
  };
  const unit = [[-.5, 0, -.5], [.5, 0, -.5], [.5, 0, .5], [-.5, 0, .5]];
  function pick() {
    hover = -1; doorHover = false; if (!VP || mouse.x < 0 || walk) return;
    for (let i = cards.length - 1; i >= 0; i--) {
      const c = cards[i]; if (c.appear < .5 || c.leaving) continue;
      if (E.inQuad(mouse.x, mouse.y, E.project(VP, cardMatrix(c), unit))) { hover = i; return; }
    }
    doorHover = E.inQuad(mouse.x, mouse.y, E.project(VP, null, doorCorners));
  }

  /* ---------------- frame ---------------- */
  const ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  let prev = performance.now(), first = true;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(.05, (now - prev) / 1000); prev = now; clock += dt;
    E.resize();
    if (!reduce && now - lastMove > 7000) { const t = now / 1000; aim.mx = .55 * Math.sin(t * .17) + .2 * Math.sin(t * .41 + 1); aim.my = .35 * Math.sin(t * .13 + 2); }
    const k = 1 - Math.exp(-dt * (reduce ? 20 : 2.6));
    let pos;
    if (walk) {
      walk.t += dt; const e = ease(Math.min(1, walk.t / 2.8));
      cam.x = walk.x0 * (1 - e); cam.yaw = walk.y0 * (1 - e); cam.pitch = walk.p0 + (-.1 - walk.p0) * e;
      pos = [cam.x, 1.8, 1.55 + (-5.9 - 1.55) * e];
      if (walk.t > 2.0 && !walk.fading) { walk.fading = true; navigate(); }
    } else {
      const ty = aim.mx * .3, tp = -.4 - aim.my * .3, tx = aim.mx * .22;
      cam.yaw += (ty - cam.yaw) * k; cam.pitch += (tp - cam.pitch) * k; cam.x += (tx - cam.x) * k;
      pos = [cam.x, 1.8, 1.55];
      if (arrive) { arrive.t += dt; pos[2] += 1.9 * (1 - ease(Math.min(1, arrive.t / 2.6))); if (arrive.t > 2.6) arrive = null; }
    }
    VP = E.camera(pos, cam.yaw, cam.pitch);
    cards.forEach(c => { c.appear += dt / .9; });
    pick();
    cards.forEach((c, i) => { const want = (i === hover || c.focus) ? 1 : 0; c.lift += (want - c.lift) * (1 - Math.exp(-dt * 9)); });
    doorGlow += ((doorHover || (walk && walk.t > .2) ? 1 : 0) - doorGlow) * (1 - Math.exp(-dt * 6));
    E.lights[DOOR_LIGHT * 4 + 3] = 2.2 * doorGlow;
    canvas.style.cursor = (hover >= 0 || doorHover) ? "pointer" : "default";

    E.render(VP, pos, cam.yaw, clock, api => {
      cards.forEach(c => {
        const m = cardMatrix(c);
        api.drawShadow(M.mul(M.trans(c.slot.x + .05 + c.lift * .14, CARD_Y - .001, m[14] + .03), M.mul(M.rotY(c.slot.yaw), M.scale(CARD_W * 1.12, 1, CARD_H * 1.06))));
        api.drawCard(m, c.tex, .58 + .42 * c.lift, .016, CARD_H);
      });
    });
    if (first) { first = false; requestAnimationFrame(() => fade.classList.add("go")); }
  }
  const ready = () => { dealHand(fromHall ? 2.4 : 1.4); requestAnimationFrame(frame); };
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(ready); else ready();
  window.__room = { cards: () => cards, setAim: (x, y) => { aim.mx = x; aim.my = y; lastMove = performance.now() + 1e9; }, enterDoor };
})();
