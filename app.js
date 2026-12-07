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

async function showDownload(id) {
  $("#upload-view").classList.add("hidden");
  $("#showcase").classList.add("hidden");
  const view = $("#download-view");
  view.classList.remove("hidden");
  const { data, error } = await sb
    .from("shared_files").select("*").eq("id", id).single();
  if (error || !data) {
    $("#dl-name").textContent = "File tidak ditemukan 😢";
    $("#dl-meta").textContent = "Tautan mungkin salah atau file sudah dihapus.";
    $("#dl-button").style.display = "none";
    $("#dl-copy").style.display = "none";
    return;
  }
  $("#dl-name").textContent = data.file_name;
  $("#dl-meta").textContent =
    formatBytes(data.file_size) + " • Diunggah " + formatDate(data.created_at);
  const url = publicUrl(data.storage_path) + "?download=" + encodeURIComponent(data.file_name);
  const btn = $("#dl-button");
  btn.href = url;
  btn.setAttribute("download", data.file_name);
  $("#dl-copy").onclick = (e) => copyText(shareUrl(id), e.currentTarget);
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
  const enter = $("#gate-enter");
  const input = $("#gate-username");
  const err = $("#gate-error");
  const main = $("#gate-main");
  const fail = $("#gate-fail");
  const failTitle = $("#gate-fail-title");
  const retry = $("#gate-retry");
  function showFail(title) {
    if (failTitle) failTitle.textContent = title;
    if (main) main.classList.add("hidden");
    if (fail) fail.classList.remove("hidden");
  }
  function showMain() {
    if (fail) fail.classList.add("hidden");
    if (main) main.classList.remove("hidden");
    if (input) input.focus();
  }
  if (retry) retry.addEventListener("click", showMain);
  if (enter) {
    enter.addEventListener("click", async () => {
      const name = (input ? input.value : "").trim().replace(/^@/, "").toLowerCase();
      if (!name) {
        if (err) err.classList.remove("hidden");
        if (input) input.focus();
        return;
      }
      if (err) err.classList.add("hidden");
      if (!/^[a-z0-9._]{2,24}$/.test(name)) {
        showFail("Username tidak valid");
        return;
      }
      enter.disabled = true;
      enter.textContent = "Mengecek…";
      // Cek apakah username TikTok-nya beneran ada (oEmbed publik, tanpa login).
      // Kalau TikTok-nya nggak bisa dihubungi, biarkan masuk (fail-open).
      let exists = null;
      try {
        const res = await fetch("https://www.tiktok.com/oembed?url=" + encodeURIComponent("https://www.tiktok.com/@" + name), { signal: AbortSignal.timeout(8000) });
        exists = res.ok;
      } catch (e) { exists = null; }
      enter.disabled = false;
      enter.textContent = "Cek & masuk →";
      if (exists === false) {
        showFail("Username tidak ditemukan");
        return;
      }
      // Username ada (atau TikTok tidak bisa dicek) — catat lalu masuk.
      try {
        await sb.from("follow_claims").insert({ username: name });
      } catch (e) {}
      try {
        localStorage.setItem(FOLLOW_KEY, "1");
        localStorage.setItem("arv-username", name);
      } catch (e) {}
      updateGate(false);
    });
  }
  updateGate(false);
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

// ---------- Tutorial: daftar disembunyikan di balik tombol "Lihat semua" ----------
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
    else { extra.classList.add("hidden"); btn.textContent = "Lihat semua tutorial ↓"; }
  });
  // Tombol "Lihat Tutorial" di tiap kartu: buka daftar dulu, baru loncat ke tutorialnya
  document.querySelectorAll(".btn-tutor").forEach((b) => {
    b.addEventListener("click", openList);
  });
})();
