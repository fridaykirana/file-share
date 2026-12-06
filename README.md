# Berbagi File

Website berbagi file sederhana: unggah file, dapatkan tautan (`/f/<id>`), siapa pun yang punya tautan bisa mengunduh.

## Cara kerja

- Frontend statis (`index.html` + `styles.css` + `app.js`), deploy di Vercel.
- Penyimpanan file: Supabase Storage, bucket publik `shared-files`.
- Metadata file: tabel Supabase `shared_files` (id, file_name, file_size, mime_type, storage_path, created_at).
- Akses dibatasi RLS: anon hanya boleh SELECT + INSERT (tabel) dan SELECT + INSERT (bucket). Tidak ada service_role key di kode client.

## Batas

- Maksimal 100 MB per file.
- Tautan tidak kedaluwarsa.

## Deploy

- Netlify: import repo GitHub ini, deploy sebagai static site. `netlify.toml` sudah berisi redirect `/f/*` → `/index.html` (status 200).
- Supabase project: `file-share` (ref `ekqkzxsamvstdxmxqrsf`, region Singapore).
