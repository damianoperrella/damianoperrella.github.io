/* ======================================================================
   cards.js — the All Cards room. The same round room of arches, with a ring of candles
   on the floor and every project scattered inside it as a card.
   The camera stands still and turns a little with the mouse.
   Flick the mouse across a card and it slides and turns. Click a card to open it.
   ====================================================================== */
(() => {
  "use strict";
  const TABLE_URL = "/room/";                 // where "The Table" leads
  const canvas = document.getElementById("gl");
  const E = window.RoomEngine && window.RoomEngine(canvas);
  const fade = document.getElementById("fade"), backLink = document.getElementById("back"), linksEl = document.getElementById("links");
  if (!E) { document.getElementById("nogl").style.display = "flex"; fade.classList.add("go"); return; }
  const { gl, M, reduce, cylinder, CLOTH } = E;

  E.buildRoom();

  /* a ring of candles on the floor, tall ones and short stubs, with a few more around the room */
  const C0 = { x: 0, z: -1.4 }, RING = 2.55;
  const rnd = (() => { let s = 11; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  const CANDLES = [], N = 30;
  for (let i = 0; i < N; i++) {
    const a = i / N * 6.28319 + (rnd() - .5) * .12, r = RING + (rnd() - .5) * .22;
    CANDLES.push({ x: C0.x + r * Math.sin(a), z: C0.z + r * Math.cos(a), h: [.1, .16, .26, .4, .2, .5][Math.floor(rnd() * 6)] });
  }
  [[-4.2, -2.5, .7], [4.1, -2.8, .9], [-3.4, 1.0, .4], [3.5, .8, .5], [-1.8, -5.6, 1.0], [2.2, -5.8, .8], [-5.5, -5.5, .9], [5.6, -5.0, 1.0]].forEach(c => CANDLES.push({ x: c[0], z: c[1], h: c[2] }));
  CANDLES.forEach(c => cylinder(c.x, 0, c.h, c.z, .04 + (c.h > .5 ? .008 : 0), 10, 120, CLOTH, true));
  E.upload();
  const flames = CANDLES.map((c, i) => ({ x: c.x, y: c.h + .005, z: c.z, w: c.h < .3 ? .06 : .075, h: c.h < .3 ? .15 : .19, ph: i * 1.7 }));
  E.setFlames(flames);
  E.setLights(CANDLES.map((c, i) => ({ x: c.x, y: c.h + .14, z: c.z, i: i < N ? 1.6 : 1.1, amp: .11, ph: flames[i].ph })).slice(0, E.NL));

  /* ---------------- one card on the floor for every project, scattered inside the ring ---------------- */
  const CARD_W = .74, CARD_H = 1.27, CARD_Y = .012, SCATTER = 1.85;
  const spots = [];
  for (let tries = 0, minD = 1.05; spots.length < PROJECTS.length; tries++) {
    if (tries % 400 === 399) minD *= .93;
    const a = Math.random() * 6.28319, r = Math.sqrt(Math.random()) * SCATTER, x = C0.x + r * Math.sin(a), z = C0.z + r * Math.cos(a) * .95;
    if (spots.every(p => Math.hypot(p.x - x, p.z - z) > minD)) spots.push({ x, z, yaw: (Math.random() - .5) * 2.2 });
  }
  const cards = PROJECTS.map((p, i) => {
    const sp = spots[i];
    const a = document.createElement("a"); a.href = "/project/?p=" + encodeURIComponent(p.slug); a.textContent = p.title;
    const img = document.createElement("img"); img.alt = ""; img.src = E.absUrl(p.card || p.cover || placeholderCover(i)); a.appendChild(img); linksEl.appendChild(a);
    const card = { p, a, i, hx: sp.x, hz: sp.z, hyaw: sp.yaw, x: sp.x, z: sp.z, yaw: sp.yaw, vx: 0, vz: 0, vr: 0, lift: 0, focus: false, tex: E.makeTexture(E.cardFace({ ...p, index: i }, null)) };
    const redraw = () => { gl.deleteTexture(card.tex); card.tex = E.makeTexture(E.cardFace({ ...p, index: i }, img)); };
    if (img.complete && img.naturalWidth) redraw(); else img.addEventListener("load", redraw, { once: true });
    a.addEventListener("focus", () => { card.focus = true; }); a.addEventListener("blur", () => { card.focus = false; });
    return card;
  });
  const cardMatrix = c => M.mul(M.trans(c.x, CARD_Y + c.i * .0012 + c.lift * .035, c.z), M.mul(M.rotY(c.yaw), M.scale(CARD_W, 1, CARD_H)));
  const unit = [[-.5, 0, -.5], [.5, 0, -.5], [.5, 0, .5], [-.5, 0, .5]];

  /* ---------------- camera, input ---------------- */
  const POS = [0, 2.55, 1.75], BASE_PITCH = -.68;
  let clock = 0, VP = null, hover = -1, leaving = false, camYaw = 0;
  const cam = { yaw: 0, pitch: BASE_PITCH, x: 0 }, aim = { mx: 0, my: 0 };
  let lastMove = -1e9, mouse = { x: -1, y: -1 }, last = { x: -1, y: -1, t: 0 };
  function toTable(url) { if (leaving) return; leaving = true; fade.style.transition = "opacity .8s ease"; fade.classList.remove("go"); setTimeout(() => location.assign(url), 850); }
  backLink.addEventListener("click", e => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); toTable(TABLE_URL); });
  addEventListener("pageshow", e => { if (e.persisted) { leaving = false; fade.style.transition = ""; fade.classList.add("go"); } });

  /* the mouse flicks cards across the floor */
  const MIN_SPEED = 1300, PUSH = .8, SPIN = 1.6, FRICTION = 5, MAXD = .7, MAXR = .8;
  addEventListener("pointermove", e => {
    mouse.x = e.clientX; mouse.y = e.clientY;
    if (e.pointerType !== "mouse") return;
    aim.mx = e.clientX / innerWidth * 2 - 1; aim.my = e.clientY / innerHeight * 2 - 1; lastMove = performance.now();
    const now = performance.now(), dtm = (now - last.t) / 1000;
    if (last.x >= 0 && dtm > 0 && dtm < .1 && VP && !leaving) {
      const vx = (e.clientX - last.x) / dtm, vy = (e.clientY - last.y) / dtm, sp = Math.hypot(vx, vy);
      if (sp > MIN_SPEED) {
        const rx = Math.cos(camYaw), rz = Math.sin(camYaw), fx = Math.sin(camYaw), fz = -Math.cos(camYaw);
        const dx = vx / sp, dy = -vy / sp, wx = rx * dx + fx * dy, wz = rz * dx + fz * dy, power = Math.min(3.2, .9 + (sp - MIN_SPEED) * .0016);
        cards.forEach(c => {
          const pts = E.project(VP, cardMatrix(c), unit), cx = (pts[0][0] + pts[1][0] + pts[2][0] + pts[3][0]) / 4, cy = (pts[0][1] + pts[1][1] + pts[2][1] + pts[3][1]) / 4;
          const big = pts.map(p => [cx + (p[0] - cx) * 1.1, cy + (p[1] - cy) * 1.1]);
          if (!E.inQuad(e.clientX, e.clientY, big)) return;
          c.vx += wx * power * PUSH; c.vz += wz * power * PUSH;
          const size = Math.max(40, Math.hypot(pts[0][0] - pts[2][0], pts[0][1] - pts[2][1])), torque = ((e.clientX - cx) * vy - (e.clientY - cy) * vx) / (sp * size);
          c.vr += Math.max(-1, Math.min(1, torque)) * SPIN * power * .5;
        });
      }
    }
    last.x = e.clientX; last.y = e.clientY; last.t = now;
  });
  canvas.addEventListener("pointerleave", () => { mouse.x = mouse.y = -1; last.x = -1; });
  addEventListener("pointerdown", e => { if (e.pointerType !== "mouse") { mouse.x = e.clientX; mouse.y = e.clientY; pick(); } });
  canvas.addEventListener("click", () => { if (!leaving && hover >= 0) cards[hover].a.click(); });
  function pick() {
    hover = -1; if (!VP || mouse.x < 0 || leaving) return;
    for (let i = cards.length - 1; i >= 0; i--) if (E.inQuad(mouse.x, mouse.y, E.project(VP, cardMatrix(cards[i]), unit))) { hover = i; return; }
  }

  /* ---------------- frame ---------------- */
  let prev = performance.now(), first = true;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(.05, (now - prev) / 1000); prev = now; clock += dt;
    E.resize();
    if (!reduce && now - lastMove > 7000) { const t = now / 1000; aim.mx = .55 * Math.sin(t * .15); aim.my = .5 * Math.sin(t * .11 + 2); }
    const k = 1 - Math.exp(-dt * (reduce ? 20 : 2.6));
    cam.yaw += (aim.mx * .3 - cam.yaw) * k; cam.pitch += (BASE_PITCH - aim.my * .22 - cam.pitch) * k; cam.x += (aim.mx * .35 - cam.x) * k;
    camYaw = cam.yaw;
    const pos = [POS[0] + cam.x, POS[1], POS[2]];
    VP = E.camera(pos, cam.yaw, cam.pitch);
    pick();
    cards.forEach((c, i) => {
      const f = Math.exp(-FRICTION * dt);
      c.x += c.vx * dt; c.z += c.vz * dt; c.yaw += c.vr * dt; c.vx *= f; c.vz *= f; c.vr *= f;
      c.x = Math.max(c.hx - MAXD, Math.min(c.hx + MAXD, c.x)); c.z = Math.max(c.hz - MAXD, Math.min(c.hz + MAXD, c.z)); c.yaw = Math.max(c.hyaw - MAXR, Math.min(c.hyaw + MAXR, c.yaw));
      const want = (i === hover || c.focus) ? 1 : 0; c.lift += (want - c.lift) * (1 - Math.exp(-dt * 9));
    });
    canvas.style.cursor = hover >= 0 ? "pointer" : "default";
    E.render(VP, pos, cam.yaw, clock, api => {
      cards.forEach(c => {
        api.drawShadow(M.mul(M.trans(c.x + .04, CARD_Y - .002, c.z + .03), M.mul(M.rotY(c.yaw), M.scale(CARD_W * 1.1, 1, CARD_H * 1.05))));
        api.drawCard(cardMatrix(c), c.tex, .72 + .28 * c.lift, .012, CARD_H);
      });
    });
    if (first) { first = false; requestAnimationFrame(() => fade.classList.add("go")); }
  }
  const ready = () => requestAnimationFrame(frame);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(ready); else ready();
  window.__hall = { cards: () => cards, setAim: (x, y) => { aim.mx = x; aim.my = y; lastMove = performance.now() + 1e9; } };
})();
