// Berbagi File — static site + Supabase (Storage + tabel shared_files)
// Etalase publik: pengunjung hanya melihat preview dan mengunduh file skill.
// Katalog dirender otomatis dari tabel shared_files (baris visible=true),
// jadi skill yang diunggah lewat form admin langsung muncul tanpa deploy.
// Unggah HANYA oleh admin (fridaykirana@gmail.com & sayfuddd@gmail.com),
// lewat login Google (Supabase Auth).
// Anon key di bawah ini adalah kunci PUBLIK yang memang dirancang untuk
// disematkan di kode client-side. Jangan taruh service_role key di sini.
// CATATAN: kunci unggah di sisi UI saja tidak cukup — policy RLS Supabase
// harus membatasi INSERT (tabel shared_files dan bucket shared-files)
// ke pengguna terautentikasi admin agar anon benar-benar
// tidak bisa unggah lewat API langsung.
const SUPABASE_URL = "https://ekqkzxsamvstdxmxqrsf.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVrcWt6eHNhbXZzdGR4bXhxcnNmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY1ODE1MTQsImV4cCI6MjExMjE1NzUxNH0.HzsRv3H9zITEWv4rgTmsqbP0rNAGncqjygnKZBD9ZDE";
const BUCKET = "shared-files";
const MAX_BYTES = 100 * 1024 * 1024; // 100 MB per file
const MAX_PREVIEW_BYTES = 3 * 1024 * 1024; // preview di atas 3 MB diberi peringatan
const ADMIN_EMAILS = ["fridaykirana@gmail.com", "sayfuddd@gmail.com"];

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const $ = (s) => document.querySelector(s);

// ---------- Statistik sederhana (gratis, Supabase): gerbang download gratis dilihat / lolos / download ----------
// Fire-and-forget: gagal kirim pun situs tetap jalan normal, tidak ada yang terasa pengunjung.
function trackStat(event, fileId) {
  try {
    sb.rpc("record_site_event", { p_event: event, p_file_id: fileId || null }).then(() => {}, () => {});
  } catch (e) {}
}

function randomId(len = 12) {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789"; // tanpa huruf/angka yang mirip
  const arr = new Uint32Array(len);
  crypto.getRandomValues(arr);
  return [...arr].map((n) => chars[n % chars.length]).join("");
}

