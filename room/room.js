/* ======================================================================
   room.js — the table room. A tarot table in a round room of gothic arches.
   Three project cards lie on the table. Two hooded figures stand in arches, each
   holding a sign: "All Cards" leads to the room of every card, "Redeal" leads back
   here, with three new cards. Drawing code lives in engine.js.
   ====================================================================== */
(() => {
  "use strict";
  const CARDS_URL = "/room/cards/";           // where the All Cards figure leads (change when it becomes /cards)
  const TABLE_URL = "/room/";                 // where the Redeal figure leads
  const canvas = document.getElementById("gl");
  const E = window.RoomEngine && window.RoomEngine(canvas);
  if (!E) { document.getElementById("nogl").style.display = "flex"; document.getElementById("fade").classList.add("go"); return; }
  const { gl, M, reduce, box, cylinder, CLOTH } = E;
  const params = new URLSearchParams(location.search), fromRedeal = params.get("from") === "redeal";

  const frames0 = E.buildRoom();
  const frameAt = th => frames0.reduce((a, f) => Math.abs(f.theta - th) < Math.abs(a.theta - th) ? f : a);

  /* the table: a pale cloth that reaches almost to the floor */
  const TABLE = { x: 1.95, z0: -.7, z1: .95, top: .95 };
  box(-TABLE.x, .22, TABLE.z0, TABLE.x, TABLE.top, TABLE.z1, 110, CLOTH, true);

  /* candles, a torch, and two figures with signs */
  const qf = params.get("figure");
  const SHOW_FIGURE = qf === null ? Math.random() < .1 : qf !== "0";
  const CAM0 = [0, 1.8, 1.55];
  const CANDLES = [];
  [[-2.6, -.45, 1.25], [2.6, -.45, 1.25], [-1.8, 1.55, .26], [2.0, 1.6, .2], [-2.7, -1.2, .22], [2.6, -1.3, .3]].forEach(c => CANDLES.push({ x: c[0], z: c[1], h: c[2] }));
  [[-1.05, .45], [-.35, .9], [.3, .5], [.95, .75]].forEach(([th, h]) => CANDLES.push({ x: 5.7 * Math.sin(th), z: -5.7 * Math.cos(th), h }));
  [[.2, -8.6, .5], [-4.6, -9.3, .7], [4.8, -9.6, .5], [-1.5, -13, .9], [2.2, -13.4, .6], [0, -17.5, 1.1], [-6, -15, .6], [6.5, -15.5, .6]].forEach(c => CANDLES.push({ x: c[0], z: c[1], h: c[2] }));
  /* more candles around the room */
  [[-3.5, .7, .3], [3.4, 1.0, .45], [-.7, -2.3, .3], [1.5, -2.6, .55], [-2.6, -3.2, .6], [-.1, -4.4, .35]].forEach(c => CANDLES.push({ x: c[0], z: c[1], h: c[2] }));
  CANDLES.forEach(c => cylinder(c.x, 0, c.h, c.z, .035 + (c.h > 1 ? .01 : 0), 10, 120, CLOTH, true));
  const tf = frameAt(-.63), tu = -(tf.w / 2 + tf.c / 2) / 2;
  const TORCH = { x: tf.O[0] + tf.T[0] * tu + tf.Nn[0] * .22, y: 2.65, z: tf.O[2] + tf.T[2] * tu + tf.Nn[2] * .22 };
  cylinder(TORCH.x, 1.9, TORCH.y, TORCH.z, .055, 12, 90, [.18, .16, .13], true);

  /* the two guides, standing in front of their arches and facing you */
  const faceCam = (x, z) => Math.atan2(CAM0[0] - x, CAM0[2] - z);
  const makeGuide = (theta, text, url) => {
    const f = frameAt(theta), p = f.P(0, 0, -.8), phi = faceCam(p[0], p[2]);
    return { f, text, url, x: p[0], z: p[2], phi, x0: p[0], z0: p[2], phi0: phi, dir: [Math.sin(f.theta), -Math.cos(f.theta)], obj: E.hooded(true), tex: null, glow: 0 };
  };
  const guides = [makeGuide(.628, "All Cards", CARDS_URL), makeGuide(-.628, "Redeal", TABLE_URL + "?from=redeal")];
  guides.forEach(g => { g.obj.model = E.place(g.x, g.z, g.phi); });

  /* the old, still figure: now and then, in the dark, one that does not move */
  let stillFig = null;
  if (SHOW_FIGURE) { const fx = (Math.random() < .5 ? -1 : 1) * (.7 + Math.random() * .8); stillFig = { x: fx, z: -5.2, obj: E.hooded(false) }; stillFig.obj.model = E.place(fx, -5.2, faceCam(fx, -5.2)); }
  E.upload();
  guides.forEach(g => { g.tex = E.makeTexture(E.signFace(g.text)); });

  const flames = CANDLES.map((c, i) => ({ x: c.x, y: c.h + .005, z: c.z, w: .075, h: .19, ph: i * 1.7 }));
  flames.push({ x: TORCH.x, y: TORCH.y, z: TORCH.z, w: .26, h: .6, ph: 9 });
  E.setFlames(flames);
  const L = CANDLES.map((c, i) => ({ x: c.x, y: c.h + .12, z: c.z, i: i < 6 ? (c.h > 1 ? 2.3 : 1.5) : i < 10 ? .8 : .6, amp: .11, ph: flames[i].ph }));
  { const l = Math.hypot(TORCH.x, TORCH.z) || 1; L.push({ x: TORCH.x - TORCH.x / l * .5, y: TORCH.y + .05, z: TORCH.z - TORCH.z / l * .5, i: 2.4, amp: .2, ph: 9 }); }
  /* a steady glow on each guide, and a stronger one when you point at them */
  guides.forEach(g => { L.push({ x: g.x + Math.sin(g.phi) * .9, y: 1.3, z: g.z + Math.cos(g.phi) * .9, i: 1.1 }); g.hl = L.length; L.push({ x: g.x + Math.sin(g.phi) * .8, y: 1.6, z: g.z + Math.cos(g.phi) * .8, i: 0 }); });
  if (stillFig) L.push({ x: stillFig.x, y: 1.3, z: stillFig.z + 1.7, i: 1.5 });
  E.setLights(L.slice(0, E.NL));

  /* ---------------- the three cards: they are simply already there ---------------- */
  const CARD_W = .66, CARD_H = 1.13, CARD_Y = TABLE.top + .004;
  const SLOTS = [{ x: -1.05, z: .12, yaw: .09 }, { x: 0, z: .04, yaw: -.03 }, { x: 1.05, z: .14, yaw: -.1 }];
  const linksEl = document.getElementById("links"), redealBtn = document.getElementById("redeal"), fade = document.getElementById("fade");
  let cards = [];
  function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  function drawHand(list, n) {
    let avoid = []; if (fromRedeal) { try { avoid = JSON.parse(sessionStorage.getItem("room-hand") || "[]"); } catch (e) { } }
    let pool = list.map((p, i) => ({ ...p, index: i, w: p.weight > 0 ? p.weight : (p.weight === 0 ? 0 : 3) }));
    const fresh = pool.filter(p => !avoid.includes(p.slug) && p.w > 0); if (fresh.length >= n) pool = fresh;     // three new cards, if there are enough
    const out = [];
    while (out.length < n && pool.some(p => p.w > 0)) {
      let r = Math.random() * pool.reduce((s, p) => s + p.w, 0), k = pool.findIndex(p => (r -= p.w) < 0);
      if (k < 0) k = pool.length - 1; out.push(pool.splice(k, 1)[0]);
    }
    return shuffle(out);
  }
  function dealHand() {
    const hand = drawHand(PROJECTS, 3);
    try { sessionStorage.setItem("room-hand", JSON.stringify(hand.map(p => p.slug))); } catch (e) { }
    cards = hand.map((p, i) => {
      const a = document.createElement("a"); a.href = "/project/?p=" + encodeURIComponent(p.slug); a.textContent = p.title;
      const img = document.createElement("img"); img.alt = ""; img.src = E.absUrl(p.card || p.cover || placeholderCover(p.index)); a.appendChild(img); linksEl.appendChild(a);
      const card = { p, a, slot: SLOTS[i], tex: E.makeTexture(E.cardFace(p, null)), lift: 0, focus: false };
      const redraw = () => { gl.deleteTexture(card.tex); card.tex = E.makeTexture(E.cardFace(p, img)); };
      if (img.complete && img.naturalWidth) redraw(); else img.addEventListener("load", redraw, { once: true });
      a.addEventListener("focus", () => { card.focus = true; }); a.addEventListener("blur", () => { card.focus = false; });
      return card;
    });
  }

  /* ---------------- input ---------------- */
  const cam = { yaw: 0, pitch: -.4, x: 0 }, aim = { mx: 0, my: 0 };
  let lastMove = -1e9, hover = -1, hoverG = -1, mouse = { x: -1, y: -1 }, VP = null, clock = 0, lead = null;
  addEventListener("pointermove", e => {
    mouse.x = e.clientX; mouse.y = e.clientY;
    if (e.pointerType === "mouse") { aim.mx = e.clientX / innerWidth * 2 - 1; aim.my = e.clientY / innerHeight * 2 - 1; lastMove = performance.now(); }
  });
  canvas.addEventListener("pointerleave", () => { mouse.x = mouse.y = -1; });
  canvas.addEventListener("click", () => {
    if (lead) return;
    if (hover >= 0 && cards[hover]) cards[hover].a.click(); else if (hoverG >= 0) follow(guides[hoverG]);
  });
  addEventListener("pointerdown", e => { if (e.pointerType !== "mouse") { mouse.x = e.clientX; mouse.y = e.clientY; pick(); } });
  redealBtn.disabled = false; redealBtn.addEventListener("click", () => follow(guides[1]));
  document.querySelector("a.all").addEventListener("click", e => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); follow(guides[0]); });
  addEventListener("pageshow", e => { if (e.persisted) { lead = null; guides.forEach(g => { g.x = g.x0; g.z = g.z0; g.phi = g.phi0; g.obj.model = E.place(g.x, g.z, g.phi); }); fade.style.transition = ""; fade.classList.add("go"); } });

  /* the guide turns around and leads you away down the hallway behind their arch */
  function follow(g) {
    if (lead) return;
    cards.forEach(c => { c.focus = false; });
    lead = { g, t: 0, from: { x: cam.x, yaw: cam.yaw, pitch: cam.pitch }, fading: false };
    if (reduce) { fade.classList.remove("go"); setTimeout(() => location.assign(g.url), 300); }
  }
  const cardMatrix = c => {
    const lift = c.lift;
    return M.mul(M.trans(c.slot.x, CARD_Y + lift * ((CARD_H / 2) * Math.sin(.5) + .05), c.slot.z + lift * .3),
           M.mul(M.rotY(c.slot.yaw), M.mul(M.rotX(lift * .5), M.scale(CARD_W, 1, CARD_H))));
  };
  const unit = [[-.5, 0, -.5], [.5, 0, -.5], [.5, 0, .5], [-.5, 0, .5]], guideBox = [[-.6, 0, .35], [.6, 0, .35], [.6, 2.2, .35], [-.6, 2.2, .35]];
  function pick() {
    hover = -1; hoverG = -1; if (!VP || mouse.x < 0 || lead) return;
    for (let i = cards.length - 1; i >= 0; i--) if (E.inQuad(mouse.x, mouse.y, E.project(VP, cardMatrix(cards[i]), unit))) { hover = i; return; }
    guides.forEach((g, i) => { if (hoverG < 0 && E.inQuad(mouse.x, mouse.y, E.project(VP, g.obj.model, guideBox))) hoverG = i; });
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
    let pos = CAM0.slice();
    if (lead) {
      const g = lead.g; lead.t += dt;
      /* 1. they turn their back on you  2. they walk away, down the hallway  3. everything goes dark */
      const turn = ease(Math.min(1, lead.t / .8)); g.phi = g.phi0 + Math.PI * turn;
      const walkT = Math.max(0, lead.t - .8), travel = walkT * walkT / (walkT + .9) * 1.9;
      g.x = g.x0 + g.dir[0] * travel; g.z = g.z0 + g.dir[1] * travel; g.obj.model = E.place(g.x, g.z, g.phi);
      const behind = 2.7, fx = g.x - g.dir[0] * behind, fz = g.z - g.dir[1] * behind, b = ease(Math.min(1, lead.t / 2.2));
      pos = [CAM0[0] + (fx - CAM0[0]) * b, 1.8 - .05 * b, CAM0[2] + (fz - CAM0[2]) * b];
      const fyaw = Math.atan2(g.dir[0], -g.dir[1]);
      cam.yaw = lead.from.yaw + (fyaw - lead.from.yaw) * b; cam.pitch = lead.from.pitch + (-.1 - lead.from.pitch) * b; cam.x = 0;
      if (lead.t > 2.7 && !lead.fading) { lead.fading = true; fade.style.transition = "opacity .8s ease"; fade.classList.remove("go"); setTimeout(() => location.assign(g.url), 850); }
    } else {
      const ty = aim.mx * .3, tp = -.4 - aim.my * .3, tx = aim.mx * .22;
      cam.yaw += (ty - cam.yaw) * k; cam.pitch += (tp - cam.pitch) * k; cam.x += (tx - cam.x) * k; pos[0] = cam.x;
    }
    VP = E.camera(pos, cam.yaw, cam.pitch);
    pick();
    cards.forEach((c, i) => { const want = (i === hover || c.focus) ? 1 : 0; c.lift += (want - c.lift) * (1 - Math.exp(-dt * 9)); });
    guides.forEach((g, i) => { g.glow += (((hoverG === i) || (lead && lead.g === g) ? 1 : 0) - g.glow) * (1 - Math.exp(-dt * 6)); E.lights[g.hl * 4 + 3] = 2 * g.glow; });
    canvas.style.cursor = (hover >= 0 || hoverG >= 0) ? "pointer" : "default";

    E.render(VP, pos, cam.yaw, clock, api => {
      cards.forEach(c => {
        const m = cardMatrix(c);
        api.drawShadow(M.mul(M.trans(c.slot.x + .05 + c.lift * .14, CARD_Y - .001, m[14] + .03), M.mul(M.rotY(c.slot.yaw), M.scale(CARD_W * 1.12, 1, CARD_H * 1.06))));
        api.drawCard(m, c.tex, .58 + .42 * c.lift, .016, CARD_H);
      });
      guides.forEach(g => {
        /* the sign hangs on the staff in front of them */
        const m = M.mul(g.obj.model, M.mul(M.trans(0, 1.45, .73), M.mul(M.rotX(Math.PI / 2), M.scale(.95, 1, .5))));
        const front = Math.sin(g.phi) * (pos[0] - g.x) + Math.cos(g.phi) * (pos[2] - g.z) > 0;
        if (front) api.drawCard(m, g.tex, .7 + .3 * g.glow, .03, .5); else api.drawEdge(m, g.tex, .03, .5);
      });
    });
    if (first) { first = false; requestAnimationFrame(() => fade.classList.add("go")); }
  }
  const ready = () => { dealHand(); requestAnimationFrame(frame); };
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(ready); else ready();
  window.__room = { cards: () => cards, setAim: (x, y) => { aim.mx = x; aim.my = y; lastMove = performance.now() + 1e9; }, follow: i => follow(guides[i]) };
})();
