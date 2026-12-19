# Sistem Laporan PKL Otomatis

Aplikasi web full-stack berbasis **Astro.js** untuk membuat laporan Praktik Kerja Lapangan (PKL) dalam format **.docx** secara otomatis. Frontend (halaman wizard 6 langkah) dan backend (endpoint API pembuat dokumen) sama-sama berjalan di Astro, memakai library `docx` untuk menghasilkan file Word. Pengguna mengisi formulir, lalu mengunduh laporan yang sudah terformat standar akademik (Times New Roman 12pt, margin 4-4-3-3 cm, BAB I–IV, daftar isi otomatis, kata pengantar, lembar pengesahan, dan daftar pustaka).

---

## Fitur Utama

- **Wizard 6 langkah**: Identitas → Pengesahan → Kata Pengantar → Isi Laporan → Pustaka → Opsi & Generate
- **Identitas Diri**: nama, NIS/NIM, kelas/jurusan, sekolah/kampus, instansi, pembimbing lapangan & sekolah, tanggal mulai/selesai PKL
- **Lembar Pengesahan** dinamis (bisa lebih dari satu halaman) dengan dukungan tanda tangan digital
- **Kata Pengantar**: judul, paragraf pembuka, daftar ucapan terima kasih (satu nama bisa memiliki lebih dari satu jabatan), paragraf penutup, kota/tanggal, nama penulis
- **Isi Laporan**: tambah BAB, sub bab, paragraf, list (termasuk sub list), tabel, dan gambar — gaya penomoran sub bab & list mendukung **Custom** (label diketik manual, mis. `1.1`)
- **Daftar Pustaka**
- **Opsi dokumen**: halaman cover (opsional, bisa upload gambar/logo), daftar isi otomatis, tanda tangan pada lembar pengesahan
- **Preview ringkasan data** sebelum generate
- **Autosave** data formulir ke `localStorage` dan gambar ke IndexedDB
- **Hapus Semua Data** untuk mengosongkan formulir
- Output langsung diunduh sebagai `Laporan_PKL_<Nama>.docx`

---

## Arsitektur

```
Browser
   │
   ▼
Astro.js (SSR + API Routes)
   ├── src/pages/index.astro       → Halaman wizard
   ├── src/pages/generate.ts       → POST /generate (buat .docx)
   ├── src/pages/health.ts         → GET /health
   └── src/lib/doc-generator.ts    → Engine dokumen (library `docx`)
   │
   ▼
File Word (.docx)
```

Tidak ada server Python/Flask terpisah — cukup satu proses Node.js.

---

## Prasyarat

- **Node.js 20+** dan **npm**
- Browser modern (Chrome, Edge, Firefox)
- Koneksi internet saat membuka aplikasi (Bootstrap, Bootstrap Icons, Google Fonts, dan SortableJS dimuat dari CDN)

---

## Instalasi

```powershell
cd "C:\Users\Public\Nitip\Codingan\Javascript\Project-Sistem-Pembuatan-Laporan-PKL-otomatis"
npm install
```

Dependensi utama (`package.json`):

- `astro` — framework full-stack (UI + API routes)
- `@astrojs/node` — adapter SSR Node.js (mode standalone, untuk lokal)
- `@astrojs/vercel` — adapter deploy Vercel (otomatis aktif saat build di Vercel)
- `docx` — pembuatan dokumen Word
- `image-size` — membaca dimensi gambar
- `sharp` — konversi gambar WebP ke PNG untuk dokumen

---

## Cara Menjalankan

### Mode Development

```powershell
npm run dev
```

Buka `http://localhost:4321` di browser. Halaman dan endpoint API (`/generate`, `/health`) langsung berjalan dari dev server Astro dengan hot reload.

### Mode Production

```powershell
npm run build
npm start
```

`npm start` menjalankan server standalone hasil build (`node ./dist/server/entry.mjs`), default di `http://localhost:4321`. Untuk mengganti port:

```powershell
$env:PORT = "3000"
$env:HOST = "0.0.0.0"
npm start
```