function formatBytes(n) {
  // Null / bukan angka (baris DB tidak lengkap) jangan jadi "null B".
  if (n == null || isNaN(n)) return "—";
  if (n < 1024) return n + " B";
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
  if (n < 1024 * 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + " MB";
  return (n / 1024 / 1024 / 1024).toFixed(2) + " GB";
}

function formatDate(iso) {
  // Null / tanggal tidak valid jangan jadi "1 Jan 1970" (epoch).
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString("id-ID", {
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

// ---------- Katalog dinamis (dari tabel shared_files) ----------
const CAT_LABELS = { "video-lirik": "Video Lirik", "mixed-media": "Mixed Media", "iklan-produk": "Iklan Produk" };
function catLabel(slug) {
  if (CAT_LABELS[slug]) return CAT_LABELS[slug];
  return String(slug || "").replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
function catSlug(label) {
  return (label || "Video Lirik").trim().toLowerCase().replace(/\s+/g, "-") || "video-lirik";
}
// Kategori di form upload/edit: <select> (bisa diklik, jalan di iOS —
// datalist <input list> panahnya tidak bisa diklik di Safari iPhone) +
// opsi "＋ Kategori baru…" yang memunculkan kolom ketik sendiri.
// readCatValue: kalau pilih "baru", pakai isi kolom ketik; kalau tidak,
// pakai nilai select. bindCatSelect: tampilkan/sembunyikan kolom ketik.
function readCatValue(selectId, customId) {
  const sel = $(selectId);
  if (!sel) return "video-lirik";
  if (sel.value === "__new__") {
    const custom = $(customId);
    return catSlug(custom ? custom.value : "");
  }
  return catSlug(sel.value);
}
function bindCatSelect(selectId, customId) {
  const sel = $(selectId);
  const custom = $(customId);
  if (!sel || !custom) return;
  sel.addEventListener("change", () => {
    const isNew = sel.value === "__new__";
    custom.classList.toggle("hidden", !isNew);
    if (isNew) custom.focus();
  });
}
// Opsi <select> kategori untuk form edit: kategori yang sudah ada +
// kategori baris ini + "＋ Kategori baru…".
function catSelectOptions(currentLabel) {
  const labels = [...new Set(Object.values(ADMIN_ROWS || {}).map((r) => catLabel(r.category || "video-lirik")))];
  if (!labels.includes("Video Lirik")) labels.unshift("Video Lirik");
  if (!labels.includes("Mixed Media")) labels.push("Mixed Media");
  if (currentLabel && !labels.includes(currentLabel)) labels.push(currentLabel);
  return labels.map((l) => '<option value="' + escapeHtml(l) + '"' + (l === currentLabel ? " selected" : "") + '>' + escapeHtml(l) + '</option>').join("") +
    '<option value="__new__">＋ Kategori baru…</option>';
}
// Isi ulang semua <select> kategori dengan kategori yang sudah ada di
// database (supaya kategori baru yang bos buat muncul sebagai pilihan),
// sambil mempertahankan opsi "＋ Kategori baru…" di akhir.
function refreshCatSelects(cats) {
  const labels = [...new Set((cats || []).map((c) => catLabel(c)))];
  if (!labels.includes("Video Lirik")) labels.unshift("Video Lirik");
  if (!labels.includes("Mixed Media")) labels.push("Mixed Media");
  ["#up-cat", "#up-cat-paid"].forEach((id) => {
    const sel = $(id);
    if (!sel) return;
    const cur = sel.value;
    sel.innerHTML = labels.map((l) => '<option value="' + escapeHtml(l) + '"' + (l === catLabel(cur) ? " selected" : "") + '>' + escapeHtml(l) + '</option>').join("") +
      '<option value="__new__">＋ Kategori baru…</option>';
    if (cur === "__new__") sel.value = "__new__";
  });
}
// Kategori yang punya tombol tutorial: Video Lirik dan Mixed Media —
// keduanya dipasang dan dipanggil lewat Gemini (menu Tugas) dengan cara
// yang sama, hanya perintahnya yang beda.
function hasTutorial(cat) {
  return ["video-lirik", "mixed-media"].includes(cat || "video-lirik");
}
// Ukuran file gaya kartu lama: koma desimal Indonesia ("12,5 KB").
function idBytes(n) {
  return formatBytes(n).replace(".", ",");
}
function badgeFor(fileName, mime) {
  const name = (fileName || "").toLowerCase();
  if (name.endsWith(".md") || (mime || "").includes("markdown")) return ".MD";
  if (name.endsWith(".zip") || (mime || "").includes("zip")) return ".ZIP";
  return "";
}

// Baris skill yang sudah dimuat (id -> row), dipakai halaman detail.
let SKILL_ROWS = {};

// Produk berbayar yang sedang dibuka di halaman detail (id baris DB) — dipakai tombol Beli.
let currentPaidProduct = null;
let currentPaidPrice = 5000;

// Harga rupiah gaya bos: R besar, p kecil, titik setelah Rp, angka polos
// tanpa pemisah ribuan: 5000 -> "Rp.5000", 0 -> "Rp.0".
function formatRp(n) {
  const v = Math.round(Number(n) || 0);
  return "Rp." + String(v);
}

// Confetti rayakan bayar sukses — kanvas sekali pakai, warna brand ARV, tanpa
// library (bos 2026-12-09 19:50 WIB: komik retro, rame, playful, atraktif).
// Hanya dipanggil saat pembayaran terverifikasi LANGSUNG (bukan refresh/pulih).
// Gagal = hiasan saja, pembayaran tetap jalan.
function fireArvConfetti() {
  try {
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const colors = ["#FFC81A", "#C81F1E", "#0B2A4A", "#F5E9C8", "#FF6A00"];
    const c = document.createElement("canvas");
    c.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:9999";
    document.body.appendChild(c);
    const x = c.getContext("2d");
    const W = (c.width = innerWidth), H = (c.height = innerHeight);
    const ps = [];
    for (let i = 0; i < 130; i++) {
      ps.push({ x: W / 2 + (Math.random() - .5) * W * .5, y: H * .28, vx: (Math.random() - .5) * 11, vy: -Math.random() * 11 - 3, s: Math.random() * 7 + 4, r: Math.random() * Math.PI, vr: (Math.random() - .5) * .3, col: colors[i % colors.length], round: Math.random() < .4 });
    }
    const t0 = performance.now();
    (function tick(t) {
      const el = (t - t0) / 1000;
      x.clearRect(0, 0, W, H);
      let alive = false;
      for (const p of ps) {
        p.vy += .28; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        if (p.y < H + 20) alive = true;
        x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.fillStyle = p.col;
        if (p.round) { x.beginPath(); x.arc(0, 0, p.s / 2, 0, 7); x.fill(); }
        else x.fillRect(-p.s / 2, -p.s / 3, p.s, p.s * .66);
        x.restore();
      }
      if (el < 2.2 && alive) requestAnimationFrame(tick);
      else c.remove();
    })(t0);
  } catch (e) {}
}

// Chip diskon gaya starburst FREE: "80%" dari harga coret. Tanpa harga
// coret (atau coret <= harga) tidak ada chip — hanya harga yang tampil.

// First Sale Intro Iklan Produk: sisa slot + harga dari server
// (first-sale-stock). Default promo; server pay-create yang menegakkan.
const FIRST_SALE_ID = "intro-iklan-produk";
let FIRST_SALE = { remaining: 20, limit: 20, price: 9700, normal_price: 17900 };
function applyFirstSale() {
  const left = FIRST_SALE.remaining;
  document.querySelectorAll("[data-fs-sticker]").forEach((el) => {
    el.textContent = "FIRST SALE · Sisa " + left + "/" + FIRST_SALE.limit;
    el.style.display = left > 0 ? "" : "none";
  });
  document.querySelectorAll("[data-fs-price]").forEach((el) => { el.textContent = formatRp(FIRST_SALE.price); });
  document.querySelectorAll("[data-fs-strike]").forEach((el) => { el.style.display = left > 0 ? "" : "none"; });
  document.querySelectorAll("[data-fs-disc]").forEach((el) => { el.style.display = left > 0 ? "" : "none"; });
  document.querySelectorAll("[data-fs-buy]").forEach((el) => { el.textContent = "Beli — " + formatRp(FIRST_SALE.price); });
  if (currentPaidProduct === FIRST_SALE_ID) {
    currentPaidPrice = FIRST_SALE.price;
    const priceEl = $("#detail-price");
    if (priceEl) priceEl.innerHTML = formatRp(FIRST_SALE.price) +
      (left > 0 ? " <s>" + formatRp(FIRST_SALE.normal_price) + "</s> " + discChip(FIRST_SALE.price, FIRST_SALE.normal_price) +
        ' <span class="first-sale-sticker" data-fs-sticker>FIRST SALE · Sisa ' + left + "/" + FIRST_SALE.limit + "</span>" : "");
    const buyBtn = $("#btn-beli");
    if (buyBtn && !buyBtn.disabled) buyBtn.textContent = "Beli — " + formatRp(FIRST_SALE.price);
  }
}
async function refreshFirstSale() {
  try {
    const r = await fetch(SUPABASE_URL + "/functions/v1/first-sale-stock");
    if (!r.ok) return;
    const d = await r.json();
    if (Number.isInteger(d.remaining)) FIRST_SALE = d;
  } catch (e) {}
  applyFirstSale();
}

// Kuota gratis first-sale Google Translate Macro 3D Lirik (bos 12 Des
// 2026): 20 klaim pertama GRATIS, sesudahnya Rp4.600, coret selalu
// Rp35.000. Sisa kuota dari server (free-quota-stock); slot ditegakkan
// free-download per email. Selama kuota ada, detail membuka alur unduh
// gratis (form nama+email -> gerbang follow); kuota habis -> checkout
// berbayar biasa.
const FREE_QUOTA_ID = "google-translate-macro-3d-lirik";
let FREE_QUOTA = { remaining: 20, limit: 20, price: 0, normal_price: 4600, strike: 35000 };
let currentDetailId = null;
function fqPrice() { return FREE_QUOTA.remaining > 0 ? 0 : FREE_QUOTA.normal_price; }
function applyFreeQuotaDetail() {
  const left = FREE_QUOTA.remaining;
  const priceEl = $("#detail-price");
  if (priceEl) priceEl.innerHTML = formatRp(fqPrice()) + " <s>" + formatRp(FREE_QUOTA.strike) + "</s> " +
    discChip(fqPrice(), FREE_QUOTA.strike) +
    (left > 0 ? ' <span class="first-sale-sticker" data-fq-sticker>FIRST SALE · GRATIS · Sisa ' + left + "/" + FREE_QUOTA.limit + "</span>" : "");
  const paidBlock = $("#dl-paid"), freeBlock = $("#dl-free");
  const buyBtn = $("#btn-beli"), hint = $("#paid-hint"), dlBtn = $("#dl-button");
  if (left > 0) {
    if (paidBlock) paidBlock.classList.remove("hidden");
    if (buyBtn) buyBtn.classList.add("hidden");
    if (hint) hint.hidden = true;
    if (freeBlock) freeBlock.classList.remove("hidden");
    if (dlBtn) {
      dlBtn.textContent = "Beli — Rp.0";
      dlBtn.onclick = () => {
        if (typeof window.showFreeForm === "function") window.showFreeForm(FREE_QUOTA_ID, dlBtn);
        else freeDownload(FREE_QUOTA_ID, dlBtn);
      };
    }
  } else {
    if (freeBlock) freeBlock.classList.add("hidden");
    if (paidBlock) paidBlock.classList.remove("hidden");
    if (buyBtn) { buyBtn.classList.remove("hidden"); if (!buyBtn.disabled) buyBtn.textContent = "Beli — " + formatRp(FREE_QUOTA.normal_price); }
    if (hint) { hint.hidden = false; hint.textContent = "Total bayar = harga + kode unik Rp1–200 — nominal persisnya muncul di kode bayar setelah lanjutkan pembelian. Ada panduan bayar pakai 1 HP."; }
  }
  renderEggSpoiler(fqPrice() === 0 ? "free" : "paid");
}
function applyFreeQuota() {
  const left = FREE_QUOTA.remaining;
  document.querySelectorAll("[data-fq-sticker]").forEach((el) => {
    el.textContent = "FIRST SALE · GRATIS · Sisa " + left + "/" + FREE_QUOTA.limit;
    el.style.display = left > 0 ? "" : "none";
  });
  document.querySelectorAll("[data-fq-price]").forEach((el) => { el.textContent = formatRp(fqPrice()); });
  document.querySelectorAll("[data-fq-disc]").forEach((el) => { el.innerHTML = discChip(fqPrice(), FREE_QUOTA.strike); });
  document.querySelectorAll("[data-fq-buy]").forEach((el) => { el.textContent = "Beli — " + formatRp(fqPrice()); });
  if (currentDetailId === FREE_QUOTA_ID) applyFreeQuotaDetail();
}
async function refreshFreeQuota() {
  try {
    const r = await fetch(SUPABASE_URL + "/functions/v1/free-quota-stock");
    if (!r.ok) return;
    const d = await r.json();
    if (Number.isInteger(d.remaining)) FREE_QUOTA = d;
  } catch (e) {}
  applyFreeQuota();
}
function discChip(price, strike) {
  const p = Number(price) || 0;
  const s = Number(strike) || 0;
  if (!s || s <= p) return "";
  const pct = Math.round((1 - p / s) * 100);
  if (pct <= 0) return "";
  return '<span class="status-chip disc-chip"><i></i>-' + pct + '%</span>';
}

// Media preview kartu: kalau preview berupa GIF, render <video> MP4 yang
// jauh lebih ringan (nama file sama, ekstensi .gif -> .mp4; poster JPG
// frame pertama dari .gif -> -poster.jpg). URL di database TIDAK diubah —
// turunannya dihitung di sini. Kalau file .mp4 gagal dimuat, video
// otomatis diganti <img> GIF aslinya (lihat fallback error di bawah).
// Video TIDAK pakai atribut autoplay: autoplay memaksa browser mengunduh
// SEMUA video sekaligus di awal (diukur: 2,88 MB sebelum scroll); yang
// memutar video hanya IntersectionObserver di bawah, saat kartunya
// terlihat. Perilaku yang dilihat user tetap sama: video berputar saat
// kartunya masuk layar.

// Pratinjau katalog: alamat absolut ke host toko mana pun dinormalkan
// menjadi path relatif, supaya media selalu dimuat dari situs yang
// sedang dibuka (arv.web.id tidak lagi memuat pratinjau dari Vercel).
function normalizePreviewHost(url) {
  return String(url || "").replace(
    /^https?:\/\/(arvsupply\.vercel\.app|arv\.web\.id|arv-supply\.pages\.dev)(?=\/|$)/i,
    ""
  );
}

function mediaForPreview(preview, row) {
  preview = normalizePreviewHost(preview);
  const href = "/f/" + encodeURIComponent(row.id);
  const alt = "Preview " + (row.title || "");
  if (/\.gif(?=[?#]|$)/i.test(preview)) {
    const mp4 = preview.replace(/\.gif(?=[?#]|$)/i, ".mp4");
    const poster = preview.replace(/\.gif(?=[?#]|$)/i, "-poster.jpg");
    return '<a href="' + href + '"><video class="product-image preview-video" src="' + escapeHtml(mp4) +
      '" poster="' + escapeHtml(poster) + '" muted loop playsinline preload="metadata" data-gif="' +
      escapeHtml(preview) + '" aria-label="' + escapeHtml(alt) + '"></video></a>';
  }
  return '<a href="' + href + '"><img class="product-image" src="' + escapeHtml(preview) +
    '" alt="' + escapeHtml(alt) + '" loading="lazy"></a>';
}

// Video preview hanya play saat kartunya terlihat di viewport, pause saat
// keluar — hemat data & baterai di HP. Dipanggil tiap selesai render
// katalog (loadCatalog), karena kartu dibuat ulang tiap muat.
let previewObserver = null;
function observePreviewVideos() {
  if (!("IntersectionObserver" in window)) {
    document.querySelectorAll("video.preview-video").forEach((v) => {
      const p = v.play(); if (p && p.catch) p.catch(() => {});
    });
    return;
  }
  if (!previewObserver) {
    previewObserver = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        const v = en.target;
        if (en.isIntersecting) {
          const p = v.play(); if (p && p.catch) p.catch(() => {});
        } else v.pause();
      });
    }, { rootMargin: "100px" });
  }
  document.querySelectorAll("video.preview-video").forEach((v) => previewObserver.observe(v));
}

// Fallback: kalau .mp4 tidak bisa dimuat (mis. file belum ter-upload),
// ganti videonya dengan <img> GIF aslinya. Error <video> tidak bubble,
// jadi dengarkan di fase capture.
document.addEventListener("error", (e) => {
  const v = e.target;
  if (v && v.tagName === "VIDEO" && (v.classList.contains("preview-video") || v.id === "dl-preview-video") && v.dataset.gif) {
    const img = document.createElement("img");
    img.className = v.id === "dl-preview-video" ? "detail-preview" : "product-image";
    img.src = v.dataset.gif;
    img.alt = v.getAttribute("aria-label") || "";
    img.loading = "lazy";
    v.replaceWith(img);
  }
}, true);

function buildCard(row, num) {
  const el = document.createElement("article");
  el.className = "skill-card";
  el.dataset.name = (row.title || row.file_name || "").toLowerCase();
  el.dataset.cat = row.category || "video-lirik";
  el.dataset.id = row.id;
  // Jumlah terjual (dari kolom DB sold_count, dihitung Edge Function
  // tiap unduhan berhasil). SELALU tampil, termasuk "0 Terjual" bila
  // belum ada yang unduh (bos 12:46 WIB: 'Kalo 0 terjual ya kasih angka
  // juga 0 terjual gitu'). Ditaruh di BARIS SENDIRI di bawah harga
  // (bos 12:45 WIB: 'Taro dibawah harga aja info terjualnya, mepet gapapa').
  const sold = Number(row.sold_count) || 0;
  const soldHtml = '<div class="sold-count">' + sold.toLocaleString("id-ID") + ' Terjual</div>';
  const preview = row.preview_path || "";
  const badge = badgeFor(row.file_name, row.mime_type);
  const media = preview
    ? mediaForPreview(preview, row)
    : '<a href="/f/' + row.id + '"><div class="file-icon">📄</div></a>';
  // (bos 2026-12-09 10:45 WIB: tombol "Lihat Tutorial" dihapus dari kartu — halaman detail + blok tutorial tetap ada)
  // Badge "Custom Foto" dari kolom database custom_foto (diatur lewat
  // centang di form upload/edit admin) — bukan daftar hardcoded lagi.
  const customFoto = row.custom_foto === true
    ? '<span class="custom-foto-badge">Custom Foto</span>' : "";
  // Kartu berbayar: harga + chip diskon % + tombol Beli (bukan Unduh).
  if (row.is_paid) {
    const isFirstSale = row.id === FIRST_SALE_ID;
    const isFreeQuota = row.id === FREE_QUOTA_ID;
    const strike = row.strike_price ? " <s" + (isFirstSale ? " data-fs-strike" : "") + ">" + formatRp(row.strike_price) + "</s>" : "";
    el.innerHTML =
      '<div class="product-image-wrap">' + media +
      (badge ? '<span class="md-badge">' + badge + '</span>' : "") +
      '<button class="bookmark" type="button" aria-label="Simpan ' + escapeHtml(row.title || "") + ' ke favorit">' +
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/></svg>' +
      '</button><span class="card-arrow">↗</span>' + customFoto + (isFirstSale ? '<span class="first-sale-sticker" data-fs-sticker>FIRST SALE · Sisa ' + FIRST_SALE.remaining + '/' + FIRST_SALE.limit + '</span>' : '') + (isFreeQuota ? '<span class="first-sale-sticker" data-fq-sticker>FIRST SALE · GRATIS · Sisa ' + FREE_QUOTA.remaining + '/' + FREE_QUOTA.limit + '</span>' : '') + '</div>' +
      '<div class="product-info">' +
      '<div class="product-meta"><span>' + escapeHtml(catLabel(row.category)) + '</span><span>' + String(num).padStart(2, "0") + '</span></div>' +
      '<a class="product-name" href="/f/' + row.id + '">' + escapeHtml(row.title || row.file_name) + '</a>' +
      '<p class="product-desc' + (isFirstSale ? ' fs-desc' : '') + '">' + escapeHtml(isFirstSale ? "Siapkan 1 foto produkmu (produk apa saja) dan skill ini akan mengubahnya menjadi seperti video iklan profesional!!" : (row.description || "")) + '</p>' +
      '<div class="product-bottom"><span class="product-price">' + (isFirstSale ? '<span data-fs-price>' + formatRp(FIRST_SALE.price) + '</span>' : isFreeQuota ? '<span data-fq-price>' + formatRp(fqPrice()) + '</span>' : formatRp(row.price)) + strike + '</span>' + (isFirstSale ? '<span data-fs-disc>' + discChip(row.price, row.strike_price) + '</span>' : isFreeQuota ? '<span data-fq-disc>' + discChip(fqPrice(), row.strike_price) + '</span>' : discChip(row.price, row.strike_price)) + '</div>' + soldHtml +
      '<a class="btn-beli" ' + (isFirstSale ? 'data-fs-buy ' : isFreeQuota ? 'data-fq-buy ' : '') + 'href="/f/' + row.id + '">Beli — ' + formatRp(isFirstSale ? FIRST_SALE.price : isFreeQuota ? fqPrice() : row.price) + '</a>' +
      '</div>';
    return el;
  }
  el.innerHTML =
    '<div class="product-image-wrap">' + media +
    (badge ? '<span class="md-badge">' + badge + '</span>' : "") +
    '<button class="bookmark" type="button" aria-label="Simpan ' + escapeHtml(row.title || "") + ' ke favorit">' +
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/></svg>' +
    '</button><span class="card-arrow">↗</span>' + customFoto + '</div>' +
    '<div class="product-info">' +
    '<div class="product-meta"><span>' + escapeHtml(catLabel(row.category)) + '</span><span>' + String(num).padStart(2, "0") + '</span></div>' +
    '<a class="product-name" href="/f/' + row.id + '">' + escapeHtml(row.title || row.file_name) + '</a>' +
    '<p class="product-desc">' + escapeHtml(row.description || "") + '</p>' +
    // Kartu gratis: tampilkan HARGA (bukan ukuran file — bos 12:44 WIB:
    // 'size file itu gak penting'). Harga Rp.0 + coret Rp.25000, sama
    // seperti pola kartu berbayar (Rp.5000 coret Rp.25000). Coret 25k
    // disamakan untuk semua skill gratis.
    '<div class="product-bottom"><span class="product-price">' + formatRp(0) + ' <s>' + formatRp(25000) + '</s></span><span class="status-chip"><i></i>FREE</span></div>' + soldHtml +
    '<a class="btn-beli" href="/f/' + row.id + '">Beli — Rp.0</a>' +
    '</div>';
  return el;
}

function renderPills(rows) {
  const wrap = $("#filter-list");
  if (!wrap) return;
  const cats = [...new Set(rows.map((r) => r.category || "video-lirik"))];
  wrap.innerHTML = '<button class="pill active" type="button" data-cat="semua">Semua</button>' +
    cats.map((c) => '<button class="pill" type="button" data-cat="' + escapeHtml(c) + '">' + escapeHtml(catLabel(c)) + '</button>').join("");
}

// Muat katalog dari database lalu render kartu.
async function loadCatalog() {
  const grid = $("#skill-grid");
  if (!grid) return;
  // Katalog publik HANYA memakai visible=true — skill yang
  // disembunyikan dari admin tidak muncul di sini.
  // Urutan katalog (bos 2026-12-09): paling banyak dibeli dulu
  // (sold_count desc), kalau sama yang paling baru dulu (created_at desc).
  const { data, error } = await sb.from("shared_files")
    .select("*").eq("visible", true)
    .order("sold_count", { ascending: false })
    .order("created_at", { ascending: false });
  if (error || !data) return; // gagal muat
  grid.querySelectorAll(".skill-card").forEach((el) => el.remove());
  SKILL_ROWS = {};
  // Stiker BARU! mengikuti skill terbaru (created_at terbesar) — dicari
  // langsung dari data, bukan dari posisi baris lagi. Kartu #1 (paling
  // laris) dapat stiker TERLARIS.
  const newestId = data.length
    ? data.reduce((a, b) => (a.created_at > b.created_at ? a : b), data[0]).id
    : null;
  data.forEach((row, i) => {
    const card = buildCard(row, i + 1);
    if (newestId && row.id === newestId) card.classList.add("is-newest");
    if (i === 0) card.classList.add("is-bestseller");
    grid.appendChild(card);
    SKILL_ROWS[row.id] = row;
  });
  renderPills(data);
  initCatalogUI();
  renderFeatured(data);
  observePreviewVideos();
  refreshFirstSale();
  refreshFreeQuota();
  // Dari halaman detail (hash #tutorial): scroll awal di initTutorialToggle
  // jalan sebelum kartu katalog ter-render, sehingga posisi #tutorial
  // bergeser turun saat kartu muncul (balapan scroll vs render, audit
  // 2026-12-08: mendarat 591px kurang). Scroll ulang setelah katalog
  // selesai dirender supaya mendarat tepat.
  if (location.hash === "#tutorial") {
    const t = document.querySelector("#tutorial");
    if (t) t.scrollIntoView();
  }
}

// Kartu khusus di atas katalog: 2 skill pilihan — paling laris + paling baru,
// ditampilkan miring seperti kipas kartu (bos 2026-12-09, opsi 1: dua-duanya
// kelihatan, tidak disembunyikan). Kartu tetap ada juga di grid bawah supaya
// katalog lengkap (asumsi Friday — bos belum konfirmasi sebaliknya).
// Stiker TERLARIS / BARU! ikut dipasang seperti di grid. Tombol bookmark
// diikat di sini karena initCatalogUI hanya mengikat kartu di #skill-grid.
function renderFeatured(rows) {
  const section = $("#featured"), wrap = $("#featured-grid");
  if (!section || !wrap) return;
  if (!rows || rows.length < 2) { section.hidden = true; return; }
  const best = rows[0];
  const byNew = [...rows].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  const newest = byNew[0];
  // Kalau satu skill yang sama jadi terlaris sekaligus terbaru, slot kedua
  // diisi skill terbaru berikutnya supaya tetap dua kartu.
  const second = newest.id === best.id ? byNew[1] : newest;
  if (!second) { section.hidden = true; return; }
  wrap.innerHTML = "";
  const picks = [
    { row: best, cls: ["is-bestseller", "featured-left"] },
    { row: second, cls: (second.id === newest.id ? ["is-newest"] : []).concat(["featured-right"]) },
  ];
  let favs = [];
  try { favs = JSON.parse(localStorage.getItem("arv-fav") || "[]"); } catch (e) {}
  for (const { row, cls } of picks) {
    const card = buildCard(row, rows.indexOf(row) + 1);
    cls.forEach((c) => card.classList.add(c));
    const btn = card.querySelector(".bookmark");
    if (btn) {
      if (favs.includes(card.dataset.id)) btn.classList.add("saved");
      btn.addEventListener("click", () => {
        const id = card.dataset.id;
        const i = favs.indexOf(id);
        if (i >= 0) { favs.splice(i, 1); btn.classList.remove("saved"); }
        else { favs.push(id); btn.classList.add("saved"); }
        try { localStorage.setItem("arv-fav", JSON.stringify(favs)); } catch (e) {}
      });
    }
    wrap.appendChild(card);
  }
  section.hidden = false;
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

// ---------- Auth (hanya admin yang boleh unggah) ----------
function isAdmin(session) {
  return session && session.user && ADMIN_EMAILS.includes(session.user.email);
}

// Tolak login dari email di luar allowlist: langsung sign out + catat emailnya,
// lalu arahkan ke halaman admin yang menampilkan penolakan. RLS Supabase
// tetap jadi pengaman terakhir kalau ada yang lolos dari UI ini.
function updateAuthUI(session) {
  const admin = isAdmin(session);
  // Link "Admin" di footer SELALU tampil (jangan disembunyikan saat sudah
  // login) — supaya admin yang sedang di halaman utama bisa kembali ke
  // halaman admin. Kalau belum login, link yang sama membuka halaman login.
  const loginBtn = $("#auth-login");
  if (loginBtn) loginBtn.classList.remove("hidden");
  const logoutBtn = $("#auth-logout");
  if (logoutBtn) logoutBtn.classList.toggle("hidden", !admin);
  const status = $("#auth-status");
  if (admin) {
    if (status) status.textContent = "Masuk sebagai " + session.user.email;
  } else if (session && session.user) {
    if (status) status.textContent = "Masuk sebagai " + session.user.email + " — akun ini tidak diizinkan.";
    try { sessionStorage.setItem("arv-rejected-email", session.user.email); } catch (e) {}
    sb.auth.signOut();
    if (!new URLSearchParams(location.search).has("admin")) {
      location.replace("/?admin");
    }
  } else if (status) {
    status.textContent = "";
  }
}

async function initAuth() {
  const { data } = await sb.auth.getSession();
  updateAuthUI(data.session || null);
  sb.auth.onAuthStateChange((_event, session) => updateAuthUI(session));
  return data.session || null;
}

// ---------- Halaman admin (?admin) ----------
// Terpisah dari beranda: tanpa hero/katalog/tutorial. Di bawah form upload
// ada daftar sederhana semua skill yang sudah tayang (info lengkap).
// Baris admin yang sudah dimuat (id -> row), dipakai form edit / hapus / ganti status.
let ADMIN_ROWS = {};

async function loadAdminList() {
  const wrap = $("#admin-list");
  const count = $("#admin-count");
  if (!wrap) return;
  // Muat SEMUA baris (termasuk yang tersembunyi) supaya admin bisa
  // menampilkan lagi skill yang disembunyikan. Katalog publik tetap
  // hanya memakai visible=true (lihat loadCatalog).
  const { data, error } = await sb.from("shared_files")
    .select("*").order("created_at", { ascending: true });
  if (error || !data) {
    wrap.innerHTML = '<p class="muted">Gagal memuat daftar skill.</p>';
    return;
  }
  // Cache baris untuk edit / hapus / ganti status (tanpa fetch ulang).
  ADMIN_ROWS = {};
  data.forEach((r) => { ADMIN_ROWS[r.id] = r; });
  if (count) {
    const visibleRows = data.filter((r) => r.visible !== false);
    const hiddenCount = data.length - visibleRows.length;
    const paidDb = visibleRows.filter((r) => r.is_paid).length;
    const freeDb = visibleRows.length - paidDb;
    count.textContent = visibleRows.length + " skill tayang (" + freeDb + " gratis + " + paidDb + " berbayar)" + (hiddenCount ? " • " + hiddenCount + " tersembunyi" : "");
  }
  wrap.innerHTML = data.map((row, i) => {
    const paidTag = row.is_paid
      ? ' ' + discChip(row.price, row.strike_price) + ' <span class="admin-price">' + formatRp(row.price) + (row.strike_price ? " <s>" + formatRp(row.strike_price) + "</s>" : "") + '</span>'
      : "";
    const fotoTag = row.custom_foto ? ' <span class="admin-tag">📷 Custom Foto</span>' : "";
    const toggleLabel = row.is_paid ? "Jadikan Gratis" : "Jadikan Berbayar";
    const hiddenTag = row.visible === false ? ' <span class="admin-tag hidden-tag">🔒 Tersembunyi</span>' : "";
    const visLabel = row.visible === false ? "👁 Tampilkan" : "🙈 Sembunyikan";
    return '<div class="admin-row' + (row.visible === false ? " is-hidden" : "") + '" data-id="' + escapeHtml(row.id) + '">' +
    '<div class="admin-row-title"><span class="admin-num">' + String(i + 1).padStart(2, "0") + '</span> ' +
    '<a href="/f/' + row.id + '">' + escapeHtml(row.title || row.file_name) + '</a>' + paidTag + fotoTag + hiddenTag + '</div>' +
    '<div class="muted small">' + escapeHtml(catLabel(row.category)) + ' • ' + idBytes(row.file_size) +
    ' • Diunggah ' + formatDate(row.created_at) + '<br>ID: ' + escapeHtml(row.id) +
    ' • File: ' + escapeHtml(row.file_name) + '</div>' +
    '<div class="admin-row-actions">' +
    '<button type="button" class="admin-btn edit" data-act="edit">✏️ Edit</button>' +
    '<button type="button" class="admin-btn toggle" data-act="toggle">' + toggleLabel + '</button>' +
    '<button type="button" class="admin-btn vis" data-act="vis">' + visLabel + '</button>' +
    '<button type="button" class="admin-btn del" data-act="del">🗑 Hapus</button>' +
    '</div>' +
    '<div class="admin-edit-slot"></div>' +
    '</div>';
  }).join("");
  // Isi ulang pilihan kategori di form upload (supaya kategori baru muncul).
  refreshCatSelects(data.map((r) => r.category || "video-lirik"));
}

// ---------- Edit / Hapus / Ganti status skill (halaman admin) ----------

// Ambil path object di bucket shared-files dari preview_path. preview_path
// bisa berupa URL publik penuh, path root situs ("/...gif"), atau kosong.
// Hanya URL publik yang mengarah ke storage yang bisa dihapus.
function previewStoragePath(previewPath) {
  if (!previewPath) return null;
  const prefix = SUPABASE_URL + "/storage/v1/object/public/" + BUCKET + "/";
  if (previewPath.indexOf(prefix) === 0) return previewPath.slice(prefix.length);
  return null;
}

// Hapus satu file dari bucket lewat Storage API (best effort).
async function removeStorageFile(bucket, path) {
  if (!path) return true;
  try {
    const { error } = await sb.storage.from(bucket).remove([path]);
    return !error;
  } catch (e) { return false; }
}

// Tutup form inline di baris ini + batalkan persenjataan tombol hapus.
function closeRowForms(rowEl) {
  const slot = rowEl.querySelector(".admin-edit-slot");
  if (slot) slot.innerHTML = "";
  const del = rowEl.querySelector('[data-act="del"]');
  if (del) { del.classList.remove("armed"); del.textContent = "🗑 Hapus"; }
}

// Buka form edit inline di bawah baris, terisi data skill saat ini.
// Tidak bisa mengubah gratis <-> berbayar (pakai tombol Jadikan Berbayar/Gratis).
function openEditForm(rowEl, row) {
  closeRowForms(rowEl);
  const slot = rowEl.querySelector(".admin-edit-slot");
  if (!slot) return;
  const points = (row.points || []).join("\n");
  const priceFields = row.is_paid
    ? '<label>Harga tayang (Rp) *<input type="number" data-f="price" step="500" value="' + (row.price || "") + '"></label>' +
      '<label>Harga coret (Rp) — opsional<input type="number" data-f="strike" step="500" value="' + (row.strike_price || "") + '"></label>'
    : "";
  slot.innerHTML =
    '<form class="admin-edit">' +
    '<label>Nama skill *<input type="text" data-f="title" maxlength="60" value="' + escapeHtml(row.title || "") + '"></label>' +
    '<label>Deskripsi singkat (1 kalimat) *<input type="text" data-f="desc" maxlength="140" value="' + escapeHtml(row.description || "") + '"></label>' +
    '<label>Kategori<select data-f="cat">' + catSelectOptions(catLabel(row.category)) + '</select>' +
    '<input type="text" data-f="cat-custom" maxlength="30" placeholder="Tulis kategori baru" class="hidden" style="margin-top:6px"></label>' +
    '<label class="check-row"><input type="checkbox" data-f="custom-foto"' + (row.custom_foto ? " checked" : "") + '> Bisa custom pakai foto sendiri</label>' +
    '<label>Kelebihan skill (satu poin satu baris)<textarea data-f="points" rows="3" maxlength="600">' + escapeHtml(points) + '</textarea></label>' +
    '<label>Gambar preview baru (opsional — kosongkan kalau tidak diganti)<input type="file" data-f="preview" accept="image/*"></label>' +
    '<label>File skill baru (opsional — kosongkan kalau tidak diganti)<input type="file" data-f="file" accept=".md,.zip"></label>' +
    priceFields +
    '<div class="admin-edit-actions">' +
    '<button type="submit" class="admin-btn edit">💾 Simpan Perubahan</button>' +
    '<button type="button" class="admin-btn" data-act="cancel-edit">Batal</button>' +
    '</div>' +
    '<p class="admin-edit-status"></p>' +
    '</form>';
  slot.querySelector("form").addEventListener("submit", (e) => submitEditForm(e, rowEl, row));
  // Dropdown kategori di form edit (select + kolom ketik untuk kategori baru).
  const editCatSel = slot.querySelector('[data-f="cat"]');
  const editCatCustom = slot.querySelector('[data-f="cat-custom"]');
  if (editCatSel && editCatCustom) {
    editCatSel.addEventListener("change", () => {
      const isNew = editCatSel.value === "__new__";
      editCatCustom.classList.toggle("hidden", !isNew);
      if (isNew) editCatCustom.focus();
    });
  }
}

async function submitEditForm(e, rowEl, row) {
  e.preventDefault();
  const form = e.target;
  const status = form.querySelector(".admin-edit-status");
  const q = (f) => form.querySelector('[data-f="' + f + '"]');
  const setErr = (msg) => { status.textContent = "❌ " + msg; status.classList.add("err"); };
  const title = q("title").value.trim();
  const desc = q("desc").value.trim();
  const catSel = q("cat");
  const catCustom = q("cat-custom");
  const cat = catSel.value === "__new__" ? catSlug(catCustom ? catCustom.value : "") : catSlug(catSel.value);
  const points = q("points").value.split("\n").map((s) => s.trim()).filter(Boolean);
  const customFoto = q("custom-foto").checked;
  const newPreview = q("preview").files[0] || null;
  const newFile = q("file").files[0] || null;
  let price = row.price, strike = row.strike_price;
  if (row.is_paid) {
    price = parseInt(q("price").value, 10);
    const sv = q("strike").value.trim();
    strike = sv ? parseInt(sv, 10) : null;
    if (!price || price < 1000) { setErr("Harga tayang minimal Rp1.000."); return; }
    if (strike !== null && strike <= price) { setErr("Harga coret harus lebih besar dari harga tayang."); return; }
  }
  if (!title || !desc) { setErr("Nama dan deskripsi wajib diisi."); return; }
  if (newFile) {
    if (!/\.(md|zip)$/i.test(newFile.name)) { setErr("File harus .md atau .zip."); return; }
    if (newFile.size > MAX_BYTES) { setErr("File skill lebih dari 100 MB."); return; }
    if (newFile.size === 0) { setErr("File skill kosong."); return; }
  }
  if (newPreview && newPreview.size > MAX_PREVIEW_BYTES) {
    status.textContent = "⚠️ Preview di atas 3 MB (" + idBytes(newPreview.size) + ") — sebaiknya minta Friday kompres dulu, tapi penyimpanan tetap dilanjutkan.";
    status.classList.remove("err");
  }
  const btn = form.querySelector('[type="submit"]');
  btn.disabled = true;
  status.textContent = "Menyimpan…";
  status.classList.remove("err");
  const bucket = "paid-files"; // semua file skill di bucket privat paid-files
  const oldPreviewPath = previewStoragePath(row.preview_path);
  let previewPath = row.preview_path || null;
  let storagePath = row.storage_path;
  let fileName = row.file_name, fileSize = row.file_size, mimeType = row.mime_type;
  try {
    if (newPreview) {
      const safePrev = encodeURIComponent(newPreview.name).replace(/%2F/g, "_");
      let prevPath = row.id + "/preview-" + safePrev;
      // Nama sama dengan preview lama -> path bentrok (x-upsert: false):
      // beri suffix waktu supaya upload tidak gagal.
      if (oldPreviewPath && prevPath === oldPreviewPath) prevPath = row.id + "/preview-" + Date.now() + "-" + safePrev;
      status.textContent = "Mengunggah preview baru…";
      await uploadFileXHR(newPreview, prevPath, () => {});
      previewPath = publicUrl(prevPath);
    }
    if (newFile) {
      const safeName = encodeURIComponent(newFile.name).replace(/%2F/g, "_");
      let path = row.id + "/" + safeName;
      if (row.storage_path && path === row.storage_path) path = row.id + "/" + Date.now() + "-" + safeName;
      status.textContent = "Mengunggah file skill baru…";
      await uploadFileXHR(newFile, path, () => {}, bucket);
      storagePath = path; fileName = newFile.name; fileSize = newFile.size;
      mimeType = newFile.type || "application/octet-stream";
    }
    const upd = {
      title, description: desc, category: cat,
      points: points.length ? points : null,
      preview_path: previewPath, storage_path: storagePath,
      file_name: fileName, file_size: fileSize, mime_type: mimeType,
      custom_foto: customFoto,
    };
    if (row.is_paid) { upd.price = price; upd.strike_price = strike; }
    const { error } = await sb.from("shared_files").update(upd).eq("id", row.id);
    if (error) throw new Error(error.message);
    // Hapus file lama yang sudah diganti (best effort, hanya kalau path beda).
    if (newPreview && oldPreviewPath && previewPath && previewStoragePath(previewPath) !== oldPreviewPath) {
      await removeStorageFile(BUCKET, oldPreviewPath);
    }
    if (newFile && row.storage_path && row.storage_path !== storagePath) {
      await removeStorageFile(bucket, row.storage_path);
    }
    uploadStatus("✅ '" + escapeHtml(title) + "' sudah diperbarui.");
    await loadAdminList();
    await loadCatalog();
  } catch (err) {
    setErr(err.message);
    btn.disabled = false;
  }
}

// Hapus: klik pertama mempersenjatai ("Yakin hapus?"), klik kedua mengeksekusi.
// Baris DB dihapus dulu supaya katalog langsung bersih, lalu file (best effort).
async function deleteSkill(rowEl, row) {
  const btn = rowEl.querySelector('[data-act="del"]');
  if (!btn) return;
  if (!btn.classList.contains("armed")) {
    document.querySelectorAll(".admin-btn.del.armed").forEach((b) => {
      b.classList.remove("armed"); b.textContent = "🗑 Hapus";
      const c = b.parentElement.querySelector('[data-act="cancel-del"]');
      if (c) c.remove();
    });
    btn.classList.add("armed");
    btn.textContent = "Yakin hapus?";
    // Tombol Batal di sampingnya (batalkan persenjataan).
    if (!rowEl.querySelector('[data-act="cancel-del"]')) {
      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.className = "admin-btn";
      cancel.dataset.act = "cancel-del";
      cancel.textContent = "Batal";
      btn.after(cancel);
    }
    return;
  }
  btn.disabled = true;
  btn.textContent = "Menghapus…";
  const bucket = "paid-files"; // semua file skill di bucket privat paid-files
  const previewPath = previewStoragePath(row.preview_path);
  const { error } = await sb.from("shared_files").delete().eq("id", row.id);
  if (error) {
    uploadStatus("❌ Gagal menghapus '" + escapeHtml(row.title || row.id) + "': " + escapeHtml(error.message), true);
    btn.disabled = false;
    btn.classList.remove("armed");
    btn.textContent = "🗑 Hapus";
    const c = rowEl.querySelector('[data-act="cancel-del"]');
    if (c) c.remove();
    return;
  }
  const warns = [];
  if (!(await removeStorageFile(bucket, row.storage_path))) warns.push("file skill lama gagal dihapus dari storage");
  if (previewPath && !(await removeStorageFile(BUCKET, previewPath))) warns.push("preview lama gagal dihapus dari storage");
  uploadStatus("✅ '" + escapeHtml(row.title || row.id) + "' sudah dihapus." +
    (warns.length ? " (Catatan: " + warns.join("; ") + ".)" : ""));
  await loadAdminList();
  await loadCatalog();
}

// Ganti status gratis <-> berbayar: form mini inline di baris.
// Ke berbayar minta harga dulu; ke gratis hanya konfirmasi.
// Hanya ubah flag DB — file TIDAK pindah (semua file sudah di satu
// bucket privat paid-files).
function openToggleForm(rowEl, row) {
  closeRowForms(rowEl); // toggle tidak jalan saat form edit sedang terbuka
  const slot = rowEl.querySelector(".admin-edit-slot");
  if (!slot) return;
  const toPaid = !row.is_paid;
  const body = toPaid
    ? '<label>Harga tayang (Rp) *<input type="number" data-f="price" step="500" placeholder="cth: 5000"></label>' +
      '<label>Harga coret (Rp) — opsional<input type="number" data-f="strike" step="500" placeholder="cth: 25000"></label>'
    : '<p style="font-weight:700">Jadikan skill ini GRATIS? Pengunjung bisa mengunduhnya lewat tombol Beli — Rp.0 (tanpa bayar).</p>';
  const submitLabel = toPaid ? "Jadikan Berbayar" : "Ya, jadikan gratis";
  slot.innerHTML =
    '<form class="admin-edit">' + body +
    '<div class="admin-edit-actions">' +
    '<button type="submit" class="admin-btn toggle">' + submitLabel + '</button>' +
    '<button type="button" class="admin-btn" data-act="cancel-edit">Batal</button>' +
    '</div>' +
    '<p class="admin-edit-status"></p>' +
    '</form>';
  slot.querySelector("form").addEventListener("submit", (e) => submitToggleForm(e, rowEl, row, toPaid));
}

// Saat gratis -> berbayar, pastikan file skill TIDAK tersisa di bucket
// PUBLIK (shared-files). Salinan publik adalah sisa upload lama (sebelum
// semua file skill masuk bucket privat); kalau tidak dipindah, skill
// berbayar tetap bisa diunduh gratis lewat link langsung (bocor 2x:
// UI Lirik + Mixed Kinetik, lalu 3 skill gratis, Des 2026).
// Urutan aman: salin dulu ke privat (upsert false = jangan timpa file
// privat yang sudah ada; 409 = sudah ada, lanjut), baru hapus salinan
// publik. Kalau ada langkah yang gagal, return error dan flag berbayar
// TIDAK diubah. Kalau tidak ada salinan publik, tidak ada yang dilakukan.
async function moveSkillFileToPrivate(row) {
  const path = row.storage_path;
  if (!path) return { moved: false, error: "File skill tidak tercatat (storage_path kosong) — status tidak diubah." };
  const pubUrl = SUPABASE_URL + "/storage/v1/object/public/shared-files/" + path;
  let pubExists = false;
  try {
    const head = await fetch(pubUrl, { method: "HEAD" });
    pubExists = head.ok;
  } catch (e) { pubExists = false; }
  if (!pubExists) return { moved: false, error: null };
  let blob;
  try {
    const res = await fetch(pubUrl);
    if (!res.ok) return { moved: false, error: "Salinan publik tidak bisa dibaca — status tidak diubah." };
    blob = await res.blob();
  } catch (e) { return { moved: false, error: "Gagal membaca salinan publik — status tidak diubah." }; }
  try {
    await uploadFileXHR(blob, path, function () {}, "paid-files");
  } catch (e) {
    if (String((e && e.message) || e).indexOf("(409)") === -1) {
      return { moved: false, error: "Gagal menyalin file ke tempat privat: " + ((e && e.message) || e) + " — status tidak diubah." };
    }
    // 409 = file sudah ada di privat, lanjut hapus salinan publik.
  }
  const removed = await removeStorageFile("shared-files", path);
  if (!removed) return { moved: false, error: "File sudah aman di privat, tapi salinan publik gagal dihapus — status tidak diubah. Coba lagi." };
  return { moved: true, error: null };
}

// Ganti status = UPDATE flag DB (is_paid + price/strike_price).
// Arah gratis -> berbayar: pindahkan dulu salinan publik ke privat
// (moveSkillFileToPrivate). Arah berbayar -> gratis: file tetap di
// privat, free-download memang mengambil dari sana.
async function submitToggleForm(e, rowEl, row, toPaid) {
  e.preventDefault();
  const form = e.target;
  const status = form.querySelector(".admin-edit-status");
  const q = (f) => form.querySelector('[data-f="' + f + '"]');
  const setErr = (msg) => { status.textContent = "❌ " + msg; status.classList.add("err"); };
  let price = null, strike = null;
  if (toPaid) {
    price = parseInt(q("price").value, 10);
    const sv = q("strike").value.trim();
    strike = sv ? parseInt(sv, 10) : null;
    if (!price || price < 1000) { setErr("Harga tayang minimal Rp1.000."); return; }
    if (strike !== null && strike <= price) { setErr("Harga coret harus lebih besar dari harga tayang."); return; }
  }
  const btn = form.querySelector('[type="submit"]');
  btn.disabled = true;
  status.textContent = "Menyimpan…";
  status.classList.remove("err");
  let moved = false;
  if (toPaid) {
    const res = await moveSkillFileToPrivate(row);
    if (res.error) {
      setErr(res.error);
      btn.disabled = false;
      return;
    }
    moved = res.moved;
  }
  const upd = toPaid
    ? { is_paid: true, price: price, strike_price: strike }
    : { is_paid: false, price: null, strike_price: null };
  const { error } = await sb.from("shared_files").update(upd).eq("id", row.id);
  if (error) {
    setErr("Gagal mengubah status: " + error.message);
    btn.disabled = false;
    return;
  }
  uploadStatus(toPaid
    ? "✅ '" + escapeHtml(row.title || row.id) + "' sekarang berbayar (" + formatRp(price) + (strike ? ", coret " + formatRp(strike) : "") + ")." + (moved ? " File dipindah dari publik ke privat." : "")
    : "✅ '" + escapeHtml(row.title || row.id) + "' sekarang gratis.");
  await loadAdminList();
  await loadCatalog();
}

// Sembunyikan / tampilkan skill: form mini inline di baris.
// Hanya ubah flag DB visible — file & harga TIDAK berubah.
// Skill tersembunyi tidak muncul di katalog dan halaman detailnya
// menampilkan "tidak ditemukan", tapi tetap ada di daftar admin
// supaya bisa ditampilkan lagi.
function openVisForm(rowEl, row) {
  closeRowForms(rowEl); // tidak jalan saat form edit sedang terbuka
  const slot = rowEl.querySelector(".admin-edit-slot");
  if (!slot) return;
  const toVisible = row.visible === false;
  const body = toVisible
    ? '<p style="font-weight:700">Tampilkan lagi skill ini di katalog?</p>'
    : '<p style="font-weight:700">Sembunyikan skill ini dari katalog? Pengunjung tidak akan melihatnya (dan halaman detailnya tidak bisa dibuka) sampai ditampilkan lagi.</p>';
  const submitLabel = toVisible ? "Ya, tampilkan" : "Ya, sembunyikan";
  slot.innerHTML =
    '<form class="admin-edit">' + body +
    '<div class="admin-edit-actions">' +
    '<button type="submit" class="admin-btn vis">' + submitLabel + '</button>' +
    '<button type="button" class="admin-btn" data-act="cancel-edit">Batal</button>' +
    '</div>' +
    '<p class="admin-edit-status"></p>' +
    '</form>';
  slot.querySelector("form").addEventListener("submit", (e) => submitVisForm(e, rowEl, row, toVisible));
}

// Sembunyikan/tampilkan = UPDATE flag DB visible saja.
async function submitVisForm(e, rowEl, row, toVisible) {
  e.preventDefault();
  const form = e.target;
  const status = form.querySelector(".admin-edit-status");
  const btn = form.querySelector('[type="submit"]');
  btn.disabled = true;
  status.textContent = "Menyimpan…";
  status.classList.remove("err");
  const { error } = await sb.from("shared_files").update({ visible: toVisible }).eq("id", row.id);
  if (error) {
    status.textContent = "❌ Gagal mengubah: " + error.message;
    status.classList.add("err");
    btn.disabled = false;
    return;
  }
  uploadStatus(toVisible
    ? "✅ '" + escapeHtml(row.title || row.id) + "' sekarang tampil di katalog."
    : "✅ '" + escapeHtml(row.title || row.id) + "' sekarang tersembunyi dari katalog.");
  await loadAdminList();
  await loadCatalog();
}
function showAdmin(session) {
  document.body.classList.add("admin-mode");
  window.__followGateAdmin = true; // admin tidak diganggu gerbang follow download gratis
  $("#admin-view").classList.remove("hidden");
  const loginCard = $("#admin-login");
  const rejectedCard = $("#admin-rejected");
  const content = $("#admin-content");
  let rejectedEmail = null;
  try { rejectedEmail = sessionStorage.getItem("arv-rejected-email"); } catch (e) {}
  if (session && isAdmin(session)) {
    try { sessionStorage.removeItem("arv-rejected-email"); } catch (e) {}
    loginCard.classList.add("hidden");
    rejectedCard.classList.add("hidden");
    content.classList.remove("hidden");
    $("#admin-email").textContent = session.user.email;
    loadAdminList();
    initTickerAdmin();
  } else if (rejectedEmail) {
    loginCard.classList.add("hidden");
    content.classList.add("hidden");
    $("#admin-rejected-email").textContent = rejectedEmail;
    rejectedCard.classList.remove("hidden");
  } else {
    rejectedCard.classList.add("hidden");
    content.classList.add("hidden");
    loginCard.classList.remove("hidden");
  }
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
  "x4p7xavanvi": [
    "Video edit kolase zine/poster 16:9 gaya Tyler the Creator",
    "Kamera 2.5D infinite-canvas — whip-pan, tilt 3D, motion blur",
    "Cut-out otomatis dari foto + kartu ID & kartu Spotify",
    "Sinkron beat + SFX transisi whoosh & pop",
  ],
};


// Render spoiler Telur Misteri di halaman detail (bos 13 Des
// 22:34-22:36 WIB, dipersingkat bos 14 Des 04:46 WIB): teks saja,
// tanpa gambar, tanpa peluang; judul + daftar tier saja.
// kind "paid": 4 tier. kind "free": Common/Rare/Epic + keterangan jujur.
function renderEggSpoiler(kind) {
  const eggSpoiler = $("#egg-spoiler-detail");
  if (!eggSpoiler) return;
  if (kind !== "paid" && kind !== "free") { eggSpoiler.classList.add("hidden"); return; }
  eggSpoiler.innerHTML = kind === "paid"
    ? '<p class="egg-spoiler-title">Yang bisa kamu dapatkan :</p>' +
      '<ul class="egg-spoiler-list">' +
        '<li><b>Common</b> — voucher diskon 10%</li>' +
        '<li><b>Rare</b> — voucher diskon 25%</li>' +
        '<li><b>Epic</b> — voucher diskon 50%</li>' +
        '<li><b>Legendary</b> — voucher diskon 100% (GRATIS)</li>' +
      '</ul>' +
      '<p class="egg-spoiler-note">Dapatnya sesudah download berhasil.</p>'
    : '<p class="egg-spoiler-title">Yang bisa kamu dapatkan :</p>' +
      '<ul class="egg-spoiler-list">' +
        '<li><b>Common</b> — voucher diskon 10%</li>' +
        '<li><b>Rare</b> — voucher diskon 25%</li>' +
        '<li><b>Epic</b> — voucher diskon 50%</li>' +
      '</ul>' +
      '<p class="egg-spoiler-note">Telur dari download gratis berisi Common, Rare, atau Epic.</p>';
  eggSpoiler.classList.remove("hidden");
}

// Isi + tampilkan halaman detail (hero, katalog, tutorial disembunyikan CSS).
// showTutorial: tombol "Lihat Tutorial" hanya untuk skill Video Lirik.
function fillDetail({ preview, name, meta, desc, points, paid, price, strike, showTutorial, eggKind }) {
  document.body.classList.add("detail-mode");
  $("#download-view").classList.remove("hidden");
  const img = $("#dl-preview");
  const vid = $("#dl-preview-video");
  const icon = $("#dl-fileicon");
  preview = normalizePreviewHost(preview);
  if (preview && /\.gif(?=[?#]|$)/i.test(preview) && vid) {
    // Detail ber-preview GIF: tampilkan video MP4 turunan (sama seperti
    // katalog) supaya gerakan tetap ada tanpa menarik GIF 2-5 MB.
    vid.src = preview.replace(/\.gif(?=[?#]|$)/i, ".mp4");
    vid.poster = preview.replace(/\.gif(?=[?#]|$)/i, "-poster.jpg");
    vid.dataset.gif = preview;
    vid.hidden = false;
    vid.style.display = "block";
    img.removeAttribute("src");
    img.hidden = true;
    img.style.display = "none";
    icon.style.display = "none";
    const p = vid.play(); if (p && p.catch) p.catch(() => {});
  } else if (preview) {
    if (vid) { vid.pause(); vid.removeAttribute("src"); vid.hidden = true; vid.style.display = "none"; }
    img.src = preview;
    img.hidden = false;
    img.style.display = "block";
    icon.style.display = "none";
  } else {
    if (vid) { vid.pause(); vid.removeAttribute("src"); vid.hidden = true; vid.style.display = "none"; }
    // Sembunyikan gambar pakai style.display, BUKAN cuma atribut hidden:
    // CSS .detail-preview punya display:block yang menimpa atribut hidden,
    // sehingga <img> tanpa src tetap tampil sebagai gambar rusak di halaman
    // "File tidak ditemukan" (bug 2026-12-08). Hapus juga src lama supaya
    // tidak ada gambar skill lain yang nyangkut dari halaman sebelumnya.
    img.removeAttribute("src");
    img.hidden = true;
    img.style.display = "none";
    icon.style.display = "";
  }
  $("#dl-name").textContent = name;
  $("#dl-meta").textContent = meta || "";
  $("#dl-desc").textContent = desc || "";
  $("#dl-points").innerHTML = (points || []).map((p) => "<li>" + escapeHtml(p) + "</li>").join("");
  $("#dl-free").classList.toggle("hidden", !!paid);
  // Spoiler Telur Misteri: berbayar+bundle 4 tier; jalur gratis
  // Common/Rare/Epic. Produk kuota gratis yang sedang Rp0 ikut gratis.
  const eggKindFinal = (paid && !(typeof FREE_QUOTA_ID !== "undefined" && currentDetailId === FREE_QUOTA_ID && fqPrice() === 0)) ? "paid" : (paid ? "free" : eggKind);
  renderEggSpoiler(eggKindFinal);
  $("#dl-paid").classList.toggle("hidden", !paid);
  if (paid) {
    // Harga besar di blok berbayar diisi dari produk yang dibuka
    // (bukan harga statis) — diisi dari baris yang dibuka.
    const priceEl = $("#detail-price");
    if (priceEl) {
      priceEl.innerHTML = formatRp(price) + (strike ? " <s>" + formatRp(strike) + "</s>" : "") +
        ' ' + discChip(price, strike);
    }
  } else {
    // Detail gratis: kosongkan harga supaya tidak ada
    // teks harga yang nyangkut di blok tersembunyi.
    const priceEl = $("#detail-price");
    if (priceEl) priceEl.innerHTML = "";
  }
  const tutor = $("#dl-tutor");
  if (tutor) tutor.classList.toggle("hidden", showTutorial === false);
}

async function showDownload(id) {
  // Bundle Flash Sale: baris DB visible=false (tidak masuk katalog),
  // tapi halaman detailnya sah dibuka dari kartu slider / tautan /f/.
  // Detail dirender initBundleMinggu dari konfigurasi yang sama dengan kartu.
  if (id === "spesial-minggu" && typeof window.__openBundleDetail === "function") {
    window.__openBundleDetail(false);
    return;
  }
  $("#showcase").classList.add("hidden");
  currentDetailId = id;
  const { data, error } = await sb
    .from("shared_files").select("*").eq("id", id).single();
  if (error || !data) {
    fillDetail({ name: "File tidak ditemukan 😢", desc: "Tautan mungkin salah atau file sudah dihapus." });
    $("#dl-free").classList.add("hidden");
    return;
  }
  // Skill yang disembunyikan dari admin tidak bisa dibuka halaman
  // detailnya (supaya tidak bisa dibeli lewat tautan langsung).
  if (data.visible === false) {
    fillDetail({ name: "File tidak ditemukan 😢", desc: "Tautan mungkin salah atau file sudah dihapus." });
    $("#dl-free").classList.add("hidden");
    return;
  }
  // Data utama dari baris database; kartu DOM & SKILL_POINTS lama hanya fallback.
  let card = null;
  try {
    const link = document.querySelector('a[href="/f/' + id + '"]');
    card = link ? link.closest(".skill-card") : null;
  } catch (e) {}
  // Fallback preview dari kartu DOM: kartu sekarang bisa berisi <video>
  // (bukan <img>), jadi ambil src <img> dulu, kalau tidak ada pakai poster
  // videonya — jangan pernah memasukkan URL .mp4 ke <img> detail.
  const cardImg = card ? card.querySelector("img.product-image") : null;
  const cardVid = card ? card.querySelector("video.product-image") : null;
  const preview = data.preview_path ||
    (cardImg ? cardImg.src || "" : "") ||
    (cardVid ? (cardVid.poster || "") : "");
  const name = (data.title || "").trim() ||
    (card ? (card.querySelector(".product-name") || {}).textContent || "" : "") || data.file_name;
  const desc = (data.description || "").trim() ||
    (card ? (card.querySelector(".product-desc") || {}).textContent || "" : "");
  const points = (data.points && data.points.length ? data.points : null) || SKILL_POINTS[id] || [];
  // skill berbayar dari database: tampilkan blok Beli (bukan Unduh) dengan
  // harga dari baris. File-nya TIDAK pernah ditautkan langsung ke publik.
  if (data.is_paid) {
    currentPaidProduct = id;
    currentPaidPrice = data.price;
    fillDetail({
      preview,
      name,
      meta: idBytes(data.file_size) + " • Diunggah " + formatDate(data.created_at) + " • Sekali bayar, file jadi milikmu",
      desc,
      points,
      paid: true,
      price: data.price,
      strike: data.strike_price,
      showTutorial: hasTutorial(data.category),
    });
    const buyBtn = $("#btn-beli");
    // Jangan timpa teks tombol kalau sedang ada pengecekan/pembayaran
    // berjalan (tombol disabled). Kalau tidak, showDownload yang async
    // akan menimpa "Memeriksa pembayaran…" jadi "Beli — Rp.5000" padahal
    // tombolnya tetap disabled — kelihatan bisa diklik padahal tidak
    // (bug 2026-12-08).
    if (buyBtn && !buyBtn.disabled) buyBtn.textContent = "Beli — " + formatRp(data.price);
    if (id === FIRST_SALE_ID) { refreshFirstSale(); const t = $("#dl-tutor"); if (t) t.classList.add("hidden"); }
    if (id === FREE_QUOTA_ID) { applyFreeQuotaDetail(); refreshFreeQuota(); }
    // Peringatan dini soal kode unik (bos 10 Des 04:19 WIB: pembeli merasa
    // tertipu karena harga katalog beda dengan nominal QR) — nominal persis
    // baru ketahuan pas klik Beli, tapi pembeli sudah diperingatkan dulu.
    const hint = $("#paid-hint");
    if (hint) {
      hint.hidden = false;
      hint.textContent = "Total bayar = harga + kode unik Rp1–200 — nominal persisnya muncul di kode bayar setelah lanjutkan pembelian. Ada panduan bayar pakai 1 HP.";
    }
    return;
  }
  currentPaidProduct = null;
  fillDetail({
    preview,
    name,
    meta: idBytes(data.file_size) + " • Diunggah " + formatDate(data.created_at),
    desc,
    points,
    showTutorial: hasTutorial(data.category),
    eggKind: "free",
  });
  // skill gratis diunduh lewat signed URL dari free-download (file tinggal
  // di bucket privat paid-files, bukan URL publik langsung).
  const btn = $("#dl-button");
  btn.textContent = "Beli — Rp.0";
  // Bos 10 Des 16:47 WIB: download gratis wajib isi nama + email dulu
  // (form muncul di bawah tombol, mirip checkout berbayar).
  btn.onclick = () => {
    // Bos 11 Des 17:06-17:08 WIB: klik Download -> formulir nama+email
    // dulu; prompt follow muncul SESUDAH submit, baru file terdownload
    // (gerbangnya di dalam showFreeForm).
    if (typeof window.showFreeForm === "function") window.showFreeForm(id, btn);
    else freeDownload(id, btn);
  };
}

// ---------- Unggah (hanya Friday, pakai token sesi login) ----------
// bucket: "shared-files" (publik, untuk skill gratis + preview) atau
// "paid-files" (privat, hanya untuk file skill berbayar).
function uploadFileXHR(file, path, onProgress, bucket) {
  return new Promise(async (resolve, reject) => {
    const { data } = await sb.auth.getSession();
    const token = data.session ? data.session.access_token : SUPABASE_ANON_KEY;
    const xhr = new XMLHttpRequest();
    xhr.open("POST", SUPABASE_URL + "/storage/v1/object/" + (bucket || BUCKET) + "/" + path);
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

function escapeHtml(s) {
  // Null-safe: satu baris dengan title DAN file_name null tidak boleh
  // meledakkan seluruh katalog (bug 2026-12-08: escapeHtml(null) throw).
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

// ---------- Unggah skill baru (dua form admin, dua jalur berbeda) ----------
// SEMUA file skill -> bucket PRIVAT paid-files (gratis maupun berbayar).
// Gratis diunduh lewat signed URL dari Edge Function free-download;
// berbayar lewat checkout Lunasi + paid-download. Preview SELALU ke
// bucket publik shared-files (preview memang untuk dilihat semua orang).
// Harga checkout dibaca server dari baris database, bukan dari browser.
async function submitSkillUpload(e, paid) {
  e.preventDefault();
  const p = paid ? "-paid" : "";
  const file = $("#up-file" + p).files[0];
  const preview = $("#up-preview" + p).files[0] || null;
  const title = $("#up-title" + p).value.trim();
  const desc = $("#up-desc" + p).value.trim();
  const cat = readCatValue("#up-cat" + p, "#up-cat" + p + "-custom");
  const points = $("#up-points" + p).value.split("\n").map((s) => s.trim()).filter(Boolean);
  const customFoto = $("#up-custom-foto" + p).checked;
  let price = null;
  let strike = null;
  if (paid) {
    price = parseInt($("#up-price").value, 10);
    const sv = $("#up-strike").value.trim();
    strike = sv ? parseInt(sv, 10) : null;
    if (!price || price < 1000) {
      uploadStatus("❌ Harga tayang minimal Rp1.000.", true);
      return;
    }
    if (strike !== null && strike <= price) {
      uploadStatus("❌ Harga coret harus lebih besar dari harga tayang.", true);
      return;
    }
  }
  if (!file || !title || !desc) {
    uploadStatus("❌ File, nama, dan deskripsi wajib diisi.", true);
    return;
  }
  if (!/\.(md|zip)$/i.test(file.name)) {
    uploadStatus("❌ File harus .md atau .zip.", true);
    return;
  }
  if (file.size > MAX_BYTES) {
    uploadStatus("❌ File skill lebih dari 100 MB.", true);
    return;
  }
  if (file.size === 0) {
    uploadStatus("❌ File skill kosong.", true);
    return;
  }
  if (preview && preview.size > MAX_PREVIEW_BYTES) {
    uploadStatus("⚠️ Preview di atas 3 MB (" + idBytes(preview.size) + ") — sebaiknya minta Friday kompres dulu, tapi upload tetap dilanjutkan.", false);
  }

  const st = uploadStatus("Menyiapkan…");
  const id = randomId();
  try {
    let previewPath = null;
    if (preview) {
      const safePrev = encodeURIComponent(preview.name).replace(/%2F/g, "_");
      const prevPath = id + "/preview-" + safePrev;
      st.setText("Mengunggah preview… 0%");
      await uploadFileXHR(preview, prevPath, (pct) => {
        st.setPct(pct);
        st.setText("Mengunggah preview… " + pct + "%");
      });
      previewPath = publicUrl(prevPath);
    }
    const safeName = encodeURIComponent(file.name).replace(/%2F/g, "_");
    const path = id + "/" + safeName;
    st.setText("Mengunggah file skill… 0%");
    await uploadFileXHR(file, path, (pct) => {
      st.setPct(pct);
      st.setText("Mengunggah file skill… " + pct + "%");
    }, "paid-files");
    st.setText("Menyimpan…");
    const { error } = await sb.from("shared_files").insert({
      id, file_name: file.name, file_size: file.size,
      mime_type: file.type || "application/octet-stream", storage_path: path,
      title, description: desc, preview_path: previewPath,
      category: cat, points: points.length ? points : null, visible: true,
      is_paid: paid, price, strike_price: strike, custom_foto: customFoto,
    });
    if (error) throw new Error(error.message);
    st.setPct(100);
    st.setText("✅ Selesai — sudah muncul di katalog");
    const link = shareUrl(id);
    const div = document.createElement("div");
    div.className = "share-link";
    div.innerHTML =
      '<input readonly value="' + link + '">' +
      '<button class="btn">📋 Salin</button>' +
      '<a class="btn" href="' + link + '" target="_blank" rel="noopener">Buka</a>';
    div.querySelector("button").onclick = (ev) => copyText(link, ev.currentTarget);
    div.querySelector("input").onclick = (ev) => ev.currentTarget.select();
    st.el.appendChild(div);
    // Di halaman admin: segarkan daftar skill; di beranda: segarkan katalog.
    if (document.body.classList.contains("admin-mode")) await loadAdminList();
    else await loadCatalog();
    e.target.reset();
    $("#up-cat" + p).value = "Video Lirik";
    const customReset = $("#up-cat" + p + "-custom");
    if (customReset) { customReset.classList.add("hidden"); customReset.value = ""; }
  } catch (err) {
    st.setText("❌ " + err.message);
    st.el.querySelector(".progress > div").style.background = "#ef4444";
  }
}

// Status upload (progress + pesan) di bawah form admin.
function uploadStatus(html, isError) {
  const list = $("#upload-list");
  if (!list) return null;
  const item = document.createElement("div");
  item.className = "upload-item";
  item.innerHTML = '<div class="row"><span class="status">' + html + '</span></div>' +
    '<div class="progress"><div></div></div>';
  if (isError) item.querySelector(".progress > div").style.background = "#ef4444";
  list.prepend(item);
  return {
    el: item,
    setText(t) { item.querySelector(".status").textContent = t; },
    setPct(p) { item.querySelector(".progress > div").style.width = p + "%"; },
  };
}

// ---------- Tulisan berjalan (ticker) ----------
// Teks ticker dibaca dari tabel site_settings (key ticker_text); kalau
// gagal / belum ada, pakai teks bawaan yang sama dengan index.html.
// Admin mengubahnya dari kartu "Tulisan berjalan" di halaman admin
// (?admin) — tersimpan langsung, tanpa deploy.
const TICKER_DEFAULT = "MOTION GRAFIK ✦ VIDEO LIRIK ✦ INSTALL SKILL AI ✦ TUTORIAL ✦ ";
function tickerPhrasesFromText(text) {
  return String(text || "").split("✦").map((s) => s.trim()).filter(Boolean);
}
function tickerTextFromPhrases(phrases) {
  const clean = (phrases || []).map((s) => String(s || "").trim()).filter(Boolean);
  if (!clean.length) return "";
  return clean.join(" ✦ ") + " ✦ ";
}
function applyTickerText(text) {
  const spans = document.querySelectorAll(".ticker-track span");
  if (!spans.length) return;
  const t = (text && String(text).trim()) || TICKER_DEFAULT;
  spans.forEach((sp) => { sp.textContent = t; });
}
async function loadTickerText() {
  try {
    const { data, error } = await sb.from("site_settings").select("value").eq("key", "ticker_text").maybeSingle();
    if (!error && data && data.value) applyTickerText(data.value);
  } catch (e) { /* gagal muat: biarkan teks bawaan */ }
}
// Isi 4 kolom admin dari nilai tersimpan + simpan / kembalikan ke bawaan.
async function initTickerAdmin() {
  const form = $("#ticker-form");
  if (!form) return;
  const inputs = [1, 2, 3, 4].map((i) => $("#ticker-" + i));
  const preview = $("#ticker-preview");
  const status = $("#ticker-status");
  const readPhrases = () => inputs.map((el) => el ? el.value : "");
  const refreshPreview = () => {
    if (preview) preview.textContent = tickerTextFromPhrases(readPhrases()) || "(kosong — ticker pakai teks bawaan)";
  };
  inputs.forEach((el) => { if (el) el.addEventListener("input", refreshPreview); });
  try {
    const { data } = await sb.from("site_settings").select("value").eq("key", "ticker_text").maybeSingle();
    const phrases = tickerPhrasesFromText((data && data.value) || TICKER_DEFAULT);
    inputs.forEach((el, i) => { if (el) el.value = phrases[i] || ""; });
  } catch (e) { /* gagal muat: kolom tetap kosong */ }
  refreshPreview();
  const saveTicker = async (value) => {
    if (status) status.textContent = "Menyimpan…";
    try {
      const { error } = await sb.from("site_settings").upsert({ key: "ticker_text", value });
      if (error) throw new Error(error.message);
      applyTickerText(value);
      return true;
    } catch (err) {
      if (status) status.textContent = "❌ " + err.message;
      return false;
    }
  };
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = tickerTextFromPhrases(readPhrases()) || TICKER_DEFAULT;
    if (await saveTicker(text)) {
      if (status) status.textContent = "✅ Tersimpan — tulisan berjalan sudah berubah.";
    }
  });
  const resetBtn = $("#ticker-reset");
  if (resetBtn) resetBtn.addEventListener("click", async () => {
    const phrases = tickerPhrasesFromText(TICKER_DEFAULT);
    inputs.forEach((el, i) => { if (el) el.value = phrases[i] || ""; });
    refreshPreview();
    if (await saveTicker(TICKER_DEFAULT)) {
      if (status) status.textContent = "✅ Kembali ke teks bawaan.";
    }
  });
}

// ---------- Gerbang follow: HANYA sebelum download GRATIS ----------
// Bos 11 Des 17:06 WIB: gerbang masuk dimatikan — pengunjung langsung
// melihat katalog. Follow TikTok diminta saat menekan download skill
// gratis saja (3 ketukan honor-system seperti gerbang lama) SESUDAH
// formulir nama+email disubmit; lolos baru file terdownload. Checkout
// berbayar + bundle TIDAK
// melewati gerbang ini. Yang sudah pernah lolos (localStorage
// "arv-followed") tidak diganggu lagi. Event site_stats gate_shown /
// gate_passed kini mencatat gerbang download gratis ini (dengan file_id).
const FOLLOW_KEY = "arv-followed";
function followDone() {
  try { return localStorage.getItem(FOLLOW_KEY) === "1"; } catch (e) { return false; }
}
(function initFollowGate() {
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
  const gate = $("#entry-gate");
  const btn = $("#gate-btn");
  const cancelBtn = $("#gate-cancel");
  const GATE_DELAY_MS = 3000; // jeda setelah ketuk Follow, biar tidak langsung bisa ketuk lewat
  let step = 0;
  let stepAt = 0;
  let pending = null; // { fileId, proceed } download gratis yang menunggu lolos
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
    if (step !== 1) return;
    renderStep();
  }
  function hideGate() {
    if (gate) gate.classList.add("hidden");
    document.body.classList.remove("gate-locked");
  }
  function showGate() {
    if (!gate) return false;
    gate.classList.remove("hidden");
    document.body.classList.add("gate-locked");
    // Lanjutan: kalau ketuk Follow sudah lewat 3 detik (mis. baru balik
    // dari aplikasi TikTok), langsung tampil Sudah follow.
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
    return true;
  }
  // Pintu masuk gerbang: dipanggil tombol download gratis. Sudah follow
  // (atau admin) -> langsung lanjut; belum -> tampilkan gerbang dulu,
  // proceed() dijalankan sesudah lolos. Overlay hilang/gagal tampil ->
  // tetap lanjut, download tidak boleh ikut macet gara-gara gerbang.
  window.requestFollowThen = function (fileId, proceed, onCancel) {
    if (followDone() || window.__followGateAdmin) { proceed(); return; }
    pending = { fileId: fileId || null, proceed, onCancel };
    if (!showGate()) { pending = null; proceed(); return; }
    try { trackStat("gate_shown", pending.fileId); } catch (e) {}
  };
  if (btn) {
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
        step = 0;
        stepAt = 0;
        const done = pending;
        pending = null;
        try { trackStat("gate_passed", done ? done.fileId : null); } catch (e) {}
        hideGate();
        if (done && typeof done.proceed === "function") done.proceed();
      }
    });
  }
  function cancelGate() {
    // Batal: tutup gerbang, progres ketukan disimpan supaya bisa lanjut
    // lagi nanti; download tidak dijalankan, formulir tetap terbuka.
    const cancelled = pending;
    pending = null;
    hideGate();
    if (cancelled && typeof cancelled.onCancel === "function") cancelled.onCancel();
  }
  if (cancelBtn) cancelBtn.addEventListener("click", cancelGate);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && gate && !gate.classList.contains("hidden")) cancelGate();
  });
  // Admin tidak diganggu gerbang download gratis.
  try {
    sb.auth.getSession().then(({ data }) => {
      if (data && data.session && isAdmin(data.session)) window.__followGateAdmin = true;
    }).catch(() => {});
  } catch (e) {}
})();

// ---------- Init ----------
(async function init() {
  // Keluar: sesudah sign-out, kembalikan tampilan admin ke kartu login.
  // (Bug audit admin 2026-12-08: sebelumnya panel admin tetap terlihat
  // dan interaktif setelah logout, karena updateAuthUI tidak memanggil
  // showAdmin. Data tetap aman — aksi tanpa sesi ditolak RLS — tapi UI
  // menyesatkan.)
  $("#auth-logout").addEventListener("click", async () => {
    await sb.auth.signOut();
    if (new URLSearchParams(location.search).has("admin")) showAdmin(null);
  });
  const adminLoginBtn = $("#admin-login-btn");
  if (adminLoginBtn) adminLoginBtn.addEventListener("click", () => {
    // Setelah login Google, kembali ke beranda dulu (redirect URL yang
    // diizinkan Supabase), lalu lanjut otomatis ke halaman admin.
    try { sessionStorage.setItem("arv-admin-next", "1"); } catch (e) {}
    sb.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: location.origin + "/" },
    });
  });

  const session = await initAuth();
  loadTickerText(); // tidak ditunggu: gagal muat = tetap teks bawaan
  const params = new URLSearchParams(location.search);
  if (params.has("admin")) {
    showAdmin(session);
    // Tab Gratis / Berbayar di atas form — tiap tab menampilkan formnya sendiri.
    document.querySelectorAll(".upload-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        document.querySelectorAll(".upload-tab").forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        const paid = tab.dataset.mode === "paid";
        $("#upload-form").classList.toggle("hidden", paid);
        $("#upload-form-paid").classList.toggle("hidden", !paid);
      });
    });
    const form = $("#upload-form");
    if (form) form.addEventListener("submit", (e) => submitSkillUpload(e, false));
    const formPaid = $("#upload-form-paid");
    if (formPaid) formPaid.addEventListener("submit", (e) => submitSkillUpload(e, true));
    // Dropdown kategori (select + kolom ketik untuk kategori baru).
    bindCatSelect("#up-cat", "#up-cat-custom");
    bindCatSelect("#up-cat-paid", "#up-cat-paid-custom");
    // Delegasi klik tombol Edit / Hapus / Jadikan Berbayar / Jadikan Gratis
    // di daftar admin (baris dirender ulang tiap loadAdminList).
    const adminList = $("#admin-list");
    if (adminList) {
      adminList.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-act]");
        if (!btn) return;
        const rowEl = btn.closest(".admin-row");
        if (!rowEl || !rowEl.dataset.id) return; // klik di luar baris
        const act = btn.dataset.act;
        if (act === "cancel-edit") {
          const slot = rowEl.querySelector(".admin-edit-slot");
          if (slot) slot.innerHTML = "";
          return;
        }
        if (act === "cancel-del") {
          const delBtn = rowEl.querySelector('[data-act="del"].armed');
          if (delBtn) { delBtn.classList.remove("armed"); delBtn.textContent = "🗑 Hapus"; }
          btn.remove();
          return;
        }
        const row = ADMIN_ROWS[rowEl.dataset.id];
        if (!row) return;
        if (act === "edit") openEditForm(rowEl, row);
        else if (act === "del") deleteSkill(rowEl, row);
        else if (act === "toggle") openToggleForm(rowEl, row);
        else if (act === "vis") openVisForm(rowEl, row);
      });
    }
    return;
  }
  // Kembali dari login admin: lanjut ke halaman admin.
  let adminNext = false;
  try {
    adminNext = sessionStorage.getItem("arv-admin-next") === "1";
    sessionStorage.removeItem("arv-admin-next");
  } catch (e) {}
  if (adminNext && session && isAdmin(session)) {
    location.replace("/?admin");
    return;
  }

  const id = getFileId();
  if (id) {
    showDownload(id);
    return;
  }
  await loadCatalog();
})();

// ---------- Katalog: cari, filter kategori, favorit ----------
// Dijalankan SETELAH kartu dirender (loadCatalog), karena kartu dibuat dinamis.
let catalogUIBound = false;
// activeCat di level modul (bukan lokal initCatalogUI): listener search
// diikat SEKALI dan menutup variabel ini, sementara pil diikat ulang tiap
// loadCatalog — kalau activeCat lokal, search membaca nilai lama setelah
// katalog di-reload (bug stale-closure, audit 2026-12-08).
let activeCat = "semua";
function initCatalogUI() {
  const grid = $("#skill-grid");
  if (!grid) return;
  const search = $("#skill-search");
  const noResults = $("#no-results");
  activeCat = "semua";

  function applyFilter() {
    const cards = [...grid.querySelectorAll(".skill-card")];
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

  if (search && !catalogUIBound) search.addEventListener("input", applyFilter);
  // Tombol "Beli — Rp.0" di kartu katalog kini tautan ke halaman detail
  // (sama seperti "Beli — Rp.5000"); unduhan gratis hanya dari tombol
  // "Beli — Rp.0" di halaman detail (#dl-button, onclick freeDownload).
  const pills = [...document.querySelectorAll(".pill")];
  for (const pill of pills) {
    pill.addEventListener("click", () => {
      pills.forEach((p) => p.classList.remove("active"));
      pill.classList.add("active");
      activeCat = pill.dataset.cat;
      applyFilter();
    });
  }
  catalogUIBound = true;
  applyFilter();

  // Favorit disimpan lokal di perangkat pengunjung
  let favs = [];
  try { favs = JSON.parse(localStorage.getItem("arv-fav") || "[]"); } catch (e) {}
  for (const card of grid.querySelectorAll(".skill-card")) {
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
}

// ---------- Unduh skill GRATIS (Beli Rp.0) ----------
// File skill gratis tinggal di bucket PRIVAT paid-files (sama seperti
// berbayar) — unduhan lewat signed URL 10 menit dari Edge Function
// free-download, tanpa Midtrans dan tanpa pembayaran. Sebelum sampai
// sini pengunjung melewati gerbang follow 3 ketukan sesudah submit
// formulir (requestFollowThen, bos 11 Des 17:06-17:08 WIB). Event
// download tetap dicatat ke site_stats.
// Bos 10 Des 16:47 WIB: pengunduh wajib isi nama + email dulu (form
// showFreeForm) — buyer dikirim ke free-download dan disimpan sebagai lead.
function arvDeviceId() {
  // ID perangkat persisten untuk anti-spam download gratis (bos 14 Des
  // 2026): stabil walau IP berganti; server hanya menyimpan hash-nya.
  try {
    let id = localStorage.getItem("arv-device-id");
    if (!id) {
      id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : ("d" + Date.now() + Math.random().toString(16).slice(2));
      localStorage.setItem("arv-device-id", id);
    }
    return id;
  } catch (e) { return ""; }
}
async function freeDownload(fileId, btn, buyer) {
  if (!fileId) return;
  const label = btn ? btn.textContent : "";
  if (btn) { btn.disabled = true; btn.textContent = "Menyiapkan…"; }
  try {
    const res = await fetch(SUPABASE_URL + "/functions/v1/free-download", {
      method: "POST",
      headers: { apikey: SUPABASE_ANON_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ file_id: fileId, buyer_name: buyer ? buyer.buyer_name : undefined, buyer_email: buyer ? buyer.buyer_email : undefined, device_id: arvDeviceId() || undefined }),
    });
    const dl = await res.json().catch(() => ({}));
    if (res.status === 409 && dl.error === "already_downloaded") {
      // Anti-spam (bos 14 Des 2026): 1x download gratis per produk per
      // orang. Arahkan halus ke katalog berbayar.
      if (btn) btn.textContent = label;
      const note = $("#paid-note");
      if (note) {
        note.classList.remove("hidden");
        note.innerHTML = "Kamu sudah pernah mengambil skill gratis ini 🙏 Kalau unduhanmu tadi gagal, coba lagi dalam 30 menit ya. Sesudah itu skill gratisnya cukup sekali — cek skill berbayar kami, banyak yang lagi promo.";
      }
      return;
    }
    if (dl.error === "disposable_email") {
      if (btn) btn.textContent = label;
      const note = $("#paid-note");
      if (note) {
        note.classList.remove("hidden");
        note.innerHTML = "Email sekali-pakai tidak bisa dipakai ya 🙏 Pakai email aslimu biar file-nya aman terkirim.";
      }
      return;
    }
    if (res.status === 429 && dl.error === "rate_limited") {
      if (btn) btn.textContent = label;
      const note = $("#paid-note");
      if (note) {
        note.classList.remove("hidden");
        note.innerHTML = "Terlalu banyak unduhan gratis dari jaringan ini 🙏 Coba lagi nanti ya.";
      }
      return;
    }
    if (res.status === 409 && dl.error === "free_quota_exhausted") {
      // Slot gratis terakhir baru saja habis: segarkan kuota, detail
      // beralih ke checkout berbayar, dan beri tahu pembeli.
      await refreshFreeQuota();
      if (btn) btn.textContent = label;
      const note = $("#paid-note");
      if (note) {
        note.classList.remove("hidden");
        note.innerHTML = "Kuota gratisnya baru saja habis 🙏 Skill ini sekarang " + formatRp(FREE_QUOTA.normal_price) + " — lanjutkan pembelian lewat tombol Beli di atas ya.";
      }
      return;
    }
    if (!res.ok || !dl.url) throw new Error(dl.error || "gagal");
    if (dl.free_quota && Number.isInteger(dl.free_quota.remaining)) {
      FREE_QUOTA.remaining = dl.free_quota.remaining;
      applyFreeQuota();
    }
    try { trackStat("download", fileId); } catch (e) {}
    if (btn) btn.textContent = label;
    const a = document.createElement("a");
    a.href = dl.url;
    a.download = dl.file_name || "skill";
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Sinyal download gratis: undangan feedback (feedback.js) + Telur
    // Misteri gratis Common 10% (mystery-egg.js, bukti = token klaim
    // dari free-download; tanpa token telur tidak tampil).
    try { window.dispatchEvent(new CustomEvent("arv-downloaded", { detail: { skill_id: fileId, kind: "free", mystery_claim_token: dl.mystery_claim_token || null, buyer_name: (buyer && buyer.buyer_name) || "" } })); } catch (e) {}
  } catch (e) {
    if (btn) {
      btn.textContent = "Gagal, coba lagi";
      setTimeout(() => { btn.textContent = label; }, 3000);
    }
  } finally {
    if (btn) btn.disabled = false;
  }
}

// ---------- Beli skill berbayar (ARV Finance — alur 3 langkah, bos 10 Des 10:54 WIB) ----------
// (1) Ringkasan order + pilih metode + kontak pembeli -> (2) tombol
// "Lanjutkan pembelian" -> BARU panggil pay-create -> (3) kode bayar (QR)
// + countdown 30 mnt -> polling check-order sampai lunas -> paid-download.
// pay-create HANYA dipanggil di langkah 2, jadi klik tidak sengaja / loop
// tidak langsung bikin order. Koreksi bos 10:55 WIB: langkah (1) BUKAN
// cuma pilih metode — itu ringkasan order lengkap (nama produk, harga dasar,
// metode QRIS, keterangan total akhir sudah termasuk kode unik Rp1–200).
// Contoh dinamis per produk (papan Luna 10 Des, disetujui bos via papan):
// Rp.{base} + Rp1-200 = Rp.{base+1}-Rp.{base+200} — gaya formatRp situs.
// Koreksi bos 10:56 WIB: langkah (1) WAJIB ada kolom kontak "Email atau
// nomor HP" (wajib diisi; tombol Lanjutkan nonaktif sampai valid) —
// dikirim ke pay-create sebagai buyer_contact.
// Koreksi bos 11:03 WIB ("Masa nomor doang, namanya juga dong"): langkah
// (1) juga WAJIB ada kolom "Nama" pembeli — dikirim sebagai buyer_name.
// Tombol Lanjutkan nonaktif sampai NAMA + KONTAK keduanya valid.
// ---------- Peringatan browser TikTok (bos 10 Des 15:28 WIB) ----------
// Browser dalam aplikasi TikTok TIDAK BISA mengunduh file — pembeli yang
// bayar dari browser TikTok bisa kehilangan file (sudah bayar, file tidak
// ke-download). Karena itu: deteksi UA TikTok -> tampilkan banner
// peringatan yang jelas di atas halaman + di langkah bayar + di layar
// sukses bayar. Pembelian TIDAK diblokir — hanya peringatan.
// Berlaku untuk seluruh toko (gratis + berbayar), bukan cuma checkout.
function isTikTokUA(ua) {
  const s = ua || (typeof navigator !== "undefined" ? navigator.userAgent : "");
  return /TikTok|musical_ly|Bytedance/i.test(s || "");
}
function isAndroidUA(ua) {
  const s = ua || (typeof navigator !== "undefined" ? navigator.userAgent : "");
  return /Android/i.test(s || "");
}
function tiktokIntentUrl() {
  try {
    return "intent://" + location.host + location.pathname + location.search +
      "#Intent;scheme=https;package=com.android.chrome;end";
  } catch (e) { return ""; }
}
function escAttr(s) {
  return String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}
// HTML peringatan TikTok (string kosong bila bukan UA TikTok).
function tiktokWarningHTML() {
  if (!isTikTokUA()) return "";
  const action = isAndroidUA()
    ? '<a class="btn-beli" href="' + escAttr(tiktokIntentUrl()) + '" style="display:inline-block;margin-top:8px">Buka di Chrome</a>'
    : '<div style="margin-top:6px">Ketuk titik tiga di pojok kanan atas, lalu pilih <b>Buka di browser</b>.</div>';
  return '<div style="background:#FFF3CD;border:2px solid #B7791F;border-radius:12px;padding:12px;margin:10px 0;text-align:left">' +
    '⚠️ <b>Kamu membuka dari aplikasi TikTok.</b><br>' +
    'Browser TikTok tidak bisa mengunduh file. Sebelum bayar, buka toko ini di browser HP kamu (Chrome/Safari) supaya filenya bisa di-download.' +
    action + '</div>';
}
// Banner atas halaman (seluruh toko). Dijalankan sekali saat app.js dimuat
// (script di akhir body, DOM sudah siap). Sticky + z-index di atas entry
// gate (z-index 100) supaya langsung terlihat.
(function showTikTokBanner() {
  if (!isTikTokUA()) return;
  try {
    const holder = document.createElement("div");
    holder.innerHTML = tiktokWarningHTML();
    const banner = holder.firstChild;
    if (!banner) return;
    banner.style.position = "sticky";
    banner.style.top = "0";
    banner.style.zIndex = "9999";
    banner.style.margin = "0";
    document.body.insertBefore(banner, document.body.firstChild);
  } catch (e) {}
})();

// Jalur lama Lunasi (lunasi-create-payment) SUDAH TIDAK dipakai — diganti
// ARV Finance. Jalur lama Midtrans (create-payment + Snap) TIDAK dipakai
// lagi, tapi kodenya disimpan di startMidtransBuy() sebagai cadangan —
// jangan hapus.
(function initPaidBuy() {
  const FN = SUPABASE_URL + "/functions/v1/";
  // Endpoint ARV Finance LIVE (project file-share). Go-live 10 Des 2026.
  const ARV_FN = SUPABASE_URL + "/functions/v1/"; // endpoint ARV Finance = project yang sama
  const ARV_ANON_KEY = SUPABASE_ANON_KEY; // anon key PUBLIK (sumber tunggal)
  // Metode pembayaran (saat ini hanya QRIS). Tambah metode baru = tambah
  // entri di sini + tangani id-nya di startArvBuy.
  const PAYMENT_METHODS = [
    { id: "qris", name: "QRIS", desc: "DANA / GoPay / OVO / m-banking — semua aplikasi yang bisa scan QRIS" },
  ];
  // Mode tes lokal/preview: ?arv_test=1 membuat pay-create dipanggil
  // dengan is_test=true (order tes, tidak pernah lunas). Bukan untuk pembeli.
  const ARV_TEST = new URLSearchParams(location.search).has("arv_test");
  if (ARV_TEST) {
    // Peringatan keras mode tes: QR yang muncul adalah QR tes dan tidak
    // boleh dibayar uang asli (pembayaran tidak akan pernah lunas).
    const banner = document.createElement("div");
    banner.setAttribute("role", "alert");
    banner.style.cssText = "position:fixed;top:0;left:0;right:0;z-index:9999;background:#b00020;color:#fff;font-weight:700;text-align:center;padding:10px 12px;font-size:14px";
    banner.textContent = "MODE TES — jangan bayar QR ini dengan uang asli. Order tes tidak akan pernah lunas.";
    document.body.appendChild(banner);
  }
  const btn = document.querySelector("#btn-beli");
  const note = document.querySelector("#paid-note");
  if (!btn) return;
  const POLL_MS = 3000;
  const POLL_MAX = 300; // 15 menit, sama dengan masa berlaku QRIS ARV Finance
  let payIv = null; // interval hitung mundur bayar QRIS ARV Finance

  function showNote(html) {
    if (!note) return;
    note.classList.remove("hidden");
    note.innerHTML = html;
  }
  // Link download berbayar: 10 menit, sama dengan SIGNED_URL_TTL_S di
  // paid-download. Hitung mundur pakai deadline absolut supaya tetap akurat
  // walau tab di-background (setInterval bisa tertahan di HP). Kalau habis,
  // link ditutup dan tidak bisa dipakai lagi — duit orang, jadi harus jelas.
  const DL_TTL_S = 600;
  function startDlCountdown(deadline) {
    let iv = null;
    const tick = () => {
      const el = document.querySelector("#dl-countdown");
      if (!el) { if (iv) clearInterval(iv); return; }
      const left = Math.max(0, deadline - Date.now());
      const m = Math.floor(left / 60000);
      const s = Math.floor((left % 60000) / 1000);
      el.textContent = m + ":" + String(s).padStart(2, "0");
      if (left <= 0) {
        clearInterval(iv);
        showNote("⏱ Link download sudah kadaluarsa dan TIDAK bisa dipakai lagi. Kalau belum sempat unduh, hubungi kami lewat TikTok @arvsupply.");
      }
    };
    tick();
    iv = setInterval(tick, 1000);
    return iv;
  }
  // Hitung mundur bayar QRIS ARV Finance dari expires_at server (15 menit).
  // Pola sama seperti startDlCountdown: cek elemen tiap detik, berhenti
  // sendiri kalau elemennya sudah tidak ada (note diganti note lain).
  function startPayCountdown(expiresAt) {
    if (payIv) clearInterval(payIv);
    const tick = () => {
      const el = document.querySelector("#pay-countdown");
      if (!el) { if (payIv) clearInterval(payIv); payIv = null; return; }
      const left = Math.max(0, new Date(expiresAt).getTime() - Date.now());
      const m = Math.floor(left / 60000);
      const s = Math.floor((left % 60000) / 1000);
      el.textContent = m + ":" + String(s).padStart(2, "0");
      if (left <= 0) { clearInterval(payIv); payIv = null; }
    };
    tick();
    payIv = setInterval(tick, 1000);
  }
  // Note gagal + tombol coba lagi (buat order ARV baru — kembali ke
  // langkah 1 ringkasan order, BUKAN langsung bikin order). Dipakai poll()
  // saat pembayaran expired/cancelled/gagal dan saat waktu cek habis.
  function showRetryNote(html) {
    showNote(html + '<br><button class="btn-beli" id="btn-retry-pay" type="button" style="margin-top:8px">🔄 Buat pembayaran baru</button><br><div style="text-align:center;margin-top:10px">Pembelianmu bermasalah? <a href="https://www.tiktok.com/@arvsupply" target="_blank" rel="noopener">💬 DM kita ya</a></div>');
    const rb = document.querySelector("#btn-retry-pay");
    if (rb) rb.addEventListener("click", () => { showPayMethodStep(); });
  }
  // Muat lib QR (/qrcode.min.js, qrcode-generator 1.4.4, MIT) secara malas —
  // hanya saat pembeli bayar, supaya katalog tidak ikut berat. Dipakai
  // showArvQr untuk menggambar QR dari qris_payload.
  function loadQrLib() {
    if (window.qrcode) return Promise.resolve(true);
    return new Promise((resolve) => {
      const s = document.createElement("script");
      s.src = "/qrcode.min.js";
      s.onload = () => resolve(!!window.qrcode);
      s.onerror = () => resolve(false);
      document.head.appendChild(s);
    });
  }
  async function api(path, opts) {
    const res = await fetch(FN + path, {
      method: (opts && opts.method) || "GET",
      headers: { apikey: SUPABASE_ANON_KEY, "Content-Type": "application/json" },
      body: opts && opts.body,
    });
    return res.json().catch(() => ({}));
  }
  // Sama seperti api(), tapi ke endpoint ARV Finance (live). Dipakai
  // seluruh alur beli ARV (pay-create, check-order, paid-download).
  async function apiArv(path, opts) {
    const res = await fetch(ARV_FN + path, {
      method: (opts && opts.method) || "GET",
      headers: { apikey: ARV_ANON_KEY, "Content-Type": "application/json" },
      body: opts && opts.body,
    });
    return res.json().catch(() => ({}));
  }
  function resetBuyButton() {
    btn.disabled = false;
    btn.textContent = "Beli — " + formatRp(currentPaidPrice);
  }
  async function poll(orderId, product, celebrate, apiCall) {
    // apiCall: apiArv untuk order ARV Finance, api (live) untuk order
    // Midtrans cadangan. Default live supaya jalur cadangan tidak berubah.
    const ac = apiCall || api;
    // Gagal cek berturut-turut (backend mati / order tidak ada): jangan
    // polling diam-diam sampai 15 menit tanpa kabar (kelemahan 2026-12-08).
    let failCount = 0;
    for (let i = 0; i < POLL_MAX; i++) {
      await new Promise((r) => setTimeout(r, POLL_MS));
      let st = {};
      try { st = await ac("check-order?order_id=" + encodeURIComponent(orderId)); } catch (e) {}
      if (!st || typeof st.status === "undefined") {
        // Order tidak ditemukan = pasti, tidak usah ditunggu.
        if (st && st.error === "order_not_found") {
          showNote("Order tidak ditemukan. Silakan coba beli lagi.");
          resetBuyButton();
          return false;
        }
        failCount++;
        if (failCount >= 3) {
          showNote("Tidak bisa memeriksa pembayaran (server tidak merespons). Coba muat ulang halaman ini.");
          resetBuyButton();
          return false;
        }
        continue;
      }
      failCount = 0;
      if (st.status === "paid" && st.download_token) {
        if (payIv) { clearInterval(payIv); payIv = null; }
        // Voucher telur yang tersimpan di HP ini baru saja terpakai di
        // order ini: hapus salinannya supaya chip "Lihat Hadiah" tidak
        // menampilkan kode yang sudah hangus.
        try {
          if (st.voucher_code) {
            const savedV = JSON.parse(localStorage.getItem("arv-mystery-voucher") || "null");
            if (savedV && savedV.code === st.voucher_code) {
              localStorage.removeItem("arv-mystery-voucher");
              window.dispatchEvent(new CustomEvent("arv-voucher-used", { detail: { code: st.voucher_code } }));
            }
          }
        } catch (e) {}
        // Pastikan order ini untuk skill di halaman ini (check-order
        // mengembalikan product; kalau belum ada, pakai product yang
        // diteruskan ke poll). Kalau bukan, jangan tampilkan link download
        // — pembeli skill A tidak boleh dapat file skill B (bug 2026-12-08:
        // Mixed Kinetik menampilkan file UI Lirik setelah beli UI Lirik).
        const orderProduct = st.product || product;
        if (orderProduct !== currentPaidProduct) {
          note.classList.add("hidden");
          resetBuyButton();
          return false;
        }
        let dl = {};
        try { dl = await ac("paid-download?token=" + encodeURIComponent(st.download_token)); } catch (e) {}
        // Bundle Flash Sale: paid-download mengembalikan
        // { files: [{url, file_name, file_size} x3], expires_at } —
        // tampilkan 3 tombol download terpisah berlabel nama skill,
        // hitung mundur link 10 menit yang sama untuk ketiganya.
        // Jalur satuan (dl.url tunggal) di bawah tidak berubah.
        const dlFiles = (dl && Array.isArray(dl.files)) ? dl.files.filter((f) => f && f.url) : [];
        if (dlFiles.length) {
          clearArvQr(product);
          try { trackStat("download", product); } catch (e) {}
          const dlDeadline = dl.expires_at ? new Date(dl.expires_at).getTime() : Date.now() + DL_TTL_S * 1000;
          const dlLabel = (f) => {
            const n = String(f.file_name || "").toLowerCase();
            if (n.indexOf("keyflow") !== -1) return "DOWNLOAD KEYFLOW";
            if (n.indexOf("editorial") !== -1 || n.indexOf("zine") !== -1) return "DOWNLOAD EDITORIAL ZINE";
            if (n.indexOf("ui") !== -1) return "DOWNLOAD UI LIRIK";
            return "DOWNLOAD " + String(f.file_name || "SKILL").replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").toUpperCase();
          };
          const dlRank = (f) => {
            const lbl = dlLabel(f);
            return lbl === "DOWNLOAD UI LIRIK" ? 0 : (lbl === "DOWNLOAD EDITORIAL ZINE" ? 1 : (lbl === "DOWNLOAD KEYFLOW" ? 2 : 3));
          };
          const dlButtons = dlFiles.slice().sort((a, b) => dlRank(a) - dlRank(b)).map((f) => {
            const size = f.file_size ? " · " + idBytes(f.file_size) : "";
            return '<a class="btn-download bundle-dl-btn" href="' + escapeHtml(f.url) + '" download><span class="dl-ico">⬇</span><span class="bundle-dl-txt">' + escapeHtml(dlLabel(f)) + '<small>' + escapeHtml(f.file_name || "") + escapeHtml(size) + '</small></span></a>';
          }).join("");
          showNote(tiktokWarningHTML() + 'Pembayaran berhasil! 🎉<br>Ini 3 skill bundle kamu — download satu-satu ya:<div class="bundle-dl-list">' + dlButtons + '</div><div id="fb-invite-host"></div>⏱ Link berlaku <b id="dl-countdown">10:00</b> — segera unduh sekarang!<br><span class="dl-warning">⚠️ Kalau sudah kadaluarsa, link ini ditutup dan TIDAK bisa dipakai lagi.</span>');
          if (celebrate) {
            note.classList.add("pop-in");
            try { fireArvConfetti(); } catch (e) {}
          }
          btn.textContent = "✅ Sudah dibeli";
          btn.disabled = true;
          // Hitung mundur tetap jalan sampai link kadaluarsa (ketiga
          // file berbagi jendela 10 menit yang sama); klik satu tombol
          // hanya menandai tombol itu, bukan menghentikan hitungan.
          startDlCountdown(dlDeadline);
          let dlInviteSent = false;
          document.querySelectorAll(".bundle-dl-btn").forEach((a) => {
            a.addEventListener("click", () => {
              a.classList.add("done");
              const ico = a.querySelector(".dl-ico");
              if (ico) ico.textContent = "✓";
              // Sinyal undangan feedback tahap 1 (feedback.js) pada
              // klik download pertama — undangan menempel di
              // #fb-invite-host di bawah tombol, tidak menutupi tombol.
              if (!dlInviteSent) {
                dlInviteSent = true;
                try { window.dispatchEvent(new CustomEvent("arv-downloaded", { detail: { skill_id: product, kind: "paid", order_id: orderId, download_token: st.download_token, amount: (typeof st.amount === "number" ? st.amount : null), buyer_name: (function () { try { return sessionStorage.getItem("arv-buyer-name") || ""; } catch (e) { return ""; } })() } })); } catch (e) {}
              }
            });
          });
          return true;
        }
        if (dl.url) {
          clearArvQr(product);
          try { trackStat("download", product); } catch (e) {}
          // Pakai expires_at dari server kalau ada: link hasil refresh atau
          // tab lain harus hitung mundur dari SISA waktu, bukan 10:00 penuh.
          const dlDeadline = dl.expires_at ? new Date(dl.expires_at).getTime() : Date.now() + DL_TTL_S * 1000;
          showNote(tiktokWarningHTML() + 'Pembayaran berhasil! 🎉<br><div class="dl-row"><img class="dl-cat dl-cat-left" src="/assets/comic/cat_cool.png" alt=""><a id="dl-link" class="btn-download" href="' + escapeHtml(dl.url) + '" download><span class="dl-ico">⬇</span> DOWNLOAD SKILL</a><img class="dl-cat dl-cat-right" src="/assets/comic/cat_kitten.png" alt=""></div>⏱ Link berlaku <b id="dl-countdown">10:00</b> — segera unduh sekarang!<br><span class="dl-warning">⚠️ Kalau sudah kadaluarsa, link ini ditutup dan TIDAK bisa dipakai lagi.</span>');
          // Rayakan HANYA saat verifikasi langsung (celebrate=true); refresh/pulih tidak.
          if (celebrate) {
            note.classList.add("pop-in");
            try { fireArvConfetti(); } catch (e) {}
          }
          btn.textContent = "✅ Sudah dibeli";
          btn.disabled = true;
          const dlIv = startDlCountdown(dlDeadline);
          const dlLink = document.querySelector("#dl-link");
          let dlCelebrated = false;
          if (dlLink) dlLink.addEventListener("click", () => {
            clearInterval(dlIv);
            const cd = document.querySelector("#dl-countdown");
            if (cd) cd.textContent = "✓ diunduh";
            // Sinyal download pertama: Telur Misteri langsung tampil
            // (bos 14 Des 2026), sama seperti jalur gratis & bundle.
            if (!dlCelebrated) {
              dlCelebrated = true;
              try { window.dispatchEvent(new CustomEvent("arv-downloaded", { detail: { skill_id: product, kind: "paid", order_id: orderId, download_token: st.download_token, amount: (typeof st.amount === "number" ? st.amount : null), buyer_name: (function () { try { return sessionStorage.getItem("arv-buyer-name") || ""; } catch (e) { return ""; } })() } })); } catch (e) {}
            }
          });
          return true;
        }
        // Link tidak bisa dibuat: bedakan kadaluarsa (token sudah dipakai dan
        // link 10 menitnya habis — muat ulang tidak membantu) dari gagal
        // sesaat (gangguan jaringan/server — muat ulang boleh dicoba).
        if (dl.error === "invalid_or_expired_link") {
          showNote("⏱ Link download sudah kadaluarsa dan TIDAK bisa dipakai lagi. Kalau belum sempat unduh, hubungi kami lewat TikTok @arvsupply.");
          clearSavedOrder(product);
        } else {
          showNote("Pembayaran lunas, tapi link download gagal dibuat. Coba muat ulang halaman ini.");
        }
        resetBuyButton();
        return false;
      }
      // Lunas tapi tanpa download_token: token hanya dibagikan 24 jam
      // sesudah lunas (check-order). Pembeli yang kembali lewat dari itu
      // harus diberi tahu jujur, bukan dibiarkan menunggu sampai
      // pengecekan habis (bos 2026-12-15).
      if (st.status === "paid" && !st.download_token) {
        if (payIv) { clearInterval(payIv); payIv = null; }
        showNote("✅ Pembayaranmu sudah lunas, tapi link download-nya sudah kadaluarsa (berlaku 24 jam). Hubungi kami lewat TikTok @arvsupply ya, nanti kami bantu kirim filenya.");
        clearSavedOrder(product);
        resetBuyButton();
        return false;
      }
      if (["denied", "cancelled", "expired", "failed"].includes(st.status)) {
        clearSavedOrder(product);
        if (payIv) { clearInterval(payIv); payIv = null; }
        showRetryNote("Pembayaran " + st.status + ".");
        resetBuyButton();
        return false;
      }
    }
    if (payIv) { clearInterval(payIv); payIv = null; }
    showRetryNote("Waktu pengecekan habis. Kalau sudah bayar, muat ulang halaman ini — link download muncul otomatis.");
    resetBuyButton();
    return false;
  }
  // Tombol kembali di halaman bayar Midtrans harus balik ke halaman ini
  // (bawa ?skill= kalau ada). Midtrans memakai URL ini sebagai redirect_url
  // (finish_url); ARV Finance tidak memakai redirect (QR tampil di halaman).
  const fu = new URLSearchParams(location.search);
  fu.set("paid", "1");
  const finishUrl = location.origin + location.pathname + "?" + fu.toString();
  // ---------- Jalur utama: ARV Finance ----------
  // QRIS tampil di halaman ini — pembeli scan dari HP-nya sendiri sambil
  // halaman ini memantau lewat polling. Tidak buka tab baru. QR digambar
  // sendiri dari qris_payload pay-create (tidak ada qris_image_url /
  // checkout_url dari server — pay-create hanya mengembalikan payload).
  // ---------- QRIS tahan refresh + tahan browser ditutup ----------
  // Data QR (payload, nominal, expires_at) HANYA ada di respons
  // pay-create — check-order tidak mengembalikannya. Dulu yang disimpan
  // cuma order_id, jadi habis refresh poll() hanya bisa menunggu diam-diam:
  // QR tidak pernah digambar lagi dan pembeli mengira QR-nya hilang
  // (perbaikan 2026-12-09: data QR ikut disimpan per produk).
  // 2026-12-15 (laporan bos): penyimpanan pindah sessionStorage →
  // localStorage. sessionStorage mati saat browser ditutup / aplikasi
  // dibunuh, jadi pembeli yang keluar untuk bayar lalu browsernya
  // tertutup kehilangan status pembayaran dan disuruh beli dari awal.
  // localStorage bertahan; backend memang mendukung pemulihan 24 jam
  // (check-order tetap memberi download_token selama 24 jam sesudah
  // lunas). Entri dibersihkan sesudah 48 jam supaya order lama tidak
  // menghantui. sessionStorage lama tetap dibaca sekali sebagai migrasi
  // untuk order yang sedang berjalan saat pembaruan ini naik.
  const ORDER_KEEP_MS = 48 * 60 * 60 * 1000;
  function storeGet(key) {
    try {
      const v = localStorage.getItem(key);
      if (v !== null) return v;
    } catch (e) {}
    try { return sessionStorage.getItem(key); } catch (e) { return null; }
  }
  function storeSet(key, value) {
    try { localStorage.setItem(key, value); return; } catch (e) {}
    try { sessionStorage.setItem(key, value); } catch (e) {}
  }
  function storeRemove(key) {
    try { localStorage.removeItem(key); } catch (e) {}
    try { sessionStorage.removeItem(key); } catch (e) {}
  }
  function saveArvQr(product, data) {
    try {
      const map = JSON.parse(storeGet("arv-paid-qr") || "{}");
      map[product] = {
        order_id: data.order_id,
        amount: data.amount,
        base_amount: data.base_amount,
        qris_payload: data.qris_payload,
        expires_at: data.expires_at,
        title: productName(),
        saved_at: Date.now(),
      };
      storeSet("arv-paid-qr", JSON.stringify(map));
    } catch (e) {}
  }
  function loadArvQr(product) {
    try {
      const map = JSON.parse(storeGet("arv-paid-qr") || "{}");
      const entry = (map && map[product]) || null;
      if (entry && entry.saved_at && Date.now() - entry.saved_at > ORDER_KEEP_MS) {
        clearSavedOrder(product);
        return null;
      }
      return entry;
    } catch (e) { return null; }
  }
  function clearArvQr(product) {
    try {
      const map = JSON.parse(storeGet("arv-paid-qr") || "{}");
      if (map && map[product]) {
        delete map[product];
        storeSet("arv-paid-qr", JSON.stringify(map));
      }
    } catch (e) {}
  }
  // Hapus semua jejak order produk ini (map order + QR + kunci tunggal
  // lama). Dipakai saat order berakhir (kadaluarsa/gagal/link habis)
  // supaya kunjungan berikutnya tidak memeriksa order mati lagi.
  function clearSavedOrder(product) {
    clearArvQr(product);
    try {
      const orders = JSON.parse(storeGet("arv-paid-orders") || "{}");
      if (orders && orders[product]) {
        delete orders[product];
        storeSet("arv-paid-orders", JSON.stringify(orders));
      }
      if (storeGet("arv-paid-product") === product) {
        storeRemove("arv-paid-order");
        storeRemove("arv-paid-product");
      }
    } catch (e) {}
  }
  // Simpan order per produk (map JSON) supaya beli 2 skill tidak saling
  // menimpa; kunci tunggal lama tetap ditulis sebagai fallback.
  function savePaidOrder(product, orderId) {
    try {
      const orders = JSON.parse(storeGet("arv-paid-orders") || "{}");
      orders[product] = orderId;
      storeSet("arv-paid-orders", JSON.stringify(orders));
      storeSet("arv-paid-order", orderId);
      storeSet("arv-paid-product", product);
    } catch (e) {}
  }
  // Gambar note QRIS dari data pay-create — dipakai saat lanjutkan
  // pembelian DAN saat pulih habis refresh. Countdown lanjut dari
  // expires_at yang tersimpan, bukan mulai lagi dari 15:00.
  function showArvQr(data) {
    // Nominal PERSIS dari server (harga + kode unik) — pembeli WAJIB bayar
    // segitu, bukan harga katalog. Kode unik yang membuat ARV Finance bisa
    // mencocokkan pembayaran ke order ini.
    // TAMPILAN (bos 10 Des 04:19–04:20 WIB, dipertahankan dari PR #8):
    // total bayar PALING MENONJOL duluan + rincian harga + kode unik,
    // supaya pembeli tidak merasa tertipu (katalog 7k tapi QR minta 7,8k);
    // panduan scan 1 HP ala gambar Telegram bos (SS QR → upload dari
    // galeri di aplikasi pembayaran). Tombol "Buka Halaman Bayar" Lunasi
    // TIDAK ADA lagi — pay-create tidak mengembalikan checkout_url.
    // Diperbesar 10 Des 18:30 WIB (mockup Total QRIS disetujui bos):
    // total BESAR persis di atas QR + rincian kode unik + peringatan
    // jangan dibulatkan; di bawah QR ada logo QRIS + "Bayar pakai QRIS" besar.
    const base = Number(data.base_amount) || currentPaidPrice;
    const uniq = Number(data.amount) - base;
    showNote(
      '<div style="text-align:center">' +
      '<div style="font-size:38px;font-weight:900;line-height:1.1">Total : ' + formatRp(data.amount) + '</div>' +
      '<div style="font-size:17px;font-weight:700;margin-top:4px">(' + formatRp(base) + ' + kode unik ' + formatRp(uniq) + ')</div>' +
      '<div style="font-size:14px;font-weight:700;color:#b3261e;margin-top:2px">Bayar persis, jangan dibulatkan</div>' +
      '</div>' +
      '<div class="muted small" style="text-align:center">Kode unik ini penanda orderanmu — biar pembayaranmu langsung kehitung otomatis.</div>' +
      '<div style="text-align:left;background:#fff;border:2px solid var(--ink);border-radius:12px;padding:10px 12px;margin:10px 0">' +
      '🟢 <b>Cara Scan QRIS pakai 1 HP:</b><br>' +
      '👉 Tap tombol <b>Download QRIS</b> di bawah QR ini<br>' +
      '👉 Buka DANA / GoPay / OVO / m-banking → Scan QRIS → upload foto QR dari galeri<br>' +
      '👉 Bayar <b>' + formatRp(data.amount) + '</b> persis, jangan dibulatkan<br>' +
      '✅ <b>Bisa pakai semua jenis m-banking / E-wallet</b>' +
      '</div>' +
      '<div id="arv-qr-box" style="width:fit-content;margin:10px auto;background:#fff;padding:8px;border:3px solid var(--ink);border-radius:12px;line-height:0;min-width:240px;min-height:240px;display:flex;align-items:center;justify-content:center">Memuat QR…</div>' +
      '<div style="max-width:340px;margin:10px auto 0">' +
      '<button type="button" id="arv-qr-download" disabled style="width:100%;min-height:50px;font-size:17px;font-weight:900;border:3px solid var(--ink);border-radius:12px;background:var(--ink);color:#fff;cursor:pointer;opacity:.55">⬇ Download QRIS</button>' +
      '<button type="button" id="arv-qr-check" style="width:100%;min-height:50px;margin-top:8px;font-size:16px;font-weight:800;border:3px solid var(--ink);border-radius:12px;background:#fff;color:var(--ink);cursor:pointer">🔄 Cek Status Pembayaran</button>' +
      '<div id="arv-qr-status" class="muted small" style="text-align:center;margin-top:8px;min-height:18px"></div>' +
      '</div>' +
      '<div style="text-align:center;margin:12px 0 4px">' +
      '<img src="/assets/pay/qris.png" alt="QRIS" style="width:110px;max-width:40vw;height:auto;display:block;margin:0 auto 6px">' +
      '<div style="font-size:24px;font-weight:900">Bayar pakai QRIS</div>' +
      '</div>' +
      '⏱ Bayar sebelum <b id="pay-countdown">15:00</b> — setelah bayar, link download muncul otomatis di sini.' +
      '<div style="text-align:center;margin-top:14px">Pembelianmu bermasalah?<br><a href="https://www.tiktok.com/@arvsupply" target="_blank" rel="noopener" class="btn-beli" style="display:inline-block;text-decoration:none;margin-top:6px">💬 DM kita ya</a></div>'
    );
    // QR digambar sendiri dari qris_payload pakai lib qrcode-generator
    // (lokal, /qrcode.min.js, dimuat malas). pay-create tidak memberi
    // qris_image_url, jadi tidak ada <img> cadangan — kalau lib gagal,
    // pembeli diarahkan buat pembayaran baru (langkah 1).
    if (data.qris_payload) {
      loadQrLib().then((ok) => {
        const box = document.querySelector("#arv-qr-box");
        if (!box || !box.isConnected) return;
        if (!ok) { showRetryNote("QR gagal digambar."); return; }
        try {
          const qr = qrcode(0, "M");
          qr.addData(data.qris_payload);
          qr.make();
          box.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 8 });
          const svg = box.querySelector("svg");
          if (svg) { svg.style.width = "240px"; svg.style.maxWidth = "78vw"; svg.style.height = "auto"; svg.style.display = "block"; }
          // Tombol Download QRIS (bos 15 Des 2026): gambar QR yang sama ke
          // canvas PNG resolusi tinggi + nominal, simpan sebagai file —
          // pembeli tidak perlu screenshot. QR digambar ulang dari modul
          // qrcode-generator (bukan dari SVG) supaya hasil PNG tajam.
          const dlBtn = document.querySelector("#arv-qr-download");
          if (dlBtn) {
            dlBtn.disabled = false;
            dlBtn.style.opacity = "1";
            dlBtn.addEventListener("click", () => {
              const statusEl = document.querySelector("#arv-qr-status");
              try {
                const count = qr.getModuleCount();
                const size = 1024;
                const quiet = 4; // modul tepi putih wajib untuk scan
                const cell = size / (count + quiet * 2);
                const canvas = document.createElement("canvas");
                canvas.width = size;
                canvas.height = size + 150;
                const ctx = canvas.getContext("2d");
                ctx.fillStyle = "#ffffff";
                ctx.fillRect(0, 0, canvas.width, canvas.height);
                ctx.fillStyle = "#000000";
                for (let r = 0; r < count; r++) {
                  for (let c = 0; c < count; c++) {
                    if (qr.isDark(r, c)) {
                      ctx.fillRect(Math.floor((c + quiet) * cell), Math.floor((r + quiet) * cell), Math.ceil(cell), Math.ceil(cell));
                    }
                  }
                }
                ctx.fillStyle = "#111111";
                ctx.textAlign = "center";
                ctx.font = "900 52px sans-serif";
                ctx.fillText("ARV Supply — QRIS", size / 2, size + 62);
                ctx.font = "700 44px sans-serif";
                ctx.fillText("Bayar persis " + formatRp(data.amount), size / 2, size + 122);
                canvas.toBlob((blob) => {
                  if (!blob) throw new Error("blob gagal");
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = "QRIS-ARV-Supply-" + String(data.amount) + ".png";
                  document.body.appendChild(a);
                  a.click();
                  a.remove();
                  setTimeout(() => URL.revokeObjectURL(url), 4000);
                  if (statusEl) statusEl.textContent = "QR tersimpan. Buka aplikasi pembayaranmu → Scan QRIS → upload dari galeri ya.";
                }, "image/png");
              } catch (e) {
                if (statusEl) statusEl.textContent = "Download gagal di browser ini — screenshot QR di atas juga bisa ya.";
              }
            });
          }
        } catch (e) { showRetryNote("QR gagal digambar."); }
      });
    }
    // Tombol Cek Status Pembayaran (bos 15 Des 2026): cek sekali ke
    // check-order dan laporkan hasilnya di tempat. Poll otomatis (3 detik)
    // tetap berjalan dan yang menampilkan link download — tombol ini tidak
    // mengambil alih alur itu, hanya memberi kabar instan ke pembeli.
    const checkBtn = document.querySelector("#arv-qr-check");
    if (checkBtn) {
      if (!data.order_id) { checkBtn.style.display = "none"; }
      checkBtn.addEventListener("click", async () => {
        const statusEl = document.querySelector("#arv-qr-status");
        checkBtn.disabled = true;
        checkBtn.textContent = "Memeriksa…";
        let st = {};
        try { st = await apiArv("check-order?order_id=" + encodeURIComponent(data.order_id)); } catch (e) {}
        checkBtn.disabled = false;
        checkBtn.textContent = "🔄 Cek Status Pembayaran";
        if (!statusEl) return;
        if (st && st.status === "paid") {
          statusEl.textContent = "✅ Pembayaran terdeteksi! Link download muncul sebentar lagi di halaman ini.";
        } else if (st && ["denied", "cancelled", "expired", "failed"].includes(st.status)) {
          statusEl.textContent = "Pembayaran " + st.status + " — buat pembayaran baru ya, QR ini sudah tidak berlaku.";
        } else if (st && typeof st.status !== "undefined") {
          statusEl.textContent = "Belum terdeteksi. Kalau baru bayar, tunggu ±30 detik lalu cek lagi ya.";
        } else {
          statusEl.textContent = "Server belum merespons — coba cek lagi sebentar.";
        }
      });
    }
    if (data.expires_at) startPayCountdown(data.expires_at);
  }
  // Pulihkan order habis refresh: cek status dulu, baru gambar QR kalau
  // order masih menunggu bayar. Dipanggil dari blok pulih di bawah.
  // apiCall: apiArv untuk order ARV Finance (tersimpan), api (live) untuk
  // ?order_id= warisan Midtrans.
  async function restorePendingOrder(orderId, product, apiCall) {
    const ac = apiCall || api;
    let st = {};
    try { st = await ac("check-order?order_id=" + encodeURIComponent(orderId)); } catch (e) {}
    if (!st || typeof st.status === "undefined") {
      if (st && st.error === "order_not_found") {
        showNote("Order tidak ditemukan. Silakan coba beli lagi.");
        resetBuyButton();
        return;
      }
      // Server tidak merespons: serahkan ke poll (3x gagal → pesan).
      poll(orderId, product, false, ac);
      return;
    }
    if (st.status === "paid") { poll(orderId, product, false, ac); return; }
    if (["denied", "cancelled", "expired", "failed"].includes(st.status)) {
      clearSavedOrder(product);
      showRetryNote("Pembayaran " + st.status + ".");
      resetBuyButton();
      return;
    }
    // Masih pending: gambar lagi QR dari data yang tersimpan saat klik Beli.
    const qr = loadArvQr(product);
    if (qr && qr.order_id === orderId && qr.qris_payload && qr.expires_at && new Date(qr.expires_at).getTime() > Date.now()) {
      btn.disabled = true;
      showArvQr(qr);
      btn.textContent = "Menunggu pembayaran…";
      poll(orderId, product, false, ac);
      return;
    }
    // QR tidak tersimpan (mis. order dibuat di browser lain) atau sudah
    // kadaluarsa: jangan gantung di "Memeriksa…" — arahkan bikin baru.
    clearSavedOrder(product);
    showRetryNote("QR pembayaran sebelumnya sudah tidak berlaku.");
    resetBuyButton();
  }
  // Nama produk untuk ringkasan order — dari judul halaman detail.
  function productName() {
    const el = document.querySelector("#dl-name");
    return (el && el.textContent.trim()) || currentPaidProduct || "Skill";
  }
  // Validasi ringan kontak (bos 10 Des 10:56 WIB): email (ada @ + titik
  // (bos 10 Des 15:19 WIB: "format yg benar, biar gak ngisi asal-asalan").
  // Email: pola lengkap user@domain.tld (TLD min 2 huruf, tanpa spasi,
  // tanpa titik ganda). HP: nomor Indonesia 08xx / 62xx / +62xx.
  function validContact(v) {
    const s = String(v || "").trim();
    if (!s || s.length > 100) return false;
    if (s.indexOf("@") >= 0) {
      return /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(s) && s.indexOf("..") < 0;
    }
    const d = s.replace(/[\s\-.]/g, "");
    return /^(?:\+?62|0)?8\d{8,11}$/.test(d);
  }
  // Validasi nama (bos 10 Des 11:03 WIB): wajib diisi, maks 100 karakter.
  // Format benar (bos 10 Des 15:19 WIB): minimal 2 huruf, tanpa angka.
  function validName(v) {
    const s = String(v || "").trim();
    if (s.length < 2 || s.length > 100) return false;
    if (/\d/.test(s)) return false;
    const letters = s.match(/\p{L}/gu);
    return !!letters && letters.length >= 2;
  }
  // Validasi email saja (bos 10 Des 16:47 WIB: download gratis wajib isi
  // nama + email) — pola yang sama dengan cabang email di validContact.
  function validEmail(v) {
    const s = String(v || "").trim();
    if (!s || s.length > 100) return false;
    return /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(s) && s.indexOf("..") < 0;
  }
  // ---------- Download GRATIS — wajib isi nama + email dulu ----------
  // (bos 10 Des 16:47 WIB: "download gratis sekarang mirip sama yang
  // berbayar, pas di klik download muncul kolom dibawahnya harus ngisi
  // nama dan email"). Form muncul di bawah tombol (panel yang sama dengan
  // langkah bayar), tombol Download nonaktif sampai NAMA + EMAIL valid.
  // Data dikirim ke free-download dan disimpan sebagai lead; unduhan tetap
  // lewat signed URL 10 menit. Diekspos ke window karena tombol gratis
  // (#dl-button) dipasang di luar IIFE ini.
  function showFreeForm(fileId, btn) {
    if (!fileId) return;
    showNote(
      '<div style="text-align:left"><b>Download gratis</b></div>' +
      '<div class="pay-summary">' +
      '<div class="pay-row"><span>Produk</span><b>' + escapeHtml(productName()) + '</b></div>' +
      '<div class="pay-row"><span>Harga</span><b>Rp.0</b></div>' +
      '</div>' +
      '<label style="display:block;text-align:left;margin-top:10px"><b>Nama</b> <span style="color:#C0392B">*</span>' +
      '<input id="free-name" type="text" autocomplete="name" maxlength="100" placeholder="Nama kamu" style="width:100%;box-sizing:border-box;margin-top:4px;padding:10px;border:2px solid var(--ink);border-radius:10px;font:inherit">' +
      '<span id="free-name-hint" style="display:none;color:#C0392B;font-size:12px">Nama minimal 2 huruf, tanpa angka.</span></label>' +
      '<label style="display:block;text-align:left;margin-top:10px"><b>Email</b> <span style="color:#C0392B">*</span>' +
      '<input id="free-email" type="email" inputmode="email" autocomplete="email" placeholder="contoh: kamu@email.com" style="width:100%;box-sizing:border-box;margin-top:4px;padding:10px;border:2px solid var(--ink);border-radius:10px;font:inherit">' +
      '<span id="free-email-hint" style="display:none;color:#C0392B;font-size:12px">Isi email yang benar (contoh: kamu@email.com).</span><br>' +
      '<span class="muted small">Wajib diisi — untuk menghubungimu kalau ada kendala dengan download ini.</span></label>' +
      tiktokWarningHTML() +
      '<button class="btn-beli" id="btn-free-download" type="button" style="margin-top:8px" disabled>Download</button>' +
      '<button class="btn-tutor" id="btn-free-cancel" type="button">Batal</button>'
    );
    if (btn) { btn.disabled = true; btn.textContent = "Isi data dulu…"; }
    const nameEl = document.querySelector("#free-name");
    const emailEl = document.querySelector("#free-email");
    const dl = document.querySelector("#btn-free-download");
    const nameHint = document.querySelector("#free-name-hint");
    const emailHint = document.querySelector("#free-email-hint");
    const syncDl = () => {
      const nameOk = validName(nameEl ? nameEl.value : "");
      const emailOk = validEmail(emailEl ? emailEl.value : "");
      if (dl) dl.disabled = !(nameOk && emailOk);
      if (nameHint) nameHint.style.display = (nameEl && nameEl.value.trim() && !nameOk) ? "block" : "none";
      if (emailHint) emailHint.style.display = (emailEl && emailEl.value.trim() && !emailOk) ? "block" : "none";
    };
    if (nameEl) nameEl.addEventListener("input", syncDl);
    if (emailEl) {
      emailEl.addEventListener("input", syncDl);
      try { emailEl.focus(); } catch (e) {}
    }
    if (dl) dl.addEventListener("click", () => {
      const buyerName = ((document.querySelector("#free-name") || {}).value || "").trim();
      const buyerEmail = ((document.querySelector("#free-email") || {}).value || "").trim();
      if (!validName(buyerName) || !validEmail(buyerEmail)) return;
      // Bos 11 Des 17:08 WIB: sesudah isi nama+email, prompt follow dulu;
      // lolos (atau sudah pernah follow) baru file terdownload. Formulir
      // tetap terbuka di belakang gerbang — batal follow kembali ke
      // formulir yang sama, data tidak hilang.
      const proceed = () => {
        note.classList.add("hidden");
        // Kembalikan teks tombol dulu supaya freeDownload menyimpan label
        // yang benar ("Beli — Rp.0") dan mengembalikannya setelah unduhan.
        if (btn) btn.textContent = "Beli — Rp.0";
        freeDownload(fileId, btn, { buyer_name: buyerName, buyer_email: buyerEmail });
      };
      if (typeof window.requestFollowThen === "function") window.requestFollowThen(fileId, proceed);
      else proceed();
    });
    const cancel = document.querySelector("#btn-free-cancel");
    if (cancel) cancel.addEventListener("click", () => {
      note.classList.add("hidden");
      if (btn) { btn.disabled = false; btn.textContent = "Beli — Rp.0"; }
    });
  }
  window.showFreeForm = showFreeForm;
  // ---------- Voucher diskon (affiliate, preview 12 Des 2026) ----------
  // Hanya checkout BERBAYAR (showPayMethodStep); form gratis tidak punya
  // kolom ini. Tombol Pakai memanggil RPC validate_voucher di Supabase
  // live (anon): body { p_code, p_product_id }, jawaban { valid, discount_percent } —
  // persen diskon (nama affiliator/komisi tidak pernah sampai ke browser).
  // Harga final tetap dihitung ulang server di pay-create; angka diskon
  // di sini hanya tampilan. Tanpa voucher, alur persis seperti sebelumnya.
  let appliedVoucher = null; // { code, percent } yang sudah lolos RPC
  async function validateVoucher(code, product) {
    // Voucher Telur Misteri: RPC validate_mystery_voucher (butuh kontak
    // pembeli yang sama dengan order asal). Harga final tetap server.
    if (/^(TELUR-|T[CREL]-)/.test(code)) {
      const contactEl = document.querySelector("#buyer-contact");
      const contactVal = ((contactEl && contactEl.value) || "").trim();
      if (!validContact(contactVal)) return { ok: false, kind: "mystery_contact_needed" };
      let mres;
      try {
        const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => ctrl.abort(), 8000) : null;
        try {
          mres = await fetch(SUPABASE_URL + "/rest/v1/rpc/validate_mystery_voucher", {
            method: "POST",
            headers: { apikey: ARV_ANON_KEY, Authorization: "Bearer " + ARV_ANON_KEY, "Content-Type": "application/json" },
            body: JSON.stringify({ p_code: code, p_contact: contactVal, p_product_id: product }),
            signal: ctrl ? ctrl.signal : undefined,
          });
        } finally { if (timer) clearTimeout(timer); }
      } catch (e) {
        return { ok: false, kind: "network" };
      }
      const mdata = await mres.json().catch(() => null);
      if (!mres.ok || !mdata) return { ok: false, kind: "network" };
      if (mdata.valid === true) {
        const pct = Number(mdata.discount_percent);
        if (isFinite(pct) && pct > 0 && pct <= 100) return { ok: true, percent: pct, mystery: true };
        return { ok: false, kind: "network" };
      }
      return { ok: false, kind: String(mdata.reason || "invalid") };
    }
    let res;
    try {
      // Koneksi jelek tidak boleh menggantung tombol "Mengecek…" selamanya.
      const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 8000) : null;
      try {
        res = await fetch(SUPABASE_URL + "/rest/v1/rpc/validate_voucher", {
          method: "POST",
          headers: { apikey: ARV_ANON_KEY, Authorization: "Bearer " + ARV_ANON_KEY, "Content-Type": "application/json" },
          body: JSON.stringify({ p_code: code, p_product_id: product }),
          signal: ctrl ? ctrl.signal : undefined,
        });
      } finally { if (timer) clearTimeout(timer); }
    } catch (e) {
      return { ok: false, kind: "network" };
    }
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      // RPC belum ada / server bermasalah: JANGAN bilang kodenya salah.
      return { ok: false, kind: "network" };
    }
    const row = Array.isArray(data) ? (data[0] || {}) : (data || {});
    const valid = row === true || row.valid === true || row.is_valid === true;
    if (!valid) {
      const reason = String(row.reason || row.error || row.status || "").toLowerCase();
      if (/inactive|nonaktif|tidak aktif|mati|disabled/.test(reason)) return { ok: false, kind: "inactive" };
      if (/not_found|tidak ditemukan|unknown/.test(reason)) return { ok: false, kind: "not_found" };
      return { ok: false, kind: "invalid" };
    }
    let percent = Number(row.discount_percent ?? row.persen_diskon ?? row.diskon_persen ?? row.percent);
    if (!isFinite(percent) || percent <= 0 || percent > 100) percent = 10;
    return { ok: true, percent };
  }
  function voucherErrorText(kind) {
    if (kind === "mystery_contact_needed") return "Voucher Telur Misteri terikat ke kontak pembelinya — isi dulu email/HP yang sama dengan pembelian sebelumnya, lalu klik Pakai lagi ya.";
    if (kind === "mystery_wrong_contact") return "Kode voucher Telur Misteri tidak ditemukan atau kontaknya tidak cocok — pakai email/HP yang sama dengan pembelian sebelumnya ya.";
    if (kind === "mystery_expired") return "Voucher Telur Misteri ini sudah kedaluwarsa (berlaku 24 jam). Hapus kodenya untuk lanjut tanpa voucher ya.";
    if (kind === "mystery_redeemed") return "Voucher ini sudah pernah dipakai. Hapus kodenya untuk lanjut tanpa voucher ya.";
    if (kind === "mystery_bundle_not_allowed") return "Voucher Telur Misteri hanya berlaku untuk skill satuan, tidak untuk bundle. Hapus kodenya untuk lanjut ya.";
    if (kind === "mystery_reserved") return "Voucher ini sedang dipakai di order lain yang belum selesai. Selesaikan atau tunggu order itu kedaluwarsa dulu ya.";
    if (kind === "mystery_not_found") return "Kode voucher Telur Misteri tidak ditemukan atau kontaknya tidak cocok — pakai email/HP yang sama dengan pembelian sebelumnya ya.";
    if (kind === "rate_limited") return "Terlalu banyak percobaan voucher — coba lagi sebentar ya.";
    if (kind === "inactive") return "Kode voucher ini sudah tidak aktif. Hapus kodenya untuk lanjut tanpa voucher, atau pakai kode lain ya.";
    if (kind === "not_found") return "Kode voucher tidak ditemukan. Cek lagi tulisannya ya.";
    if (kind === "network") return "Voucher belum bisa dicek sekarang (server tidak merespons). Coba lagi sebentar, atau hapus kodenya untuk lanjut tanpa voucher.";
    return "Kode voucher tidak ditemukan atau sudah tidak aktif. Cek lagi tulisannya ya.";
  }
  // ---------- Langkah 1 — ringkasan order + pilih metode + nama + kontak ----------
  // TIDAK memanggil pay-create. Tombol "Lanjutkan pembelian" nonaktif
  // sampai NAMA + KONTAK keduanya terisi valid (bos 10 Des 10:56 + 11:03 WIB).
  function showPayMethodStep(msg) {
    const product = currentPaidProduct || getFileId();
    if (!product) { showNote("Produk tidak ditemukan, muat ulang halaman ini."); return; }
    appliedVoucher = null;
    // Hanya ada satu metode (QRIS) — tidak ada kartu pilihan radio;
    // tampilkan logo QRIS kecil + ikon e-wallet + "semua m-banking"
    // (mockup disetujui bos 10 Des 16:10 WIB, gas live).
    showNote(
      (msg ? '<p style="color:#C0392B;font-weight:700">' + escapeHtml(msg) + '</p>' : "") +
      '<div style="text-align:left"><b>Ringkasan order</b></div>' +
      '<div class="pay-summary">' +
        '<div class="pay-row"><span>Produk</span><b>' + escapeHtml(productName()) + '</b></div>' +
        '<div class="pay-row"><span>Harga</span><b>' + formatRp(currentPaidPrice) + '</b></div>' +
        '<div class="pay-row voucher-disc-row" id="voucher-disc-row" hidden><span id="voucher-disc-label">Diskon voucher</span><b id="voucher-disc-amount"></b></div>' +
        '<div class="pay-row voucher-total-row" id="voucher-total-row" hidden><span>Total bayar</span><b id="voucher-total-amount"></b></div>' +
      '</div>' +
      '<div style="text-align:left;margin-top:10px"><b>Metode pembayaran</b></div>' +
      '<div class="pay-method-new">' +
      '<img src="/assets/pay/qris.png" alt="QRIS" class="pay-qris-logo">' +
      '<span class="pay-wallets">' +
      '<img src="/assets/pay/dana.png" alt="DANA">' +
      '<img src="/assets/pay/gopay.png" alt="GoPay">' +
      '<img src="/assets/pay/ovo.png" alt="OVO">' +
      '<img src="/assets/pay/shopeepay.png" alt="ShopeePay">' +
      '<span>semua m-banking</span>' +
      '</span>' +
      '</div>' +
      '<label style="display:block;text-align:left;margin-top:10px"><b>Nama</b> <span style="color:#C0392B">*</span>' +
      '<input id="buyer-name" type="text" autocomplete="name" maxlength="100" placeholder="Nama kamu" style="width:100%;box-sizing:border-box;margin-top:4px;padding:10px;border:2px solid var(--ink);border-radius:10px;font:inherit">' +
      '<span id="buyer-name-hint" style="display:none;color:#C0392B;font-size:12px">Nama minimal 2 huruf, tanpa angka.</span></label>' +
      '<label style="display:block;text-align:left;margin-top:10px"><b>Email atau nomor HP</b> <span style="color:#C0392B">*</span>' +
      '<input id="buyer-contact" type="text" inputmode="text" autocomplete="email" placeholder="contoh: kamu@email.com / 081234567890" style="width:100%;box-sizing:border-box;margin-top:4px;padding:10px;border:2px solid var(--ink);border-radius:10px;font:inherit">' +
      '<span id="buyer-contact-hint" style="display:none;color:#C0392B;font-size:12px">Isi email yang benar (contoh: kamu@email.com) atau nomor HP Indonesia (contoh: 081234567890).</span><br>' +
      '<span class="muted small">Wajib diisi — untuk menghubungimu kalau ada kendala dengan pesananmu.</span></label>' +
      '<label style="display:block;text-align:left;margin-top:10px"><b>Voucher diskon (opsional)</b>' +
      '<span class="voucher-row"><input id="voucher-code" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="32" placeholder="Masukkan kode voucher">' +
      '<button id="btn-voucher-apply" type="button">Pakai</button></span>' +
      '<span id="voucher-msg" class="voucher-msg" hidden></span></label>' +
      '<p class="muted small" id="pay-unique-note">Total akhir di kode bayar sudah termasuk kode unik Rp1–200 — penanda orderanmu, biar pembayaranmu langsung kehitung otomatis. Contoh: ' + formatRp(currentPaidPrice) + ' + Rp1-200 = ' + formatRp(Number(currentPaidPrice) + 1) + '-' + formatRp(Number(currentPaidPrice) + 200) + '. Nominal persisnya muncul setelah kamu lanjutkan pembelian.</p>' +
      tiktokWarningHTML() +
      '<button class="btn-beli" id="btn-continue-pay" type="button" style="margin-top:8px" disabled>Lanjutkan pembelian</button>' +
      '<button class="btn-tutor" id="btn-cancel-pay" type="button">Batal</button>'
    );
    btn.disabled = true;
    btn.textContent = "Isi data pembelian…";
    const nameEl = document.querySelector("#buyer-name");
    const contact = document.querySelector("#buyer-contact");
    const cont = document.querySelector("#btn-continue-pay");
    const nameHint = document.querySelector("#buyer-name-hint");
    const contactHint = document.querySelector("#buyer-contact-hint");
    const syncContinue = () => {
      const nameOk = validName(nameEl ? nameEl.value : "");
      const contactOk = validContact(contact ? contact.value : "");
      if (cont) cont.disabled = !(nameOk && contactOk);
      if (nameHint) nameHint.style.display = (nameEl && nameEl.value.trim() && !nameOk) ? "block" : "none";
      if (contactHint) contactHint.style.display = (contact && contact.value.trim() && !contactOk) ? "block" : "none";
    };
    if (nameEl) nameEl.addEventListener("input", syncContinue);
    if (contact) {
      contact.addEventListener("input", syncContinue);
      try { contact.focus(); } catch (e) {}
    }
    const voucherEl = document.querySelector("#voucher-code");
    const voucherBtn = document.querySelector("#btn-voucher-apply");
    const voucherMsg = document.querySelector("#voucher-msg");
    const setVoucherMsg = (text, ok) => {
      if (!voucherMsg) return;
      voucherMsg.hidden = !text;
      voucherMsg.textContent = text || "";
      voucherMsg.className = "voucher-msg " + (ok ? "voucher-ok" : "voucher-err");
    };
    const renderVoucherSummary = () => {
      const discRow = document.querySelector("#voucher-disc-row");
      const totalRow = document.querySelector("#voucher-total-row");
      const noteEl = document.querySelector("#pay-unique-note");
      const price = Number(currentPaidPrice) || 0;
      if (!appliedVoucher) {
        if (discRow) discRow.hidden = true;
        if (totalRow) totalRow.hidden = true;
        if (noteEl) noteEl.textContent = "Total akhir di kode bayar sudah termasuk kode unik Rp1–200 — penanda orderanmu, biar pembayaranmu langsung kehitung otomatis. Contoh: " + formatRp(price) + " + Rp1-200 = " + formatRp(price + 1) + "-" + formatRp(price + 200) + ". Nominal persisnya muncul setelah kamu lanjutkan pembelian.";
        return;
      }
      const discount = Math.floor(price * appliedVoucher.percent / 100);
      const total = price - discount;
      const discLabel = document.querySelector("#voucher-disc-label");
      const discAmount = document.querySelector("#voucher-disc-amount");
      const totalAmount = document.querySelector("#voucher-total-amount");
      if (discLabel) discLabel.textContent = "Diskon voucher " + appliedVoucher.percent + "%";
      if (discAmount) discAmount.textContent = "−" + formatRp(discount);
      if (totalAmount) totalAmount.textContent = total === 0 ? "GRATIS 🎉" : formatRp(total);
      if (discRow) discRow.hidden = false;
      if (totalRow) totalRow.hidden = false;
      if (noteEl) noteEl.textContent = total === 0
        ? "Voucher 100% — skill ini GRATIS, langsung dapat! Klik Lanjutkan pembelian, link download langsung muncul tanpa bayar."
        : "Total akhir di kode bayar sudah termasuk kode unik Rp1–200 — penanda orderanmu, biar pembayaranmu langsung kehitung otomatis. Contoh: " + formatRp(total) + " + Rp1-200 = " + formatRp(total + 1) + "-" + formatRp(total + 200) + ". Nominal persisnya muncul setelah kamu lanjutkan pembelian.";
    };
    const applyVoucher = async () => {
      const code = ((voucherEl && voucherEl.value) || "").trim().toUpperCase();
      if (voucherEl) voucherEl.value = code;
      if (!code) { setVoucherMsg("Isi dulu kode vouchernya ya.", false); return false; }
      if (appliedVoucher && appliedVoucher.code === code) return true;
      if (voucherBtn) { voucherBtn.disabled = true; voucherBtn.textContent = "Mengecek…"; }
      const r = await validateVoucher(code, product);
      if (voucherBtn) { voucherBtn.disabled = false; voucherBtn.textContent = "Pakai"; }
      // User mengubah/menghapus kode saat pengecekan berjalan: hasil ini
      // basi, jangan pasang diskon untuk kode yang sudah tidak di layar.
      if (((voucherEl && voucherEl.value) || "").trim().toUpperCase() !== code) {
        appliedVoucher = null; renderVoucherSummary(); return false;
      }
      if (!r.ok) {
        appliedVoucher = null;
        renderVoucherSummary();
        setVoucherMsg(voucherErrorText(r.kind), false);
        return false;
      }
      appliedVoucher = { code, percent: r.percent };
      renderVoucherSummary();
      const discount = Math.floor((Number(currentPaidPrice) || 0) * r.percent / 100);
      setVoucherMsg("✅ Voucher terpakai — kamu hemat " + formatRp(discount), true);
      if (voucherBtn) voucherBtn.textContent = "Terpakai ✓";
      return true;
    };
    if (voucherBtn) voucherBtn.addEventListener("click", applyVoucher);
    if (voucherEl) {
      voucherEl.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); applyVoucher(); }
      });
      voucherEl.addEventListener("input", () => {
        // Kode diubah setelah terpakai = diskon lama tidak berlaku lagi,
        // harus klik Pakai lagi supaya yang tampil = yang dikirim server.
        if (appliedVoucher && voucherEl.value.trim().toUpperCase() !== appliedVoucher.code) {
          appliedVoucher = null;
          renderVoucherSummary();
          setVoucherMsg("", false);
          if (voucherBtn) voucherBtn.textContent = "Pakai";
        }
      });
    }
    window.__arvApplyVoucher = applyVoucher;
    // Kode Telur Misteri tersimpan (tombol Pakai Sekarang / voucher
    // terakhir): isi otomatis kolom voucher; terapkan sendiri begitu
    // kontak pembeli valid (validasi mystery butuh kontak).
    let mysteryPrefill = "";
    try {
      mysteryPrefill = sessionStorage.getItem("arv-mystery-code") || "";
      if (!mysteryPrefill) {
        const saved = JSON.parse(localStorage.getItem("arv-mystery-voucher") || "null");
        if (saved && saved.code && saved.expires_at && new Date(saved.expires_at).getTime() > Date.now()) {
          mysteryPrefill = String(saved.code);
        }
      }
    } catch (e) {}
    if (mysteryPrefill && voucherEl) {
      voucherEl.value = mysteryPrefill;
      let autoTried = false;
      const tryAutoApply = () => {
        if (autoTried || appliedVoucher) return;
        if (!validContact(contact ? contact.value : "")) return;
        autoTried = true;
        applyVoucher();
      };
      if (contact) contact.addEventListener("input", tryAutoApply);
      tryAutoApply();
    }
    if (cont) cont.addEventListener("click", () => { startArvBuy(); });
    const cancel = document.querySelector("#btn-cancel-pay");
    if (cancel) cancel.addEventListener("click", () => {
      note.classList.add("hidden");
      resetBuyButton();
    });
  }
  // ---------- Langkah 2 — konfirmasi: BARU panggil pay-create ----------
  // Order dibuat DI SINI (bukan saat klik Beli). Nama + kontak dikirim
  // sebagai buyer_name + buyer_contact (keduanya wajib di server;
  // tanpa/salah satu tidak valid -> pay-create 400).
  let arvBuyInFlight = false;
  async function startArvBuy() {
    if (arvBuyInFlight) return; // dobel ketuk HP kentang != dua order
    arvBuyInFlight = true;
    try { return await startArvBuyInner(); }
    finally { arvBuyInFlight = false; }
  }
  async function startArvBuyInner() {
    const buyerName = ((document.querySelector("#buyer-name") || {}).value || "").trim();
    const contact = ((document.querySelector("#buyer-contact") || {}).value || "").trim();
    if (!validName(buyerName) || !validContact(contact)) {
      showPayMethodStep("Isi dulu nama serta email atau nomor HP yang valid.");
      return;
    }
    const product = currentPaidProduct || getFileId();
    if (!product) { showNote("Produk tidak ditemukan, muat ulang halaman ini."); return; }
    // Kode voucher terisi tapi belum klik Pakai: cek dulu. Kalau salah,
    // berhenti di sini dengan pesan errornya — jangan diam-diam lanjut
    // tanpa diskon, dan jangan kirim kode yang belum lolos ke server.
    const typedVoucher = ((document.querySelector("#voucher-code") || {}).value || "").trim().toUpperCase();
    if (!typedVoucher) appliedVoucher = null;
    if (typedVoucher && (!appliedVoucher || appliedVoucher.code !== typedVoucher)) {
      const ok = typeof window.__arvApplyVoucher === "function" ? await window.__arvApplyVoucher() : false;
      if (!ok) return;
    }
    try { sessionStorage.setItem("arv-buyer-name", buyerName); } catch (e) {}
    const cont = document.querySelector("#btn-continue-pay");
    if (cont) { cont.disabled = true; cont.textContent = "Membuat kode bayar…"; }
    let data = {};
    try {
      data = await apiArv("pay-create", {
        method: "POST",
        body: JSON.stringify({ product, buyer_name: buyerName, buyer_contact: contact, voucher_code: appliedVoucher ? appliedVoucher.code : undefined, is_test: ARV_TEST || undefined }),
      });
    } catch (e) {}
    // Jalur GRATIS Telur Misteri 100%: server mengembalikan order paid
    // + download_token tanpa QR — langsung tampilkan download via poll.
    if (data.paid && data.order_id && data.download_token) {
      savePaidOrder(product, data.order_id);
      try { sessionStorage.removeItem("arv-mystery-code"); } catch (e) {}
      showNote("Voucher 100% terpakai — skill ini GRATIS buat kamu! 🎉 Menyiapkan link download…");
      poll(data.order_id, product, true, apiArv);
      return;
    }
    if (!data.order_id || !data.qris_payload || !data.amount) {
      if (String(data.error || "").indexOf("mystery_") === 0) {
        appliedVoucher = null;
        showPayMethodStep(voucherErrorText(String(data.error)));
      } else if (/voucher/.test(String(data.error || ""))) {
        appliedVoucher = null;
        showPayMethodStep("Kode voucher tidak ditemukan atau sudah tidak aktif, jadi order belum dibuat. Hapus kodenya atau pakai kode lain, lalu lanjutkan lagi ya.");
      } else if (data.error === "rate_limited") {
        showPayMethodStep("Terlalu banyak percobaan — coba lagi sebentar.");
      } else {
        showPayMethodStep("Gagal membuat kode bayar, coba lagi sebentar.");
      }
      return;
    }
    try {
      // Simpan order PER PRODUK (map JSON), supaya beli 2 skill dalam satu
      // tab tidak saling menimpa — sebelumnya satu kunci tunggal membuat
      // pembelian pertama "hilang" kalau beli skill kedua (kelemahan 2026-12-08).
      // Kunci tunggal lama tetap ditulis sebagai fallback.
      savePaidOrder(product, data.order_id);
    } catch (e) {}
    saveArvQr(product, data);
    showArvQr(data);
    btn.textContent = "Menunggu pembayaran…";
    poll(data.order_id, product, true, apiArv);
  }
  // ---------- Jalur cadangan (TIDAK DIPAKAI): Midtrans ----------
  // Disimpan kalau ARV Finance bermasalah. Alur lama: buka halaman bayar Snap
  // Midtrans (QRIS, 15 menit) di tab baru. Untuk mengaktifkan lagi, ganti
  // btn.addEventListener di bawah dari showPayMethodStep ke startMidtransBuy.
  // JANGAN hapus — Midtrans tetap jadi cadangan (bos 2026-12-09).
  async function startMidtransBuy() {
    const product = currentPaidProduct;
    if (!product) {
      showNote("Produk tidak ditemukan, muat ulang halaman ini.");
      return;
    }
    // Buka tab pembayaran SEGERA (sinkron, saat klik) supaya tidak diblokir
    // popup-blocker — window.open setelah await sering dianggap bukan gestur
    // pengguna. URL-nya diisi setelah create-payment berhasil.
    // TANPA "noopener": dengan noopener, window.open mengembalikan null
    // (per spec) sehingga tab kosong tidak bisa dinavigasi ke URL Snap.
    // Tab ini langsung diarahkan ke Midtrans (penyedia pembayaran tepercaya).
    const payWin = window.open("", "_blank");
    btn.disabled = true;
    btn.textContent = "Membuat pembayaran…";
    let data = {};
    try {
      data = await api("create-payment", {
        method: "POST",
        body: JSON.stringify({ product, finish_url: finishUrl }),
      });
    } catch (e) {}
    if (!data.redirect_url || !data.order_id) {
      try { if (payWin) payWin.close(); } catch (e) {}
      showNote("Gagal membuat pembayaran, coba lagi sebentar.");
      resetBuyButton();
      return;
    }
    try {
      // Simpan order PER PRODUK (map JSON), supaya beli 2 skill dalam satu
      // tab tidak saling menimpa — sebelumnya satu kunci tunggal membuat
      // pembelian pertama "hilang" kalau beli skill kedua (kelemahan 2026-12-08).
      // Kunci tunggal lama tetap ditulis sebagai fallback.
      savePaidOrder(product, data.order_id);
    } catch (e) {}
    showNote("Selesaikan pembayaran di tab Midtrans (QRIS, 15 menit), lalu kembali ke sini — link download muncul otomatis.");
    if (payWin) payWin.location.href = data.redirect_url;
    else window.open(data.redirect_url, "_blank", "noopener");
    btn.textContent = "Menunggu pembayaran…";
    poll(data.order_id, product, true);
  }
  btn.addEventListener("click", () => { showPayMethodStep(); });
  // Kembali dari halaman bayar / refresh: order dipulihkan dari
  // sessionStorage; ?order_id= tetap didukung untuk tautan lama Midtrans
  // (dicek ke live), ?paid=1 warisan Lunasi tidak lagi dipakai pembuat
  // order — pemulihan cukup dari order tersimpan (?paid=1 diabaikan).
  const params = new URLSearchParams(location.search);
  const retOrder = params.get("order_id");
  const pageProduct = getFileId();
  // Pulihkan pembelian dari tab ini juga kalau halaman di-refresh polos
  // (?f=... tanpa ?order_id= / ?paid=1): order tersimpan di sessionStorage
  // saat klik Beli, jadi tetap bisa dicek. Sebelumnya syarat ?paid=1 bikin
  // refresh polos tidak pulih sama sekali (bos 2026-12-08).
  // Cari order untuk skill di halaman ini dari map per-produk; fallback ke
  // kunci tunggal lama (order sebelum perubahan ini). Hanya pulihkan kalau
  // order itu memang untuk skill ini — kalau tidak, pembelian skill A akan
  // membuat halaman skill B tampil "Sudah dibeli" dan mengunduh file skill A
  // (bug 2026-12-08). Pakai getFileId() (id dari URL, tersedia sinkron) —
  // currentPaidProduct masih null saat initPaidBuy jalan karena showDownload-nya async.
  let saved = null;
  try {
    const orders = JSON.parse(storeGet("arv-paid-orders") || "{}");
    if (orders && orders[pageProduct]) {
      saved = orders[pageProduct];
    } else {
      const oldSaved = storeGet("arv-paid-order");
      const oldProduct = storeGet("arv-paid-product");
      if (oldSaved && oldProduct === pageProduct) saved = oldSaved;
    }
  } catch (e) {}
  const toCheck = retOrder || saved;
  if (toCheck) {
    showNote("Memeriksa pembayaran…");
    btn.disabled = true;
    btn.textContent = "Memeriksa pembayaran…";
    // ?order_id= warisan Midtrans dicek ke live; order tersimpan (ARV)
    // dicek ke live juga.
    restorePendingOrder(toCheck, pageProduct || currentPaidProduct, retOrder ? api : apiArv);
  }
})();

