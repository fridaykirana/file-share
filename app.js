// Berbagi File — static site + Supabase (Storage + tabel shared_files)
// Etalase publik: pengunjung hanya melihat preview dan mengunduh file skill.
// Unggah HANYA oleh fridaykirana@gmail.com, lewat login Google (Supabase Auth).
// Anon key di bawah ini adalah kunci PUBLIK yang memang dirancang untuk
// disematkan di kode client-side. Jangan taruh service_role key di sini.
// CATATAN: kunci unggah di sisi UI saja tidak cukup — policy RLS Supabase
// harus membatasi INSERT (tabel shared_files dan bucket shared-files)
// ke pengguna terautentikasi fridaykirana@gmail.com agar anon benar-benar
// tidak bisa unggah lewat API langsung.
const SUPABASE_URL = "https://ekqkzxsamvstdxmxqrsf.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVrcWt6eHNhbXZzdGR4bXhxcnNmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY1ODE1MTQsImV4cCI6MjExMjE1NzUxNH0.HzsRv3H9zITEWv4rgTmsqbP0rNAGncqjygnKZBD9ZDE";
const BUCKET = "shared-files";
const MAX_BYTES = 100 * 1024 * 1024; // 100 MB per file
const ADMIN_EMAIL = "fridaykirana@gmail.com";

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const $ = (s) => document.querySelector(s);

// ---------- Statistik sederhana (gratis, Supabase): gerbang dilihat / lolos / download ----------
// Fire-and-forget: gagal kirim pun situs tetap jalan normal, tidak ada yang terasa pengunjung.
function trackStat(event, fileId) {
  try {
    sb.from("site_stats").insert({ event, file_id: fileId || null }).then(() => {}, () => {});
  } catch (e) {}
}

function randomId(len = 12) {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789"; // tanpa huruf/angka yang mirip
  const arr = new Uint32Array(len);
  crypto.getRandomValues(arr);
  return [...arr].map((n) => chars[n % chars.length]).join("");
}

