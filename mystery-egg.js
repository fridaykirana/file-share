// mystery-egg.js — Telur Misteri ARV Supply (preview).
// Alur: download -> telur berdenyut -> ketuk 3x (retak 3 tahap)
// -> menetas meledak -> kucing joged per tier -> voucher tampil.
// Telur berbayar: tier acak server 10/25/50/100 (30/45/20/5 — Rare di
// atas Common, bos 15 Des 2026).
// Telur GRATIS (bos 13 Des 2026 18:45 WIB; tier diperluas bos 15 Des
// 2026): Common/Rare/Epic 70/25/5 diacak server, bukti klaim = token
// dari free-download; sesudah voucher keluar
// tampil ajakan upsell ke skill berbayar.
// Kucing: 4 overlay joged asli dari bos (sprite WebP transparan + audio
// asli tiap video kucing). Klaim live lewat fungsi mystery-claim (server
// yang mengacak tier); mode mock hanya untuk preview lokal (?mock=1 atau
// tanpa konfigurasi Supabase di halaman preview).
(function () {
  "use strict";

  var W = 720, H = 900, FPS = 60;
  var TIERS = [
    { percent: 10, weight: 30 },
    { percent: 25, weight: 45 },
    { percent: 50, weight: 20 },
    { percent: 100, weight: 5 }
  ];
  // Telur gratis (bos 15 Des 2026): Common/Rare/Epic 70/25/5, tanpa
  // Legendary. Server yang mengacak; daftar ini hanya untuk mock.
  var FREE_TIERS = [
    { percent: 10, weight: 70 },
    { percent: 25, weight: 25 },
    { percent: 50, weight: 5 }
  ];
  var RARITY = {
    10: { name: "Common", color: "#6B7280",
      bg: "#F7F2E3", bgEdge: "#EFE7D3", dot: "rgba(107,114,128,0.14)",
      ray: "rgba(156,163,175,0.28)", rays: 12, raySpeed: 0.06,
      stars: 0, starColor: "#9CA3AF", sparkles: 0, confetti: 0 },
    25: { name: "Rare", color: "#2563EB",
      bg: "#DCEEFF", bgEdge: "#BFDBFE", dot: "rgba(37,99,235,0.12)",
      ray: "rgba(59,130,246,0.30)", rays: 16, raySpeed: 0.10,
      stars: 14, starColor: "#2563EB", sparkles: 6, confetti: 0 },
    50: { name: "Epic", color: "#7C3AED",
      bg: "#EDE9FE", bgEdge: "#C4B5FD", dot: "rgba(124,58,237,0.14)",
      ray: "rgba(139,92,246,0.34)", rays: 24, raySpeed: 0.14,
      stars: 22, starColor: "#7C3AED", sparkles: 14, confetti: 0 },
    100: { name: "Legendary", color: "#D97706",
      bg: "#FFFBEB", bgEdge: "#FDE68A", dot: "rgba(217,119,6,0.14)",
      ray: "rgba(245,158,11,0.36)", rays: 20, raySpeed: 0.18,
      stars: 16, starColor: "#D97706", sparkles: 20, confetti: 40 }
  };
  function rarityOf(percent) { return RARITY[percent] || RARITY[10]; }
  var ASSETS = {
    logo: "/assets/arv-logo.png",
    pow: "/assets/burst_pow.png",
    sfx: {
      pop: "/assets/sfx/pop.mp3",
      whoosh: "/assets/sfx/whoosh.mp3",
      sparkle: "/assets/sfx/sparkle.mp3",
      chime: "/assets/sfx/chime.mp3"
    }
  };
  // Kucing joged asli per tier (sprite sheet WebP transparan, 30fps).
  // Common=kucing abu paw, Rare=oren C-walk, Epic=putih-oren point,
  // Legendary=trio 3 kucing. Audio = trek asli video kucing itu.
  // Sprite 60fps: frame tengah hasil interpolasi optical-flow (Farneback)
  // dari sumber 30fps — gerak joged tidak lagi stepping (perbaikan
  // patah-patah 13 Des 17:11 WIB). Lihat interpolate-cats.py.
  var CATS = {
    10:  { sheet: "/assets/cats/cat1.webp", audio: "/assets/cats/cat1.mp3", fw: 180, fh: 321, cols: 12, frames: 242, fps: 60, loop: 4.03 },
    25:  { sheet: "/assets/cats/cat2.webp", audio: "/assets/cats/cat2.mp3", fw: 207, fh: 270, cols: 12, frames: 228, fps: 60, loop: 3.80 },
    50:  { sheet: "/assets/cats/cat3.webp", audio: "/assets/cats/cat3.mp3", fw: 232, fh: 294, cols: 12, frames: 182, fps: 60, loop: 3.03 },
    100: { sheet: "/assets/cats/cat4.webp", audio: "/assets/cats/cat4.mp3", fw: 286, fh: 246, cols: 12, frames: 264, fps: 60, loop: 4.40 }
  };
  function catOf(percent) { return CATS[percent] || CATS[10]; }

  // Muat font lebih dulu supaya canvas tidak menggambar dengan fallback.
  if (document.fonts && document.fonts.load) {
    document.fonts.load("54px 'Luckiest Guy'");
    document.fonts.load("700 24px Fredoka");
    document.fonts.load("600 20px Fredoka");
  }

  var images = {};
  var imagesReady = null;
  function loadImages() {
    if (imagesReady) return imagesReady;
    var jobs = ["logo", "pow"].map(function (n) {
      return new Promise(function (resolve) {
        var im = new Image();
        im.onload = function () { images[n] = im; resolve(im); };
        im.onerror = function () { images[n] = null; resolve(null); };
        im.src = ASSETS[n];
      });
    });
    // Sprite sheet 4 kucing (WebP transparan).
    Object.keys(CATS).forEach(function (pct) {
      jobs.push(new Promise(function (resolve) {
        var im = new Image();
        im.onload = function () {
          images["cat" + pct] = im;
          // Pre-decode: gambar pertama tidak tersendat decode WebP besar.
          if (im.decode) im.decode().then(function () { resolve(im); }, function () { resolve(im); });
          else resolve(im);
        };
        im.onerror = function () { images["cat" + pct] = null; resolve(null); };
        im.src = CATS[pct].sheet;
      }));
    });
    imagesReady = Promise.all(jobs);
    return imagesReady;
  }

  /* ---------- audio: chiptune + SFX pack ---------- */
  var actx = null, sfxBufs = {}, masterGain = null;
  function audio() {
    if (!actx) {
      try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { actx = null; }
      if (actx) {
        // Semua bunyi lewat masterGain: speaker + trek rekaman video.
        masterGain = actx.createGain();
        masterGain.gain.value = 1;
        masterGain.connect(actx.destination);
      }
    }
    if (actx && actx.state === "suspended") actx.resume();
    return actx;
  }
  function out() { return masterGain || (actx && actx.destination); }
  function loadSfx(ctx) {
    var names = Object.keys(ASSETS.sfx);
    return Promise.all(names.map(function (n) {
      if (sfxBufs[n]) return Promise.resolve();
      return fetch(ASSETS.sfx[n]).then(function (r) { return r.arrayBuffer(); })
        .then(function (b) { return ctx.decodeAudioData(b); })
        .then(function (d) { sfxBufs[n] = d; }).catch(function () { sfxBufs[n] = null; });
    }));
  }
  function sq(ctx, dest, freq, at, dur, vol, type) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || "square"; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + dur);
    o.connect(g); g.connect(dest);
    o.start(at); o.stop(at + dur + 0.02);
  }
  function noiseBurst(ctx, dest, at, dur, vol, freq) {
    var len = Math.floor(ctx.sampleRate * dur);
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = ctx.createBufferSource(); src.buffer = buf;
    var f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = freq || 1800; f.Q.value = 0.8;
    var g = ctx.createGain(); g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(dest);
    src.start(at);
  }
  function playSfx(ctx, dest, name, at, vol) {
    if (!sfxBufs[name]) return;
    var s = ctx.createBufferSource(); s.buffer = sfxBufs[name];
    var g = ctx.createGain(); g.gain.value = vol || 0.5;
    s.connect(g); g.connect(dest); s.start(at);
  }
  // Audio asli tiap video kucing (loop joged, dinormalisasi -16 LUFS).
  var catBufs = {}, catSrc = null, catGain = null;
  function loadCatAudio(ctx, percent) {
    if (catBufs[percent]) return Promise.resolve(catBufs[percent]);
    return fetch(catOf(percent).audio).then(function (r) { return r.arrayBuffer(); })
      .then(function (b) { return ctx.decodeAudioData(b); })
      .then(function (d) { catBufs[percent] = d; return d; })
      .catch(function () { catBufs[percent] = null; return null; });
  }
  function startCatMusic(ctx, percent, at) {
    stopCatMusic(true);
    var buf = catBufs[percent];
    if (!buf) return;
    catSrc = ctx.createBufferSource(); catSrc.buffer = buf; catSrc.loop = true;
    catGain = ctx.createGain();
    catGain.gain.setValueAtTime(0.0001, at);
    catGain.gain.exponentialRampToValueAtTime(0.95, at + 0.12);
    catSrc.connect(catGain); catGain.connect(out());
    catSrc.start(at);
  }
  function stopCatMusic(immediate) {
    if (!catSrc) return;
    try {
      if (immediate || !actx) { catSrc.stop(); }
      else {
        var t = actx.currentTime;
        catGain.gain.cancelScheduledValues(t);
        catGain.gain.setValueAtTime(catGain.gain.value, t);
        catGain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
        catSrc.stop(t + 0.3);
      }
    } catch (e) {}
    catSrc = null; catGain = null;
  }
  function tapSound(stage) {
    var ctx = audio(); if (!ctx) return;
    loadSfx(ctx).then(function () {
      var t = ctx.currentTime + 0.02;
      if (stage === 1) {
        playSfx(ctx, out(), "pop", t, 0.35);
        noiseBurst(ctx, out(), t, 0.07, 0.12, 2400);
        sq(ctx, out(), 659.25, t + 0.03, 0.09, 0.08); // E5
      } else if (stage === 2) {
        playSfx(ctx, out(), "pop", t, 0.5);
        noiseBurst(ctx, out(), t, 0.1, 0.18, 2000);
        noiseBurst(ctx, out(), t + 0.06, 0.08, 0.12, 2600);
        sq(ctx, out(), 783.99, t + 0.03, 0.1, 0.09); // G5
        sq(ctx, out(), 130.81, t, 0.16, 0.1, "triangle"); // denyut bass
      }
    });
  }
  function hatchSound(percent) {
    var ctx = audio(); if (!ctx) return;
    Promise.all([loadSfx(ctx), loadCatAudio(ctx, percent)]).then(function () {
      var t = ctx.currentTime + 0.02;
      playSfx(ctx, out(), "whoosh", t, 0.55);
      playSfx(ctx, out(), "sparkle", t + 0.12, 0.5);
      noiseBurst(ctx, out(), t, 0.18, 0.2, 1500);
      // Musik joged = audio asli video kucing tier ini (perintah bos).
      startCatMusic(ctx, percent, t + 0.1);
    });
  }
  function duckCatMusic(level, dur) {
    if (!catGain || !actx) return;
    var t = actx.currentTime;
    catGain.gain.cancelScheduledValues(t);
    catGain.gain.setValueAtTime(catGain.gain.value, t);
    catGain.gain.linearRampToValueAtTime(level, t + (dur || 0.4));
  }
  function fadeCatMusicOut(dur) {
    if (!catSrc || !actx) return;
    var t = actx.currentTime;
    try {
      catGain.gain.cancelScheduledValues(t);
      catGain.gain.setValueAtTime(catGain.gain.value, t);
      catGain.gain.linearRampToValueAtTime(0.001, t + dur);
      catSrc.stop(t + dur + 0.05);
    } catch (e) {}
    catSrc = null; catGain = null;
  }
  function raritySound() {
    var ctx = audio(); if (!ctx) return;
    loadSfx(ctx).then(function () {
      var t = ctx.currentTime + 0.02;
      playSfx(ctx, out(), "sparkle", t, 0.45);
      sq(ctx, out(), 880, t, 0.14, 0.07);
      sq(ctx, out(), 1318.5, t + 0.08, 0.18, 0.07);
    });
  }
  function nameSound() {
    var ctx = audio(); if (!ctx) return;
    loadSfx(ctx).then(function () {
      var t = ctx.currentTime + 0.02;
      playSfx(ctx, out(), "pop", t, 0.4);
      sq(ctx, out(), 1046.5, t + 0.04, 0.12, 0.06);
    });
  }
  function voucherSound() {
    var ctx = audio(); if (!ctx) return;
    // Musik kucing tidak berhenti mendadak: diturunkan jadi latar pelan
    // supaya kode voucher sempat dibaca dengan tenang.
    duckCatMusic(0.32, 0.5);
    loadSfx(ctx).then(function () {
      var t = ctx.currentTime + 0.05;
      playSfx(ctx, out(), "chime", t, 0.55);
      [523.25, 659.25, 783.99, 1046.5].forEach(function (f, k) {
        sq(ctx, out(), f, t + k * 0.06, 0.22, 0.08);
      });
    });
  }

  /* ---------- mock klaim (preview) ---------- */
  function rollTier() {
    var forced = new URLSearchParams(location.search).get("egg");
    if (forced) {
      var p = parseInt(forced, 10);
      for (var i = 0; i < TIERS.length; i++) if (TIERS[i].percent === p) return p;
    }
    var total = TIERS.reduce(function (a, t) { return a + t.weight; }, 0);
    var r = Math.random() * total;
    for (var j = 0; j < TIERS.length; j++) {
      r -= TIERS[j].weight;
      if (r < 0) return TIERS[j].percent;
    }
    return 10;
  }
  function rollFreeTier() {
    var total = FREE_TIERS.reduce(function (a, t) { return a + t.weight; }, 0);
    var r = Math.random() * total;
    for (var j = 0; j < FREE_TIERS.length; j++) {
      r -= FREE_TIERS[j].weight;
      if (r < 0) return FREE_TIERS[j].percent;
    }
    return 10;
  }
  function mockCode(percent) {
    var chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    var s = "";
    for (var i = 0; i < 8; i++) s += chars[Math.floor(Math.random() * chars.length)];
    var prefix = percent === 100 ? "TL" : percent === 50 ? "TE" : percent === 25 ? "TR" : "TC";
    return prefix + "-" + s;
  }
  function claimMock() {
    var free = state.detail && state.detail.kind === "free";
    return new Promise(function (resolve) {
      setTimeout(function () {
        var pct = free ? rollFreeTier() : rollTier();
        resolve({
          code: mockCode(pct),
          discount_percent: pct,
          expires_at: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
          source_type: free ? "free" : "paid"
        });
      }, 250);
    });
  }
  // Klaim live: POST mystery-claim. Berbayar {order_id, download_token}
  // (server mengacak tier); gratis {claim_token} (server mengacak
  // Common/Rare/Epic).
  // Mock hanya bila ?mock=1 (preview lokal).
  function claimEgg() {
    var d = state.detail || {};
    var mock = new URLSearchParams(location.search).has("mock");
    if (mock) return claimMock();
    var free = d.kind === "free";
    if (free && !d.mystery_claim_token) return Promise.reject(new Error("missing_token"));
    if (!free && (!d.order_id || !d.download_token)) return Promise.reject(new Error("missing_token"));
    var base = window.ARV_SUPABASE_URL || "https://ekqkzxsamvstdxmxqrsf.supabase.co";
    var key = window.ARV_SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVrcWt6eHNhbXZzdGR4bXhxcnNmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY1ODE1MTQsImV4cCI6MjExMjE1NzUxNH0.HzsRv3H9zITEWv4rgTmsqbP0rNAGncqjygnKZBD9ZDE";
    return fetch(base + "/functions/v1/mystery-claim", {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: key, Authorization: "Bearer " + key },
      body: JSON.stringify(free
        ? { claim_token: d.mystery_claim_token }
        : { order_id: d.order_id, download_token: d.download_token })
    }).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok || !j || !j.code) throw new Error((j && j.error) || "claim_failed");
        return j;
      });
    }).catch(function (err) {
      // Klaim gagal: telur tidak menetas — download pembeli tidak pernah
      // terganggu. Order Rp0 memang tidak dapat telur: beri pesan jujur
      // dan tutup, jangan biarkan pembeli mengetuk berulang-ulang.
      var msg = String(err && err.message || err);
      window.__eggStatus = { phase: "claim_error", error: msg };
      if (msg === "test_order") {
        toast("Telurnya belum bisa dibuka — coba lagi dari halaman ini ya.");
        state.phase = "done";
        close();
        throw err;
      }
      // Batas coba ulang: ketukan beruntun membanjiri server dan memicu
      // batas laju (kejadian 16 Des 2026: 31 percobaan dalam semenit).
      state.claimFails = (state.claimFails || 0) + 1;
      if (state.claimFails >= 3) {
        toast("Telurnya belum bisa dibuka — tunggu sebentar lalu coba lagi ya.");
        state.phase = "done";
        close();
        throw err;
      }
      toast("Telurnya belum bisa dibuka — coba lagi dari halaman ini ya.");
      state.phase = "cracked"; state.taps = 2;
      throw err;
    });
  }

  /* ---------- gambar ---------- */
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function seg(t, a, b) { return clamp01((t - a) / (b - a)); }
  // Font: Luckiest Guy (judul besar) + Fredoka 600/700 (pendukung),
  // self-host woff2 subset latin. fitPx menjaga teks tidak overflow.
  var FONT_DISPLAY = "'Luckiest Guy', 'Arial Black', sans-serif";
  var FONT_BODY = "Fredoka, system-ui, sans-serif";
  function fitPx(ctx, text, maxW, basePx, family, weight) {
    var px = basePx;
    ctx.font = (weight ? weight + " " : "") + px + "px " + family;
    while (ctx.measureText(text).width > maxW && px > 14) {
      px -= 2;
      ctx.font = (weight ? weight + " " : "") + px + "px " + family;
    }
    return px;
  }
  function easeOutCubic(v) { return 1 - Math.pow(1 - v, 3); }
  function easeOutBack(v, s) {
    s = s || 1.70158;
    return 1 + (s + 1) * Math.pow(v - 1, 3) + s * Math.pow(v - 1, 2);
  }
  function easeOutBounce(v) {
    var n1 = 7.5625, d1 = 2.75;
    if (v < 1 / d1) return n1 * v * v;
    if (v < 2 / d1) return n1 * (v -= 1.5 / d1) * v + 0.75;
    if (v < 2.5 / d1) return n1 * (v -= 2.25 / d1) * v + 0.9375;
    return n1 * (v -= 2.625 / d1) * v + 0.984375;
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function starPath(ctx, cx, cy, r, points, innerRatio, rot) {
    ctx.beginPath();
    for (var i = 0; i < points * 2; i++) {
      var rad = i % 2 === 0 ? r : r * innerRatio;
      var a = rot + (i * Math.PI) / points;
      var x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  // Partikel confetti deterministik per ledakan.
  var particles = [];
  function burstParticles(big) {
    particles = [];
    var colors = ["#FFD400", "#FF3B30", "#2563EB", "#16A34A", "#FFFFFF", "#FF8A00"];
    var n = big ? 130 : 70;
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2;
      var sp = 140 + Math.random() * (big ? 420 : 300);
      particles.push({
        x: W / 2, y: 430,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 260,
        rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 10,
        size: 7 + Math.random() * 10,
        shape: i % 4, color: colors[i % colors.length],
        born: 0
      });
    }
  }
  function drawParticles(ctx, dt) {
    particles.forEach(function (p) {
      p.vy += 620 * dt;
      p.vx *= (1 - 0.6 * dt);
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.rot += p.vr * dt;
      ctx.save();
      ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.fillStyle = p.color; ctx.strokeStyle = "#111"; ctx.lineWidth = 2;
      if (p.shape === 0) { starPath(ctx, 0, 0, p.size, 4, 0.45, 0); ctx.fill(); ctx.stroke(); }
      else if (p.shape === 1) { ctx.beginPath(); ctx.arc(0, 0, p.size * 0.6, 0, 7); ctx.fill(); ctx.stroke(); }
      else if (p.shape === 2) { ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size); ctx.strokeRect(-p.size / 2, -p.size / 2, p.size, p.size); }
      else {
        ctx.beginPath();
        ctx.moveTo(2, -p.size); ctx.lineTo(-p.size * 0.6, 1); ctx.lineTo(0, 1);
        ctx.lineTo(-2, p.size); ctx.lineTo(p.size * 0.6, -1); ctx.lineTo(0, -1);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
    });
  }

  function drawEgg(ctx, cx, cy, scale, crackStage, wobble) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(wobble);
    ctx.scale(scale, scale);
    // Bayangan keras komik.
    ctx.fillStyle = "rgba(17,17,17,0.85)";
    ctx.beginPath(); ctx.ellipse(10, 128, 105, 20, 0, 0, 7); ctx.fill();
    // Badan telur.
    var grad = ctx.createLinearGradient(-90, -130, 90, 130);
    grad.addColorStop(0, "#FFF7D6"); grad.addColorStop(0.55, "#FFE9A8"); grad.addColorStop(1, "#FFD166");
    ctx.fillStyle = grad;
    ctx.strokeStyle = "#111"; ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(0, -135);
    ctx.bezierCurveTo(72, -135, 102, -30, 102, 35);
    ctx.bezierCurveTo(102, 105, 58, 132, 0, 132);
    ctx.bezierCurveTo(-58, 132, -102, 105, -102, 35);
    ctx.bezierCurveTo(-102, -30, -72, -135, 0, -135);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    // Bintik telur.
    ctx.fillStyle = "#FF8A00";
    [[-42, -52, 13], [38, -88, 10], [52, 28, 14], [-55, 45, 11], [8, 78, 9], [-18, -8, 8]].forEach(function (s) {
      ctx.beginPath(); ctx.arc(s[0], s[1], s[2], 0, 7); ctx.fill();
      ctx.strokeStyle = "#111"; ctx.lineWidth = 3; ctx.stroke();
    });
    // Kilau.
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.beginPath(); ctx.ellipse(-38, -78, 16, 30, -0.5, 0, 7); ctx.fill();
    // Retakan.
    ctx.strokeStyle = "#111"; ctx.lineWidth = 5; ctx.lineCap = "round";
    if (crackStage >= 1) {
      ctx.beginPath();
      ctx.moveTo(-8, -118); ctx.lineTo(6, -92); ctx.lineTo(-12, -74); ctx.lineTo(8, -54);
      ctx.stroke();
    }
    if (crackStage >= 2) {
      ctx.beginPath();
      ctx.moveTo(8, -54); ctx.lineTo(-6, -30); ctx.lineTo(16, -12); ctx.lineTo(2, 14); ctx.lineTo(20, 34);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-12, -74); ctx.lineTo(-38, -60); ctx.lineTo(-52, -38);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(6, -92); ctx.lineTo(34, -84); ctx.lineTo(48, -62);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawShellHalf(ctx, cx, cy, rot, flip) {
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(rot); ctx.scale(flip, 1);
    ctx.fillStyle = "#FFE9A8"; ctx.strokeStyle = "#111"; ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(-95, 0);
    ctx.lineTo(-60, -22); ctx.lineTo(-30, 2); ctx.lineTo(0, -24); ctx.lineTo(30, 0); ctx.lineTo(60, -20); ctx.lineTo(95, 0);
    ctx.bezierCurveTo(80, 70, 45, 95, 0, 95);
    ctx.bezierCurveTo(-45, 95, -80, 70, -95, 0);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  function drawCat(ctx, t, percent, danceT, shrink) {
    // Kucing joged ASLI per tier: sprite sheet WebP transparan 30fps.
    var cat = catOf(percent);
    var img = images["cat" + percent];
    var cx = W / 2;
    var pop = easeOutBack(seg(danceT, 0, 0.35), 2.2);
    // Kotak tampil: kucing besar di tengah, kaki di ~y628 (di atas kartu voucher).
    // shrink <1 saat reveal: kucing mengecil halus memberi ruang teks rarity.
    var maxW = percent >= 100 ? 540 : 430;
    var maxH = 400;
    var scale = Math.min(maxW / cat.fw, maxH / cat.fh) * (shrink || 1);
    var iw = cat.fw * scale, ih = cat.fh * scale;
    var bottomY = 628;
    var cy = bottomY - ih / 2;
    // Bayangan keras komik (berdenyut halus mengikuti joged).
    var pulse = 1 + Math.sin(danceT * 6.2) * 0.05;
    ctx.fillStyle = "rgba(17,17,17,0.85)";
    ctx.beginPath();
    ctx.ellipse(cx + 8, bottomY + 16, iw * 0.34 * pulse, 15, 0, 0, 7);
    ctx.fill();
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(pop, pop);
    if (img) {
      // Posisi frame kontinu + crossfade sub-frame (smoothstep): pada
      // layar 60Hz yang fasenya tidak sejajar sprite, gerak tetap
      // mengalir, tidak meloncat antar frame.
      var fpos = danceT * cat.fps;
      var f0 = Math.floor(fpos) % cat.frames;
      var f1 = (f0 + 1) % cat.frames;
      var frac = fpos - Math.floor(fpos);
      var blend = frac * frac * (3 - 2 * frac);
      ctx.drawImage(img, (f0 % cat.cols) * cat.fw, Math.floor(f0 / cat.cols) * cat.fh,
        cat.fw, cat.fh, -iw / 2, -ih / 2, iw, ih);
      if (blend > 0.02) {
        ctx.globalAlpha = blend;
        ctx.drawImage(img, (f1 % cat.cols) * cat.fw, Math.floor(f1 / cat.cols) * cat.fh,
          cat.fw, cat.fh, -iw / 2, -ih / 2, iw, ih);
        ctx.globalAlpha = 1;
      }
    } else {
      ctx.fillStyle = "#9CA3AF";
      ctx.beginPath(); ctx.arc(0, 0, 90, 0, 7); ctx.fill();
    }
    ctx.restore();
    // Ledakan bintang emas untuk Legendary.
    if (percent >= 100) {
      for (var i = 0; i < 7; i++) {
        var a = t * 1.4 + i * (Math.PI * 2 / 7);
        var r = 250 + Math.sin(t * 3 + i) * 16;
        starPath(ctx, cx + Math.cos(a) * r, 430 + Math.sin(a) * r * 0.6, 20, 5, 0.45, a);
        ctx.fillStyle = "#FFC400"; ctx.strokeStyle = "#111"; ctx.lineWidth = 3;
        ctx.fill(); ctx.stroke();
      }
    }
  }

  // Pil sapaan nama pembeli (seperti Kartu Perayaan): pil putih meluncur,
  // nama diketik huruf demi huruf, warna nama mengikuti rarity.
  // Nama panjang: font menyusut (fitPx) lalu dipotong ellipsis bila perlu.
  function drawNamePill(ctx, nameT, percent) {
    var rar = rarityOf(percent);
    var full = state.buyerName || "";
    var pre = full ? "Selamat, " : "";
    var shown = full;
    var typeStart = 0.18;
    var typed = shown;
    if (full) {
      var nChars = Math.floor((nameT - typeStart) / 0.03);
      typed = shown.slice(0, Math.max(0, Math.min(shown.length, nChars)));
    }
    var done = !full || typed.length >= shown.length;
    var pop = easeOutBack(seg(nameT, 0, 0.32), 1.9);
    ctx.save();
    ctx.translate(W / 2, 236);
    ctx.scale(pop, pop);
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    var basePx = 30;
    var fullText = full ? pre + shown + "!" : "Selamat!";
    var px = fitPx(ctx, fullText, 560, basePx, FONT_BODY, "700");
    // Masih terlalu lebar di font terkecil: potong nama dengan ellipsis.
    if (full && ctx.measureText(fullText).width > 560) {
      var cut = shown;
      while (cut.length > 3 && ctx.measureText(pre + cut + "…!").width > 560) cut = cut.slice(0, -1);
      shown = cut + "…";
      typed = shown.slice(0, Math.max(0, Math.min(shown.length, Math.floor((nameT - typeStart) / 0.03))));
      done = typed.length >= shown.length;
      fullText = pre + shown + "!";
    }
    var pillW = Math.min(ctx.measureText(fullText).width + 52, 624);
    // Bayangan keras + badan pil.
    ctx.fillStyle = "#111";
    roundRect(ctx, -pillW / 2 + 4, -23 + 4, pillW, 50, 14); ctx.fill();
    ctx.fillStyle = "#FFF";
    ctx.strokeStyle = "#111"; ctx.lineWidth = 4;
    roundRect(ctx, -pillW / 2, -23, pillW, 50, 14); ctx.fill(); ctx.stroke();
    ctx.font = "700 " + px + "px " + FONT_BODY;
    if (!full) {
      ctx.textAlign = "center";
      ctx.fillStyle = "#111";
      ctx.fillText("Selamat!", 0, 3);
    } else {
      var curText = pre + typed + (done ? "!" : "");
      var totalW = ctx.measureText(curText).width;
      var tx = -totalW / 2;
      ctx.fillStyle = "#111";
      ctx.fillText(pre, tx, 3);
      var wPre = ctx.measureText(pre).width;
      ctx.fillStyle = rar.color;
      ctx.fillText(typed + (done ? "!" : ""), tx + wPre, 3);
      var caretOn = !done && nameT > typeStart && Math.floor(nameT * 3) % 2 === 0;
      if (caretOn) {
        ctx.fillStyle = "#111";
        ctx.fillRect(tx + wPre + ctx.measureText(typed).width + 3, -13, 3, 30);
      }
    }
    ctx.restore();
  }

  function drawVoucherCard(ctx, t, voucher) {
    var p = easeOutBack(seg(t, 0, 0.45), 1.9);
    ctx.save();
    ctx.translate(W / 2, 700);
    ctx.scale(p, p);
    ctx.rotate(-0.015);
    // Bayangan keras.
    ctx.fillStyle = "#111";
    roundRect(ctx, -252, -82, 520, 176, 18); ctx.fill();
    // Kartu.
    ctx.fillStyle = "#FFF7D6";
    ctx.strokeStyle = "#111"; ctx.lineWidth = 6;
    roundRect(ctx, -260, -90, 520, 176, 18); ctx.fill(); ctx.stroke();
    // Garis putus-putus tiket.
    ctx.strokeStyle = "#111"; ctx.lineWidth = 3;
    ctx.setLineDash([8, 7]);
    ctx.beginPath(); ctx.moveTo(128, -90); ctx.lineTo(128, 86); ctx.stroke();
    ctx.setLineDash([]);
    // Pita rarity di atas kartu.
    var rar2 = rarityOf(voucher.discount_percent);
    ctx.save();
    ctx.rotate(-0.03);
    ctx.fillStyle = rar2.color;
    ctx.strokeStyle = "#111"; ctx.lineWidth = 4;
    roundRect(ctx, -110, -128, 220, 44, 10); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#FFF";
    fitPx(ctx, rar2.name.toUpperCase(), 196, 28, FONT_DISPLAY);
    ctx.textAlign = "center";
    ctx.fillText(rar2.name.toUpperCase(), 0, -97);
    ctx.restore();
    ctx.textAlign = "center";
    ctx.fillStyle = "#111";
    fitPx(ctx, "VOUCHER DISKON", 340, 28, FONT_BODY, "700");
    ctx.fillText("VOUCHER DISKON", -66, -48);
    fitPx(ctx, voucher.discount_percent + "%", 300, 80, FONT_DISPLAY);
    ctx.fillStyle = "#DC2626";
    ctx.fillText(voucher.discount_percent + "%", -66, 26);
    ctx.fillStyle = "#111";
    fitPx(ctx, voucher.discount_percent === 100 ? "SKILL GRATIS!" : "pembelian berikutnya", 320, 20, FONT_BODY, "700");
    ctx.fillText(voucher.discount_percent === 100 ? "SKILL GRATIS!" : "pembelian berikutnya", -66, 60);
    ctx.font = "600 16px " + FONT_BODY;
    ctx.fillText("KODE", 192, -50);
    ctx.font = "700 20px " + FONT_BODY;
    var codeParts = voucher.code.split("-");
    ctx.fillText(codeParts[0] + "-", 192, -18);
    ctx.fillText(codeParts[1] || "", 192, 12);
    ctx.font = "600 15px " + FONT_BODY;
    ctx.fillText("24 jam", 192, 42);
    ctx.fillText("sekali pakai", 192, 64);
    ctx.restore();
  }

  /* ---------- nama pembeli (sapaan reveal) ---------- */
  // Nama dari data order (detail.buyer_name) atau kolom nama checkout
  // (#buyer-name / #free-name, sama seperti Kartu Perayaan). Kosong ->
  // sapaan fallback "Selamat!".
  var lastBuyerName = "";
  document.addEventListener("input", function (e) {
    var t = e.target;
    if (t && (t.id === "buyer-name" || t.id === "free-name")) {
      lastBuyerName = String(t.value || "").trim();
    }
  }, true);
  function buyerName(detail) {
    var d = detail || {};
    var v = String(d.buyer_name || d.buyerName || d.name || "").trim();
    if (v) return v;
    var el = document.querySelector("#buyer-name") || document.querySelector("#free-name");
    v = el ? String(el.value || "").trim() : "";
    return v || lastBuyerName || "";
  }
  function escHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* ---------- mesin adegan ---------- */
  var state = {
    phase: "idle", // idle | cracked | hatching | dancing | voucher
    taps: 0,
    tapAt: 0,
    hatchAt: 0,
    voucher: null,
    voucherAt: 0,
    detail: null,
    buyerName: "",
    lastFrame: 0
  };

  // Posisi bintang/sparkle/confetti latar: acak semu berbenih tetap (stabil antar-frame).
  var bgSeed = 987654321;
  function bgRand() { bgSeed = (bgSeed * 1103515245 + 12345) % 2147483648; return bgSeed / 2147483648; }
  var BG_STARS = [], BG_CONFETTI = [];
  (function () {
    for (var i = 0; i < 24; i++) BG_STARS.push({ x: 30 + bgRand() * (W - 60), y: 150 + bgRand() * (H - 260), r: 5 + bgRand() * 9, ph: bgRand() * 6.28 });
    var cc = ["#FF3B30", "#2563EB", "#16A34A", "#FF8A00", "#7C3AED", "#FFD400"];
    for (var j = 0; j < 44; j++) BG_CONFETTI.push({ x: 24 + bgRand() * (W - 48), y: 150 + bgRand() * (H - 250), w: 6 + bgRand() * 8, rot: bgRand() * 3.14, color: cc[j % cc.length], circle: j % 3 === 0 });
  })();
  function drawSparkle(ctx, x, y, r, color, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.quadraticCurveTo(x, y, x, y + r);
    ctx.quadraticCurveTo(x, y, x - r, y);
    ctx.quadraticCurveTo(x, y, x, y - r);
    ctx.fill();
    ctx.restore();
  }

  // Latar statis (gradasi + halftone + bingkai + pita logo + footer)
  // di-prerender sekali per tema ke canvas offscreen — menggambar ulang
  // ±720 titik halftone tiap frame membuat render tersendat di HP lemah.
  var bgCache = {};
  function bgStatic(theme, hatched) {
    var key = (theme ? "t" + theme.name : "plain") + (images.logo ? ":logo" : ":nologo");
    if (bgCache[key]) return bgCache[key];
    var c = document.createElement("canvas");
    c.width = W; c.height = H;
    var ctx = c.getContext("2d");
    if (theme) {
      var grad = ctx.createRadialGradient(W / 2, 440, 120, W / 2, 440, 640);
      grad.addColorStop(0, theme.bg);
      grad.addColorStop(1, theme.bgEdge);
      ctx.fillStyle = grad;
    } else {
      // Latar gelap kontras (bos 16 Des 2026): telur krem harus menonjol.
      var gradP = ctx.createRadialGradient(W / 2, 440, 100, W / 2, 440, 660);
      gradP.addColorStop(0, "#2B4ACB");
      gradP.addColorStop(0.55, "#1E3A8A");
      gradP.addColorStop(1, "#0B1740");
      ctx.fillStyle = gradP;
    }
    ctx.fillRect(0, 0, W, H);
    if (!theme) {
      // Sorotan cahaya di belakang telur.
      var glow = ctx.createRadialGradient(W / 2, 440, 40, W / 2, 440, 300);
      glow.addColorStop(0, "rgba(255,240,170,0.55)");
      glow.addColorStop(1, "rgba(255,240,170,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.fillStyle = theme ? theme.dot : "rgba(255,255,255,0.16)";
    for (var y = 14; y < H; y += 30) {
      for (var x = ((y / 30) % 2) * 15 + 8; x < W; x += 30) {
        ctx.beginPath(); ctx.arc(x, y, 3.2, 0, 7); ctx.fill();
      }
    }
    // Bingkai.
    ctx.strokeStyle = "#111"; ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, W - 10, H - 10);
    // Pita logo.
    ctx.fillStyle = "#111";
    ctx.fillRect(26, 34, W - 52, 104);
    ctx.fillStyle = "#1E3A8A";
    ctx.fillRect(20, 26, W - 52, 104);
    ctx.strokeStyle = "#111"; ctx.lineWidth = 6;
    ctx.strokeRect(20, 26, W - 52, 104);
    if (images.logo) {
      var lw = 330, lh = lw * images.logo.height / images.logo.width;
      ctx.drawImage(images.logo, W / 2 - lw / 2, 26 + (104 - lh) / 2, lw, lh);
    } else {
      ctx.fillStyle = "#FFF"; ctx.textAlign = "center";
      fitPx(ctx, "ARV SUPPLY", 560, 50, FONT_DISPLAY);
      ctx.fillText("ARV SUPPLY", W / 2, 96);
    }
    // Selotip.
    ctx.save();
    ctx.translate(96, 22); ctx.rotate(-0.5);
    ctx.fillStyle = "rgba(255,212,0,0.85)";
    ctx.fillRect(-52, -12, 104, 24);
    ctx.restore();
    ctx.save();
    ctx.translate(W - 96, 22); ctx.rotate(0.5);
    ctx.fillStyle = "rgba(255,212,0,0.85)";
    ctx.fillRect(-52, -12, 104, 24);
    ctx.restore();
    // Footer.
    ctx.fillStyle = "#111";
    ctx.fillRect(20, H - 84, W - 40, 58);
    ctx.fillStyle = "#FFD400"; ctx.textAlign = "center";
    fitPx(ctx, "arvsupply.vercel.app  ·  @arvsupply", 620, 24, FONT_BODY, "700");
    ctx.fillText("arvsupply.vercel.app  ·  @arvsupply", W / 2, H - 46);
    bgCache[key] = c;
    return c;
  }

  function drawBackground(ctx, t, hatched, percent) {
    var theme = (hatched && percent) ? rarityOf(percent) : null;
    ctx.drawImage(bgStatic(theme, hatched), 0, 0);
    if (hatched) {
      // Sunburst sesuai tier (dinamis, berputar).
      var rays = theme ? theme.rays : 16;
      ctx.save();
      ctx.translate(W / 2, 440);
      ctx.rotate(t * (theme ? theme.raySpeed : 0.12));
      ctx.fillStyle = theme ? theme.ray : "rgba(255,212,0,0.5)";
      var half = Math.PI / rays;
      for (var i = 0; i < rays; i++) {
        ctx.rotate((Math.PI * 2) / rays);
        ctx.beginPath();
        ctx.moveTo(0, 0); ctx.lineTo(560, -560 * Math.tan(half * 0.55)); ctx.lineTo(560, 560 * Math.tan(half * 0.55));
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      if (theme) {
        // Bintang kecil + sparkle berkelip sesuai tier.
        for (var s = 0; s < Math.min(theme.stars, BG_STARS.length); s++) {
          var st = BG_STARS[s];
          var tw = 0.55 + 0.45 * Math.sin(t * 2.2 + st.ph);
          drawSparkle(ctx, st.x, st.y, st.r * 0.55, theme.starColor, 0.5 * tw);
        }
        for (var k = 0; k < Math.min(theme.sparkles, BG_STARS.length); k++) {
          var sp = BG_STARS[(k * 3 + 5) % BG_STARS.length];
          var tw2 = 0.5 + 0.5 * Math.sin(t * 3.1 + sp.ph * 2);
          drawSparkle(ctx, sp.x, sp.y, sp.r, k % 2 ? "#FFFFFF" : theme.starColor, 0.85 * tw2);
        }
        // Confetti latar (Legendary).
        for (var c = 0; c < Math.min(theme.confetti, BG_CONFETTI.length); c++) {
          var cf = BG_CONFETTI[c];
          ctx.save();
          ctx.translate(cf.x, cf.y); ctx.rotate(cf.rot + t * 0.15);
          ctx.fillStyle = cf.color;
          if (cf.circle) { ctx.beginPath(); ctx.arc(0, 0, cf.w / 2, 0, 7); ctx.fill(); }
          else ctx.fillRect(-cf.w / 2, -cf.w / 4, cf.w, cf.w / 2);
          ctx.restore();
        }
      }
    }
  }

  function drawScene(ctx, now) {
    var t = now / 1000;
    var dt = Math.min(0.05, (now - (state.lastFrame || now)) / 1000);
    state.lastFrame = now;
    var hatched = state.phase === "dancing" || state.phase === "voucher";
    drawBackground(ctx, t, hatched, state.voucher ? state.voucher.discount_percent : null);
    ctx.textAlign = "center";

    if (state.phase === "idle" || state.phase === "cracked") {
      var sinceTap = (now - state.tapAt) / 1000;
      var shake = state.taps > 0 && sinceTap < 0.45
        ? Math.sin(sinceTap * 46) * 0.06 * (1 - sinceTap / 0.45) : 0;
      var pulseSpeed = state.taps === 2 ? 7.5 : 3.4;
      var pulse = 1 + Math.sin(t * pulseSpeed) * (state.taps === 2 ? 0.045 : 0.025);
      var squashPulse = state.taps > 0 && sinceTap < 0.3 ? 1 - Math.sin(sinceTap / 0.3 * Math.PI) * 0.06 : 1;
      // Goyangan kartun "mau menetas": ayunan pelan terus-menerus +
      // ledakan goyangan cepat tiap ±2,2 detik (makin sering sesudah
      // ketukan pertama/kedua). Biaya nyaris nol: hanya angka rotasi.
      var sway = Math.sin(t * 2.6) * 0.045;
      var burstPeriod = state.taps === 2 ? 1.4 : state.taps === 1 ? 1.8 : 2.2;
      var bt = t % burstPeriod;
      var burst = bt < 0.55 ? Math.sin(bt * 34) * 0.085 * (1 - bt / 0.55) : 0;
      var burstSquash = bt < 0.55 ? 1 - Math.sin(bt / 0.55 * Math.PI) * 0.035 : 1;
      drawEgg(ctx, W / 2, 440, pulse * squashPulse * burstSquash, state.taps, shake + sway + burst);

      ctx.fillStyle = "#FFFFFF";
      var title = state.taps === 0 ? "KETUK TELURNYA!" : state.taps === 1 ? "RETAK! KETUK LAGI!" : "SEDIKIT LAGI…";
      fitPx(ctx, title, 640, 54, FONT_DISPLAY);
      ctx.fillText(title, W / 2, 212);
      var headSub = (state.detail && state.detail.kind === "free") ? "Telur gratis: voucher diskon hingga 50%" : "Hadiah diskon hingga 100% — bisa gratis!";
      fitPx(ctx, headSub, 640, 23, FONT_BODY, "700");
      ctx.fillStyle = "#FCA5A5";
      ctx.fillText(headSub, W / 2, 250);
      // Indikator ketukan.
      for (var i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(W / 2 - 44 + i * 44, 640, 15, 0, 7);
        ctx.fillStyle = i < state.taps ? "#FFD400" : "#FFF";
        ctx.fill(); ctx.strokeStyle = "#111"; ctx.lineWidth = 4; ctx.stroke();
      }
      ctx.fillStyle = "#FFFFFF";
      fitPx(ctx, "Ketuk telur 3 kali untuk menetaskan", 620, 21, FONT_BODY, "600");
      ctx.fillText("Ketuk telur 3 kali untuk menetaskan", W / 2, 694);
    }

    if (state.phase === "claiming") {
      // Animasi loading (bos 16 Des 2026): telur retak bergoyang keras,
      // cincin titik berputar mengelilinginya, teks titik beranimasi —
      // pembeli tahu hadiahnya sedang disiapkan, bukan macet.
      var shakeHard = Math.sin(t * 30) * 0.07 + Math.sin(t * 47) * 0.03;
      var squashHard = 1 - Math.abs(Math.sin(t * 9)) * 0.04;
      drawEgg(ctx, W / 2, 440, squashHard, 2, shakeHard);
      // Cincin titik berputar.
      ctx.save();
      ctx.translate(W / 2, 440);
      ctx.rotate(t * 2.4);
      for (var ri = 0; ri < 12; ri++) {
        var ang = (ri / 12) * Math.PI * 2;
        var rr = 205;
        var alpha = 0.25 + 0.75 * (ri / 12);
        ctx.beginPath();
        ctx.arc(Math.cos(ang) * rr, Math.sin(ang) * rr * 0.92, 7, 0, 7);
        ctx.fillStyle = "rgba(255,212,0," + alpha.toFixed(2) + ")";
        ctx.fill();
      }
      ctx.restore();
      ctx.fillStyle = "#FFFFFF";
      fitPx(ctx, "SEBENTAR YA…", 640, 54, FONT_DISPLAY);
      ctx.fillText("SEBENTAR YA…", W / 2, 212);
      var dots = ".".repeat(1 + Math.floor(t * 2.5) % 3);
      fitPx(ctx, "Menyiapkan hadiahmu" + dots, 640, 26, FONT_BODY, "700");
      ctx.fillStyle = "#FDE68A";
      ctx.fillText("Menyiapkan hadiahmu" + dots, W / 2, 254);
      fitPx(ctx, "Kucingnya lagi pemanasan 🐾", 620, 21, FONT_BODY, "600");
      ctx.fillStyle = "#FFFFFF";
      ctx.fillText("Kucingnya lagi pemanasan 🐾", W / 2, 694);
    }

    if (state.phase === "hatching") {
      var ht = (now - state.hatchAt) / 1000;
      var fly = easeOutCubic(seg(ht, 0, 0.5));
      drawShellHalf(ctx, W / 2 - fly * 150, 500 - fly * 60, -fly * 0.9, -1);
      drawShellHalf(ctx, W / 2 + fly * 150, 500 - fly * 60, fly * 0.9, 1);
      drawParticles(ctx, dt);
      if (images.pow) {
        var ps = easeOutBack(seg(ht, 0, 0.3), 2.4) * 190;
        ctx.drawImage(images.pow, W / 2 - ps / 2, 330 - ps / 2, ps, ps * images.pow.height / images.pow.width);
      }
      ctx.fillStyle = "#111";
      fitPx(ctx, "MENETAS!", 640, 60, FONT_DISPLAY);
      ctx.fillText("MENETAS!", W / 2, 212);
      if (ht > 0.55) {
        state.phase = "dancing";
        state.danceAt = now;
      }
    }

    if (state.phase === "dancing" || state.phase === "voucher") {
      // Koreksi bos 13 Des 16:45 WIB: tempo ketukan + joged TETAP seperti
      // versi pertama (1 loop joged). Yang diubah hanya bagian akhir:
      // reveal bertahap — judul rarity -> jeda baca -> "Ini hadiah buat
      // kamu:" -> kartu voucher -> tahan ±3 dtk supaya kode sempat dibaca.
      var danceT = (now - state.danceAt) / 1000;
      var loopDur = catOf(state.voucher.discount_percent).loop;
      var rarityAt = loopDur;            // sesudah 1 loop joged
      var nameAt = loopDur + 1.0;        // pil nama sesudah rarity terbaca
      var hadiahAt = loopDur + 2.0;      // hadiah sesudah nama terbaca
      var cardAt = loopDur + 2.7;        // kartu masuk sesudah hadiah
      var stopAt = cardAt + 3.0;         // tahan akhir ±3 dtk
      var revealT = danceT - rarityAt;
      var shrink = 1 - 0.22 * seg(revealT, 0, 0.6);
      drawShellHalf(ctx, W / 2 - 150, 570, -0.4, -1);
      drawShellHalf(ctx, W / 2 + 150, 570, 0.4, 1);
      drawParticles(ctx, dt);
      drawCat(ctx, t, state.voucher.discount_percent, danceT, shrink);
      // Tahap 1: judul rarity pop-in.
      if (revealT >= 0) {
        if (!state.rarityShown) { state.rarityShown = true; onRarityShown(); }
        var rar = rarityOf(state.voucher.discount_percent);
        var rp = easeOutBack(seg(revealT, 0, 0.35), 2.0);
        ctx.save();
        ctx.translate(W / 2, 195);
        ctx.scale(rp, rp);
        fitPx(ctx, rar.name.toUpperCase() + "!", 640, 54, FONT_DISPLAY);
        ctx.fillStyle = "#111";
        ctx.fillText(rar.name.toUpperCase() + "!", 3, 3);
        ctx.fillStyle = rar.color;
        ctx.fillText(rar.name.toUpperCase() + "!", 0, 0);
        ctx.restore();
      }
      // Tahap 2: pil sapaan nama pembeli "Selamat, [nama]!".
      var nameT = danceT - nameAt;
      if (nameT >= 0) {
        if (!state.nameShown) { state.nameShown = true; onNameShown(); }
        drawNamePill(ctx, nameT, state.voucher.discount_percent);
      }
      // Tahap 3: "Ini hadiah buat kamu:" (pil putih, jeda baca sebelum kartu).
      var hadiahT = danceT - hadiahAt;
      if (hadiahT >= 0) {
        var hp = easeOutBack(seg(hadiahT, 0, 0.3), 1.9);
        ctx.save();
        ctx.translate(W / 2, 290);
        ctx.scale(hp, hp);
        var hpx = fitPx(ctx, "Ini hadiah buat kamu:", 520, 27, FONT_BODY, "700");
        var hw = ctx.measureText("Ini hadiah buat kamu:").width + 44;
        ctx.fillStyle = "#111";
        roundRect(ctx, -hw / 2 + 4, -20 + 4, hw, 44, 12); ctx.fill();
        ctx.fillStyle = "#FFF";
        ctx.strokeStyle = "#111"; ctx.lineWidth = 4;
        roundRect(ctx, -hw / 2, -20, hw, 44, 12); ctx.fill(); ctx.stroke();
        ctx.fillStyle = "#111";
        ctx.font = "700 " + hpx + "px " + FONT_BODY;
        ctx.fillText("Ini hadiah buat kamu:", 0, 10);
        ctx.restore();
      }
      // Tahap 4: kartu voucher masuk; kucing tetap joged di belakangnya.
      var cardT = danceT - cardAt;
      if (cardT >= 0) {
        if (!state.cardShown) {
          state.cardShown = true;
          state.phase = "voucher";
          state.voucherAt = now;
          onVoucherShown();
        }
        drawVoucherCard(ctx, cardT, state.voucher);
      }
      // Tahan akhir: musik memudar pelan di 1,5 dtk terakhir. Rekaman
      // sengaja diteruskan 1,2 dtk melewati stopAt (ekor rekaman dibuang
      // saat transcode) karena encoder MediaRecorder bisa kehilangan
      // ±1 dtk frame terakhir saat stop — tanpa ekor ini, tahan baca
      // kode di video terpotong.
      if (danceT >= stopAt - 1.5 && !state.finalHold) {
        state.finalHold = true;
        fadeCatMusicOut(1.5);
        setTimeout(stopRecording, 2700);
      }
    }
  }

  /* ---------- DOM panel ---------- */
  var scrim = null, raf = null, media = null, recording = null;

  function ensureDom() {
    if (scrim) return scrim;
    scrim = document.createElement("div");
    scrim.className = "egg-scrim hidden";
    scrim.setAttribute("role", "dialog");
    scrim.setAttribute("aria-modal", "true");
    scrim.setAttribute("aria-labelledby", "egg-title");
    scrim.innerHTML =
      '<div class="egg-panel">' +
        '<h3 class="egg-title" id="egg-title">Kamu dapat Hadiah!</h3>' +
        '<p class="egg-sub" id="egg-sub">Ketuk 3 kali — diskon hingga 100%!</p>' +
        '<canvas class="egg-canvas" id="egg-canvas" width="' + W + '" height="' + H + '" aria-label="Telur misteri, ketuk tiga kali untuk menetaskan"></canvas>' +
        '<div class="egg-voucher hidden" id="egg-voucher">' +
          '<div class="egg-voucher-list hidden" id="egg-voucher-list"></div>' +
          '<p class="egg-voucher-text" id="egg-voucher-text"></p>' +
          '<p class="egg-upsell hidden" id="egg-upsell"></p>' +
          '<div class="egg-actions">' +
            '<button type="button" class="egg-btn egg-btn-primary" id="egg-copy">Salin Kode</button>' +
            '<div class="egg-btn-row">' +
              '<button type="button" class="egg-btn" id="egg-use">Pakai Sekarang</button>' +
              '<button type="button" class="egg-btn" id="egg-share">Bagikan Video</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<button type="button" class="egg-btn egg-btn-ghost" id="egg-close">Nanti saja</button>' +
        '<p class="egg-toast" id="egg-toast" role="status"></p>' +
      '</div>';
    document.body.appendChild(scrim);
    var canvas = scrim.querySelector("#egg-canvas");
    canvas.addEventListener("click", onTap);
    canvas.addEventListener("touchstart", function (e) { e.preventDefault(); onTap(); }, { passive: false });
    scrim.querySelector("#egg-close").addEventListener("click", close);
    scrim.addEventListener("click", function (e) { if (e.target === scrim) close(); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && scrim && !scrim.classList.contains("hidden")) close();
    });
    scrim.querySelector("#egg-copy").addEventListener("click", copyCode);
    scrim.querySelector("#egg-use").addEventListener("click", useNow);
    scrim.querySelector("#egg-share").addEventListener("click", shareVideo);
    // Spoiler "Lihat isi telur" dihapus (bos 16 Des 2026): daftar tier
    // sudah tampil di halaman detail, duplikat di panel tidak perlu.
    return scrim;
  }


  function resetSpoiler() {}
  function hideSpoiler() {}

  function toast(msg) {
    var el = scrim && scrim.querySelector("#egg-toast");
    if (el) el.textContent = msg;
  }

  // Statistik fps render (QC kelancaran): hitung frame + frame tersendat
  // (>25ms) selama fase joged/voucher, diekspos ke __eggStatus.
  var fpsStats = { frames: 0, slow: 0, last: 0, worst: 0 };
  function loop(now) {
    if (!scrim || scrim.classList.contains("hidden")) return;
    now = now || performance.now();
    if ((state.phase === "dancing" || state.phase === "voucher") && fpsStats.last) {
      var dms = now - fpsStats.last;
      fpsStats.frames += 1;
      if (dms > 25) fpsStats.slow += 1;
      if (dms > fpsStats.worst) fpsStats.worst = dms;
      if (window.__eggStatus) {
        window.__eggStatus.renderFrames = fpsStats.frames;
        window.__eggStatus.renderSlow = fpsStats.slow;
        window.__eggStatus.renderWorstMs = Math.round(fpsStats.worst);
      }
    }
    fpsStats.last = now;
    var canvas = scrim.querySelector("#egg-canvas");
    drawScene(canvas.getContext("2d"), now);
    if (recording && recording.track && recording.rec && recording.rec.state === "recording") {
      try { recording.track.requestFrame(); } catch (e) {}
    }
    raf = requestAnimationFrame(loop);
  }

  function show(detail) {
    if (reopenChip) reopenChip.classList.add("hidden");
    state.detail = detail || {};
    state.phase = "idle";
    state.taps = 0;
    state.voucher = null;
    state.buyerName = buyerName(state.detail);
    state.rarityShown = false;
    state.nameShown = false;
    state.cardShown = false;
    state.finalHold = false;
    fpsStats.frames = 0; fpsStats.slow = 0; fpsStats.last = 0; fpsStats.worst = 0;
    state.lastFrame = 0;
    particles = [];
    var root = ensureDom();
    root.classList.remove("egg-voucher-only");
    root.querySelector("#egg-voucher").classList.add("hidden");
    root.querySelector("#egg-voucher-list").classList.add("hidden");
    root.querySelector("#egg-voucher-text").classList.remove("hidden");
    root.querySelector(".egg-actions").classList.remove("hidden");
    root.querySelector("#egg-copy").classList.remove("hidden");
    root.querySelector("#egg-use").classList.remove("hidden");
    var upsellEl = root.querySelector("#egg-upsell");
    if (upsellEl) upsellEl.classList.add("hidden");
    root.querySelector("#egg-title").textContent = "Kamu dapat Hadiah!";
    root.querySelector("#egg-sub").textContent = state.detail.kind === "free"
      ? "Ketuk 3 kali — diskon hingga 50%!"
      : "Ketuk 3 kali — diskon hingga 100%!";
    toast("");
    resetSpoiler();
    root.classList.remove("hidden");
    requestAnimationFrame(function () { root.classList.add("show"); });
    // Loop mulai segera; sprite kucing dimuat di latar selama pembeli
    // mengetuk (ketuk 3 menunggu muatan selesai sebelum menetas).
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(loop);
    loadImages();
    window.__eggStatus = { phase: "idle", taps: 0 };
  }

  function close() {
    if (!scrim) return;
    stopCatMusic(true);
    cancelAnimationFrame(raf);
    scrim.classList.remove("show");
    setTimeout(function () { scrim.classList.add("hidden"); }, 200);
    // Panel ditutup sebelum/sesudah menetas: telur tidak hilang —
    // tombol melayang membuka panel yang sama lagi di sesi ini
    // (klaim belum terjadi sebelum ketuk 3; voucher yang sudah keluar
    // tetap tampil tanpa klaim ulang).
    showReopenChip();
  }

  // Daftar voucher tersimpan (bos 16 Des 2026): pembeli bisa memegang
  // lebih dari satu voucher — semuanya harus terlihat di "Lihat Hadiah",
  // bukan hanya yang terakhir. Migrasi dari kunci tunggal lama.
  function loadSavedVouchers() {
    var list = [];
    try {
      var rawList = localStorage.getItem("arv-mystery-vouchers");
      if (rawList) list = JSON.parse(rawList) || [];
      var rawOld = localStorage.getItem("arv-mystery-voucher");
      if (rawOld) {
        var old = JSON.parse(rawOld);
        if (old && old.code && !list.some(function (x) { return x.code === old.code; })) list.push(old);
        localStorage.removeItem("arv-mystery-voucher");
      }
    } catch (e) {}
    var now = Date.now();
    list = list.filter(function (x) { return x && x.code && x.expires_at && new Date(x.expires_at).getTime() > now; });
    list.sort(function (a, b) { return new Date(a.expires_at) - new Date(b.expires_at); });
    return list;
  }
  function saveSavedVouchers(list) {
    try { localStorage.setItem("arv-mystery-vouchers", JSON.stringify(list)); } catch (e) {}
  }
  function addSavedVoucher(v) {
    var current = loadSavedVouchers();
    var existing = current.filter(function (x) { return x.code === v.code; })[0];
    var list = current.filter(function (x) { return x.code !== v.code; });
    list.push({ code: v.code, percent: v.discount_percent, expires_at: v.expires_at });
    saveSavedVouchers(list);
    // Voucher yang sama persis (mis. chip diklik) bukan perubahan status;
    // jangan batalkan throttle cek server.
    if (!existing || Number(existing.percent) !== Number(v.discount_percent) || existing.expires_at !== v.expires_at) {
      clearVoucherStatusThrottle();
    }
    return list;
  }
  function removeSavedVoucher(code) {
    var list = loadSavedVouchers().filter(function (x) { return x.code !== code; });
    saveSavedVouchers(list);
    return list;
  }
  // Verifikasi status ke server: voucher yang sudah ditebus/kedaluwarsa
  // (termasuk yang tertebus sebelum daftar multi voucher ada) hilang dari
  // daftar. Gagal jaringan = voucher tetap tampil (fail-open).
  // Hemat egress: semua kode dicek dalam SATU request batch, dan hasil
  // untuk set kode yang sama tidak dicek ulang dalam 60 detik pada sesi
  // tab yang sama (pembayaran lunas tetap menghapus voucher seketika
  // lewat event arv-voucher-used).
  function voucherStatusSignature(list) {
    return list.map(function (v) { return v.code; }).sort().join("|");
  }
  function clearVoucherStatusThrottle() {
    try { sessionStorage.removeItem("arv-voucher-status-check"); } catch (e) {}
  }
  function pruneSavedVouchersServer() {
    var list = loadSavedVouchers();
    if (list.length === 0) return Promise.resolve(list);
    var sig = voucherStatusSignature(list);
    try {
      var last = JSON.parse(sessionStorage.getItem("arv-voucher-status-check") || "null");
      if (last && last.sig === sig && Date.now() - last.at < 60000) return Promise.resolve(list);
    } catch (e) {}
    var base = window.ARV_SUPABASE_URL || "https://ekqkzxsamvstdxmxqrsf.supabase.co";
    var key = window.ARV_SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVrcWt6eHNhbXZzdGR4bXhxcnNmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY1ODE1MTQsImV4cCI6MjExMjE1NzUxNH0.HzsRv3H9zITEWv4rgTmsqbP0rNAGncqjygnKZBD9ZDE";
    return fetch(base + "/functions/v1/voucher-status", {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: key, Authorization: "Bearer " + key },
      body: JSON.stringify({ codes: list.map(function (v) { return v.code; }) })
    }).then(function (r) { return r.json(); }).then(function (j) {
      var statuses = (j && j.statuses) || {};
      var kept = list.filter(function (v) {
        var st = statuses[v.code];
        return !(st === "redeemed" || st === "expired" || st === "not_found");
      });
      if (kept.length !== list.length) saveSavedVouchers(kept);
      // Voucher aktif di memori bisa ikut tertebus: jangan sampai klik
      // chip menambahkannya kembali ke daftar.
      if (state.voucher && !kept.some(function (x) { return x.code === state.voucher.code; })) {
        state.voucher = kept.length ? {
          code: kept[kept.length - 1].code,
          discount_percent: Number(kept[kept.length - 1].percent) || 0,
          expires_at: kept[kept.length - 1].expires_at
        } : null;
      }
      try {
        sessionStorage.setItem("arv-voucher-status-check", JSON.stringify({
          sig: voucherStatusSignature(kept), at: Date.now()
        }));
      } catch (e) {}
      return kept;
    }).catch(function () { return list; });
  }
  function chipLabel() {
    var n = loadSavedVouchers().length;
    if (n > 0) return "🎁 Lihat Hadiah" + (n > 1 ? " (" + n + ")" : "");
    return state.voucher ? "🎁 Lihat Hadiah" : "🥚 Telur Misteri";
  }
  function renderVoucherList() {
    var listEl = scrim.querySelector("#egg-voucher-list");
    var list = loadSavedVouchers();
    scrim.querySelector("#egg-sub").innerHTML = list.length > 1
      ? "Kamu punya <b>" + list.length + " hadiah</b> 🎉"
      : "Selamat! Kamu dapat <b style=\"color:" + rarityOf(list[0] ? list[0].percent : 0).color + "\">" + rarityOf(list[0] ? list[0].percent : 0).name + "</b> 🎉";
    listEl.innerHTML = list.map(function (v) {
      var rar = rarityOf(v.percent);
      var d = new Date(v.expires_at);
      var hh = ("0" + d.getHours()).slice(-2), mm = ("0" + d.getMinutes()).slice(-2);
      return '<div class="egg-voucher-card">' +
        '<p class="egg-voucher-card-title"><b style="color:' + rar.color + '">' + rar.name + '</b> · Diskon <b>' + v.percent + '%</b></p>' +
        '<p class="egg-voucher-card-code">Kode: <b class="egg-code">' + escHtml(v.code) + '</b> · sampai pukul ' + hh + ':' + mm + '</p>' +
        '<div class="egg-btn-row">' +
          '<button type="button" class="egg-btn egg-btn-primary" data-copy="' + escHtml(v.code) + '">Salin Kode</button>' +
          '<button type="button" class="egg-btn" data-use="' + escHtml(v.code) + '">Pakai Sekarang</button>' +
        '</div></div>';
    }).join("");
    listEl.querySelectorAll("[data-copy]").forEach(function (b) {
      b.addEventListener("click", function () { copyCodeText(b.getAttribute("data-copy")); });
    });
    listEl.querySelectorAll("[data-use]").forEach(function (b) {
      b.addEventListener("click", function () { useCodeNow(b.getAttribute("data-use")); });
    });
    listEl.classList.remove("hidden");
    scrim.querySelector("#egg-voucher-text").classList.add("hidden");
    scrim.querySelector(".egg-actions").classList.add("hidden");
    var up = scrim.querySelector("#egg-upsell"); if (up) up.classList.add("hidden");
  }

  var reopenChip = null;
  function showReopenChip() {
    if (!reopenChip) {
      reopenChip = document.createElement("button");
      reopenChip.type = "button";
      reopenChip.id = "egg-reopen";
      reopenChip.className = "egg-reopen hidden";
      reopenChip.addEventListener("click", function () {
        reopenChip.classList.add("hidden");
        var root = ensureDom();
        root.classList.remove("hidden");
        requestAnimationFrame(function () { root.classList.add("show"); });
        if (loadSavedVouchers().length > 0 || state.voucher) {
          // Hadiah sudah keluar: tampilkan DAFTAR semua voucher aktif
          // langsung, tanpa menetas ulang dan tanpa klaim ulang ke
          // server. Kanvas telur disembunyikan (tidak ada animasi yang
          // berjalan di tampilan ini — kotak kosong terlihat rusak).
          if (state.voucher) addSavedVoucher(state.voucher);
          state.phase = "voucher";
          root.classList.add("egg-voucher-only");
          root.querySelector("#egg-title").textContent = "Hadiah Kamu 🎁";
          root.querySelector("#egg-voucher").classList.remove("hidden");
          renderVoucherList();
          window.__eggStatus = { phase: "voucher", list: loadSavedVouchers().length };
          // Verifikasi server: voucher tertebus hilang dari daftar.
          pruneSavedVouchersServer().then(function (kept) {
            if (state.phase !== "voucher") return;
            if (kept.length === 0) {
              root.querySelector("#egg-sub").textContent = "Hadiahmu sudah terpakai semua 🎉";
              root.querySelector("#egg-voucher-list").innerHTML = "";
              if (reopenChip) reopenChip.classList.add("hidden");
            } else {
              renderVoucherList();
            }
            window.__eggStatus = { phase: "voucher", list: kept.length };
          });
        } else {
          cancelAnimationFrame(raf);
          raf = requestAnimationFrame(loop);
        }
      });
      document.body.appendChild(reopenChip);
    }
    // Label mengikuti keadaan: belum menetas = ajakan membuka telur;
    // sudah dapat hadiah = ajakan melihat hadiahnya lagi (dengan jumlah
    // bila voucher aktif lebih dari satu).
    reopenChip.textContent = chipLabel();
    reopenChip.classList.remove("hidden");
  }

  // Voucher yang sudah keluar tersimpan di localStorage (onVoucherShown).
  // Saat halaman dibuka lagi (refresh / kembali dari katalog), chip
  // "Lihat Hadiah" tampil lagi selama voucher belum kedaluwarsa —
  // pembeli tidak kehilangan kode hadiahnya.
  function restoreVoucherChip() {
    var list = loadSavedVouchers();
    saveSavedVouchers(list);
    if (list.length === 0) return;
    if (!state.voucher) {
      var v = list[list.length - 1];
      state.voucher = { code: v.code, discount_percent: Number(v.percent) || 0, expires_at: v.expires_at };
      state.detail = state.detail || { kind: "paid" };
    }
    showReopenChip();
    // Bersihkan voucher yang ternyata sudah ditebus di server.
    pruneSavedVouchersServer().then(function (kept) {
      if (kept.length === 0) { if (reopenChip) reopenChip.classList.add("hidden"); }
      else if (reopenChip) reopenChip.textContent = chipLabel();
    });
  }

  function onTap() {
    if (state.phase !== "idle" && state.phase !== "cracked") return;
    audio();
    state.taps += 1;
    hideSpoiler();
    state.tapAt = performance.now();
    if (state.taps < 3) {
      state.phase = "cracked";
      tapSound(state.taps);
      window.__eggStatus = { phase: "cracked", taps: state.taps };
      return;
    }
    // Ketuk 3: klaim dulu, pastikan sprite+audio kucing siap, lalu menetas.
    state.phase = "claiming";
    claimEgg().then(function (voucher) {
      var ctx = audio();
      return Promise.all([loadImages(), ctx ? loadCatAudio(ctx, voucher.discount_percent) : null])
        .then(function () { return voucher; });
    }).then(function (voucher) {
      state.voucher = voucher;
      state.phase = "hatching";
      state.hatchAt = performance.now();
      burstParticles(voucher.discount_percent >= 50);
      hatchSound(voucher.discount_percent);
      startRecording();
      window.__eggStatus = { phase: "hatching", taps: 3, percent: voucher.discount_percent, code: voucher.code };
    }).catch(function () { /* pesan sudah ditampilkan claimEgg */ });
  }

  function onRarityShown() {
    // Tahap 1 reveal: rarity saja dulu, diberi jeda baca sebelum hadiah.
    raritySound();
    var v = state.voucher;
    var rar = rarityOf(v.discount_percent);
    scrim.querySelector("#egg-sub").innerHTML =
      "Kamu dapat <b style=\"color:" + rar.color + "\">" + rar.name + "</b>!";
    window.__eggStatus = { phase: "dancing", taps: 3, percent: v.discount_percent, code: v.code, rarity: rar.name, reveal: "rarity" };
  }

  function onNameShown() {
    // Tahap 2 reveal: sapaan nama pembeli (fallback "Selamat!").
    nameSound();
    var v = state.voucher;
    var rar = rarityOf(v.discount_percent);
    var greet = state.buyerName ? "Selamat, " + escHtml(state.buyerName) + "! " : "Selamat! ";
    scrim.querySelector("#egg-sub").innerHTML =
      greet + "Kamu dapat <b style=\"color:" + rar.color + "\">" + rar.name + "</b>!";
    window.__eggStatus = { phase: "dancing", taps: 3, percent: v.discount_percent, code: v.code, rarity: rar.name, reveal: "name", buyerName: state.buyerName };
  }

  function onVoucherShown() {
    voucherSound();
    var v = state.voucher;
    var box = scrim.querySelector("#egg-voucher");
    box.classList.remove("hidden");
    // Mode menetas (bos 16 Des 2026): di bawah kanvas HANYA tombol
    // Bagikan Video — kode voucher sudah tampil di tiket dalam kanvas;
    // Salin/Pakai ada di daftar "Lihat Hadiah". Daftar multi voucher
    // tidak boleh ikut tampil di sini (bug dobel).
    scrim.querySelector("#egg-voucher-list").classList.add("hidden");
    scrim.querySelector("#egg-voucher-text").classList.add("hidden");
    scrim.querySelector(".egg-actions").classList.remove("hidden");
    scrim.querySelector("#egg-copy").classList.add("hidden");
    scrim.querySelector("#egg-use").classList.add("hidden");
    scrim.querySelector("#egg-share").classList.remove("hidden");
    var rar = rarityOf(v.discount_percent);
    var greet2 = state.buyerName ? "Selamat, " + escHtml(state.buyerName) + "! " : "Selamat! ";
    scrim.querySelector("#egg-sub").innerHTML =
      greet2 + "Kamu dapat <b style=\"color:" + rar.color + "\">" + rar.name + "</b> 🎉";
    var expTxt = "berlaku 24 jam";
    if (v.expires_at) {
      var expD = new Date(v.expires_at);
      if (!isNaN(expD.getTime())) {
        var hh = ("0" + expD.getHours()).slice(-2), mm = ("0" + expD.getMinutes()).slice(-2);
        expTxt = "berlaku sampai pukul " + hh + ":" + mm;
      }
    }
    scrim.querySelector("#egg-voucher-text").innerHTML =
      "Diskon <b>" + v.discount_percent + "%</b>" +
      (v.discount_percent === 100 ? " — skill berikutnya <b>GRATIS</b>!" : "") +
      "<br>Kode: <b class=\"egg-code\">" + v.code + "</b> · " + expTxt;
    // Upsell telur gratis disembunyikan di tampilan menetas (bos
    // 16 Des 2026: di bawah kanvas hanya tombol Bagikan Video).
    var upsellEl2 = scrim.querySelector("#egg-upsell");
    if (upsellEl2) upsellEl2.classList.add("hidden");
    addSavedVoucher(v);
    window.__eggStatus = { phase: "voucher", taps: 3, percent: v.discount_percent, code: v.code, rarity: rar.name, buyerName: state.buyerName };
    // Rekaman berhenti dari logika tahan-akhir di drawScene (kartu
    // ditahan ±3 dtk supaya kode sempat dibaca).
  }

  function copyCodeText(text) {
    function ok() { toast("Kode tersalin! Tempel di kolom voucher saat checkout ya."); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(ok, function () { toast("Gagal menyalin — catat kodenya manual ya."); });
    } else toast("Catat kodenya manual ya: " + text);
  }

  function copyCode() {
    if (!state.voucher) return;
    copyCodeText(state.voucher.code);
  }

  function useCodeNow(code) {
    try { sessionStorage.setItem("arv-mystery-code", code); } catch (e) {}
    close();
    var target = document.querySelector("#katalog") || document.querySelector(".catalog") || document.body;
    if (target && target.scrollIntoView) target.scrollIntoView({ behavior: "smooth" });
    toast("");
    window.__eggStatus.usedNow = true;
  }

  function useNow() {
    if (!state.voucher) return;
    try { sessionStorage.setItem("arv-mystery-code", state.voucher.code); } catch (e) {}
    close();
    var target = document.querySelector("#katalog") || document.querySelector(".catalog") || document.body;
    if (target && target.scrollIntoView) target.scrollIntoView({ behavior: "smooth" });
    toast("");
    window.__eggStatus.usedNow = true;
  }

  /* ---------- rekam video bagikan ---------- */
  function startRecording() {
    media = null;
    var canvas = scrim.querySelector("#egg-canvas");
    if (typeof MediaRecorder === "undefined" || !canvas.captureStream) return;
    try {
      // captureStream(0) + requestFrame manual: andal di headless & HP.
      var stream = canvas.captureStream(0);
      var vtrack = stream.getVideoTracks()[0];
      var ctx = audio();
      recording = { track: vtrack };
      if (ctx && masterGain) {
        var dest = ctx.createMediaStreamDestination();
        stream.addTrack(dest.stream.getAudioTracks()[0]);
        // Alirkan bunyi joged ke trek rekaman (tanpa ini perekam macet).
        masterGain.connect(dest);
        recording.dest = dest;
      }
      var mimes = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
      var mime = "";
      for (var i = 0; i < mimes.length; i++) if (MediaRecorder.isTypeSupported(mimes[i])) { mime = mimes[i]; break; }
      if (!mime) return;
      var rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 9000000 });
      var chunks = [];
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onerror = function (e) {
        window.__eggStatus.videoError = String((e && e.error && e.error.message) || e);
      };
      rec.onstop = function () {
        media = { blob: new Blob(chunks, { type: "video/webm" }), ext: "webm" };
        media.url = URL.createObjectURL(media.blob);
        window.__eggStatus.videoReady = media.blob.size > 0;
        window.__eggStatus.videoSize = media.blob.size;
        window.__eggStatus.videoChunks = chunks.length;
        window.__eggStatus.videoMime = mime;
      };
      rec.start(200);
      recording.rec = rec;
      // Penjaga timeline video 60fps: requestFrame dari rAF (di loop())
      // + interval 16ms sebagai cadangan — interval 33ms lama membuat
      // video terekam 30fps dan gerak terasa patah-patah. Interval juga
      // menjaga trek video tidak berakhir lebih awal dari audio.
      recording.frameTimer = setInterval(function () {
        if (recording && recording.track && recording.rec && recording.rec.state === "recording") {
          try { recording.track.requestFrame(); } catch (e) {}
        }
      }, 16);
      window.__eggStatus.recState = rec.state;
    } catch (e) {
      recording = null;
      window.__eggStatus.videoError = String(e && e.message || e);
    }
  }
  function stopRecording() {
    if (recording && recording.frameTimer) {
      clearInterval(recording.frameTimer);
      recording.frameTimer = null;
    }
    if (recording && recording.rec && recording.rec.state !== "inactive") {
      try { recording.rec.stop(); } catch (e) {}
    }
    if (recording && recording.dest && masterGain) {
      try { masterGain.disconnect(recording.dest); } catch (e) {}
    }
  }
  function caption() {
    var pct = state.voucher ? state.voucher.discount_percent : 0;
    return "Aku dapat " + rarityOf(pct).name + " dari Telur Misteri ARV Supply! 🥚🐱 Hadiahku diskon " + pct + "%" +
      (pct === 100 ? " — skill gratis!" : "!") +
      " Cek punyamu juga di arvsupply.vercel.app ✨ #ARVSupply #TelurMisteri #VideoLirik";
  }
  function shareVideo() {
    if (!media || !media.blob) { toast("Videonya lagi disiapkan…"); return; }
    var file = null;
    try { file = new File([media.blob], "telur-misteri-arv.webm", { type: "video/webm" }); } catch (e) {}
    if (file && navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
      navigator.share({ files: [file], title: "Telur Misteri — ARV Supply", text: caption() })
        .catch(function (e) { if (e && e.name !== "AbortError") downloadVideo(); });
    } else downloadVideo();
  }
  function downloadVideo() {
    if (!media || !media.url) return;
    var a = document.createElement("a");
    a.href = media.url;
    a.download = "telur-misteri-arv.webm";
    document.body.appendChild(a); a.click(); a.remove();
    toast("Video terunduh — tinggal posting ya!");
  }

  /* ---------- pemicu: download berbayar + gratis ---------- */
  window.addEventListener("arv-downloaded", function (e) {
    var detail = (e && e.detail) || {};
    var isPaid = detail.kind === "paid";
    var isFree = detail.kind === "free";
    if (!isPaid && !isFree) return;
    var mockPreview = new URLSearchParams(location.search).has("mock");
    // Tanpa bukti klaim telur tidak bisa diklaim server — jangan
    // tampilkan panel yang pasti gagal (mis. jalur cadangan).
    if (!mockPreview && isPaid && (!detail.order_id || !detail.download_token)) return;
    // Order Rp0 (voucher 100%) tetap dapat telur (bos 16 Des 2026):
    // undian acak, peluang Legendary lagi hanya 5%.
    if (!mockPreview && isFree && !detail.mystery_claim_token) return;
    var key = "arv-egg-" + (detail.order_id || ((isFree ? "free-" : "") + (detail.skill_id || "x")));
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch (err) {}
    // Bos 14 Des 2026: sesudah download langsung Telur Misteri.
    // Kartu Perayaan tidak lagi menjadi perantara, jadi tidak ada
    // render video tambahan dan tidak ada layar yang harus ditutup
    // sebelum pembeli bisa mengetuk telur. Jeda 250 ms hanya memberi
    // browser kesempatan memulai unduhan file skill.
    setTimeout(function () { show(detail); }, 250);
  });

  // Voucher tersimpan baru saja terpakai di checkout: sembunyikan chip
  // dan lupakan hadiahnya (kode sudah hangus di server).
  window.addEventListener("arv-voucher-used", function (e) {
    var code = e && e.detail && e.detail.code;
    if (!code) return;
    var list = removeSavedVoucher(code);
    clearVoucherStatusThrottle();
    if (state.voucher && state.voucher.code === code) state.voucher = null;
    if (reopenChip) {
      if (list.length > 0) { reopenChip.textContent = chipLabel(); reopenChip.classList.remove("hidden"); }
      else reopenChip.classList.add("hidden");
    }
  });

  restoreVoucherChip();

  window.ARVMysteryEgg = {
    show: show, tap: onTap, close: close,
    getState: function () { return state; },
    TIERS: TIERS
  };
})();