// ---------- Banner pemulihan pembayaran di katalog (bos 2026-12-15) ----------
// Pembeli yang browsernya tertutup saat bayar sering kembali ke halaman
// utama, bukan ke halaman skill-nya. Tanpa banner ini mereka mengira
// pembayarannya hilang. Banner memeriksa order tersimpan terbaru sekali:
// lunas → ajak ambil download; menunggu + QR masih berlaku → ajak lanjut
// bayar; berakhir → entri dibersihkan diam-diam. Halaman detail tidak
// memakai banner (pemulihan di sana sudah otomatis).
(function initOrderRecoveryBanner() {
  if (getFileId()) return; // halaman detail: pemulihan otomatis di sana
  function sg(key) {
    try {
      const v = localStorage.getItem(key);
      if (v !== null) return v;
    } catch (e) {}
    try { return sessionStorage.getItem(key); } catch (e) { return null; }
  }
  let orders = {};
  let qrMap = {};
  try { orders = JSON.parse(sg("arv-paid-orders") || "{}") || {}; } catch (e) {}
  try { qrMap = JSON.parse(sg("arv-paid-qr") || "{}") || {}; } catch (e) {}
  const singleOrder = sg("arv-paid-order");
  const singleProduct = sg("arv-paid-product");
  if (singleOrder && singleProduct && !orders[singleProduct]) orders[singleProduct] = singleOrder;
  const products = Object.keys(orders);
  if (!products.length) return;
  // Order terbaru menurut saved_at QR; tanpa QR (mis. voucher 100%)
  // urutan map apa adanya.
  products.sort((a, b) => ((qrMap[b] && qrMap[b].saved_at) || 0) - ((qrMap[a] && qrMap[a].saved_at) || 0));
  const product = products[0];
  const orderId = orders[product];
  const qr = qrMap[product] || null;
  if (qr && qr.saved_at && Date.now() - qr.saved_at > 48 * 60 * 60 * 1000) return;
  const title = (qr && qr.title) || "skill";
  const detailUrl = "/?f=" + encodeURIComponent(product);
  function showBanner(html) {
    const main = document.querySelector("main");
    if (!main) return;
    const bar = document.createElement("div");
    bar.style.cssText = "background:#fff8e1;color:#1a1a1a;border:3px solid var(--ink);border-radius:14px;padding:12px 14px;margin:52px auto 12px;max-width:720px;font-weight:700;text-align:center;position:relative";
    bar.innerHTML = html +
      '<button type="button" aria-label="Tutup" style="position:absolute;top:6px;right:10px;border:none;background:none;font-size:18px;font-weight:900;cursor:pointer;color:var(--ink)">×</button>';
    bar.querySelector("button").addEventListener("click", () => bar.remove());
    main.insertBefore(bar, main.firstChild);
  }
  fetch(SUPABASE_URL + "/functions/v1/check-order?order_id=" + encodeURIComponent(orderId), {
    headers: { apikey: SUPABASE_ANON_KEY, "Content-Type": "application/json" },
  }).then((r) => r.json().catch(() => ({}))).then((st) => {
    if (!st || typeof st.status === "undefined") return;
    if (st.status === "paid") {
      showBanner('✅ Pembayaranmu untuk <b>' + title + '</b> terdeteksi! ' +
        '<a href="' + detailUrl + '" style="color:var(--ink);text-decoration:underline">Tap di sini untuk ambil download-nya</a>.');
    } else if (st.status === "pending" && qr && qr.expires_at && new Date(qr.expires_at).getTime() > Date.now()) {
      showBanner('⏳ Ada pembayaran menunggu untuk <b>' + title + '</b>. ' +
        '<a href="' + detailUrl + '" style="color:var(--ink);text-decoration:underline">Tap di sini untuk lanjut bayar</a> — QR-nya masih berlaku.');
    } else if (["denied", "cancelled", "expired", "failed"].includes(st.status)) {
      try {
        delete orders[product];
        localStorage.setItem("arv-paid-orders", JSON.stringify(orders));
        delete qrMap[product];
        localStorage.setItem("arv-paid-qr", JSON.stringify(qrMap));
      } catch (e) {}
    }
  }).catch(() => {});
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
  // Tombol "Lihat Tutorial" di tiap kartu (termasuk kartu dinamis): buka daftar dulu, baru loncat ke tutorialnya
  document.addEventListener("click", (e) => {
    if (e.target.closest(".btn-tutor")) openList();
  });
  // Dari halaman detail, tombol Tutorial menaut ke /#tutorial (muat ulang
  // homepage) — kliknya tidak sempat membuka lipatan karena halaman
  // di-reload. Buka lipatan saat hash #tutorial supaya tidak tertutup.
  if (location.hash === "#tutorial") {
    openList();
    const t = document.querySelector("#tutorial");
    if (t) t.scrollIntoView();
  }
})();

