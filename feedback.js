// ===== Feedback ARV Supply (preview) =====
// Dua tahap (bos 13 Des 2026):
//  Tahap 1 — sesudah download berhasil: bintang untuk proses download &
//            panduan install + pesan opsional. Skill terpilih otomatis.
//  Tahap 2 — pengalaman memakai skill: dari tombol melayang atau tautan
//            email tindak lanjut (?feedback=2&skill=<id>). Testimoni publik
//            utamanya dari tahap ini (bos memilih di dashboard).
(function () {
  "use strict";
  var SUPABASE_URL = "https://ekqkzxsamvstdxmxqrsf.supabase.co";
  var ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVrcWt6eHNhbXZzdGR4bXhxcnNmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY1ODE1MTQsImV4cCI6MjExMjE1NzUxNH0.HzsRv3H9zITEWv4rgTmsqbP0rNAGncqjygnKZBD9ZDE";
  var RATE_LABELS_1 = ["", "Banyak kendala", "Agak ribet", "Lumayan lancar", "Lancar!", "Mulus banget!"];
  var RATE_LABELS_2 = ["", "Kecewa", "Kurang oke", "Biasa aja", "Bagus!", "Mantap banget!"];

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function rpc(name, payload) {
    return fetch(SUPABASE_URL + "/rest/v1/rpc/" + name, {
      method: "POST",
      headers: { apikey: ANON, Authorization: "Bearer " + ANON, "Content-Type": "application/json" },
      body: JSON.stringify(payload || {}),
    }).then(function (r) { return r.json().catch(function () { return null; }); });
  }

  var sheet = $("fb-sheet"), scrim = $("fb-scrim"), fab = $("fb-fab");
  if (!sheet || !fab) return;

  var stage = 2;         // tahap form yang sedang terbuka
  var source = "fab";    // fab | post-download | email
  var rating = 0;
  var skillList = [];    // {id, title}
  var preselectSkill = null;

  /* ---------- daftar skill untuk pilihan ---------- */
  var skillsPromise = null;
  function loadSkills() {
    if (skillsPromise) return skillsPromise;
    skillsPromise = fetch(SUPABASE_URL + "/rest/v1/shared_files?select=id,title&visible=eq.true&order=title.asc", {
      headers: { apikey: ANON, Authorization: "Bearer " + ANON },
    }).then(function (r) { return r.json(); }).then(function (rows) {
      if (Array.isArray(rows)) skillList = rows;
      fillSkillSelect();
    }).catch(function () { fillSkillSelect(); });
    return skillsPromise;
  }
  // Parameter tautan email bisa berupa slug pendek (mis. "lirik-coding")
  // sedangkan id katalog "lirik-coding-skill" — cocokkan bertahap supaya
  // pra-pilih tidak jatuh ke dropdown kosong.
  function resolveSkillId(raw) {
    if (!raw) return "";
    var i;
    for (i = 0; i < skillList.length; i++) if (skillList[i].id === raw) return raw;
    for (i = 0; i < skillList.length; i++) if (skillList[i].id === raw + "-skill") return skillList[i].id;
    for (i = 0; i < skillList.length; i++) if (skillList[i].id.indexOf(raw) === 0) return skillList[i].id;
    var slug = String(raw).toLowerCase().replace(/[^a-z0-9]+/g, "-");
    for (i = 0; i < skillList.length; i++) {
      var t = String(skillList[i].title || "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
      if (t === slug || t.indexOf(slug) === 0) return skillList[i].id;
    }
    return "";
  }
  function fillSkillSelect() {
    var sel = $("fb-skill");
    if (!sel) return;
    var resolved = resolveSkillId(preselectSkill);
    if (resolved) preselectSkill = resolved;
    var cur = resolved || sel.value || "";
    sel.innerHTML = skillList.map(function (s) {
      return '<option value="' + esc(s.id) + '">' + esc(s.title) + "</option>";
    }).join("") + '<option value="">Skill lain</option>';
    if (cur) sel.value = cur;
    updateChip();
  }
  function skillTitle(id) {
    for (var i = 0; i < skillList.length; i++) if (skillList[i].id === id) return skillList[i].title;
    return "";
  }
  function updateChip() {
    var chip = $("fb-skill-chip"), sel = $("fb-skill");
    if (!chip || !sel) return;
    var t = skillTitle(sel.value);
    chip.textContent = t ? "Skill: " + t : "";
    chip.style.display = t ? "" : "none";
  }

  /* ---------- bintang ---------- */
  var rateEl = $("fb-rate"), rateLbl = $("fb-rate-lbl"), starBtns = [];
  for (var i = 1; i <= 5; i++) {
    (function (n) {
      var b = document.createElement("button");
      b.type = "button"; b.textContent = "★";
      b.setAttribute("aria-label", n + " bintang");
      b.addEventListener("click", function () { setRating(n); });
      rateEl.appendChild(b); starBtns.push(b);
    })(i);
  }
  function setRating(n) {
    rating = n;
    starBtns.forEach(function (b, idx) { b.classList.toggle("lit", idx < n); });
    rateLbl.textContent = (stage === 1 ? RATE_LABELS_1 : RATE_LABELS_2)[n] || "Ketuk bintang untuk menilai";
    hideErr();
  }

  /* ---------- buka/tutup sheet per tahap ---------- */
  function openSheet(st, src, skillId) {
    stage = st === 1 ? 1 : 2;
    source = src || (stage === 1 ? "post-download" : "fab");
    if (skillId) preselectSkill = skillId;
    fillSkillSelect();
    // Katalog mungkin belum termuat saat sheet dibuka (tautan email):
    // isi ulang pilihan begitu daftar skill tiba supaya pra-pilih nempel.
    loadSkills();

    if (stage === 1) {
      $("fb-title").textContent = "Download-nya lancar?";
      $("fb-hint").textContent = "Baru saja download skill-nya — bantu kami cek prosesnya. Masukanmu masuk privat ke penjual.";
      $("fb-rate-q").textContent = "Download & panduan install-nya lancar?";
      $("fb-msg-label").innerHTML = "Ada yang bikin bingung? <span>(opsional)</span>";
      $("fb-msg").placeholder = "Mis. bingung di langkah install, atau link-nya cepat kadaluarsa…";
      $("fb-name-wrap").style.display = "none";
    } else {
      $("fb-title").textContent = "Gimana hasil video pertamamu?";
      $("fb-hint").textContent = "Ceritakan pengalamanmu pakai skill ini. Masukanmu masuk privat ke penjual; kalau ditampilkan jadi testimoni, namamu ikut tampil.";
      $("fb-rate-q").textContent = "Nilai skill-nya";
      $("fb-msg-label").innerHTML = "Masukanmu";
      $("fb-msg").placeholder = "Ceritakan pengalamanmu pakai skill ini…";
      $("fb-name-wrap").style.display = "";
    }
    setRating(0); rating = 0;
    starBtns.forEach(function (b) { b.classList.remove("lit"); });
    rateLbl.textContent = "Ketuk bintang untuk menilai";
    $("fb-msg").value = ""; $("fb-name").value = "";
    hideErr();
    $("fb-form").hidden = false; $("fb-thanks").hidden = true;
    sheet.classList.add("on"); scrim.classList.add("on");
  }
  function closeSheet() {
    sheet.classList.remove("on"); scrim.classList.remove("on");
  }
  fab.addEventListener("click", function () { openSheet(2, "fab", currentDetailSkill()); });
  scrim.addEventListener("click", closeSheet);
  $("fb-cancel").addEventListener("click", closeSheet);
  $("fb-close-thanks").addEventListener("click", closeSheet);
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeSheet(); });
  $("fb-skill").addEventListener("change", updateChip);
  $("fb-msg").addEventListener("input", hideErr);

  function currentDetailSkill() {
    var m = location.pathname.match(/\/f\/([^/?#]+)/);
    return m ? decodeURIComponent(m[1]) : null;
  }

  /* ---------- kirim ---------- */
  var err = $("fb-err");
  function showErr(m) { err.textContent = m; err.classList.add("on"); }
  function hideErr() { err.classList.remove("on"); }

  $("fb-send").addEventListener("click", function () {
    var msg = $("fb-msg").value.trim();
    if (!rating) { showErr("Pilih bintangnya dulu ya."); return; }
    if (stage === 2 && msg.length < 4) { showErr("Tulis masukannya sedikit ya."); $("fb-msg").focus(); return; }
    var btn = $("fb-send");
    btn.disabled = true; btn.textContent = "Mengirim…";
    rpc("submit_feedback", {
      p_rating: rating,
      p_skill_id: $("fb-skill").value || null,
      p_message: msg,
      p_name: $("fb-name").value.trim(),
      p_source: source,
      p_stage: stage,
    }).then(function (res) {
      btn.disabled = false; btn.textContent = "Kirim Masukan";
      if (res === "ok" || res === "duplicate") {
        $("fb-thanks-text").textContent = stage === 1
          ? "Makasih! Nanti kami tanya lagi gimana hasil video pertamamu."
          : "Sudah masuk ke dashboard penjual. Belum tampil di toko — penjual yang memilih mana yang jadi testimoni.";
        $("fb-form").hidden = true; $("fb-thanks").hidden = false;
      } else if (res === "rate_limited") {
        showErr("Terlalu sering mengirim. Coba lagi nanti ya.");
      } else {
        showErr("Gagal mengirim. Coba lagi ya.");
      }
    }).catch(function () {
      btn.disabled = false; btn.textContent = "Kirim Masukan";
      showErr("Gagal mengirim. Cek koneksimu lalu coba lagi.");
    });
  });

  /* ---------- undangan tahap 1 sesudah download ---------- */
  var inviteShownFor = {};
  function showInvite(skillId, anchorEl) {
    var key = skillId || "umum";
    if (inviteShownFor[key]) return;
    inviteShownFor[key] = true;
    var freeBtn = $("btn-free-download");
    var host = anchorEl || document.querySelector(".dl-row") ||
      (freeBtn ? freeBtn.parentElement : null) || $("fb-invite-host");
    if (!host) { openSheet(1, "post-download", skillId); return; }
    var box = document.createElement("div");
    box.className = "fb-invite";
    box.innerHTML =
      "<b>Sudah terunduh 🎉</b>" +
      "<p>Download &amp; panduan install-nya lancar? Kasih bintang sebentar, bantu kami perbaiki prosesnya.</p>" +
      '<button type="button" class="fb-invite-btn">Kasih Masukan</button>' +
      '<button type="button" class="fb-invite-skip">Nanti aja</button>';
    host.insertAdjacentElement("afterend", box);
    box.querySelector(".fb-invite-btn").addEventListener("click", function () {
      box.remove();
      openSheet(1, "post-download", skillId);
    });
    box.querySelector(".fb-invite-skip").addEventListener("click", function () { box.remove(); });
  }

  // Sinyal dari app.js: download gratis berhasil dimulai.
  window.addEventListener("arv-downloaded", function (e) {
    var d = (e && e.detail) || {};
    setTimeout(function () { showInvite(d.skill_id || currentDetailSkill(), null); }, 1200);
  });
  // Download berbayar: klik #dl-link = file mulai terunduh.
  document.addEventListener("click", function (e) {
    var t = e.target;
    if (t && (t.id === "dl-link" || (t.closest && t.closest("#dl-link")))) {
      var row = document.querySelector(".dl-row");
      setTimeout(function () { showInvite(currentDetailSkill(), row); }, 1200);
    }
  }, true);

  /* ---------- testimoni publik ---------- */
  function starsHTML(n) {
    var s = "";
    for (var i = 1; i <= 5; i++) s += '<span class="' + (i <= n ? "" : "off") + '">★</span>';
    return s;
  }
  function loadTestimonials() {
    rpc("get_testimonials", {}).then(function (rows) {
      var sec = $("fb-testi-section");
      if (!sec || !Array.isArray(rows) || !rows.length) return;
      // Ringkasan menghitung semua testimoni yang ditampilkan bos; kartu
      // kutipan hanya untuk ulasan BERISI (bos 15 Des 2026) — ulasan
      // remeh/kosong ("Lirik", "Hihuu") tidak dipajang sebagai kartu.
      var avg = rows.reduce(function (a, r) { return a + (r.rating || 0); }, 0) / rows.length;
      $("fb-testi-agg").innerHTML =
        '<span class="fb-st">★</span> ' + avg.toFixed(1).replace(".", ",") + " dari " + rows.length + " ulasan pembeli";
      var cards = rows.filter(function (r) {
        return String(r.message || "").trim().length >= 20;
      });
      $("fb-testi-grid").innerHTML = cards.length ? cards.map(function (r, i) {
        var skill = r.skill_title || "Skill ARV";
        var named = r.buyer_name && r.buyer_name !== "Pembeli";
        return '<article class="fb-testi fb-testi-' + (i % 3) + '">' +
          '<div class="fb-stars">' + starsHTML(r.rating || 0) + "</div>" +
          '<p class="fb-quote">“' + esc(String(r.message).trim()) + "”</p>" +
          '<div class="fb-who"><div class="fb-ava">' + esc(skill.charAt(0).toUpperCase()) + "</div>" +
          '<div class="fb-who-main"><b>' + esc(skill) + "</b>" +
          "<small>" + (named ? esc(r.buyer_name) + " · " : "") + "Pembeli terverifikasi</small></div>" +
          '<span class="fb-verified">✓</span></div></article>';
      }).join("") :
        '<p class="fb-testi-empty">Ulasan tertulis dari pembeli akan tampil di sini.</p>';
      sec.hidden = false;
    }).catch(function () {});
  }

  /* ---------- mulai ---------- */
  loadSkills();
  loadTestimonials();

  // Tautan email tahap 2: ?feedback=2&skill=<id>
  var qs = new URLSearchParams(location.search);
  if (qs.get("feedback") === "2") {
    var sk = qs.get("skill");
    setTimeout(function () { openSheet(2, "email", sk); }, 600);
  }
})();
