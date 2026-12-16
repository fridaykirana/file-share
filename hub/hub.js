// Overlay browser TikTok hub ARV Supply.
// Dipindah dari skrip inline hub/index.html (16 Des 2026): CSP live
// script-src 'self' memblokir skrip inline sehingga overlay mati.
(function () {
  var ua = navigator.userAgent || "";
  if (!/TikTok|musical_ly|Bytedance/i.test(ua)) return;
  var isAndroid = /Android/i.test(ua);
  var link = document.querySelector('a.panel[href="/"]');
  if (!link) return;
  link.addEventListener("click", function (e) {
    try { if (sessionStorage.getItem("arv-tiktok-lanjut")) return; } catch (err) {}
    e.preventDefault();
    var overlay = document.createElement("div");
    overlay.setAttribute("role", "dialog");
    overlay.style.cssText = "position:fixed;inset:0;background:rgba(8,31,56,.88);display:flex;align-items:center;justify-content:center;z-index:99;padding:20px;box-sizing:border-box";
    var box = document.createElement("div");
    box.style.cssText = "background:#FFF8E1;color:#0B2A4A;border:3px solid #0B2A4A;border-radius:16px;max-width:360px;width:100%;padding:20px;text-align:center;font-family:inherit;box-shadow:6px 6px 0 #0B2A4A;box-sizing:border-box";
    var chromeBtn = isAndroid
      ? '<a href="intent://arvsupply.vercel.app/#Intent;scheme=https;package=com.android.chrome;end" style="display:block;background:#FFC81A;color:#0B2A4A;font-weight:800;padding:12px;border-radius:10px;border:2px solid #0B2A4A;text-decoration:none;margin-top:12px">Buka di Chrome</a>'
      : '<p style="margin:12px 0 0;font-size:14px;line-height:1.5">Ketuk titik tiga di pojok kanan atas, lalu pilih <b>Buka di browser</b>.</p>';
    box.innerHTML = '<b style="font-size:18px">Browser TikTok tidak bisa download file</b>' +
      '<p style="margin:10px 0 0;font-size:14px;line-height:1.5">File skill (gratis maupun berbayar) tidak bisa di-download dari browser TikTok. Buka katalog di browser HP kamu supaya filenya bisa di-download.</p>' +
      chromeBtn +
      '<button id="tiktok-lanjut" type="button" style="display:block;width:100%;margin-top:10px;background:#fff;color:#0B2A4A;font-weight:700;padding:12px;border-radius:10px;border:2px solid #0B2A4A;font:inherit;cursor:pointer">Lanjut di TikTok</button>';
    overlay.appendChild(box);
    document.body.appendChild(overlay);
    document.getElementById("tiktok-lanjut").addEventListener("click", function () {
      try { sessionStorage.setItem("arv-tiktok-lanjut", "1"); } catch (err) {}
      document.body.removeChild(overlay);
      window.location.href = "/";
    });
    overlay.addEventListener("click", function (ev) { if (ev.target === overlay) document.body.removeChild(overlay); });
  });
})();