function formatBytes(n) {
  if (n < 1024) return n + " B";
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
  if (n < 1024 * 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + " MB";
  return (n / 1024 / 1024 / 1024).toFixed(2) + " GB";
}

function formatDate(iso) {
  return new Date(iso).toLocaleString("id-ID", {
    day: "numeric", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

function shareUrl(id) {
  return location.origin + "/f/" + id;
}

function publicUrl(path) {
  return SUPABASE_URL + "/storage/v1/object/public/" + BUCKET + "/" + path;
}

async function copyText(text, btn) {
  try {
    await navigator.clipboard.writeText(text);
  } catch (e) {
    const ta = document.createElement("textarea");
    ta.value = text; document.body.appendChild(ta);
    ta.select(); document.execCommand("copy"); ta.remove();
  }
  if (btn) {
    const old = btn.textContent;
    btn.textContent = "✅ Disalin!";
    setTimeout(() => (btn.textContent = old), 2000);
  }
}

// ---------- Auth (hanya Friday yang boleh unggah) ----------
function isAdmin(session) {
  return session && session.user && session.user.email === ADMIN_EMAIL;
}

function updateAuthUI(session) {
  const admin = isAdmin(session);
  $("#upload-view").classList.toggle("hidden", !admin);
  $("#auth-login").classList.toggle("hidden", admin);
  $("#auth-logout").classList.toggle("hidden", !admin);
  const status = $("#auth-status");
  if (admin) {
    status.textContent = "Masuk sebagai " + ADMIN_EMAIL;
  } else if (session && session.user) {
    status.textContent = "Masuk sebagai " + session.user.email + " — akun ini tidak bisa mengunggah.";
  } else {
    status.textContent = "";
  }
}

async function initAuth() {
  const { data } = await sb.auth.getSession();
  updateAuthUI(data.session || null);
  sb.auth.onAuthStateChange((_event, session) => updateAuthUI(session));
}

// ---------- Tampilan unduhan (publik) ----------
function getFileId() {
  const m = location.pathname.match(/^\/f\/([A-Za-z0-9_-]+)/);
  if (m) return m[1];
  return new URLSearchParams(location.search).get("f");
}

// ---------- Halaman detail skill ----------
// Selling points per skill (dipakai halaman detail). Kunci: id /f/ untuk
// skill gratis, slug produk untuk skill berbayar.
const SKILL_POINTS = {
  "lirik-coding-skill": [
    "Video lirik gaya VS Code / TypeScript — kode ngetik sendiri sinkron sama vokal",
    "Huruf pertama pop-up dramatis + glow di kata yang lagi dinyanyiin",
    "Ada autocomplete, diagnostics, dan terminal kayak lagi ngoding beneran",
    "Kamera macro 3D miring + bokeh, bukan slideshow diam",
  ],
  "ui-lirik-skill": [
    "Video lirik gaya UI aplikasi: Lock Screen, Spotify, IG Notes, Calendar, Maps",
    "Tiap baris lirik pindah tampilan aplikasi dengan transisi cross-zoom",
    "Sinkron vokal presisi 10ms — kata nyala pas dinyanyiin",
    "Hasil 9:16 Full HD, cocok buat TikTok & Reels",
  ],
  "t4trdawua38r": [
    "Poster dreamcore melankolis — tipografi berubah tiap kata",
    "Efek dream-blur, halation bloom, dan jendela foto nostalgia",
    "Partikel debu melayang + sinkron vokal 10ms",
    "Hasil 9:16 Full HD, estetik buat TikTok",
  ],
  "tvundsj6fzaa": [
    "Video lirik gaya VS Code — typing sinkron vokal",
    "Efek jedag-jedug & disco di tiap beat",
    "Cocok buat lagu upbeat",
    "Hasil 9:16 Full HD, cocok buat TikTok & Reels",
  ],
  "dynamic-island-wa-lirik": [
    "Lirik muncul kayak notifikasi WhatsApp di Dynamic Island iPhone",
    "Kamera mini-drone 3D mengorbit & nge-zoom ngikutin lirik",
    "Bodi iPhone Pro proporsi asli + Lock Screen & Now Playing",
    "Lirik sinkron vokal presisi 10ms — kata nyala pas dinyanyiin",
    "Bisa custom pakai foto sendiri atau cover lagu",
    "Hasil video 9:16 Full HD 1080×1920, 30fps",
  ],
  "x4p7xavanvi": [
    "Video edit kolase zine/poster 16:9 gaya Tyler the Creator",
    "Kamera 2.5D infinite-canvas — whip-pan, tilt 3D, motion blur",
    "Cut-out otomatis dari foto + kartu ID & kartu Spotify",
    "Sinkron beat + SFX transisi whoosh & pop",
  ],
};

// Isi + tampilkan halaman detail (hero, katalog, tutorial disembunyikan CSS).
function fillDetail({ preview, name, meta, desc, points, paid }) {
  document.body.classList.add("detail-mode");
  $("#download-view").classList.remove("hidden");
  const img = $("#dl-preview");
  const icon = $("#dl-fileicon");
  if (preview) {
    img.src = preview;
    img.hidden = false;
    icon.style.display = "none";
  } else {
    img.hidden = true;
    icon.style.display = "";
  }
  $("#dl-name").textContent = name;
  $("#dl-meta").textContent = meta || "";
  $("#dl-desc").textContent = desc || "";
  $("#dl-points").innerHTML = (points || []).map((p) => "<li>" + escapeHtml(p) + "</li>").join("");
  $("#dl-free").classList.toggle("hidden", !!paid);
  $("#dl-paid").classList.toggle("hidden", !paid);
}

async function showDownload(id) {
  $("#upload-view").classList.add("hidden");
  $("#showcase").classList.add("hidden");
  // Data katalog (preview, nama, deskripsi) dibaca dari kartu di halaman.
  let card = null;
  try {
    const link = document.querySelector('a[href="/f/' + id + '"]');
    card = link ? link.closest(".skill-card") : null;
  } catch (e) {}
  const preview = card ? (card.querySelector(".product-image") || {}).src || "" : "";
  const name = card ? (card.querySelector(".product-name") || {}).textContent || "" : "";
  const desc = card ? (card.querySelector(".product-desc") || {}).textContent || "" : "";
  const { data, error } = await sb
    .from("shared_files").select("*").eq("id", id).single();
  if (error || !data) {
    fillDetail({ name: "File tidak ditemukan 😢", desc: "Tautan mungkin salah atau file sudah dihapus." });
    $("#dl-free").classList.add("hidden");
    return;
  }
  fillDetail({
    preview,
    name: (name || "").trim() || data.file_name,
    meta: formatBytes(data.file_size) + " • Diunggah " + formatDate(data.created_at),
    desc: (desc || "").trim(),
    points: SKILL_POINTS[id] || [],
  });
  const url = publicUrl(data.storage_path) + "?download=" + encodeURIComponent(data.file_name);
  const btn = $("#dl-button");
  btn.href = url;
  btn.setAttribute("download", data.file_name);
  btn.addEventListener("click", () => trackStat("download", id), { once: true });
  $("#dl-copy").onclick = (e) => copyText(shareUrl(id), e.currentTarget);
}

// Halaman detail skill berbayar (?skill=dynamic-island-wa-lirik).
function showPaidDetail() {
  $("#upload-view").classList.add("hidden");
  $("#showcase").classList.add("hidden");
  fillDetail({
    preview: "/dynamic-island-wa-lirik-preview.gif",
    name: "Dynamic Island WA Lirik",
    meta: "6,5 KB • File .MD • Sekali bayar, file jadi milikmu",
    desc: "Video lirik 9:16 gaya notifikasi WhatsApp di Dynamic Island iPhone — bisa custom pake foto sendiri.",
    points: SKILL_POINTS["dynamic-island-wa-lirik"],
    paid: true,
  });
}

// ---------- Unggah (hanya Friday, pakai token sesi login) ----------
function uploadFileXHR(file, path, onProgress) {
  return new Promise(async (resolve, reject) => {
    const { data } = await sb.auth.getSession();
    const token = data.session ? data.session.access_token : SUPABASE_ANON_KEY;
    const xhr = new XMLHttpRequest();
    xhr.open("POST", SUPABASE_URL + "/storage/v1/object/" + BUCKET + "/" + path);
    xhr.setRequestHeader("apikey", SUPABASE_ANON_KEY);
    xhr.setRequestHeader("Authorization", "Bearer " + token);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error("Upload gagal (" + xhr.status + "): " + xhr.responseText));
    };
    xhr.onerror = () => reject(new Error("Koneksi gagal saat mengunggah."));
    xhr.send(file);
  });
}

function addHistory(id, name) {
  try {
    const list = JSON.parse(localStorage.getItem("my-uploads") || "[]");
    list.unshift({ id, name, at: Date.now() });
    localStorage.setItem("my-uploads", JSON.stringify(list.slice(0, 20)));
  } catch (e) { /* abaikan */ }
}

function renderHistory() {
  let list = [];
  try { list = JSON.parse(localStorage.getItem("my-uploads") || "[]"); } catch (e) {}
  if (!list.length) return;
  $("#history").classList.remove("hidden");
  $("#history-list").innerHTML = list
    .map((it) => '<li><a href="' + shareUrl(it.id) + '">' + escapeHtml(it.name) + "</a></li>")
    .join("");
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

async function handleFiles(files) {
  for (const file of files) {
    const item = document.createElement("div");
    item.className = "upload-item";
    item.innerHTML =
      '<div class="row"><span class="name">' + escapeHtml(file.name) + '</span>' +
      '<span class="status">Menyiapkan…</span></div>' +
      '<div class="progress"><div></div></div>';
    $("#upload-list").prepend(item);
    const statusEl = item.querySelector(".status");
    const barEl = item.querySelector(".progress > div");

    if (file.size > MAX_BYTES) {
      statusEl.textContent = "❌ File lebih dari 100 MB.";
      barEl.style.background = "#ef4444";
      continue;
    }
    if (file.size === 0) {
      statusEl.textContent = "❌ File kosong.";
      barEl.style.background = "#ef4444";
      continue;
    }

    const id = randomId();
    const safeName = encodeURIComponent(file.name).replace(/%2F/g, "_");
    const path = id + "/" + safeName;
    try {
      statusEl.textContent = "Mengunggah… 0%";
      await uploadFileXHR(file, path, (pct) => {
        barEl.style.width = pct + "%";
        statusEl.textContent = "Mengunggah… " + pct + "%";
      });
      statusEl.textContent = "Menyimpan…";
      const { error } = await sb.from("shared_files").insert({
        id, file_name: file.name, file_size: file.size,
        mime_type: file.type || "application/octet-stream", storage_path: path,
      });
      if (error) throw new Error(error.message);
      barEl.style.width = "100%";
      statusEl.textContent = "✅ Selesai";
      const link = shareUrl(id);
      const div = document.createElement("div");
      div.className = "share-link";
      div.innerHTML =
        '<input readonly value="' + link + '">' +
        '<button class="btn">📋 Salin</button>' +
        '<a class="btn" href="' + link + '" target="_blank" rel="noopener">Buka</a>';
      div.querySelector("button").onclick = (e) => copyText(link, e.currentTarget);
      div.querySelector("input").onclick = (e) => e.currentTarget.select();
      item.appendChild(div);
      addHistory(id, file.name);
      renderHistory();
    } catch (err) {
      statusEl.textContent = "❌ " + err.message;
      barEl.style.background = "#ef4444";
    }
  }
}

// ---------- Gerbang masuk: follow TikTok dulu ----------
const FOLLOW_KEY = "arv-followed";
function gateUnlocked(admin) {
  try {
    if (localStorage.getItem(FOLLOW_KEY) === "1") return true;
  } catch (e) {}
  return !!admin;
}
function updateGate(admin) {
  const gate = $("#entry-gate");
  if (!gate) return;
  const open = gateUnlocked(admin);
  gate.classList.toggle("hidden", open);
  document.body.classList.toggle("gate-locked", !open);
}
(function initGate() {
  // Gerbang 3 ketukan (tanpa deteksi): Follow -> Sudah follow -> centang -> masuk.
  // Ketukan 1 membuka profil TikTok: Android pakai intent:// (buka aplikasi,
  // fallback ke web kalau aplikasinya tidak ada), iOS pakai skema aplikasi
  // (fallback ke web), sisanya buka tab baru ke profil web.
  const TIKTOK_WEB_URL = "https://www.tiktok.com/@arvsupply";
  function tiktokDeepLink(ua) {
    ua = ua || (typeof navigator !== "undefined" ? navigator.userAgent : "");
    if (/Android/i.test(ua)) {
      return {
        type: "intent",
        url: "intent://www.tiktok.com/@arvsupply#Intent;scheme=https;package=com.zhiliaoapp.musically;S.browser_fallback_url=" + encodeURIComponent(TIKTOK_WEB_URL) + ";end",
      };
    }
    if (/iPhone|iPad|iPod/i.test(ua)) {
      return { type: "scheme", url: "snssdk1233://user/profile/@arvsupply", fallback: TIKTOK_WEB_URL };
    }
    return { type: "web", url: TIKTOK_WEB_URL };
  }
  window.__gateDeepLink = tiktokDeepLink; // dipakai tes lokal
  function openTikTokProfile() {
    const link = tiktokDeepLink();
    if (link.type === "intent") {
      window.location.href = link.url;
    } else if (link.type === "scheme") {
      const iframe = document.createElement("iframe");
      iframe.style.display = "none";
      iframe.src = link.url;
      document.body.appendChild(iframe);
      const t0 = Date.now();
      setTimeout(() => {
        iframe.remove();
        // Kalau aplikasi kebuka, timer ini tertahan saat halaman di-background
        // jadi fallback dilewati; kalau tidak, buka profil web di tab ini.
        if (Date.now() - t0 < 2500) window.location.href = link.fallback;
      }, 1200);
    } else {
      window.open(link.url, "_blank", "noopener");
    }
  }
  const btn = $("#gate-btn");
  const GATE_DELAY_MS = 3000; // jeda setelah ketuk Follow, biar tidak langsung bisa ketuk lewat
  let step = 0;
  let stepAt = 0;
  try {
    step = parseInt(sessionStorage.getItem("arv-gate-step") || "0", 10) || 0;
    stepAt = parseInt(sessionStorage.getItem("arv-gate-step-at") || "0", 10) || 0;
  } catch (e) {}
  function renderStep() {
    if (!btn) return;
    btn.disabled = false;
    if (step === 1) {
      btn.textContent = "Sudah follow";
      btn.classList.remove("primary");
      btn.classList.remove("gate-check");
    } else if (step === 2) {
      btn.textContent = "✓";
      btn.classList.remove("primary");
      btn.classList.add("gate-check");
    } else {
      btn.textContent = "Follow di TikTok ↗";
      btn.classList.add("primary");
      btn.classList.remove("gate-check");
    }
  }
  function renderWaiting() {
    if (!btn) return;
    btn.textContent = "Membuka TikTok…";
    btn.disabled = true;
    btn.classList.remove("primary");
    btn.classList.remove("gate-check");
  }
  function saveStep() {
    try {
      sessionStorage.setItem("arv-gate-step", String(step));
      sessionStorage.setItem("arv-gate-step-at", String(stepAt));
    } catch (e) {}
  }
  function finishStep1() {
    step = 1;
    saveStep();
    renderStep();
  }
  if (btn) {
    // Lanjutan: kalau ketuk Follow sudah lewat 3 detik, langsung tampil Sudah follow.
    if (step === 1 && stepAt) {
      const remaining = GATE_DELAY_MS - (Date.now() - stepAt);
      if (remaining <= 0) renderStep();
      else {
        renderWaiting();
        setTimeout(finishStep1, remaining);
      }
    } else {
      renderStep();
    }
    btn.addEventListener("click", () => {
      if (step === 0) {
        openTikTokProfile();
        step = 1;
        stepAt = Date.now();
        saveStep();
        renderWaiting();
        setTimeout(finishStep1, GATE_DELAY_MS);
      } else if (step === 1) {
        step = 2;
        saveStep();
        renderStep();
      } else {
        try { localStorage.setItem(FOLLOW_KEY, "1"); } catch (e) {}
        try { sessionStorage.removeItem("arv-gate-step"); sessionStorage.removeItem("arv-gate-step-at"); } catch (e) {}
        trackStat("gate_passed");
        updateGate(false);
      }
    });
  }
  updateGate(false);
  // Gerbang dilihat (sekali per sesi browser): pengunjung baru yang belum lolos.
  try {
    if (!gateUnlocked(false) && !sessionStorage.getItem("arv-stat-shown")) {
      sessionStorage.setItem("arv-stat-shown", "1");
      trackStat("gate_shown");
    }
  } catch (e) {}
  sb.auth.getSession().then(({ data }) => {
    if (data && data.session && isAdmin(data.session)) updateGate(true);
  }).catch(() => {});
})();

// ---------- Init ----------
(function init() {
  $("#auth-login").addEventListener("click", () => {
    sb.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: location.origin + "/" },
    });
  });
  $("#auth-logout").addEventListener("click", async () => {
    await sb.auth.signOut();
  });

  const id = getFileId();
  if (id) {
    showDownload(id);
    return;
  }
  const skill = new URLSearchParams(location.search).get("skill");
  if (skill === "dynamic-island-wa-lirik") {
    showPaidDetail();
  }
  renderHistory();
  const dz = $("#dropzone");
  const input = $("#file-input");
  dz.addEventListener("click", (e) => {
    if (e.target.tagName !== "LABEL" && e.target.tagName !== "INPUT") input.click();
  });
  input.addEventListener("change", () => {
    handleFiles([...input.files]);
    input.value = "";
  });
  ["dragenter", "dragover"].forEach((ev) =>
    dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add("drag"); }));
  ["dragleave", "drop"].forEach((ev) =>
    dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove("drag"); }));
  dz.addEventListener("drop", (e) => {
    if (e.dataTransfer.files.length) handleFiles([...e.dataTransfer.files]);
  });
  initAuth();
})();

