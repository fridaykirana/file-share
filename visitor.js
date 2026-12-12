// Penghitung pengunjung publik ARV Supply (preview).
// Sekali per sesi browser (sessionStorage); server juga dedup per IP/hari,
// jadi refresh tidak menambah angka. Halaman detail/admin tidak dihitung,
// hanya dibaca totalnya bila pill-nya tampil.
(function () {
  var pill = document.getElementById("visitor-pill");
  var out = document.getElementById("visitor-total");
  if (!pill || !out) return;

  var isHome = location.pathname === "/" || location.pathname === "/index.html";
  var isAdmin = /[?&]admin\b/.test(location.search);
  if (!isHome || isAdmin) return;

  var SUPABASE_URL = "https://ekqkzxsamvstdxmxqrsf.supabase.co";
  var ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVrcWt6eHNhbXZzdGR4bXhxcnNmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY1ODE1MTQsImV4cCI6MjExMjE1NzUxNH0.HzsRv3H9zITEWv4rgTmsqbP0rNAGncqjygnKZBD9ZDE";

  var counted = false;
  try { counted = sessionStorage.getItem("arv-visit-counted") === "1"; } catch (e) {}
  var fn = counted ? "visitor_total" : "bump_visitor";

  var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 5000) : null;
  fetch(SUPABASE_URL + "/rest/v1/rpc/" + fn, {
    method: "POST",
    signal: ctrl ? ctrl.signal : undefined,
    headers: {
      apikey: ANON_KEY,
      Authorization: "Bearer " + ANON_KEY,
      "Content-Type": "application/json"
    },
    body: "{}"
  })
    .then(function (r) { if (timer) clearTimeout(timer); return r.ok ? r.json() : null; })
    .then(function (total) {
      if (typeof total !== "number" || !isFinite(total) || total < 0) return;
      try { sessionStorage.setItem("arv-visit-counted", "1"); } catch (e) {}
      out.textContent = total.toLocaleString("id-ID");
      pill.hidden = false;
    })
    .catch(function () { /* pill tetap tersembunyi bila gagal */ });
})();