// ---------- Hero ringan di HP / koneksi lambat ----------
// Video hero 1,95 MB: di desktop tetap autoplay seperti semula, tapi di HP
// (lebar < 768px) atau koneksi lambat (saveData / 2G / 3G) jangan unduh
// otomatis — tampil poster + tombol play gaya komik; ketuk tombol baru
// video diputar dan tombol hilang. Tag <video> di HTML sengaja tanpa
// autoplay + preload="none" supaya browser tidak mulai mengunduh SEBELUM
// skrip ini jalan (preload="metadata" pun sudah memicu unduhan di server
// tanpa Range); mode desktop mengaktifkan autoplay lagi di bawah.
(function initHeroLite() {
  const video = document.querySelector(".hero-video-el");
  if (!video) return;
  let saveData = false, slow = false;
  try {
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (conn) {
      saveData = !!conn.saveData;
      slow = ["slow-2g", "2g", "3g"].indexOf(conn.effectiveType) !== -1;
    }
  } catch (e) {}
  const isMobile = window.matchMedia("(max-width: 767px)").matches;
  if (!isMobile && !saveData && !slow) {
    // Desktop + koneksi normal: autoplay seperti semula.
    video.autoplay = true;
    video.preload = "auto";
    const p = video.play();
    if (p && p.catch) p.catch(() => {});
    return;
  }
  // Mode ringan: jangan unduh video sebelum diminta.
  video.removeAttribute("autoplay");
  video.preload = "none";
  try { video.pause(); } catch (e) {}
  try { video.load(); } catch (e) {}
  const wrap = video.closest(".hero-video");
  if (!wrap || wrap.querySelector(".hero-play-btn")) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "hero-play-btn";
  btn.setAttribute("aria-label", "Putar video intro ARV Supply");
  btn.innerHTML = "<span>▶</span>";
  btn.addEventListener("click", () => {
    video.preload = "auto";
    btn.classList.add("hidden");
    const p = video.play();
    if (p && p.catch) p.catch(() => { btn.classList.remove("hidden"); });
  });
  wrap.appendChild(btn);
})();

