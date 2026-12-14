"use strict";
const SUPABASE_URL = "https://ekqkzxsamvstdxmxqrsf.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVrcWt6eHNhbXZzdGR4bXhxcnNmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY1ODE1MTQsImV4cCI6MjExMjE1NzUxNH0.HzsRv3H9zITEWv4rgTmsqbP0rNAGncqjygnKZBD9ZDE";
const TOKEN_KEY = "arv_aff_token";
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const rp = (n) => "Rp" + Number(n || 0).toLocaleString("id-ID");
let dash = null;

async function rpc(fn, body) {
  const res = await fetch(SUPABASE_URL + "/rest/v1/rpc/" + fn, {
    method: "POST",
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: "Bearer " + SUPABASE_ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error("rpc " + res.status);
  return data;
}
function toast(msg) {
  const t = $("toast"); t.textContent = msg; t.classList.add("show");
  setTimeout(() => t.classList.remove("show"), 2200);
}
function showLogin(msg) {
  $("view-dash").classList.add("hidden");
  $("view-login").classList.remove("hidden");
  $("in-email").value = ""; $("in-code").value = ""; $("in-email").focus();
  const e = $("login-err");
  if (msg) { e.textContent = msg; e.style.display = "block"; } else e.style.display = "none";
}
function fmtDate(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" }) +
    " · " + d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).replace(".", ":") + " WIB";
}
function dayLabel(isoDate) {
  const d = new Date(isoDate + "T00:00:00+07:00");
  return d.toLocaleDateString("id-ID", { weekday: "short", timeZone: "Asia/Jakarta" });
}

function render(d) {
  dash = d;
  $("d-name").textContent = d.affiliate.name;
  $("d-code").textContent = d.affiliate.code;
  const L = d.level, T = d.totals;
  $("d-medal").textContent = L.current;
  $("d-lvl-title").textContent = "Level " + L.current + " · " + L.name;
  $("d-lvl-sub").textContent = "Komisi kamu sekarang " + L.current_rate + "% · diskon pembeli " + d.affiliate.discount_percent + "%";
  $("d-bar").style.width = L.progress_percent + "%";
  $("d-progress").innerHTML = L.next_level === null
    ? "Kamu sudah di <b>level tertinggi</b>. Mantap!"
    : "Kurang <b>" + L.sales_to_next + " penjualan</b> lagi menuju <b>Level " + L.next_level + " " + esc(L.next_name) +
      "</b> (bonus " + rp(L.next_bonus) + (L.next_rate > L.current_rate ? " + komisi naik ke " + L.next_rate + "%" : ", komisi tetap " + L.next_rate + "%") + ")";
  $("d-sales").textContent = T.total_sales_count;
  $("d-sales-amt").textContent = rp(T.total_sales_amount) + " omzet";
  $("d-earn").textContent = rp(T.total_earnings);
  $("d-earn-sub").textContent = "komisi " + rp(T.total_commission) + " + bonus " + rp(T.bonus_earned);
  $("d-unpaid").textContent = rp(T.unpaid);
  $("d-paid").textContent = rp(T.paid_total);
  $("d-bonus-sub").textContent = "bonus level didapat " + rp(T.bonus_earned);
  // chart
  const max = Math.max(1, ...d.chart7.map((c) => c.sales));
  $("d-chart").innerHTML = d.chart7.map((c) =>
    '<div class="col"><div class="n">' + c.sales + '</div><div class="b" style="height:' +
    Math.max(5, Math.round(78 * c.sales / max)) + 'px"></div><div class="d">' + dayLabel(c.date) + "</div></div>").join("");
  // free skill
  const F = d.free_skill;
  $("d-freeskill").innerHTML = F.earned > 0
    ? "Sudah dapat <b>" + F.earned + " skill gratis</b>. Progres berikutnya: <b>" + F.progress + " dari " + F.per + "</b> penjualan."
    : "Progres skill gratis pertamamu: <b>" + F.progress + " dari " + F.per + "</b> penjualan — kurang " + F.to_next + " lagi.";
  $("d-fs-bar").style.width = Math.round(100 * F.progress / F.per) + "%";
  // history
  $("d-history").innerHTML = d.history.length ? d.history.map((h) =>
    '<div class="row"><div class="l">' + esc(h.product) +
    (h.is_self_purchase ? '<span class="badge self">pembelian sendiri</span>' : "") +
    "<small>" + fmtDate(h.created_at) + " · harga " + rp(h.discounted_amount) + "</small></div>" +
    '<div class="r">+' + rp(h.commission_amount) + "<small>komisi " + h.commission_percent + "% · Lunas</small></div></div>").join("")
    : '<p class="empty">Belum ada penjualan pakai kodemu. Bagikan kodemu di konten pertamamu — penjualan pertama langsung menaikkanmu ke Level 1.</p>';
  // payouts
  let payHtml = "";
  if (T.unpaid > 0) payHtml += '<div class="row"><div class="l">Menunggu pembayaran<small>dijadwalkan Senin berikutnya</small></div><div class="r">' + rp(T.unpaid) + '<span class="badge wait">Menunggu</span></div></div>';
  payHtml += d.payouts.map((p) =>
    '<div class="row"><div class="l">' + new Date(p.paid_date + "T00:00:00+07:00").toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" }) +
    '</div><div class="r">' + rp(p.amount) + '<span class="badge ok">Terkirim</span></div></div>').join("");
  $("d-payouts").innerHTML = payHtml || '<p class="empty">Belum ada pembayaran. Komisi pertamamu akan muncul di sini sesudah penjualan pertama lunas.</p>';
  // caption
  $("d-caption").textContent =
    "Bikin video lirik sekarang tinggal sekali perintah di Gemini! 🎬\n" +
    "Pakai kode " + d.affiliate.code + " buat diskon " + d.affiliate.discount_percent + "% di ARV Supply.\n" +
    "Cek skill-nya di arvsupply.vercel.app ✨ #ARVSupply #VideoLirik";
  // ladder
  $("d-ladder").innerHTML = d.ladder.map((l) =>
    '<div class="row' + (l.level === L.current ? " cur" : "") + '"><div class="l"><span class="lvl-n">Level ' + l.level + " · " + esc(l.name) + "</span>" +
    "<small>" + (l.level === 0 ? "mulai dari sini" : l.threshold + " penjualan lunas") + "</small></div>" +
    '<div class="r">' + (l.bonus ? rp(l.bonus) : "—") + "<small>komisi " + l.rate + "%</small></div></div>").join("");
  $("d-stamp").textContent = "Terakhir diperbarui: " +
    new Date(d.generated_at).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Asia/Jakarta" }).replaceAll(".", ":") + " WIB";
}

async function loadDashboard(spin) {
  const token = sessionStorage.getItem(TOKEN_KEY);
  if (!token) { showLogin(); return; }
  const btn = $("btn-refresh");
  if (spin) { btn.disabled = true; btn.innerHTML = '<span class="spin">↻</span> Refresh'; }
  try {
    const d = await rpc("affiliate_dashboard", { p_token: token });
    if (!d || d.ok !== true) {
      sessionStorage.removeItem(TOKEN_KEY);
      showLogin("Sesimu sudah berakhir. Masuk lagi ya.");
      return;
    }
    $("view-login").classList.add("hidden");
    $("view-dash").classList.remove("hidden");
    render(d);
    if (spin) toast("Data diperbarui ✓");
  } catch (e) {
    if (spin) toast("Gagal memuat data — cek koneksimu lalu Refresh lagi.");
    else showLogin("Gagal memuat data. Coba lagi ya.");
  } finally {
    btn.disabled = false; btn.innerHTML = "↻ Refresh";
  }
}

$("btn-login").addEventListener("click", async () => {
  const email = $("in-email").value.trim();
  const code = $("in-code").value.trim().toUpperCase();
  const btn = $("btn-login");
  btn.disabled = true; btn.textContent = "MEMERIKSA…";
  $("login-err").style.display = "none";
  try {
    const r = await rpc("affiliate_login", { p_email: email, p_code: code });
    if (r && r.ok === true) {
      sessionStorage.setItem(TOKEN_KEY, r.token);
      await loadDashboard(false);
    } else {
      showLogin((r && r.error) || "Email atau kode tidak cocok. Periksa lagi ya.");
    }
  } catch (e) {
    showLogin("Gagal terhubung. Cek koneksimu lalu coba lagi.");
  } finally {
    btn.disabled = false; btn.textContent = "MASUK";
  }
});
$("in-code").addEventListener("keydown", (e) => { if (e.key === "Enter") $("btn-login").click(); });
$("in-email").addEventListener("keydown", (e) => { if (e.key === "Enter") $("in-code").focus(); });
$("btn-refresh").addEventListener("click", () => loadDashboard(true));
$("btn-logout").addEventListener("click", async () => {
  const token = sessionStorage.getItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  try { if (token) await rpc("affiliate_logout", { p_token: token }); } catch (e) {}
  showLogin();
  toast("Sudah keluar. Sampai jumpa!");
});
async function copyText(txt, msg) {
  try { await navigator.clipboard.writeText(txt); toast(msg); }
  catch (e) {
    const ta = document.createElement("textarea"); ta.value = txt; document.body.appendChild(ta);
    ta.select(); document.execCommand("copy"); ta.remove(); toast(msg);
  }
}
$("btn-copy-code").addEventListener("click", () => { if (dash) copyText(dash.affiliate.code, "Kode " + dash.affiliate.code + " tersalin ✓"); });
$("btn-copy-caption").addEventListener("click", () => copyText($("d-caption").textContent, "Caption tersalin ✓"));

loadDashboard(false);
