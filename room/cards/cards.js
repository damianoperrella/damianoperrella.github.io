/* ======================================================================
   cards.js — the All Cards hall. A long arcade of gothic arches, lit by candles.
   The camera walks down the middle by itself; every project is a card on the floor.
   Flick the mouse across a card and it slides and turns. Click a card to open it.
   ====================================================================== */
(() => {
  "use strict";
  const TABLE_URL = "/room/";                 // where the far door leads (change when the table room becomes the home page)
  const canvas = document.getElementById("gl");
  const E = window.RoomEngine && window.RoomEngine(canvas);
  const fade = document.getElementById("fade"), walkBtn = document.getElementById("walk"), backLink = document.getElementById("back"), linksEl = document.getElementById("links");
  if (!E) { document.getElementById("nogl").style.display = "flex"; fade.classList.add("go"); return; }
  const { gl, M, reduce, quad, cylinder, planar, STONE, CLOTH, FLOORC } = E;

  /* ---------------- the hall ---------------- */
  const HALL_X = 3.2, PITCH = 4.0, END_Z = -16.0;
  quad([-60, 0, 40], [60, 0, 40], [60, 0, -60], [-60, 0, -60], [0, 1, 0], planar([1, 0, 0], [0, 0, 1], 40, FLOORC));
  /* the side arcades, and more arcades beyond them, as if the building goes on forever */
  for (let j = 0; j < 3; j++) {
    const x = HALL_X + 4.3 * j, shift = (j % 2) * PITCH / 2;
    for (let k = -3; k <= 8; k++) {
      const z = 6 - PITCH * k - shift;
      E.bayAt([-x, 0, z], [0, 0, -1], [1, 0, 0], PITCH);
      E.bayAt([x, 0, z], [0, 0, 1], [-1, 0, 0], PITCH);
    }
  }
  /* the end wall, with a heavy door in its arch */
  const endBay = E.bayAt([0, 0, END_Z], [1, 0, 0], [0, 0, 1], PITCH);
  const doorCorners = E.door(endBay);
  const wall = planar([1, 0, 0], [0, 1, 0], 38, STONE);
  quad([-HALL_X, 0, END_Z], [-PITCH / 2, 0, END_Z], [-PITCH / 2, E.HW, END_Z], [-HALL_X, E.HW, END_Z], [0, 0, 1], wall);
  quad([PITCH / 2, 0, END_Z], [HALL_X, 0, END_Z], [HALL_X, E.HW, END_Z], [PITCH / 2, E.HW, END_Z], [0, 0, 1], wall);

  /* candles down both sides, and a pair beside the end door */
  const CANDLES = [];
  for (let k = 0; k < 8; k++) { const z = -.8 - 2.1 * k, h = .45 + .5 * ((k * 5) % 3) / 2; CANDLES.push({ x: -2.7, z, h }); CANDLES.push({ x: 2.7, z: z - 1.0, h: .95 - (h - .45) }); }
  CANDLES.push({ x: -1.9, z: END_Z + .9, h: .8 }, { x: 1.9, z: END_Z + .9, h: .8 });
  CANDLES.forEach(c => cylinder(c.x, 0, c.h, c.z, .035 + (c.h > .8 ? .008 : 0), 10, 120, CLOTH, true));
  E.upload();
  const flames = CANDLES.map((c, i) => ({ x: c.x, y: c.h + .005, z: c.z, w: .075, h: .19, ph: i * 1.7 }));
  E.setFlames(flames);
  const L = CANDLES.map((c, i) => ({ x: c.x, y: c.h + .14, z: c.z, i: 1.5, amp: .11, ph: flames[i].ph }));
  const DOOR_LIGHT = L.length; L.push({ x: 0, y: 1.5, z: END_Z + 1.2, i: 0 });
  E.setLights(L.slice(0, E.NL));

  /* ---------------- one card on the floor for every project ---------------- */
  const CARD_W = .8, CARD_H = 1.37, CARD_Y = .012;
  const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  let cards = [];
  PROJECTS.forEach((p, i) => {
    const row = Math.floor(i / 3), col = i % 3;
    const x = (col - 1) * 1.95 + (rnd() - .5) * .35, z = -3.6 - row * 2.5 + (rnd() - .5) * .3, yaw = (rnd() - .5) * 1.0;
    const a = document.createElement("a"); a.href = "/project/?p=" + encodeURIComponent(p.slug); a.textContent = p.title;
    const img = document.createElement("img"); img.alt = ""; img.src = E.absUrl(p.card || p.cover || placeholderCover(i)); a.appendChild(img); linksEl.appendChild(a);
    const card = { p, a, hx: x, hz: z, hyaw: yaw, x, z, yaw, vx: 0, vz: 0, vr: 0, lift: 0, focus: false, tex: E.makeTexture(E.cardFace({ ...p, index: i }, null)) };
    const redraw = () => { gl.deleteTexture(card.tex); card.tex = E.makeTexture(E.cardFace({ ...p, index: i }, img)); };
    if (img.complete && img.naturalWidth) redraw(); else img.addEventListener("load", redraw, { once: true });
    a.addEventListener("focus", () => { card.focus = true; }); a.addEventListener("blur", () => { card.focus = false; });
    cards.push(card);
  });
  const cardMatrix = c => M.mul(M.trans(c.x, CARD_Y + c.lift * .035, c.z), M.mul(M.rotY(c.yaw), M.scale(CARD_W, 1, CARD_H)));
  const unit = [[-.5, 0, -.5], [.5, 0, -.5], [.5, 0, .5], [-.5, 0, .5]];

  /* ---------------- walking ---------------- */
  const WALK_END = 13.0, SPEED = .5;
  let s = 0, going = !reduce, exiting = null, clock = 0, VP = null, doorGlow = 0, doorHover = false, hover = -1;
  const cam = { yaw: 0, pitch: -.42, x: 0 }, aim = { mx: 0, my: 0 };
  let speed = 0, lastMove = -1e9, mouse = { x: -1, y: -1 }, last = { x: -1, y: -1, t: 0 }, camYawNow = 0;
  const setBtn = () => { walkBtn.textContent = s >= WALK_END - .01 ? "Walk again" : going ? "Pause" : "Walk"; };
  walkBtn.addEventListener("click", () => { if (s >= WALK_END - .01) { s = 0; going = true; } else going = !going; setBtn(); });
  setBtn();
  addEventListener("keydown", e => { if (e.code === "Space" && document.activeElement === document.body) { e.preventDefault(); walkBtn.click(); } });

  function leave(url) {
    if (exiting) return;
    exiting = { url, t: 0 }; walkBtn.style.display = "none";
    if (reduce) toUrl(url);
  }
  function toUrl(url) { fade.style.transition = "opacity .8s ease"; fade.classList.remove("go"); setTimeout(() => location.assign(url), 850); }
  backLink.addEventListener("click", e => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); if (!exiting) { exiting = { url: backLink.href, t: 0, quick: true }; walkBtn.style.display = "none"; toUrl(backLink.href); } });
  addEventListener("pageshow", e => { if (e.persisted) { exiting = null; walkBtn.style.display = ""; fade.style.transition = ""; fade.classList.add("go"); } });

  /* ---------------- the mouse flicks cards across the floor ---------------- */
  const MIN_SPEED = 1300, PUSH = .8, SPIN = 1.6, FRICTION = 5, MAXD = .7, MAXR = .8;
  addEventListener("pointermove", e => {
    mouse.x = e.clientX; mouse.y = e.clientY;
    if (e.pointerType !== "mouse") return;
    aim.mx = e.clientX / innerWidth * 2 - 1; aim.my = e.clientY / innerHeight * 2 - 1; lastMove = performance.now();
    const now = performance.now(), dtm = (now - last.t) / 1000;
    if (last.x >= 0 && dtm > 0 && dtm < .1 && VP && !exiting) {
      const vx = (e.clientX - last.x) / dtm, vy = (e.clientY - last.y) / dtm, sp = Math.hypot(vx, vy);
      if (sp > MIN_SPEED) {
        /* screen right and screen up, laid onto the floor */
        const rx = Math.cos(camYawNow), rz = Math.sin(camYawNow), fx = Math.sin(camYawNow), fz = -Math.cos(camYawNow);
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
  canvas.addEventListener("click", () => {
    if (exiting) return;
    if (hover >= 0) cards[hover].a.click(); else if (doorHover) leave(TABLE_URL + "?from=hall");
  });
  function pick() {
    hover = -1; doorHover = false; if (!VP || mouse.x < 0 || exiting) return;
    for (let i = cards.length - 1; i >= 0; i--) if (E.inQuad(mouse.x, mouse.y, E.project(VP, cardMatrix(cards[i]), unit))) { hover = i; return; }
    doorHover = E.inQuad(mouse.x, mouse.y, E.project(VP, null, doorCorners));
  }

  /* ---------------- frame ---------------- */
  const ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  let prev = performance.now(), first = true;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(.05, (now - prev) / 1000); prev = now; clock += dt;
    E.resize();
    /* the walk eases in and out, and the camera sways a little as if someone were stepping */
    let pz;
    if (exiting && !exiting.quick) {
      exiting.t += dt; speed += (2.2 - speed) * (1 - Math.exp(-dt * 2)); s += speed * dt;
      if (s > -END_Z - 1.5) s = -END_Z - 1.5;
      if (exiting.t > 2.0 && !exiting.fading) { exiting.fading = true; toUrl(exiting.url); }
    } else {
      const want = going && !exiting ? SPEED : 0; speed += (want - speed) * (1 - Math.exp(-dt * 1.6)); s += speed * dt;
      if (s >= WALK_END) { s = WALK_END; if (going) { going = false; setBtn(); } }
    }
    const ph = s * 4.4;
    pz = -s;
    if (!reduce && now - lastMove > 7000) { const t = now / 1000; aim.mx = .5 * Math.sin(t * .15); aim.my = .3 * Math.sin(t * .11 + 2); }
    const k = 1 - Math.exp(-dt * (reduce ? 20 : 3));
    let ty = aim.mx * .5, tp = -.42 - aim.my * .25;
    if (exiting && !exiting.quick) { ty = 0; tp = -.1; }
    cam.yaw += (ty - cam.yaw) * k; cam.pitch += (Math.min(-.17, tp) - cam.pitch) * k;
    camYawNow = cam.yaw;
    const bob = Math.min(1, speed / SPEED), pos = [.07 * Math.sin(ph / 2) * bob, 1.7 + .03 * Math.sin(ph) * bob, pz];
    VP = E.camera(pos, cam.yaw, cam.pitch);
    pick();
    /* cards slide and turn, then stop; they keep their new places */
    cards.forEach((c, i) => {
      const f = Math.exp(-FRICTION * dt);
      c.x += c.vx * dt; c.z += c.vz * dt; c.yaw += c.vr * dt; c.vx *= f; c.vz *= f; c.vr *= f;
      c.x = Math.max(c.hx - MAXD, Math.min(c.hx + MAXD, c.x)); c.z = Math.max(c.hz - MAXD, Math.min(c.hz + MAXD, c.z)); c.yaw = Math.max(c.hyaw - MAXR, Math.min(c.hyaw + MAXR, c.yaw));
      const want = (i === hover || c.focus) ? 1 : 0; c.lift += (want - c.lift) * (1 - Math.exp(-dt * 9));
    });
    const nearEnd = Math.max(0, Math.min(1, (s - 8) / 5));
    doorGlow += (Math.max(doorHover ? 1 : 0, nearEnd * .6) - doorGlow) * (1 - Math.exp(-dt * 4));
    E.lights[DOOR_LIGHT * 4 + 3] = 2.0 * doorGlow;
    canvas.style.cursor = (hover >= 0 || doorHover) ? "pointer" : "default";
    setBtnMaybe();

    E.render(VP, pos, cam.yaw, clock, api => {
      cards.forEach(c => {
        const m = cardMatrix(c), d = Math.hypot(c.x - pos[0], c.z - pos[2]);
        const b = (.5 + .5 / (1 + Math.pow(d / 8, 2))) * .9 + .22 * c.lift;
        api.drawShadow(M.mul(M.trans(c.x + .04, CARD_Y - .002, c.z + .03), M.mul(M.rotY(c.yaw), M.scale(CARD_W * 1.1, 1, CARD_H * 1.05))));
        api.drawCard(m, c.tex, b, .012, CARD_H);
      });
    });
    if (first) { first = false; requestAnimationFrame(() => fade.classList.add("go")); }
  }
  let lastLabel = ""; function setBtnMaybe() { const t = s >= WALK_END - .01 ? "Walk again" : going ? "Pause" : "Walk"; if (t !== lastLabel) { lastLabel = t; walkBtn.textContent = t; } }
  const ready = () => requestAnimationFrame(frame);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(ready); else ready();
  window.__hall = { cards: () => cards, setAim: (x, y) => { aim.mx = x; aim.my = y; lastMove = performance.now() + 1e9; }, seek: v => { s = v; speed = 0; }, pause: () => { going = false; } };
})();