// ---------- Parallax scroll hero komik ----------
// Tiap layer [data-speed] di dalam .hero-panel digeser saat scroll; makin
// besar speed makin cepat geraknya. Bintang/burst (data-spin) ikut berputar
// sedikit. Headline naik pelan + memudar halus. Hanya transform/opacity,
// jadi tidak mengubah layout. Hormati prefers-reduced-motion.
(function initHeroParallax() {
  const panel = document.querySelector(".hero-panel");
  if (!panel) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const layers = Array.from(panel.querySelectorAll("[data-speed]"));
  const copy = panel.querySelector(".hero-copy");
  if (!layers.length && !copy) return;
  let ticking = false;
  function update() {
    ticking = false;
    const y = window.scrollY || 0;
    const rect = panel.getBoundingClientRect();
    // Hero sudah lewat dari layar: tidak perlu dihitung lagi.
    if (rect.bottom < 0) return;
    layers.forEach((el) => {
      const speed = parseFloat(el.dataset.speed) || 0;
      const dy = y * speed;
      const extra = el.hasAttribute("data-spin") ? (dy * 0.06).toFixed(2) : "0";
      el.style.transform = "translateY(" + dy.toFixed(1) + "px) rotate(calc(var(--rot, 0deg) + " + extra + "deg))";
    });
    if (copy) {
      copy.style.transform = "translateY(" + (y * -0.08).toFixed(1) + "px)";
      copy.style.opacity = String(Math.max(0, 1 - y / 650));
    }
  }
  function onScroll() {
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  update();
})();

/* =====================================================================
   Bundle "Flash Sale" — flash sale 18:00–22:00 WIB tiap hari,
   promo berakhir Senin 14 Des 2026 23:59 WIB (bos 13 Des 2026).
   Menggantikan bundle "Spesial 12.12" di slide 1 slider; slide 2
   #featured tidak berubah. Konfigurasi dibaca dari baris DB product
   id spesial-minggu; nilai awal di bawah hanya fallback aman bila
   baris belum terbaca. Baris DB visible=false supaya bundle tidak
   masuk katalog/featured lama; kartu slider ini satu-satunya
   etalasenya. Stok 50 dari endpoint bundle-stock (respons
   {remaining, limit, open, next_open_at, window_close_at,
   promo_end_at}); jendela dihitung dari waktu WIB (UTC+7) di klien
   dan diselaraskan info server bila ada. Sesudah lunas,
   paid-download mengembalikan 3 file terpisah (tanpa zip) — ditangani
   cabang dl.files di poll() di atas.
   Halaman detail bundle memakai mekanisme detail yang sama (fillDetail
   + #download-view + checkout NORMAL showPayMethodStep -> pay-create,
   voucher affiliator berlaku). Klik kolase/nama di kartu slider masuk
   halaman detail dulu (URL /f/spesial-minggu) di semua keadaan;
   tombol Beli kartu terkunci di luar jendela. Formulir nama/email
   sampai QR HANYA tampil di halaman detail.
   ===================================================================== */
(function initBundleMinggu() {
  "use strict";
  var card = document.getElementById("bundle-card");
  var buyBtn = document.getElementById("bundle-buy");
  var buyLabel = document.getElementById("bundle-buy-label");
  var buyLock = document.getElementById("bundle-buy-lock");
  var burst = document.getElementById("bundle-burst");
  var timerLabel = document.getElementById("bundle-timer-label");
  var hh = document.getElementById("bundle-hh");
  var mm = document.getElementById("bundle-mm");
  var ss = document.getElementById("bundle-ss");
  var stockLeft = document.getElementById("bundle-stock-left");
  var stockBar = document.getElementById("bundle-stock-bar");
  var stockFill = document.getElementById("bundle-stock-fill");
  var detailExtra = document.getElementById("bundle-detail-extra");
  var detailBurst = document.getElementById("bundle-detail-burst");
  var detailTimerLabel = document.getElementById("bundle-detail-timer-label");
  var dhh = document.getElementById("bundle-detail-hh");
  var dmm = document.getElementById("bundle-detail-mm");
  var dss = document.getElementById("bundle-detail-ss");
  var detailStockLeft = document.getElementById("bundle-detail-stock-left");
  var detailStockBar = document.getElementById("bundle-detail-stock-bar");
  var detailStockFill = document.getElementById("bundle-detail-stock-fill");
  var detailBtn = document.getElementById("btn-beli");
  var detailNote = document.getElementById("paid-note");
  var installGuide = document.getElementById("bundle-install-guide");
  var detailSkills = document.getElementById("bundle-detail-skills");
  var totalBox = document.getElementById("bundle-total-box");
  var detailActive = false;
  var detailFromHome = false;
  if (!card || !buyBtn) return;

  // Jendela flash sale harian 18:00–22:00 WIB; promo berakhir
  // Senin 14 Des 2026 23:59 WIB (= 15 Des 00:00 WIB eksklusif).
  var WINDOW_OPEN_H = 18;
  var WINDOW_CLOSE_H = 22;
  var PROMO_START = Date.UTC(2026, 11, 13, 11, 0, 0); // jendela pertama: 13 Des 2026 18:00 WIB (bos 14 Des: buka 18:00)
  var PROMO_END = Date.UTC(2027, 11, 31, 17, 0, 0); // harian (bos 14 Des 21:36 WIB): jalan tiap hari sampai stok 20 habis, lalu restok skill lain
  var STOCK_LIMIT = 50;
  var BUNDLE = {
    id: "spesial-minggu",
    title: "Bundle Flash Sale",
    price: 9800,
    strike: 22500,
    preview: "/ui-lirik-preview-poster.jpg",
    points: ["UI Lirik", "Editorial Zine Lirik", "Keyflow Kinetic Lyrics"],
    skills: [
      { name: "UI Lirik", price: 7000, poster: "/ui-lirik-preview-poster.jpg",
        desc: "Lirik tampil di dalam UI aplikasi — kalender, Spotify, lock screen." },
      { name: "Editorial Zine Lirik", price: 8500, poster: "/editorial-zine-lirik-preview-poster.jpg",
        desc: "Lirik gaya majalah/zine editorial yang artsy." },
      { name: "Keyflow Kinetic Lyrics", price: 7000, poster: "/keyflow-kinetic-lyrics-preview-poster.jpg",
        desc: "Lirik kinetik gaya Keyflow — bar hitam, teks bold nendang ngikutin beat." },
    ],
  };
  var state = null; // locked | open | soldout | ended
  var stockRemaining = STOCK_LIMIT;
  var stockLoaded = false;
  var serverWin = null; // {open, nextOpen, close, promoEnd, fetchedAt} dari bundle-stock

  var PREVIEW_STATE = null;
  var PREVIEW_TARGET = 0;


  function pad(n) { return (n < 10 ? "0" : "") + n; }

  // Waktu WIB (UTC+7 tetap, tanpa DST) dari epoch ms.
  function wibParts(now) {
    var d = new Date(now + 7 * 3600 * 1000);
    return { y: d.getUTCFullYear(), mo: d.getUTCMonth(), da: d.getUTCDate(), h: d.getUTCHours() };
  }
  function wibAt(now, dayOffset, hour) {
    var p = wibParts(now);
    return Date.UTC(p.y, p.mo, p.da + dayOffset, hour - 7, 0, 0);
  }
  function localWindow(now) {
    // Sebelum jendela pertama (13 Des 18:00 WIB) promo belum mulai:
    // terkunci menuju pembukaan pertama, bukan jendela harian biasa.
    if (now < PROMO_START) {
      return { open: false, nextOpen: PROMO_START, close: PROMO_START + (WINDOW_CLOSE_H - WINDOW_OPEN_H) * 3600 * 1000 };
    }
    var p = wibParts(now);
    var open = p.h >= WINDOW_OPEN_H && p.h < WINDOW_CLOSE_H;
    return {
      open: open,
      nextOpen: p.h < WINDOW_OPEN_H ? wibAt(now, 0, WINDOW_OPEN_H) : wibAt(now, 1, WINDOW_OPEN_H),
      close: wibAt(now, 0, WINDOW_CLOSE_H),
    };
  }
  // Jendela efektif: hitungan WIB klien, diselaraskan server bila
  // respons bundle-stock segar (<2 menit) membawa info jendela.
  function effectiveWindow(now) {
    var win = localWindow(now);
    if (serverWin && now - serverWin.fetchedAt < 120000) {
      if (typeof serverWin.open === "boolean") win.open = serverWin.open;
      if (serverWin.nextOpen && serverWin.nextOpen > now) win.nextOpen = serverWin.nextOpen;
      if (serverWin.close && serverWin.close > now) win.close = serverWin.close;
    }
    return win;
  }
  function promoEndMs() {
    return (serverWin && serverWin.promoEnd) || PROMO_END;
  }

  function computeState(now) {
    if (PREVIEW_STATE) return PREVIEW_STATE;
    if (now >= promoEndMs()) return "ended";
    if (!effectiveWindow(now).open) return "locked";
    if (stockLoaded && stockRemaining <= 0) return "soldout";
    return "open";
  }
  function countdownTarget(now) {
    if (PREVIEW_STATE) {
      return (PREVIEW_STATE === "locked" || PREVIEW_STATE === "open") ? PREVIEW_TARGET : 0;
    }
    var win = effectiveWindow(now);
    if (state === "locked") return win.nextOpen;
    if (state === "open") return win.close;
    return 0;
  }

  function setState(next) {
    if (next === state) return;
    state = next;
    var isOpen = next === "open";
    var soldout = next === "soldout";
    var ended = next === "ended";
    card.classList.toggle("bundle-open", isOpen);
    card.classList.toggle("bundle-locked", next === "locked");
    card.classList.toggle("bundle-soldout", soldout);
    card.classList.toggle("bundle-ended", ended);
    burst.textContent = soldout ? "STOK HABIS!"
      : (ended ? "PROMO BERAKHIR" : (isOpen ? "FLASH SALE" : "TERKUNCI"));
    timerLabel.textContent = ended ? "Promo berakhir"
      : (soldout ? "Stok habis" : (isOpen ? "Flash sale tutup dalam" : "Dibuka lagi jam 18:00"));
    // Tombol kartu hanya aktif saat jendela terbuka (mockup flash
    // sale); di luar jendela tombol terkunci, tapi kolase/nama tetap
    // bisa diklik masuk detail untuk melihat isi bundle.
    buyBtn.disabled = !isOpen;
    buyBtn.classList.toggle("is-locked", next === "locked");
    buyBtn.classList.toggle("is-soldout", soldout);
    buyBtn.classList.toggle("is-ended", ended);
    if (buyLock) buyLock.style.display = next === "locked" ? "" : "none";
    if (buyLabel) buyLabel.textContent = soldout ? "HABIS"
      : (ended ? "Promo Berakhir"
      : (isOpen ? "Beli Bundle — Rp" + BUNDLE.price.toLocaleString("id-ID") : "Dibuka Lagi Jam 18:00"));
    syncDetailState();
  }

  function checkoutInProgress() {
    if (!detailNote || detailNote.classList.contains("hidden")) return false;
    return !!detailNote.querySelector("#arv-qr-box");
  }

  // Samakan panel + tombol halaman detail dengan keadaan kartu.
  // Tombol detail hanya diubah di sini (pergantian keadaan / buka
  // detail), bukan tiap tick — supaya teks proses checkout yang
  // sedang jalan ("Isi data pembelian…", "Menunggu pembayaran…",
  // "Sudah dibeli") tidak ditimpa timer.
  function syncDetailState() {
    if (!detailActive || !state) return;
    var isOpen = state === "open";
    var soldout = state === "soldout";
    var ended = state === "ended";
    document.body.classList.toggle("bundle-detail-open", isOpen);
    document.body.classList.toggle("bundle-detail-soldout", soldout);
    document.body.classList.toggle("bundle-detail-ended", ended);
    if (detailExtra) {
      detailExtra.classList.toggle("is-open", isOpen);
      detailExtra.classList.toggle("is-soldout", soldout);
      detailExtra.classList.toggle("is-ended", ended);
    }
    if (detailBurst) detailBurst.textContent = soldout ? "STOK HABIS!"
      : (ended ? "PROMO BERAKHIR" : (isOpen ? "FLASH SALE" : "TERKUNCI"));
    if (detailTimerLabel) detailTimerLabel.textContent = ended ? "Promo berakhir"
      : (soldout ? "Stok habis" : (isOpen ? "Flash sale tutup dalam" : "Dibuka lagi jam 18:00"));
    // Keadaan berubah jadi tidak-terbuka saat formulir checkout masih
    // terbuka (belum ada QR): tutup formulirnya, jangan biarkan lanjut.
    if (!isOpen && detailNote && !detailNote.classList.contains("hidden") &&
        detailNote.querySelector("#btn-continue-pay")) {
      detailNote.classList.add("hidden");
      detailNote.innerHTML = "";
    }
    if (!detailBtn || checkoutInProgress()) return;
    if (detailBtn.textContent.indexOf("Sudah dibeli") !== -1) return;
    detailBtn.disabled = !isOpen;
    detailBtn.classList.toggle("bundle-detail-buy", true);
    detailBtn.classList.toggle("is-soldout", soldout);
    if (state === "locked") {
      detailBtn.innerHTML = '<svg class="bundle-buy-lock" width="17" height="17" viewBox="0 0 64 64" aria-hidden="true"><path d="M20 30 V22 a12 12 0 0 1 24 0 V30" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round"/><rect x="13" y="29" width="38" height="27" rx="6" fill="currentColor"/></svg><span>Dibuka Lagi Jam 18:00</span>';
    } else if (soldout) {
      detailBtn.textContent = "HABIS";
    } else if (ended) {
      detailBtn.textContent = "Promo Berakhir";
    } else {
      detailBtn.textContent = "Beli Bundle — Rp" + BUNDLE.price.toLocaleString("id-ID");
    }
    var hint = document.getElementById("paid-hint");
    if (hint) hint.hidden = !isOpen;
  }

  function tick() {
    var now = Date.now();
    setState(computeState(now));
    var target = countdownTarget(now);
    var diff = target > now ? target - now : 0;
    var hTxt = "00", mTxt = "00", sTxt = "00";
    if (diff > 0) {
      var s = Math.floor(diff / 1000);
      hTxt = pad(Math.floor(s / 3600));
      mTxt = pad(Math.floor((s % 3600) / 60));
      sTxt = pad(s % 60);
    }
    hh.textContent = hTxt; mm.textContent = mTxt; ss.textContent = sTxt;
    if (dhh) dhh.textContent = hTxt;
    if (dmm) dmm.textContent = mTxt;
    if (dss) dss.textContent = sTxt;
    // Setelah batal checkout, resetBuyButton lama menulis
    // "Beli — Rp.9800"; kembalikan label bundle yang disetujui.
    if (detailActive && state === "open" && detailBtn && !detailBtn.disabled &&
        (!detailNote || detailNote.classList.contains("hidden"))) {
      var want = "Beli Bundle — Rp" + BUNDLE.price.toLocaleString("id-ID");
      if (detailBtn.textContent !== want) detailBtn.textContent = want;
    }
  }

  function renderStock() {
    // Override pratinjau: stok ditampilkan deterministik untuk QC
    // (habis = 0, keadaan lain = penuh) — lihat blok PREVIEW di atas.
    var left = PREVIEW_STATE === "soldout" ? 0
      : (PREVIEW_STATE ? STOCK_LIMIT : Math.max(0, Math.min(stockRemaining, STOCK_LIMIT)));
    stockLeft.textContent = "Sisa " + left + "/" + STOCK_LIMIT;
    stockBar.setAttribute("aria-valuenow", String(left));
    stockBar.setAttribute("aria-valuemax", String(STOCK_LIMIT));
    stockFill.style.width = (left / STOCK_LIMIT * 100) + "%";
    if (detailStockLeft) detailStockLeft.textContent = "Sisa " + left + "/" + STOCK_LIMIT;
    if (detailStockBar) {
      detailStockBar.setAttribute("aria-valuenow", String(left));
      detailStockBar.setAttribute("aria-valuemax", String(STOCK_LIMIT));
    }
    if (detailStockFill) detailStockFill.style.width = (left / STOCK_LIMIT * 100) + "%";
  }

  // Stok + info jendela server; kalau endpoint belum ada (wajar saat
  // preview), fallback stok 50 dan jendela hitungan WIB klien.
  function fetchStock() {
    var url = SUPABASE_URL + "/functions/v1/bundle-stock";
    fetch(url, { headers: { apikey: SUPABASE_ANON_KEY } })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d) return;
        if (Number.isInteger(d.limit) && d.limit > 0) STOCK_LIMIT = d.limit;
        if (typeof d.remaining === "number") {
          stockRemaining = d.remaining;
          stockLoaded = true;
        }
        var nextOpen = d.next_open_at ? Date.parse(d.next_open_at) : NaN;
        var close = d.window_close_at ? Date.parse(d.window_close_at) : NaN;
        var promoEnd = d.promo_end_at ? Date.parse(d.promo_end_at) : NaN;
        serverWin = {
          open: typeof d.open === "boolean" ? d.open : undefined,
          nextOpen: Number.isFinite(nextOpen) ? nextOpen : 0,
          close: Number.isFinite(close) ? close : 0,
          promoEnd: Number.isFinite(promoEnd) ? promoEnd : 0,
          fetchedAt: Date.now(),
        };
        renderStock();
        state = null;
        tick();
      })
      .catch(function () { /* fallback: stok 50 + jendela WIB klien */ });
  }
  // Konfigurasi resmi dari baris DB (visible=false; dibaca langsung by id).
  // Fallback di atas tetap dipakai bila query gagal, jadi lock tidak
  // pernah bergantung pada keberhasilan fetch ini.
  function fetchBundleRow() {
    if (typeof sb === "undefined" || !sb.from) return;
    sb.from("shared_files")
      .select("title,description,points,price,strike_price,storage_path,file_name,available_from,available_until,stock_limit")
      .eq("id", BUNDLE.id)
      .single()
      .then(function (res) {
        var row = res && res.data;
        if (!row) return;
        if (row.title) BUNDLE.title = row.title;
        if (row.description) BUNDLE.description = row.description;
        if (Array.isArray(row.points) && row.points.length) BUNDLE.points = row.points;
        if (Number.isInteger(row.price) && row.price > 0) BUNDLE.price = row.price;
        if (Number.isInteger(row.strike_price) && row.strike_price > 0) BUNDLE.strike = row.strike_price;
        // Jendela harian 18:00–22:00 WIB tetap dari hitungan klien +
        // bundle-stock; available_until baris DB hanya menyelaraskan
        // akhir promo bila ada. available_from tidak dipakai (bukan
        // lagi jendela sekali buka seperti 12.12).
        var untilMs = row.available_until ? Date.parse(row.available_until) : NaN;
        if (Number.isFinite(untilMs) && untilMs > 0) PROMO_END = untilMs;
        if (Number.isInteger(row.stock_limit) && row.stock_limit > 0) {
          STOCK_LIMIT = row.stock_limit;
          if (!stockLoaded) stockRemaining = STOCK_LIMIT;
        }
        var nameEl = card.querySelector(".product-name");
        if (nameEl) nameEl.textContent = BUNDLE.title;
        var priceEl = card.querySelector(".product-price");
        if (priceEl) {
          priceEl.textContent = "Rp" + BUNDLE.price.toLocaleString("id-ID") + " ";
          var strikeEl = document.createElement("s");
          strikeEl.textContent = "Rp" + BUNDLE.strike.toLocaleString("id-ID");
          priceEl.appendChild(strikeEl);
        }
        renderStock();
        state = null;
        tick();
        if (detailActive) refreshDetailContent();
      })
      .catch(function () { /* fallback aman tetap aktif */ });
  }
  renderStock();
  fetchStock();
  fetchBundleRow();
  setInterval(fetchStock, 60000);
  tick();
  setInterval(tick, 250);

  /* ---- Halaman detail bundle ----
     Klik gambar/nama/tombol Beli di kartu slider masuk halaman detail
     dulu (semua keadaan). Checkout + QR hanya di halaman detail,
     memakai tombol #btn-beli + alur normal yang sudah ada. */
  function detailPriceHtml() {
    var pct = BUNDLE.strike > BUNDLE.price
      ? Math.round((1 - BUNDLE.price / BUNDLE.strike) * 100) : 0;
    return "Rp" + BUNDLE.price.toLocaleString("id-ID") +
      " <s>Rp" + BUNDLE.strike.toLocaleString("id-ID") + "</s>" +
      (pct > 0 ? ' <span class="status-chip disc-chip bundle-detail-hemat"><i></i>HEMAT ' + pct + "%</span>" : "");
  }
  // 3 kartu skill bergambar bertumpuk + kotak total (mockup flash
  // sale): poster asli tiap skill, nama, harga coret satuan.
  function renderDetailSkills() {
    if (detailSkills) {
      detailSkills.innerHTML = BUNDLE.skills.map(function (sk, i) {
        return '<article class="bundle-skill-card">' +
          '<div class="bundle-skill-art"><img src="' + sk.poster + '" alt="Preview ' + escapeHtml(sk.name) + '" loading="lazy"></div>' +
          '<div class="bundle-skill-meta"><span class="bundle-skill-num">' + (i + 1) + "</span>" +
          '<span class="bundle-skill-txt"><span class="bundle-skill-name">' + escapeHtml(sk.name) + "</span>" +
          '<span class="bundle-skill-desc">' + escapeHtml(sk.desc) + "</span></span>" +
          '<span class="bundle-skill-price"><s>Rp' + sk.price.toLocaleString("id-ID") + '</s><span class="bundle-skill-included">Termasuk</span></span>' +
          "</div></article>";
      }).join("");
    }
    var totalStrike = BUNDLE.skills.reduce(function (sum, sk) { return sum + sk.price; }, 0);
    var strikeEl = document.getElementById("bundle-total-strike");
    if (strikeEl) strikeEl.textContent = "Rp" + totalStrike.toLocaleString("id-ID");
    var saveEl = document.getElementById("bundle-total-save");
    if (saveEl) saveEl.textContent = "−Rp" + Math.max(0, totalStrike - BUNDLE.price).toLocaleString("id-ID");
    var priceEl = document.getElementById("bundle-total-price");
    if (priceEl) priceEl.textContent = "Rp" + BUNDLE.price.toLocaleString("id-ID");
  }
  function refreshDetailContent() {
    var nameEl = document.getElementById("dl-name");
    if (nameEl) nameEl.textContent = BUNDLE.title;
    var priceEl = document.getElementById("detail-price");
    if (priceEl) priceEl.innerHTML = detailPriceHtml();
    var pointsEl = document.getElementById("dl-points");
    if (pointsEl) {
      pointsEl.innerHTML = BUNDLE.points.map(function (pt) {
        return "<li>" + escapeHtml(pt) + "</li>";
      }).join("");
    }
    renderDetailSkills();
    if (typeof currentPaidPrice !== "undefined") currentPaidPrice = BUNDLE.price;
  }
  function openBundleDetail(push) {
    detailActive = true;
    if (push) detailFromHome = true;
    if (typeof currentPaidProduct !== "undefined") currentPaidProduct = BUNDLE.id;
    if (typeof currentPaidPrice !== "undefined") currentPaidPrice = BUNDLE.price;
    fillDetail({
      // Tanpa preview tunggal: isi bundle tampil sebagai 3 kartu
      // bergambar bertumpuk (#bundle-detail-skills).
      preview: "",
      name: BUNDLE.title,
      meta: "FLASH SALE • 3 skill • Buka tiap hari 18:00–22:00 WIB",
      desc: BUNDLE.description || "3 skill video lirik sekaligus dalam satu paket. Sekali bayar, dapat 3 file skill terpisah — tanpa zip gabungan.",
      points: BUNDLE.points,
      paid: true,
      price: BUNDLE.price,
      strike: BUNDLE.strike,
      showTutorial: false,
    });
    document.body.classList.add("bundle-detail-mode");
    if (detailExtra) detailExtra.classList.remove("hidden");
    if (detailSkills) detailSkills.classList.remove("hidden");
    if (totalBox) totalBox.classList.remove("hidden");
    if (installGuide) installGuide.classList.remove("hidden");
    refreshDetailContent();
    // Formulir/QR checkout tidak boleh nyangkut dari kunjungan lain.
    if (detailNote && !checkoutInProgress()) {
      detailNote.classList.add("hidden");
      detailNote.innerHTML = "";
    }
    state = null;
    tick(); // setState -> syncDetailState (tombol per keadaan)
    if (push && location.pathname !== "/f/" + BUNDLE.id) {
      try { history.pushState({ bundleDetail: true }, "", "/f/" + BUNDLE.id); } catch (e) {}
    }
    try { window.scrollTo(0, 0); } catch (e) {}
    return true;
  }
  function closeBundleDetail() {
    detailActive = false;
    detailFromHome = false;
    document.body.classList.remove("detail-mode", "bundle-detail-mode",
      "bundle-detail-open", "bundle-detail-soldout", "bundle-detail-ended");
    var view = document.getElementById("download-view");
    if (view) view.classList.add("hidden");
    if (detailExtra) detailExtra.classList.add("hidden");
    if (detailSkills) detailSkills.classList.add("hidden");
    if (totalBox) totalBox.classList.add("hidden");
    if (installGuide) installGuide.classList.add("hidden");
    if (detailNote) { detailNote.classList.add("hidden"); detailNote.innerHTML = ""; }
    var showcase = document.getElementById("showcase");
    if (showcase) showcase.classList.remove("hidden");
  }
  // Nama lama dipertahankan untuk QC konsol: sekarang membuka halaman
  // detail (semua keadaan) — checkout tetap terkunci guard di bawah.
  function bundleStartCheckout() { return openBundleDetail(true); }
  window.bundleStartCheckout = bundleStartCheckout;
  window.__openBundleDetail = openBundleDetail;
  window.__bundleState = function () { return state; };

  // LOCK KEDAP di halaman detail: selama keadaan bukan "open", klik
  // tombol Beli / Lanjutkan / Coba lagi dibatalkan di fase capture,
  // sebelum handler checkout lama sempat jalan. Server pay-create
  // juga menolak (403/409) sebagai lapis kedua.
  document.addEventListener("click", function (e) {
    var t = e.target && e.target.closest
      ? e.target.closest("#btn-beli, #btn-continue-pay, #btn-retry-pay") : null;
    if (!t) return;
    var isBundle = detailActive ||
      (typeof currentPaidProduct !== "undefined" && currentPaidProduct === BUNDLE.id);
    if (isBundle && state !== "open") {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);

  // Semua pintu masuk kartu slider menuju halaman detail dulu.
  buyBtn.addEventListener("click", function () { openBundleDetail(true); });
  var media = card.querySelector(".bundle-media");
  if (media) {
    media.style.cursor = "pointer";
    media.addEventListener("click", function () { openBundleDetail(true); });
  }
  var nameEl = card.querySelector(".product-name");
  if (nameEl) {
    nameEl.style.cursor = "pointer";
    nameEl.setAttribute("tabindex", "0");
    nameEl.setAttribute("role", "link");
    nameEl.setAttribute("aria-label", "Lihat detail " + BUNDLE.title);
    nameEl.addEventListener("click", function () { openBundleDetail(true); });
    nameEl.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openBundleDetail(true); }
    });
  }
  // Tombol kembali: dari slider kembali in-place (katalog sudah
  // termuat); muat langsung /f/... memakai tautan "/" seperti detail lain.
  var backLink = document.querySelector('#download-view a[href="/"]');
  if (backLink) {
    backLink.addEventListener("click", function (e) {
      if (detailActive && detailFromHome) {
        e.preventDefault();
        try { history.back(); } catch (err) { closeBundleDetail(); }
      }
    });
  }
  window.addEventListener("popstate", function () {
    if (location.pathname === "/f/" + BUNDLE.id) {
      if (!detailActive) openBundleDetail(false);
    } else if (detailActive) {
      closeBundleDetail();
    }
  });
  // Muat langsung tautan detail bundle.
  if (typeof getFileId === "function" && getFileId() === BUNDLE.id) {
    openBundleDetail(false);
  }

  /* ---- Slider 2 slide: slide 1 kartu bundle, slide 2 #featured.
     #featured awalnya hidden/kosong sampai renderFeatured terisi —
     MutationObserver mengaktifkan panah/dot setelah slide 2 terisi,
     dan tampilan awal tetap slide 1 (bundle). ---- */
  var track = document.getElementById("bundle-track");
  var prevBtn = document.getElementById("bundle-prev");
  var nextBtn = document.getElementById("bundle-next");
  var dotsBox = document.getElementById("bundle-dots");
  var featured = document.getElementById("featured");
  var grid = document.getElementById("featured-grid");
  if (!track || !prevBtn || !nextBtn || !dotsBox) return;
  var slides = [card, featured];
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function slideVisible(s) { return !!s && !s.hidden; }
  function visibleSlides() { return slides.filter(slideVisible); }
  function slideLeft(s) { return s.offsetLeft - 8; }
  function currentIndex() {
    var vis = visibleSlides();
    var best = 0, bd = Infinity;
    vis.forEach(function (s, i) {
      var d = Math.abs(slideLeft(s) - track.scrollLeft);
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  }
  function goTo(i) {
    var vis = visibleSlides();
    if (!vis.length) return;
    i = Math.max(0, Math.min(vis.length - 1, i));
    track.scrollTo({ left: slideLeft(vis[i]), behavior: reduceMotion ? "auto" : "smooth" });
  }
  function updateSlider() {
    var vis = visibleSlides();
    var idx = currentIndex();
    if (dotsBox.children.length !== slides.length) {
      dotsBox.innerHTML = "";
      slides.forEach(function (s, i) {
        var d = document.createElement("button");
        d.type = "button";
        d.setAttribute("aria-label", "Ke slide " + (i + 1) + " dari " + slides.length);
        d.addEventListener("click", function () { goTo(i); });
        dotsBox.appendChild(d);
      });
    }
    Array.prototype.forEach.call(dotsBox.children, function (d, i) {
      d.classList.toggle("on", i === idx);
      d.disabled = !slideVisible(slides[i]);
    });
    // Kalau kedua slide sudah muat tanpa scroll (desktop lebar), panah mati.
    var noScroll = track.scrollWidth <= track.clientWidth + 1;
    prevBtn.disabled = noScroll || idx <= 0;
    nextBtn.disabled = noScroll || idx >= vis.length - 1;
  }
  prevBtn.addEventListener("click", function () { goTo(currentIndex() - 1); });
  nextBtn.addEventListener("click", function () { goTo(currentIndex() + 1); });
  track.addEventListener("keydown", function (e) {
    if (e.key === "ArrowLeft") { e.preventDefault(); goTo(currentIndex() - 1); }
    if (e.key === "ArrowRight") { e.preventDefault(); goTo(currentIndex() + 1); }
  });
  var scrollRaf = null;
  track.addEventListener("scroll", function () {
    if (scrollRaf) return;
    scrollRaf = requestAnimationFrame(function () { scrollRaf = null; updateSlider(); });
  }, { passive: true });
  window.addEventListener("resize", updateSlider);
  var featuredShown = false;
  if ("MutationObserver" in window) {
    var mo = new MutationObserver(function () {
      // #featured (slide 2) terisi belakangan dari DB; tampilan awal
      // tetap slide 1 (kartu bundle) — reset scroll ke 0 begitu
      // featured muncul supaya scroll anchoring tidak menggesernya.
      if (!featuredShown && featured && !featured.hidden) {
        featuredShown = true;
        track.scrollLeft = 0;
      }
      updateSlider();
    });
    if (grid) mo.observe(grid, { childList: true });
    if (featured) mo.observe(featured, { attributes: true, attributeFilter: ["hidden"] });
  }
  // Drag mouse (sentuhan pakai scroll bawaan).
  var drag = null;
  track.addEventListener("pointerdown", function (e) {
    if (e.pointerType !== "mouse") return;
    drag = { x: e.clientX, left: track.scrollLeft, moved: 0 };
  });
  track.addEventListener("pointermove", function (e) {
    if (!drag) return;
    var dx = e.clientX - drag.x;
    if (Math.abs(dx) > 6) {
      drag.moved = Math.abs(dx);
      track.classList.add("dragging");
      track.scrollLeft = drag.left - dx;
    }
  });
  function endDrag() {
    if (!drag) return;
    var moved = drag.moved;
    drag = null;
    track.classList.remove("dragging");
    if (moved > 6) {
      track.dataset.dragged = "1";
      setTimeout(function () { track.dataset.dragged = ""; }, 80);
      goTo(currentIndex());
    }
  }
  track.addEventListener("pointerup", endDrag);
  track.addEventListener("pointercancel", endDrag);
  track.addEventListener("pointerleave", endDrag);
  track.addEventListener("click", function (e) {
    if (track.dataset.dragged === "1") {
      e.preventDefault(); e.stopPropagation();
      track.dataset.dragged = "";
    }
  }, true);
  updateSlider();
})();