// ---------- Katalog: cari, filter kategori, favorit ----------
(function initCatalog() {
  const grid = $("#skill-grid");
  if (!grid) return;
  const cards = [...grid.querySelectorAll(".skill-card")];
  const search = $("#skill-search");
  const pills = [...document.querySelectorAll(".pill")];
  const noResults = $("#no-results");
  let activeCat = "semua";

  function applyFilter() {
    const q = (search ? search.value : "").trim().toLowerCase();
    let visible = 0;
    for (const card of cards) {
      const okCat = activeCat === "semua" || card.dataset.cat === activeCat;
      const okText = !q || (card.dataset.name + " " + card.textContent.toLowerCase()).includes(q);
      const show = okCat && okText;
      card.classList.toggle("hidden", !show);
      if (show) visible++;
    }
    if (noResults) noResults.classList.toggle("hidden", visible > 0);
    const count = $("#skill-count");
    if (count) count.textContent = visible + " SKILL";
  }

  if (search) search.addEventListener("input", applyFilter);
  for (const pill of pills) {
    pill.addEventListener("click", () => {
      pills.forEach((p) => p.classList.remove("active"));
      pill.classList.add("active");
      activeCat = pill.dataset.cat;
      applyFilter();
    });
  }
  applyFilter();

  // Favorit disimpan lokal di perangkat pengunjung
  let favs = [];
  try { favs = JSON.parse(localStorage.getItem("arv-fav") || "[]"); } catch (e) {}
  for (const card of cards) {
    const btn = card.querySelector(".bookmark");
    if (!btn) continue;
    if (favs.includes(card.dataset.id)) btn.classList.add("saved");
    btn.addEventListener("click", () => {
      const id = card.dataset.id;
      const i = favs.indexOf(id);
      if (i >= 0) { favs.splice(i, 1); btn.classList.remove("saved"); }
      else { favs.push(id); btn.classList.add("saved"); }
      try { localStorage.setItem("arv-fav", JSON.stringify(favs)); } catch (e) {}
    });
  }
})();

