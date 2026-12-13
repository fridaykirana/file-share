// ===== Kartu Perayaan Download — ARV Supply (preview v3 — komik penuh) =====
// Sesudah download skill berhasil: layar perayaan berisi VIDEO animasi
// 5 detik gaya hadiah DANA (logo toko asli + maskot kucing bertopi asli)
// yang bisa dibagikan satu ketuk: navigator.share({files:[video], text}).
//
// NOL BEBAN SUPABASE: animasi digambar Canvas di browser pembeli; suara
// chiptune 8-bit (Web Audio square wave) dilapis SFX pack Motionix 78
// (file statis kecil se-origin / tertanam); video direkam lokal:
//   1) WebCodecs H.264 + AAC → MP4 bersuara.
//   2) Bila encoder AAC tidak ada: MediaRecorder WebM+Opus BERSUARA
//      (tidak pernah MP4 bisu bila jalur bersuara tersedia).
//   3) PNG statis (cadangan terakhir).
// Tidak ada panggilan Supabase/RPC/storage; aset hanya file statis
// se-origin (assets/) atau data-URL tertanam di halaman tes.
//
// Pemicu: event "arv-downloaded" dari app.js sesudah unduhan dimulai.
// Sekali per order/skill per sesi; unduhan skill tidak pernah ditahan.

