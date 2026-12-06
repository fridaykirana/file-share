# Berbagi File

Etalase publik file skill: pengunjung hanya bisa melihat preview hasil dan mengunduh file skill lewat tautan (`/f/<id>`). Unggah file hanya bisa dilakukan Friday, lewat login Google dengan akun `fridaykirana@gmail.com`.

## Etalase

Dua skill yang ditampilkan di halaman utama:

| Skill | Preview (GIF) | File skill |
|---|---|---|
| Lirik Coding | `lirik-coding-preview` | `lirik-coding-skill` (Skill_Lirik_Coding.md, 4,9 KB) |
| UI Lirik | `ui-lirik-preview` | `ui-lirik-skill` (Skill_UI_Lirik.md, 9,3 KB) |

ID di atas adalah ID baris di tabel `shared_files`; file preview diambil dari URL publik Storage (`shared-files/<id>/<file_name>`), tombol unduh mengarah ke halaman `/f/<id file skill>`.

## Cara kerja

- Frontend statis (`index.html` + `styles.css` + `app.js`), deploy di Netlify (auto-deploy dari GitHub saat push ke `main`).
- Penyimpanan file: Supabase Storage, bucket publik `shared-files`.
- Metadata file: tabel Supabase `shared_files` (id, file_name, file_size, mime_type, storage_path, created_at).
- Unduh: publik, siapa pun yang punya tautan bisa mengunduh (anon SELECT).
- Unggah: form unggah hanya tampil kalau sesi login Google adalah `fridaykirana@gmail.com` (`sb.auth.getSession()` + `onAuthStateChange`); request unggah memakai access token sesi login. Akun Google lain yang login tetap hanya melihat etalase.

> **PENTING — kunci di sisi server belum dilakukan:** saat ini policy RLS Supabase masih mengizinkan anon INSERT ke tabel `shared_files` dan bucket `shared-files`, jadi pembatasan unggah masih sebatas di UI. Supaya anon benar-benar tidak bisa unggah lewat API langsung, ubah policy INSERT (tabel + storage.objects) menjadi hanya untuk pengguna terautentikasi dengan email `fridaykirana@gmail.com` (mis. `auth.jwt() ->> 'email' = 'fridaykirana@gmail.com'`), dan cabut GRANT INSERT ke anon.

## Batas

- Maksimal 100 MB per file.
- Tautan tidak kedaluwarsa.

## Deploy

- Netlify: import repo GitHub ini, deploy sebagai static site. `netlify.toml` sudah berisi redirect `/f/*` → `/index.html` (status 200).
- Supabase project: `file-share` (ref `ekqkzxsamvstdxmxqrsf`, region Singapore).