// ---------- Beli skill berbayar (Midtrans Sandbox) ----------
// Alur: klik Beli -> create-payment (Edge Function) -> buka halaman bayar
// Midtrans (QRIS, 15 menit) di tab baru -> polling check-order sampai lunas
// -> paid-download memberi link download sekali pakai. Kembali dari Midtrans
// (callbacks.finish) membawa ?order_id=... sehingga halaman ikut mengecek.
(function initPaidBuy() {
  const FN = SUPABASE_URL + "/functions/v1/";
  const btn = document.querySelector("#btn-beli-dynamic-island");
  const note = document.querySelector("#paid-note-dynamic-island");
  if (!btn) return;
  const PRODUCT = "dynamic-island-wa-lirik";
  const POLL_MS = 3000;
  const POLL_MAX = 300; // 15 menit, sama dengan masa berlaku Snap

  function showNote(html) {
    if (!note) return;
    note.classList.remove("hidden");
    note.innerHTML = html;
  }
  async function api(path, opts) {
    const res = await fetch(FN + path, {
      method: (opts && opts.method) || "GET",
      headers: { apikey: SUPABASE_ANON_KEY, "Content-Type": "application/json" },
      body: opts && opts.body,
    });
    return res.json().catch(() => ({}));
  }
  function resetBuyButton() {
    btn.disabled = false;
    btn.textContent = "Beli — Rp5.000";
  }
  async function poll(orderId) {
    for (let i = 0; i < POLL_MAX; i++) {
      await new Promise((r) => setTimeout(r, POLL_MS));
      let st = {};
      try { st = await api("check-order?order_id=" + encodeURIComponent(orderId)); } catch (e) {}
      if (st.status === "paid" && st.download_token) {
        let dl = {};
        try { dl = await api("paid-download?token=" + encodeURIComponent(st.download_token)); } catch (e) {}
        if (dl.url) {
          try { trackStat("download", PRODUCT); } catch (e) {}
          showNote('Pembayaran berhasil! 🎉 <a href="' + dl.url + '" download>Download skill-nya di sini</a> (link sekali pakai, berlaku 2 menit).');
          btn.textContent = "✅ Sudah dibeli";
          btn.disabled = true;
          return true;
        }
        showNote("Pembayaran lunas, tapi link download gagal dibuat. Coba muat ulang halaman ini.");
        resetBuyButton();
        return false;
      }
      if (["denied", "cancelled", "expired", "failed"].includes(st.status)) {
        showNote("Pembayaran " + st.status + ". Silakan coba beli lagi.");
        resetBuyButton();
        return false;
      }
    }
    showNote("Waktu pengecekan habis. Kalau sudah bayar, muat ulang halaman ini — link download muncul otomatis.");
    resetBuyButton();
    return false;
  }
  // Kembali dari Midtrans harus balik ke halaman ini (bawa ?skill= kalau ada).
  const fu = new URLSearchParams(location.search);
  fu.set("paid", "1");
  const finishUrl = location.origin + location.pathname + "?" + fu.toString();
  btn.addEventListener("click", async () => {
    btn.disabled = true;
    btn.textContent = "Membuat pembayaran…";
    let data = {};
    try {
      data = await api("create-payment", {
        method: "POST",
        body: JSON.stringify({ product: PRODUCT, finish_url: finishUrl }),
      });
    } catch (e) {}
    if (!data.redirect_url || !data.order_id) {
      showNote("Gagal membuat pembayaran, coba lagi sebentar.");
      resetBuyButton();
      return;
    }
    try { sessionStorage.setItem("arv-paid-order", data.order_id); } catch (e) {}
    showNote("Selesaikan pembayaran di tab Midtrans (QRIS, 15 menit), lalu kembali ke sini — link download muncul otomatis.");
    window.open(data.redirect_url, "_blank", "noopener");
    btn.textContent = "Menunggu pembayaran…";
    poll(data.order_id);
  });
  // Kembali dari Midtrans: finish redirect membawa ?order_id=...
  const params = new URLSearchParams(location.search);
  const retOrder = params.get("order_id");
  let saved = null;
  try { saved = sessionStorage.getItem("arv-paid-order"); } catch (e) {}
  const toCheck = retOrder || (params.get("paid") ? saved : null);
  if (toCheck) {
    showNote("Memeriksa pembayaran…");
    btn.disabled = true;
    btn.textContent = "Memeriksa pembayaran…";
    poll(toCheck);
  }
})();

(function initTutorialToggle() {
  const btn = $("#btn-lihat-semua");
  const extra = $("#tutor-extra");
  if (!btn || !extra) return;
  function openList() {
    extra.classList.remove("hidden");
    btn.textContent = "Tutup tutorial ↑";
  }
  btn.addEventListener("click", () => {
    if (extra.classList.contains("hidden")) { openList(); }
    else { extra.classList.add("hidden"); btn.textContent = "Lihat tutorial lengkap ↓"; }
  });
  // Tombol "Lihat Tutorial" di tiap kartu: buka daftar dulu, baru loncat ke tutorialnya
  document.querySelectorAll(".btn-tutor").forEach((b) => {
    b.addEventListener("click", openList);
  });
})();