(function () {
  "use strict";
  if (window.__arvCelebrationInit) return;
  window.__arvCelebrationInit = true;

  var W = 720, H = 900;              // kanvas animasi (4:5)
  var DUR = 5.0, FPS = 60;           // 5 detik, 60fps
  var INK = "#0D0D0D", GOLD = "#EBC34B", NAVY = "#0C1836",
      MAROON = "#7A1226", RED = "#C81F1E", CREAM = "#E7E4C6",
      MINT = "#7F9B81", PAPER = "#FAFAFA";

  var lastBuyerName = "";
  var currentSkill = "";
  var media = null;
  var generating = false;

  /* ---------- aset: logo + kucing asli, SFX pack ---------- */
  var ASSETS = window.__ARV_CELEB_ASSETS || {
    logo: "/assets/arv-logo.png",
    cat: "/assets/cat-cool-sticker.png",
    pow: "/assets/burst_pow.png",
    zap: "/assets/comic_burst_zap.png",
    sfx: {
      pop: "/assets/sfx/pop.mp3",
      whoosh: "/assets/sfx/whoosh.mp3",
      sparkle: "/assets/sfx/sparkle.mp3",
      chime: "/assets/sfx/chime.mp3"
    }
  };
  var imgLogo = null, imgCat = null, imgPow = null, imgZap = null, imagesReady = null;
  function loadImages() {
    if (imagesReady) return imagesReady;
    function one(src) {
      return new Promise(function (resolve) {
        var im = new Image();
        im.onload = function () { resolve(im); };
        im.onerror = function () { resolve(null); };
        im.src = src;
      });
    }
    imagesReady = Promise.all([one(ASSETS.logo), one(ASSETS.cat), one(ASSETS.pow), one(ASSETS.zap)]).then(function (r) {
      imgLogo = r[0]; imgCat = r[1]; imgPow = r[2]; imgZap = r[3];
      return r;
    });
    return imagesReady;
  }

  var sfxRaw = null; // {pop:ArrayBuffer,...}
  function b64ToBuffer(b64) {
    var bin = atob(b64.split(",").pop());
    var buf = new ArrayBuffer(bin.length);
    var v = new Uint8Array(buf);
    for (var i = 0; i < bin.length; i++) v[i] = bin.charCodeAt(i);
    return buf;
  }
  function loadSfxRaw() {
    if (sfxRaw) return Promise.resolve(sfxRaw);
    var names = ["pop", "whoosh", "sparkle", "chime"];
    return Promise.all(names.map(function (n) {
      var src = ASSETS.sfx[n];
      if (!src) return Promise.resolve(null);
      if (src.indexOf("data:") === 0) return Promise.resolve(b64ToBuffer(src));
      return fetch(src).then(function (r) { return r.arrayBuffer(); }).catch(function () { return null; });
    })).then(function (bufs) {
      sfxRaw = {};
      names.forEach(function (n, i) { sfxRaw[n] = bufs[i]; });
      return sfxRaw;
    });
  }
  function decodeSfx(ctx) {
    return loadSfxRaw().then(function (raw) {
      var names = ["pop", "whoosh", "sparkle", "chime"];
      return Promise.all(names.map(function (n) {
        if (!raw[n]) return Promise.resolve(null);
        return ctx.decodeAudioData(raw[n].slice(0)).catch(function () { return null; });
      })).then(function (decoded) {
        var out = {};
        names.forEach(function (n, i) { out[n] = decoded[i]; });
        return out;
      });
    });
  }

  /* ---------- nama pembeli & skill dari halaman yang sudah ada ---------- */
  document.addEventListener("input", function (e) {
    var t = e.target;
    if (t && (t.id === "buyer-name" || t.id === "free-name")) {
      lastBuyerName = String(t.value || "").trim();
    }
  }, true);

  function buyerName() {
    var el = document.querySelector("#buyer-name") || document.querySelector("#free-name");
    var v = el ? String(el.value || "").trim() : "";
    return v || lastBuyerName || "";
  }

  function skillName(detail) {
    var el = document.querySelector("#dl-name");
    var t = el ? String(el.textContent || "").trim() : "";
    if (t && t !== "Memuat…") return t;
    var id = detail && detail.skill_id ? String(detail.skill_id) : "";
    if (id) return id.replace(/[-_]+/g, " ").replace(/\b\w/g, function (c) { return c.toUpperCase(); });
    return "Skill ARV Supply";
  }

  function caption(skill) {
    return "Aku baru saja mendapatkan " + skill + " di ARV Supply! 🎬 Bikin video lirik sekarang tinggal sekali perintah. Cek punyamu juga di arvsupply.vercel.app ✨ #ARVSupply #VideoLirik #MotionGraphics";
  }

  /* ---------- easing ---------- */
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function seg(t, a, b) { return clamp01((t - a) / (b - a)); }
  function easeOutCubic(v) { return 1 - Math.pow(1 - v, 3); }
  function easeInCubic(v) { return v * v * v; }
  function easeOutBack(v, s) {
    var c = s == null ? 1.70158 : s;
    return 1 + (c + 1) * Math.pow(v - 1, 3) + c * Math.pow(v - 1, 2);
  }
  function easeOutElastic(v) {
    if (v <= 0) return 0; if (v >= 1) return 1;
    var c4 = (2 * Math.PI) / 3;
    return Math.pow(2, -10 * v) * Math.sin((v * 10 - 0.75) * c4) + 1;
  }
  function easeOutBounce(v) {
    var n1 = 7.5625, d1 = 2.75;
    if (v < 1 / d1) return n1 * v * v;
    if (v < 2 / d1) return n1 * (v -= 1.5 / d1) * v + 0.75;
    if (v < 2.5 / d1) return n1 * (v -= 2.25 / d1) * v + 0.9375;
    return n1 * (v -= 2.625 / d1) * v + 0.984375;
  }

  /* ---------- partikel komik: bintang, kilat, lingkaran outline ---------- */
  var BURST_T = 0.62, BURST_X = 262, BURST_Y = 382;
  function makeParticles() {
    var seed = 987654;
    function rnd() { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }
    var colors = [GOLD, RED, "#2B6CB0", MINT, PAPER, "#F2A03D"];
    var burst = [];
    for (var i = 0; i < 80; i++) {
      var ang = rnd() * Math.PI * 2, sp = 130 + rnd() * 320;
      burst.push({
        vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 170,
        rot: rnd() * Math.PI, rotSpeed: (rnd() - 0.5) * 16,
        size: 7 + rnd() * 10, color: colors[i % colors.length],
        shape: i % 4, flutter: 6 + rnd() * 8, phase: rnd() * Math.PI * 2,
        delay: rnd() * 0.08
      });
    }
    var rain = [];
    for (var j = 0; j < 46; j++) {
      rain.push({
        x: rnd() * W, y0: rnd() * (H + 80), speed: 40 + rnd() * 80,
        rot: rnd() * Math.PI, rotSpeed: (rnd() - 0.5) * 3.4,
        size: 6 + rnd() * 8, color: colors[j % colors.length],
        shape: j % 4, sway: rnd() * Math.PI * 2
      });
    }
    var sparks = [];
    var beats = [0.75, 0.99, 1.23, 1.75, 2.05, 2.55, 3.55, 4.15];
    for (var k = 0; k < 16; k++) {
      sparks.push({
        x: 50 + rnd() * (W - 100), y: 200 + rnd() * 340,
        r: 10 + rnd() * 13, phase: rnd() * Math.PI * 2,
        beat: beats[k % beats.length] + (rnd() - 0.5) * 0.06,
        color: k % 3 === 0 ? RED : GOLD
      });
    }
    return { burst: burst, rain: rain, sparks: sparks };
  }
  var P = makeParticles();

  function starPath(ctx, cx, cy, r, points, innerRatio, rot) {
    ctx.beginPath();
    for (var i = 0; i < points * 2; i++) {
      var rad = i % 2 === 0 ? r : r * innerRatio;
      var a = rot + (i * Math.PI) / points - Math.PI / 2;
      var x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  // Starburst komik bergerigi tidak beraturan (jitter deterministik)
  var BURST_JITTER = [1, .82, 1.08, .78, 1.12, .85, .98, .76, 1.1, .84, 1.02, .8, 1.14, .86, .96, .78, 1.06, .83, 1.1, .79, 1, .85, 1.08, .81];
  function jaggedBurst(ctx, cx, cy, r, rot) {
    var n = BURST_JITTER.length;
    ctx.beginPath();
    for (var i = 0; i < n * 2; i++) {
      var outer = i % 2 === 0;
      var rad = outer ? r * BURST_JITTER[i / 2] : r * 0.68;
      var a = rot + (i * Math.PI) / n - Math.PI / 2;
      var x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function boltPath(ctx, s) {
    ctx.beginPath();
    ctx.moveTo(0.15 * s, -s); ctx.lineTo(-0.45 * s, 0.12 * s); ctx.lineTo(-0.05 * s, 0.12 * s);
    ctx.lineTo(-0.2 * s, s); ctx.lineTo(0.5 * s, -0.18 * s); ctx.lineTo(0.08 * s, -0.18 * s);
    ctx.closePath();
  }

  function drawConfettiShape(ctx, shape, size, color) {
    ctx.lineWidth = 2.4; ctx.strokeStyle = INK; ctx.fillStyle = color;
    if (shape === 0) { starPath(ctx, 0, 0, size, 4, 0.32, 0); ctx.fill(); ctx.stroke(); }
    else if (shape === 1) { boltPath(ctx, size); ctx.fill(); ctx.stroke(); }
    else if (shape === 2) { ctx.beginPath(); ctx.arc(0, 0, size * 0.55, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    else { ctx.beginPath(); ctx.rect(-size / 2, -size / 4, size, size / 2); ctx.fill(); ctx.stroke(); }
  }

  function wrapText(ctx, text, maxWidth) {
    var words = String(text).split(/\s+/), lines = [], line = "";
    for (var i = 0; i < words.length; i++) {
      var test = line ? line + " " + words[i] : words[i];
      if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = words[i]; }
      else line = test;
    }
    if (line) lines.push(line);
    return lines.slice(0, 3);
  }

  // Panel komik: isi datar + outline hitam tebal + bayangan offset KERAS
  function comicPanel(ctx, x, y, w, h, fill, rot, shadowOff) {
    ctx.save();
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate(rot || 0);
    ctx.fillStyle = INK;
    ctx.fillRect(-w / 2 + (shadowOff == null ? 8 : shadowOff), -h / 2 + (shadowOff == null ? 8 : shadowOff), w, h);
    ctx.fillStyle = fill;
    ctx.strokeStyle = INK; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.rect(-w / 2, -h / 2, w, h); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  function fitFont(ctx, text, maxW, basePx, family, weight) {
    var px = basePx;
    ctx.font = (weight ? weight + " " : "") + px + "px " + family;
    while (ctx.measureText(text).width > maxW && px > 14) {
      px -= 2;
      ctx.font = (weight ? weight + " " : "") + px + "px " + family;
    }
    return px;
  }

  /* ---------- gerak kucing: lompat tinggi, putaran, debu komik ---------- */
  var CAT_H = 272;
  var CAT_X = 522, CAT_GROUND = 556;
  var JUMPS = [[1.05, 108, 0.42], [1.95, 72, 0.34], [3.6, 88, 0.38]];
  var LANDINGS = JUMPS.map(function (j) { return j[0] + j[2]; });
  function catJump(t) {
    var y = 0, vy = 0, squash = 1, stretch = 1, air = 0;
    for (var i = 0; i < JUMPS.length; i++) {
      var s = JUMPS[i][0], h = JUMPS[i][1], dur = JUMPS[i][2];
      var anti = 0.14, land = 0.18;
      if (t >= s - anti && t < s) {
        var a = seg(t, s - anti, s);
        squash = 1 - 0.24 * easeInCubic(a); stretch = 1 + 0.13 * easeInCubic(a);
      } else if (t >= s && t < s + dur) {
        var u = (t - s) / dur;
        y = -h * 4 * u * (1 - u);
        vy = -h * 4 * (1 - 2 * u) / dur;
        air = Math.sin(u * Math.PI);
        squash = 1 + 0.2 * air; stretch = 1 - 0.1 * air;
      } else if (t >= s + dur && t < s + dur + land) {
        var l = seg(t, s + dur, s + dur + land);
        var rec = easeOutElastic(l);
        squash = 0.74 + 0.26 * rec; stretch = 1.18 - 0.18 * rec;
      }
    }
    return { y: y, vy: vy, squash: squash, stretch: stretch, air: air };
  }

  function drawSpeedLines(ctx, t, j, cx, groundY) {
    var strength = Math.min(1, Math.abs(j.vy) / 700);
    if (strength < 0.12) return;
    ctx.save();
    ctx.strokeStyle = INK; ctx.lineCap = "round";
    var dir = j.vy < 0 ? 1 : -1; // garis tertinggal berlawanan arah gerak
    for (var i = 0; i < 6; i++) {
      var lx = cx - 78 + i * 30 + Math.sin(t * 40 + i * 2.1) * 3;
      var len = (34 + (i % 3) * 20) * strength;
      var ly = groundY - CAT_H * 0.55 + (i % 2) * 46;
      ctx.globalAlpha = 0.55 * strength;
      ctx.lineWidth = 4.5 - (i % 3);
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(lx + dir * 6, ly + dir * len);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawLandingDust(ctx, t, cx) {
    for (var li = 0; li < LANDINGS.length; li++) {
      var lt = t - LANDINGS[li];
      if (lt < 0 || lt > 0.5) continue;
      var u = lt / 0.5;
      ctx.save();
      ctx.globalAlpha = (1 - u) * 0.95;
      // awan debu komik: lingkaran krem beroutline tinta melebar
      for (var i = 0; i < 5; i++) {
        var dx = (i - 2) * 34 * (0.5 + u);
        var r = 12 + u * 16 - Math.abs(i - 2) * 2;
        ctx.beginPath();
        ctx.arc(cx + dx, CAT_GROUND + 4 - Math.abs(i - 2) * 2, Math.max(r, 4), 0, Math.PI * 2);
        ctx.fillStyle = CREAM; ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
      }
      // bintang debu meletup
      for (var s2 = 0; s2 < 4; s2++) {
        var sx = cx + (s2 - 1.5) * 52 * (0.4 + u * 0.8);
        var sy = CAT_GROUND - 8 - u * 26 - (s2 % 2) * 10;
        ctx.fillStyle = s2 % 2 ? GOLD : RED;
        starPath(ctx, sx, sy, 9 * (1 - u * 0.4), 4, 0.32, u * 2 + s2);
        ctx.fill(); ctx.lineWidth = 2; ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawCat(ctx, t, enter) {
    if (!imgCat) return;
    var enterP = easeOutCubic(enter);
    var slideX = (1 - enterP) * 260;
    var j = catJump(t);
    var jLag = catJump(Math.max(0, t - 0.05));
    var breathe = 1 + 0.018 * Math.sin(t * 2.6);
    var bob = j.air > 0 ? 0 : Math.sin(t * 2.6 + 0.6) * 2.4;
    // putaran kecil saat melayang mengikuti kecepatan vertikal + goyang lag
    var rot = Math.max(-0.3, Math.min(0.3, -jLag.vy * 0.00055)) + Math.sin(t * 1.9) * 0.014;
    var w = CAT_H * (imgCat.width / imgCat.height);
    var cx = CAT_X + slideX, groundY = CAT_GROUND + j.y + bob;
    // bayangan tanah keras (elips tinta, tanpa blur)
    var shScale = 1 - Math.min(0.5, -j.y / 220);
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.ellipse(cx + 5, CAT_GROUND + 10, (w * 0.4) * shScale, 11 * shScale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    drawSpeedLines(ctx, t, j, cx, groundY);

    ctx.save();
    ctx.translate(cx, groundY);
    ctx.scale(j.stretch * breathe, j.squash / breathe);
    ctx.rotate(rot);
    // bayangan offset keras siluet (komik, bukan blur lembut)
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.translate(7, 7);
    ctx.filter = "brightness(0)";
    ctx.drawImage(imgCat, -w / 2, -CAT_H, w, CAT_H);
    ctx.restore();
    ctx.drawImage(imgCat, -w / 2, -CAT_H, w, CAT_H);
    // kilau menyapu kacamata
    var glints = [2.3, 4.1];
    for (var g = 0; g < glints.length; g++) {
      var gu = seg(t, glints[g], glints[g] + 0.45);
      if (gu > 0 && gu < 1) {
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(-w * 0.30, -CAT_H * 0.72, w * 0.62, CAT_H * 0.16, 20);
        ctx.clip();
        var gx = -w * 0.35 + gu * w * 0.75;
        var grad = ctx.createLinearGradient(gx - 26, 0, gx + 26, 0);
        grad.addColorStop(0, "rgba(255,255,255,0)");
        grad.addColorStop(0.5, "rgba(255,255,255,0.8)");
        grad.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = grad;
        ctx.save();
        ctx.translate(gx, -CAT_H * 0.64);
        ctx.rotate(0.35);
        ctx.fillRect(-26, -CAT_H * 0.2, 52, CAT_H * 0.4);
        ctx.restore();
        ctx.restore();
      }
    }
    ctx.restore();

    // awan debu komik (scallop) menutup potongan rata bawah aset
    ctx.save();
    ctx.globalAlpha = 1 - j.air * 0.55;
    var dustW = w * 1.06, dustX = cx - dustW / 2, dustY = CAT_GROUND - 6;
    ctx.beginPath();
    ctx.moveTo(dustX, dustY + 16);
    var scallops = 7;
    for (var i = 0; i < scallops; i++) {
      var sx0 = dustX + (dustW / scallops) * i;
      var r = 9 + ((i * 7) % 3) * 3.5;
      ctx.arc(sx0 + dustW / scallops / 2, dustY + 16, dustW / scallops / 2, Math.PI, 0, false);
    }
    ctx.lineTo(dustX + dustW, dustY + 16);
    ctx.lineTo(dustX + dustW, dustY + 24);
    ctx.lineTo(dustX, dustY + 24);
    ctx.closePath();
    ctx.fillStyle = CREAM; ctx.fill();
    ctx.lineWidth = 3.5; ctx.strokeStyle = INK; ctx.stroke();
    ctx.restore();
    drawLandingDust(ctx, t, cx);

    // mini-burst POW/ZAP aset komik situs saat mendarat
    var powImg = imgPow, zapImg = imgZap;
    var pops = [{ at: LANDINGS[0], img: powImg, x: cx - 128, y: CAT_GROUND - 96, s: 118 },
                { at: LANDINGS[2], img: zapImg, x: cx + 92, y: CAT_GROUND - 150, s: 128 }];
    for (var p = 0; p < pops.length; p++) {
      var pp = pops[p];
      var pu = seg(t, pp.at, pp.at + 0.55);
      if (!pp.img || pu <= 0 || pu >= 1) continue;
      var ps = easeOutBack(Math.min(pu / 0.35, 1), 2.2) * (pu > 0.75 ? 1 - (pu - 0.75) / 0.25 : 1);
      ctx.save();
      ctx.globalAlpha = Math.min(1, ps * 1.4);
      ctx.translate(pp.x, pp.y);
      ctx.rotate(p === 0 ? -0.16 : 0.14);
      ctx.scale(Math.max(ps, 0.001), Math.max(ps, 0.001));
      ctx.drawImage(pp.img, -pp.s / 2, -pp.s / 2, pp.s, pp.s * (pp.img.height / pp.img.width));
      ctx.restore();
    }
  }

  /* ---------- adegan v3: zona aman ketat, gaya komik situs ---------- */
  // Zona (720x900): pita logo 48-176 | panggung 196-566 | sapaan 582-640
  // pita skill 656-744 | tagline 752-784 | footer 796-868. Tidak ada teks
  // yang masuk zona logo; semua teks diukur & dikecilkan agar muat.
  function drawScene(ctx, t, skill, name) {
    var i, x, y;
    // Latar kertas krem + blok warna keras miring + halftone bergeser
    ctx.fillStyle = CREAM; ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.moveTo(W, 0); ctx.lineTo(W, 300); ctx.lineTo(430, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = RED;
    ctx.beginPath(); ctx.moveTo(0, H); ctx.lineTo(0, 640); ctx.lineTo(210, H); ctx.closePath(); ctx.fill();
    ctx.fillStyle = NAVY;
    ctx.beginPath(); ctx.moveTo(W, H); ctx.lineTo(W, 700); ctx.lineTo(540, H); ctx.closePath(); ctx.fill();
    ctx.restore();
    var shift = (t * 15) % 34;
    ctx.fillStyle = "rgba(13,13,13,0.13)";
    for (y = 20 - 34 + shift; y < H; y += 34) {
      for (x = ((Math.round(y / 34) % 2) ? 22 : 39); x < W; x += 34) {
        ctx.beginPath(); ctx.arc(x, y, 3.2, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.fillStyle = "rgba(200,31,30,0.20)";
    for (y = 36 + shift * 0.5; y < 320; y += 52) {
      for (x = 24; x < 300; x += 52) { ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill(); }
    }

    // Panel utama + bingkai tinta tebal
    ctx.fillStyle = INK; ctx.fillRect(30, 38, W - 60, H - 76);
    ctx.fillStyle = "#FFFDF2";
    ctx.strokeStyle = INK; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.rect(22, 30, W - 60, H - 76); ctx.fill(); ctx.stroke();
    ctx.save();
    ctx.beginPath(); ctx.rect(26, 34, W - 68, H - 84); ctx.clip();
    ctx.fillStyle = "rgba(13,13,13,0.07)";
    for (y = 48 + shift; y < H - 40; y += 30) {
      for (x = ((Math.round(y / 30) % 2) ? 40 : 55); x < W - 30; x += 30) {
        ctx.beginPath(); ctx.arc(x, y, 2.6, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
    ctx.textAlign = "center"; ctx.textBaseline = "middle";

    /* --- ZONA LOGO (48-176): pita navy sendiri, logo jatuh bounce --- */
    var lgP = easeOutBounce(seg(t, 0, 0.52));
    var bandY = 48 - (1 - lgP) * 190;
    comicPanel(ctx, 128, bandY, 464, 124, NAVY, -0.02, 9);
    // selotip komik di sudut pita
    ctx.save();
    ctx.translate(164, bandY + 4); ctx.rotate(-0.5);
    ctx.fillStyle = "rgba(235,195,75,0.85)"; ctx.fillRect(-34, -9, 68, 18);
    ctx.restore();
    ctx.save();
    ctx.translate(556, bandY + 6); ctx.rotate(0.45);
    ctx.fillStyle = "rgba(235,195,75,0.85)"; ctx.fillRect(-34, -9, 68, 18);
    ctx.restore();
    if (imgLogo) {
      var lh = 110, lw = lh * (imgLogo.width / imgLogo.height);
      ctx.save();
      ctx.translate(W / 2, bandY + 62);
      ctx.rotate(-0.02);
      ctx.drawImage(imgLogo, -lw / 2, -lh / 2, lw, lh);
      var shine = seg(t, 0.8, 1.3);
      if (shine > 0 && shine < 1) {
        ctx.save();
        ctx.beginPath(); ctx.rect(-lw / 2, -lh / 2, lw, lh); ctx.clip();
        ctx.globalCompositeOperation = "source-atop";
        var sx = -lw / 2 + shine * lw * 1.3;
        var grad2 = ctx.createLinearGradient(sx - 50, 0, sx + 50, 0);
        grad2.addColorStop(0, "rgba(255,255,255,0)");
        grad2.addColorStop(0.5, "rgba(255,255,255,0.4)");
        grad2.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = grad2;
        ctx.fillRect(-lw / 2, -lh / 2, lw, lh);
        ctx.restore();
      }
      ctx.restore();
    }

    /* --- PANGGUNG (196-566): starburst + kucing --- */
    // garis tanah komik
    ctx.save();
    ctx.strokeStyle = INK; ctx.lineWidth = 6; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(56, 566); ctx.lineTo(664, 566); ctx.stroke();
    ctx.lineWidth = 3.5;
    for (x = 70; x < 660; x += 34) {
      ctx.beginPath(); ctx.moveTo(x, 572); ctx.lineTo(x - 9, 582); ctx.stroke();
    }
    ctx.restore();

    // Confetti ledakan bentuk komik beroutline
    for (i = 0; i < P.burst.length; i++) {
      var b = P.burst[i];
      var bt = t - BURST_T - b.delay;
      if (bt < 0) continue;
      var drag = 1 - Math.exp(-bt * 1.6);
      var bx = BURST_X + b.vx * drag / 1.6;
      var by = BURST_Y + b.vy * drag / 1.6 + 250 * bt * bt;
      if (by > 566) continue;
      ctx.save();
      ctx.globalAlpha = bt < 2.0 ? 1 : Math.max(0, 1 - (bt - 2.0) / 0.7);
      ctx.translate(bx, by);
      ctx.rotate(b.rot + bt * b.rotSpeed);
      ctx.scale(Math.abs(Math.sin(bt * b.flutter + b.phase)) * 0.8 + 0.2, 1);
      drawConfettiShape(ctx, b.shape, b.size, b.color);
      ctx.restore();
    }
    // Hujan komik lembut
    if (t > 1.4) {
      for (i = 0; i < P.rain.length; i++) {
        var p = P.rain[i];
        var py = 196 + ((p.y0 + (t - 1.4) * p.speed) % 380);
        var px = 40 + (p.x % (W - 80)) + Math.sin(t * 1.7 + p.sway) * 11;
        ctx.save();
        ctx.globalAlpha = 0.5 + 0.4 * Math.abs(Math.sin(t * 2 + p.sway));
        ctx.translate(px, py);
        ctx.rotate(p.rot + t * p.rotSpeed);
        ctx.scale(Math.abs(Math.sin(t * 3 + p.sway)) * 0.8 + 0.2, 1);
        drawConfettiShape(ctx, p.shape, p.size, p.color);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;

    // Starburst bergerigi: berputar pelan + berdenyut
    var burst = easeOutElastic(seg(t, 0.5, 1.15));
    var pulse = 1 + 0.028 * Math.sin(t * 3.4);
    ctx.save();
    ctx.translate(BURST_X, BURST_Y);
    ctx.rotate(-0.06 + t * 0.05);
    ctx.scale(Math.max(burst * pulse, 0.001), Math.max(burst * pulse, 0.001));
    jaggedBurst(ctx, 7, 7, 178, 0);
    ctx.fillStyle = INK; ctx.fill();
    jaggedBurst(ctx, 0, 0, 178, 0);
    ctx.fillStyle = GOLD; ctx.fill();
    ctx.lineWidth = 7; ctx.strokeStyle = INK; ctx.stroke();
    jaggedBurst(ctx, 0, 0, 128, 0.12);
    ctx.fillStyle = "#F6D878"; ctx.fill();
    ctx.restore();
    // Teks meletup per kata dengan rotasi komik + bayangan keras merah
    ctx.save();
    ctx.translate(BURST_X, BURST_Y);
    ctx.rotate(-0.05);
    drawPopWord(ctx, "DOWNLOAD", -42, t, 0.64, -0.045);
    drawPopWord(ctx, "BERHASIL!", 44, t, 0.82, 0.04);
    ctx.restore();

    // Kilau bintang beroutline sinkron ketukan
    for (i = 0; i < P.sparks.length; i++) {
      var s = P.sparks[i];
      var pop = seg(t, s.beat, s.beat + 0.28);
      var popScale = pop > 0 ? easeOutBack(pop, 2.4) : 0;
      var tw = 0.5 + 0.5 * Math.sin(t * 3.4 + s.phase);
      var r = (s.r * (0.5 + 0.5 * tw)) * Math.max(popScale, t > s.beat + 0.28 ? 0.85 : 0);
      if (r < 0.5) continue;
      ctx.save();
      ctx.globalAlpha = 0.4 + 0.6 * tw;
      ctx.fillStyle = s.color;
      starPath(ctx, s.x, s.y, r, 4, 0.3, s.phase + t * 0.5);
      ctx.fill(); ctx.lineWidth = 2.2; ctx.strokeStyle = INK; ctx.stroke();
      ctx.restore();
    }

    // Kucing masuk meluncur dari kanan lalu berakting
    drawCat(ctx, t, seg(t, 0.8, 1.1));

    /* --- SAPAAN (582-640): cap/stempel masuk --- */
    var stamp = seg(t, 1.6, 1.85);
    if (stamp > 0) {
      var stScale = 1.55 - 0.55 * easeOutCubic(stamp);
      var shake = stamp < 1 ? Math.sin(stamp * 30) * (1 - stamp) * 2.5 : 0;
      comicPanel(ctx, 86, 584, 548, 54, PAPER, 0.012, 7);
      ctx.save();
      ctx.translate(W / 2 + shake, 611);
      ctx.rotate(0.012);
      ctx.scale(stScale, stScale);
      ctx.globalAlpha = clamp01(stamp * 1.6);
      var greet = name ? "Selamat, " + name + "!" : "Skill-nya sudah jadi milikmu!";
      fitFont(ctx, greet, 500, 34, "'Comic Neue', 'Comic Sans MS', sans-serif", "700");
      ctx.fillStyle = INK;
      ctx.fillText(greet, 0, 1);
      ctx.restore();
    }

    /* --- PITA SKILL (656-744): meluncur overshoot, teks auto-fit --- */
    var rib = easeOutBack(seg(t, 1.9, 2.35), 1.25);
    if (rib > 0.01) {
      ctx.font = "56px Bangers, 'Arial Black', sans-serif";
      var lines = wrapText(ctx, skill.toUpperCase(), 520);
      var ribbonH = lines.length * 54 + 26;
      var ribY = 656 + (88 - ribbonH) / 2;
      comicPanel(ctx, 64 - (1 - rib) * 720, ribY, 592, ribbonH, RED, -0.018, 9);
      ctx.save();
      ctx.translate(W / 2 - (1 - rib) * 720, ribY + ribbonH / 2);
      ctx.rotate(-0.018);
      ctx.font = "56px Bangers, 'Arial Black', sans-serif";
      lines.forEach(function (ln, idx) {
        var ly = (idx - (lines.length - 1) / 2) * 54;
        ctx.lineWidth = 7; ctx.strokeStyle = INK; ctx.lineJoin = "round";
        ctx.strokeText(ln, 0, ly);
        ctx.fillStyle = PAPER;
        ctx.fillText(ln, 0, ly);
      });
      ctx.restore();
    }

    /* --- TAGLINE (752-784) --- */
    var tg = easeOutCubic(seg(t, 2.4, 2.75));
    if (tg > 0) {
      ctx.save();
      ctx.globalAlpha = tg;
      ctx.translate(W / 2, 768 + (1 - tg) * 16);
      ctx.font = "32px Bangers, 'Arial Black', sans-serif";
      ctx.lineWidth = 5; ctx.strokeStyle = INK; ctx.lineJoin = "round";
      var tag = "BIKIN VIDEO LIRIK JADI GAMPANG!";
      ctx.strokeText(tag, 0, 0);
      ctx.fillStyle = MAROON;
      ctx.fillText(tag, 0, 0);
      ctx.restore();
    }

    /* --- FOOTER (796-868): band tinta, cap masuk --- */
    var ft = seg(t, 2.6, 2.85);
    if (ft > 0) {
      var ftScale = 1.3 - 0.3 * easeOutCubic(ft);
      ctx.save();
      ctx.translate(W / 2, 832);
      ctx.scale(ftScale, ftScale);
      ctx.globalAlpha = clamp01(ft * 1.5);
      ctx.fillStyle = INK;
      ctx.fillRect(-312, -36, 624, 72);
      ctx.strokeStyle = GOLD; ctx.lineWidth = 3;
      ctx.strokeRect(-312, -36, 624, 72);
      ctx.font = "36px Bangers, 'Arial Black', sans-serif";
      ctx.fillStyle = GOLD;
      ctx.fillText("arvsupply.vercel.app", 0, -11);
      ctx.font = "700 21px 'Comic Neue', 'Comic Sans MS', sans-serif";
      ctx.fillStyle = CREAM;
      ctx.fillText("@arvsupply", 0, 20);
      ctx.restore();
    }
  }

  function drawPopWord(ctx, word, y, t, start, tilt) {
    ctx.font = "76px Bangers, 'Arial Black', sans-serif";
    var widths = [], total = 0, i;
    for (i = 0; i < word.length; i++) {
      var w = ctx.measureText(word[i]).width;
      widths.push(w); total += w;
    }
    var x = -total / 2;
    for (i = 0; i < word.length; i++) {
      var p = seg(t, start + i * 0.035, start + i * 0.035 + 0.3);
      var s = Math.max(easeOutBack(p, 2.6), 0.001);
      ctx.save();
      ctx.translate(x + widths[i] / 2, y + (1 - easeOutCubic(p)) * 16);
      ctx.scale(s, s);
      ctx.rotate(tilt + (1 - easeOutCubic(p)) * (i % 2 ? 0.22 : -0.22));
      ctx.lineWidth = 6; ctx.strokeStyle = PAPER; ctx.lineJoin = "round";
      ctx.strokeText(word[i], 0, 0);
      ctx.fillStyle = RED;
      ctx.fillText(word[i], 3, 3);
      ctx.fillStyle = INK;
      ctx.fillText(word[i], 0, 0);
      ctx.restore();
      x += widths[i];
    }
  }

  /* ---------- suara: chiptune 8-bit + SFX pack ---------- */
  function scheduleCelebAudio(ctx, dest, t0, sfx) {
    var master = ctx.createGain(); master.gain.value = 0.85;
    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 6;
    master.connect(comp); comp.connect(dest);

    function sq(freq, at, dur, vol) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "square"; o.frequency.value = freq;
      g.gain.setValueAtTime(0, t0 + at);
      g.gain.linearRampToValueAtTime(vol || 0.16, t0 + at + 0.008);
      g.gain.setValueAtTime(vol || 0.16, t0 + at + dur * 0.6);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + at + dur);
      o.connect(g); g.connect(master);
      o.start(t0 + at); o.stop(t0 + at + dur + 0.05);
    }
    function tri(freq, at, dur, vol) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "triangle"; o.frequency.value = freq;
      g.gain.setValueAtTime(0, t0 + at);
      g.gain.linearRampToValueAtTime(vol || 0.2, t0 + at + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + at + dur);
      o.connect(g); g.connect(master);
      o.start(t0 + at); o.stop(t0 + at + dur + 0.05);
    }
    var noiseBuf = null;
    function hat(at, vol) {
      if (!noiseBuf) {
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.1, ctx.sampleRate);
        var d = noiseBuf.getChannelData(0);
        for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      var src = ctx.createBufferSource(); src.buffer = noiseBuf;
      var hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 7000;
      var g = ctx.createGain();
      g.gain.setValueAtTime(vol || 0.08, t0 + at);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + at + 0.05);
      src.connect(hp); hp.connect(g); g.connect(master);
      src.start(t0 + at); src.stop(t0 + at + 0.08);
    }
    function playSfx(name, at, vol) {
      if (!sfx || !sfx[name]) return;
      var src = ctx.createBufferSource(); src.buffer = sfx[name];
      var g = ctx.createGain(); g.gain.value = vol == null ? 0.7 : vol;
      src.connect(g); g.connect(master);
      src.start(t0 + at);
    }

    // SFX pack sinkron titik animasi
    playSfx("whoosh", 0.05, 0.55);        // kartu masuk
    playSfx("pop", 0.42, 0.8);            // logo mendarat
    playSfx("sparkle", 1.15, 0.6);        // kilau sesudah arpeggio
    playSfx("chime", 2.05, 0.65);         // pita skill masuk
    playSfx("pop", 3.55, 0.5);            // lompatan kucing
    playSfx("sparkle", 4.15, 0.45);       // kilau akhir

    // Chiptune: koin dua nada
    sq(987.77, 0.60, 0.08, 0.15);         // B5
    sq(1318.51, 0.68, 0.42, 0.15);        // E6
    // Arpeggio naik + bass
    sq(523.25, 0.75, 0.2, 0.13); sq(659.25, 0.87, 0.2, 0.13);
    sq(783.99, 0.99, 0.2, 0.13); sq(1046.5, 1.11, 0.3, 0.14);
    tri(130.81, 0.75, 0.22, 0.2); tri(98.0, 0.99, 0.22, 0.2); tri(130.81, 1.11, 0.3, 0.2);
    hat(0.75); hat(0.99); hat(1.23);
    // Lari level-clear
    var run = [783.99, 880.0, 987.77, 1046.5, 1174.66, 1318.51];
    run.forEach(function (f, i) { sq(f, 1.70 + i * 0.06, 0.14, 0.12); });
    hat(1.70); hat(1.94);
    // Akor penutup
    sq(523.25, 2.55, 1.1, 0.09); sq(659.25, 2.55, 1.1, 0.09);
    sq(783.99, 2.55, 1.1, 0.09); sq(1046.5, 2.55, 1.25, 0.08);
    tri(261.63, 2.55, 1.2, 0.16);
    hat(2.55, 0.1);
    sq(1567.98, 4.15, 0.3, 0.1);          // G6 kilau akhir
    sq(2093.0, 4.3, 0.4, 0.08);           // C7
  }

  function renderAudioBuffer() {
    var sr = 48000;
    var off = new OfflineAudioContext(2, Math.ceil(sr * DUR), sr);
    return decodeSfx(off).then(function (sfx) {
      scheduleCelebAudio(off, off.destination, 0.02, sfx);
      return off.startRendering();
    });
  }

  var liveCtx = null;
  function playLiveAudio() {
    try {
      if (!liveCtx) liveCtx = new (window.AudioContext || window.webkitAudioContext)();
      var ctx = liveCtx;
      return ctx.resume().then(function () {
        return decodeSfx(ctx).then(function (sfx) {
          scheduleCelebAudio(ctx, ctx.destination, ctx.currentTime + 0.05, sfx);
          return true;
        });
      }).catch(function () { return false; });
    } catch (e) { return Promise.resolve(false); }
  }

  /* ---------- jalur 1: WebCodecs → MP4 + AAC ---------- */
  function pickAvcConfig() {
    var codecs = ["avc1.640028", "avc1.64001f", "avc1.4d401f", "avc1.42001f"];
    var i = 0;
    function next() {
      if (i >= codecs.length) return Promise.resolve(null);
      var cfg = { codec: codecs[i++], width: W, height: H, bitrate: 3000000, framerate: FPS, latencyMode: "quality" };
      return VideoEncoder.isConfigSupported(cfg).then(function (r) {
        return r && r.supported ? cfg : next();
      }, next);
    }
    return next();
  }

  function aacSupported() {
    if (typeof AudioEncoder === "undefined" || typeof AudioData === "undefined") return Promise.resolve(false);
    var cfg = { codec: "mp4a.40.2", sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 };
    return AudioEncoder.isConfigSupported(cfg).then(function (r) { return !!(r && r.supported); }, function () { return false; });
  }

  function encodeMp4(skill, name, onProgress) {
    if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined" || typeof Mp4Muxer === "undefined") return Promise.reject(new Error("webcodecs-tidak-ada"));
    return aacSupported().then(function (audioOk) {
      if (!audioOk) throw new Error("aac-tidak-ada-pakai-webm-bersuara");
      return pickAvcConfig().then(function (vcfg) {
        if (!vcfg) throw new Error("h264-tidak-didukung");
        var audioCfg = { codec: "mp4a.40.2", sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 };
        var muxer = new Mp4Muxer.Muxer({
          target: new Mp4Muxer.ArrayBufferTarget(),
          video: { codec: "avc", width: W, height: H },
          audio: { codec: "aac", sampleRate: 48000, numberOfChannels: 2 },
          fastStart: "in-memory"
        });
        var venc = new VideoEncoder({
          output: function (chunk, meta) { muxer.addVideoChunk(chunk, meta); },
          error: function (e) { throw e; }
        });
        venc.configure(vcfg);
        var aenc = new AudioEncoder({
          output: function (chunk, meta) { muxer.addAudioChunk(chunk, meta); },
          error: function (e) { throw e; }
        });
        aenc.configure(audioCfg);
        var canvas = document.createElement("canvas");
        canvas.width = W; canvas.height = H;
        var ctx = canvas.getContext("2d");
        var totalFrames = Math.round(DUR * FPS);
        var frame = 0;
        function encodeAudio() {
          return renderAudioBuffer().then(function (buf) {
            var sr = buf.sampleRate, len = buf.length;
            var chunkLen = 4096;
            for (var off = 0; off < len; off += chunkLen) {
              var n = Math.min(chunkLen, len - off);
              var data = new Float32Array(n * 2);
              var ch0 = buf.getChannelData(0), ch1 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : ch0;
              data.set(ch0.subarray(off, off + n), 0);
              data.set(ch1.subarray(off, off + n), n);
              var ad = new AudioData({
                format: "f32-planar", sampleRate: sr, numberOfFrames: n, numberOfChannels: 2,
                timestamp: Math.round(off / sr * 1e6), data: data
              });
              aenc.encode(ad); ad.close();
            }
            return aenc.flush();
          });
        }
        function step() {
          var batch = 0;
          while (frame < totalFrames && batch < 8) {
            drawScene(ctx, frame / FPS, skill, name);
            var vf = new VideoFrame(canvas, { timestamp: Math.round(frame / FPS * 1e6), duration: Math.round(1e6 / FPS) });
            venc.encode(vf, { keyFrame: frame % 120 === 0 });
            vf.close();
            frame++; batch++;
          }
          if (onProgress) onProgress(frame / totalFrames);
          if (frame < totalFrames) {
            return new Promise(function (r) { setTimeout(r, 0); }).then(step);
          }
          return venc.flush().then(encodeAudio).then(function () {
            muxer.finalize();
            var buf = muxer.target.buffer;
            return { blob: new Blob([buf], { type: "video/mp4" }), type: "mp4", ext: "mp4", audio: true };
          });
        }
        return step();
      });
    });
  }

  /* ---------- jalur 2: MediaRecorder → WebM bersuara ---------- */
  function recordWebm(skill, name, onProgress) {
    if (typeof MediaRecorder === "undefined") return Promise.reject(new Error("mediarecorder-tidak-ada"));
    var canvas = document.createElement("canvas");
    canvas.width = W; canvas.height = H;
    var ctx = canvas.getContext("2d");
    var stream = canvas.captureStream(FPS);
    var actx = null, audioDest = null, audioOk = false;
    try {
      actx = new (window.AudioContext || window.webkitAudioContext)();
      audioDest = actx.createMediaStreamDestination();
      stream.addTrack(audioDest.stream.getAudioTracks()[0]);
      audioOk = true;
    } catch (e) { actx = null; }
    var mimes = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
    var mime = "";
    for (var i = 0; i < mimes.length; i++) {
      if (MediaRecorder.isTypeSupported(mimes[i])) { mime = mimes[i]; break; }
    }
    if (!mime) return Promise.reject(new Error("webm-tidak-didukung"));
    var rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 3000000, audioBitsPerSecond: 128000 });
    var chunks = [];
    rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
    var sfxP = actx ? decodeSfx(actx) : Promise.resolve(null);
    return sfxP.then(function (sfx) {
      return new Promise(function (resolve, reject) {
        rec.onerror = function (e) { reject(e.error || new Error("mediarecorder-gagal")); };
        rec.onstop = function () {
          if (actx) actx.close().catch(function () {});
          resolve({ blob: new Blob(chunks, { type: "video/webm" }), type: "webm", ext: "webm", audio: audioOk });
        };
        var start = performance.now();
        if (actx && audioDest) {
          actx.resume();
          scheduleCelebAudio(actx, audioDest, actx.currentTime + 0.05, sfx);
        }
        rec.start(200);
        (function loop() {
          var t = (performance.now() - start) / 1000;
          drawScene(ctx, Math.min(t, DUR), skill, name);
          if (onProgress) onProgress(Math.min(t / DUR, 1));
          if (t < DUR + 0.15) requestAnimationFrame(loop);
          else rec.stop();
        })();
      });
    });
  }

  /* ---------- jalur 3: PNG statis ---------- */
  function makePng(skill, name) {
    var scale = 1.5;
    var canvas = document.createElement("canvas");
    canvas.width = W * scale; canvas.height = H * scale;
    var ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);
    drawScene(ctx, DUR - 0.05, skill, name);
    return new Promise(function (resolve) {
      canvas.toBlob(function (blob) {
        resolve({ blob: blob, type: "png", ext: "png", audio: false });
      }, "image/png");
    });
  }

  function generateMedia(skill, name, onProgress) {
    var fontsReady = (document.fonts && document.fonts.load)
      ? Promise.race([
          Promise.all([document.fonts.load("64px Bangers"), document.fonts.load("700 44px 'Comic Neue'")]),
          new Promise(function (r) { setTimeout(r, 1200); })
        ]).catch(function () {})
      : Promise.resolve();
    return Promise.all([fontsReady, loadImages(), loadSfxRaw()]).then(function () {
      return encodeMp4(skill, name, onProgress).catch(function () {
        return recordWebm(skill, name, onProgress).catch(function () {
          return makePng(skill, name);
        });
      });
    });
  }

  /* ---------- layar perayaan ---------- */
  var scrim = null, previewRaf = null, previewStart = 0;

  function ensureDom() {
    if (scrim) return scrim;
    scrim = document.createElement("div");
    scrim.className = "celeb-scrim hidden";
    scrim.setAttribute("role", "dialog");
    scrim.setAttribute("aria-modal", "true");
    scrim.setAttribute("aria-labelledby", "celeb-title");
    scrim.innerHTML =
      '<div class="celeb-panel">' +
        '<h3 class="celeb-title" id="celeb-title">Download berhasil! 🎉</h3>' +
        '<p class="celeb-sub">Pamerkan ke sosmed yuk — videonya dibuat langsung di HP kamu.</p>' +
        '<canvas class="celeb-card-canvas" id="celeb-canvas" width="' + W + '" height="' + H + '" aria-label="Pratinjau video perayaan download ARV Supply"></canvas>' +
        '<p class="celeb-progress" id="celeb-progress">Menyiapkan video…</p>' +
        '<div class="celeb-actions">' +
          '<button type="button" class="celeb-btn celeb-btn-primary" id="celeb-share" disabled>Bagikan</button>' +
          '<div class="celeb-btn-row">' +
            '<button type="button" class="celeb-btn" id="celeb-download" disabled>Unduh Video</button>' +
            '<button type="button" class="celeb-btn" id="celeb-copy">Salin Caption</button>' +
          '</div>' +
          '<button type="button" class="celeb-btn celeb-btn-ghost" id="celeb-close">Nanti saja</button>' +
        '</div>' +
        '<p class="celeb-toast" id="celeb-toast" role="status"></p>' +
      '</div>';
    document.body.appendChild(scrim);
    scrim.querySelector("#celeb-close").addEventListener("click", close);
    scrim.addEventListener("click", function (e) { if (e.target === scrim) close(); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && scrim && !scrim.classList.contains("hidden")) close();
    });
    scrim.querySelector("#celeb-download").addEventListener("click", downloadMedia);
    scrim.querySelector("#celeb-copy").addEventListener("click", copyCaption);
    scrim.querySelector("#celeb-share").addEventListener("click", shareMedia);
    return scrim;
  }

  function toast(msg) {
    var t = scrim && scrim.querySelector("#celeb-toast");
    if (t) t.textContent = msg;
  }

  function setProgress(txt) {
    var p = scrim && scrim.querySelector("#celeb-progress");
    if (p) p.textContent = txt;
  }

  function startPreview(skill, name) {
    var canvas = scrim.querySelector("#celeb-canvas");
    var ctx = canvas.getContext("2d");
    previewStart = performance.now();
    cancelAnimationFrame(previewRaf);
    (function loop() {
      if (!scrim || scrim.classList.contains("hidden")) return;
      var t = ((performance.now() - previewStart) / 1000) % (DUR + 1.2);
      drawScene(ctx, Math.min(t, DUR), skill, name);
      previewRaf = requestAnimationFrame(loop);
    })();
  }

  function close() {
    if (!scrim) return;
    cancelAnimationFrame(previewRaf);
    scrim.classList.remove("show");
    setTimeout(function () { scrim.classList.add("hidden"); }, 200);
  }

  function mediaFile() {
    if (!media || !media.blob) return null;
    try {
      return new File([media.blob], "perayaan-arv-supply." + media.ext, { type: media.blob.type });
    } catch (e) { return null; }
  }

  function downloadMedia() {
    if (!media || !media.url) return;
    var a = document.createElement("a");
    a.href = media.url;
    a.download = "perayaan-arv-supply." + media.ext;
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast(media.type === "png" ? "Kartu terunduh — tinggal posting ya!" : "Video terunduh — tinggal posting ya!");
  }

  function copyCaption() {
    var text = caption(currentSkill);
    function ok() { toast("Caption tersalin!"); }
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); ok(); }
      catch (e) { toast("Gagal menyalin — salin manual ya."); }
      ta.remove();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(ok, fallback);
    } else fallback();
  }

  function shareMedia() {
    var file = mediaFile();
    if (file && navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
      navigator.share({
        files: [file],
        title: "Download Berhasil — ARV Supply",
        text: caption(currentSkill)
      }).catch(function (e) {
        if (e && e.name !== "AbortError") downloadMedia();
      });
    } else {
      downloadMedia();
      toast("Browser ini belum mendukung bagikan langsung — file diunduh, tinggal posting ya.");
    }
  }

  function onMediaReady() {
    var shareBtn = scrim.querySelector("#celeb-share");
    var dlBtn = scrim.querySelector("#celeb-download");
    dlBtn.disabled = false;
    dlBtn.textContent = media.type === "png" ? "Unduh Kartu" : "Unduh Video";
    var file = mediaFile();
    var canShareFile = !!(file && navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share);
    shareBtn.style.display = canShareFile ? "" : "none";
    shareBtn.disabled = !canShareFile;
    dlBtn.classList.toggle("celeb-btn-primary", !canShareFile);
    setProgress(media.type === "png"
      ? "Video tidak didukung browser ini — kartu gambar siap dibagikan."
      : "Video siap dibagikan!");
    window.__celebStatus = { path: media.type, size: media.blob ? media.blob.size : 0, audio: !!media.audio, ready: true };
  }

  function showCelebration(detail) {
    var skill = skillName(detail);
    var name = buyerName();
    currentSkill = skill;
    var root = ensureDom();
    toast("");
    setProgress("Menyiapkan video…");
    root.querySelector("#celeb-share").disabled = true;
    root.querySelector("#celeb-download").disabled = true;
    root.classList.remove("hidden");
    requestAnimationFrame(function () { root.classList.add("show"); });
    loadImages().then(function () {
      startPreview(skill, name);
      playLiveAudio(); // jingle live: klik download = interaksi, autoplay aman
    });
    if (generating) return;
    generating = true;
    generateMedia(skill, name, function (p) {
      setProgress("Menyiapkan video… " + Math.round(p * 100) + "%");
    }).then(function (res) {
      generating = false;
      if (media && media.url) URL.revokeObjectURL(media.url);
      media = res;
      media.url = URL.createObjectURL(res.blob);
      onMediaReady();
      var focusBtn = root.querySelector("#celeb-share").style.display !== "none"
        ? root.querySelector("#celeb-share") : root.querySelector("#celeb-download");
      setTimeout(function () { try { focusBtn.focus(); } catch (e) {} }, 200);
    }).catch(function () {
      generating = false;
      setProgress("Gagal menyiapkan video — coba tutup lalu unduh lagi ya.");
    });
  }

  /* ---------- pemicu: sekali per order/skill per sesi ---------- */
  window.addEventListener("arv-downloaded", function (e) {
    var detail = (e && e.detail) || {};
    var key = "arv-celebrated-" + (detail.skill_id || skillName(detail));
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch (err) { /* sessionStorage mati: tetap rayakan */ }
    setTimeout(function () { showCelebration(detail); }, 700);
  });

  // Untuk QC/preview saja (tidak dipakai alur pembeli).
  window.ARVCelebration = {
    show: showCelebration, generateMedia: generateMedia,
    drawScene: drawScene, caption: caption,
    loadImages: loadImages, playLiveAudio: playLiveAudio,
    renderAudioBuffer: renderAudioBuffer,
    getMedia: function () { return media; },
    DUR: DUR, FPS: FPS, W: W, H: H
  };
})();