---

## Cara Menggunakan

1. **Langkah 1 — Identitas Diri**
   Isi minimal **Nama Lengkap** dan **Nama Instansi** (keduanya wajib). Lengkapi NIS/NIM, kelas/jurusan, sekolah/kampus, pembimbing lapangan & sekolah, serta tanggal mulai dan selesai PKL.

2. **Langkah 2 — Lembar Pengesahan**
   Isi data pengesahan (pihak-pihak yang menandatangani). Klik **Tambah Halaman Pengesahan Berikutnya** jika memerlukan lebih dari satu lembar.

3. **Langkah 3 — Kata Pengantar**
   Atur judul (default `KATA PENGANTAR`), tambah paragraf pembuka, entri ucapan terima kasih (nama & jabatan), paragraf penutup, lalu isi kota/tanggal dan nama penulis.

4. **Langkah 4 — Isi Laporan**
   Klik **Tambah BAB** untuk menyusun bab. Di dalam bab dapat ditambahkan paragraf, list, tabel, dan gambar (beserta caption). Urutan item dapat diatur dengan drag-and-drop.

5. **Langkah 5 — Daftar Pustaka**
   Klik **Tambah Pustaka** dan masukkan sumber referensi (buku, jurnal, atau website).

6. **Langkah 6 — Opsi & Generate**
   - Aktifkan/matikan **Halaman Cover**, **Daftar Isi**, dan **Tanda Tangan** sesuai kebutuhan.
   - Jika cover aktif, unggah logo/gambar sampul (PNG/JPG/JPEG/GIF/WEBP).
   - Isi **Kota (untuk tanda tangan)** jika tanda tangan diaktifkan.
   - Periksa **Ringkasan Data**, lalu klik **Generate & Download (.docx)**.
   - File akan otomatis terunduh dengan nama `Laporan_PKL_<Nama_Lengkap>.docx`.

Tombol **Hapus Semua Data** tersedia di langkah 6 untuk mereset seluruh isian.

---

## Catatan Format Dokumen

- Font: **Times New Roman 12pt** (heading 14pt, caption 11pt)
- Margin: **kiri 4 cm, atas 4 cm, kanan 3 cm, bawah 3 cm**
- Spasi baris: **1,5**
- Penomoran halaman: cover tanpa nomor, halaman awal (pengesahan, kata pengantar, daftar isi) memakai **romawi kecil (i, ii, iii)**, isi laporan memakai **angka (1, 2, 3)**
- Daftar isi dibuat otomatis dengan nomor halaman yang mengikuti isi laporan (estimasi layout saat generate); saat dibuka di Microsoft Word, nomor halaman tetap bisa disegarkan lewat **Update Field** jika diperlukan.

---

## Batasan Upload

- Format gambar: `png`, `jpg`, `jpeg`, `gif`, `bmp`, `webp`
- Ukuran gambar cover maksimal **10 MB** (validasi di frontend)
- Gambar dikirim ke server dalam bentuk base64 di dalam request `generate`

---

## Endpoint API

| Method | Endpoint | Deskripsi |
|--------|----------|-----------|
| `GET`  | `/` | Halaman utama aplikasi |
| `GET`  | `/health` | Cek status server |
| `POST` | `/generate` | Generate dokumen `.docx` dari data form (JSON atau `multipart/form-data`) |

Field wajib untuk `/generate`: `nama_lengkap` dan `nama_instansi`.

Contoh request JSON:

```powershell
$body = '{"nama_lengkap":"Nama Siswa","nama_instansi":"PT Contoh"}'
Invoke-WebRequest -Uri http://localhost:4321/generate -Method Post -ContentType 'application/json' -Body $body -OutFile Laporan_PKL.docx
```

---

## Struktur Proyek

```
Project-Sistem-Pembuatan-Laporan-PKL-otomatis/
├── src/
│   ├── pages/
│   │   ├── index.astro         # Halaman utama wizard 6 langkah
│   │   ├── generate.ts         # Endpoint POST /generate
│   │   └── health.ts           # Endpoint GET /health
│   ├── lib/
│   │   └── doc-generator.ts    # Engine pembuatan .docx (docx library)
│   ├── styles/
│   │   ├── main.css            # Entry CSS (import style lain)
│   │   ├── style.css           # Style utama + responsive
│   │   ├── daftar_isi.css
│   │   ├── Halaman_Pengesahan.css
│   │   └── isi_laporan.css
│   └── scripts/
│       ├── main.js             # Entry JS: inisialisasi, autosave, expose handler
│       └── modules/            # Modul per fitur wizard
├── dist/                       # Hasil build (dibuat oleh `npm run build`)
├── package.json                # Script npm & dependensi
├── astro.config.mjs            # Konfigurasi Astro + adapter Node
└── README.md
```

---

## Troubleshooting

| Masalah | Solusi |
|---------|--------|
| `npm: command not found` | Pastikan Node.js sudah terinstall dan PATH sudah benar |
| Port 4321 sudah dipakai | Jalankan `npm run dev -- --port 4322` atau set `$env:PORT="3000"` untuk production |
| Halaman blank / ikon tidak muncul | Pastikan komputer terhubung internet (CDN Bootstrap, Icons, Fonts) |
| Gagal generate dokumen | Cek log terminal; pastikan field wajib `nama_lengkap` dan `nama_instansi` terisi |
| Gambar tidak muncul di dokumen | Pastikan format gambar didukung (PNG/JPG/JPEG/GIF/BMP/WEBP) |
| Daftar isi belum menampilkan nomor halaman | Buka file di Word → klik kanan daftar isi → **Update Field** → **Update entire table** |
| Error `Cannot find package 'docx'` | Jalankan `npm install` terlebih dahulu |

---

## Deploy ke Vercel

Proyek ini sudah menyiapkan adapter Vercel secara otomatis: saat build dijalankan di Vercel (`VERCEL=1`), `astro.config.mjs` memakai `@astrojs/vercel`; saat lokal tetap memakai `@astrojs/node`.

### 1. Push ke GitHub

```powershell
git init
git add .
git commit -m "Initial commit: Sistem Laporan PKL"
git branch -M main
git remote add origin https://github.com/<username>/<nama-repo>.git
git push -u origin main
```

`.gitignore` sudah mengecualikan `node_modules/`, `dist/`, `.astro/`, `.vercel/`, file `.env`, dan file `.docx` hasil generate.

### 2. Import di Vercel

1. Buka [vercel.com/new](https://vercel.com/new) → **Import Git Repository**.
2. Pilih repo GitHub yang baru dibuat.
3. Vercel mendeteksi **Astro** secara otomatis. Pastikan:
   - **Install Command**: `npm install`
   - **Build Command**: `npm run build`
   - **Output Directory**: biarkan default (adapter mengatur output server)
4. Klik **Deploy**. Tidak ada environment variable yang wajib diisi.
5. Jika diminta memilih versi Node.js, gunakan **Node.js 20 atau 22** (Project → Settings → General → Node.js Version).

### 3. Setelah deploy

- Endpoint `/generate` dan `/health` berjalan sebagai Vercel Function.
- Setiap push ke branch `main` akan memicu deploy otomatis.
- **Catatan ukuran request**: Vercel membatasi body request sekitar **4,5 MB**. Karena gambar dikirim sebagai base64, gunakan gambar berukuran kecil/terkompresi (hindari cover > 2–3 MB).
- Jika butuh domain sendiri, atur di **Project → Settings → Domains**.

---

## Teknologi

- **Framework**: Astro.js 5 (SSR + API routes)
- **Adapter**: `@astrojs/node` (lokal) / `@astrojs/vercel` (production Vercel)
- **Dokumen**: `docx` (WordprocessingML)
- **Gambar**: `image-size`, `sharp`
- **Frontend**: JavaScript (ES Modules), Bootstrap 5.3, Bootstrap Icons, SortableJS

© 2026 Tiyoy Creative
