# e-Hudur — Kehadiran Sekolah

Aplikasi web (GitHub Pages) + backend Google Apps Script + Google Sheet.

## Struktur fail

```
e-hudur/
├── index.html              # Shell app (log masuk, menu sisi, navigasi bawah)
├── css/style.css           # Tema Apple: Cerah / Gelap / Gardien Purple
├── js/config.js            # Tetapan sekolah (URL API, Client ID)
├── js/api.js               # Lapisan API + cache setempat (papar dulu, segar kemudian)
├── js/app.js               # Logik app, peranan, banner, acara, kehadiran
├── assets/logo.png         # Lencana sekolah
├── apps-script/Code.gs     # Backend (tampal dalam Apps Script)
├── apps-script/appsscript.json
└── README.md
```

## Langkah 1 — Google Sheet

1. Salin Sheet sumber (App SMKATP) untuk sekolah baharu: **File > Make a copy**.
2. Pastikan tab **DatabaseStaff** ada. Lajur penting: `Gambar` (pautan gambar Google Drive, dikongsi "Anyone with the link"), `Nama`, `Jawatan`, `Telefon`, `Emel 1`, `Emel 2`, `Role`, `Role2`, `Role3`, `Role4`.
3. Peranan admin ialah `Admin App`, `Admin` atau `Pentadbir` (huruf besar/kecil tidak penting).
4. Tab `Kehadiran`, `Event`, `Takwim` dan `Tetapan` dicipta automatik oleh backend.
5. Ambil **ID Sheet** dari URL: `docs.google.com/spreadsheets/d/<ID>/edit`.

## Langkah 2 — OAuth Client ID (log masuk Google)

1. Google Cloud Console > projek baharu > **APIs & Services > OAuth consent screen** (External, isi nama app).
2. **Credentials > Create credentials > OAuth client ID > Web application**.
3. **Authorized JavaScript origins**: `https://USERNAME.github.io`
4. Salin **Client ID**.

## Langkah 3 — Backend Apps Script

1. Buka Sheet > **Extensions > Apps Script**.
2. Tampal `apps-script/Code.gs` ke dalam `Code.gs`. Tampal `appsscript.json` (Project Settings > tick *Show appsscript.json*).
3. Dalam `CFG`, tukar:
   - `SPREADSHEET_ID` — ID Sheet sekolah ini
   - `GOOGLE_CLIENT_ID` — Client ID dari langkah 2
   - `BANNER_FOLDER_ID` — buat folder dalam Drive untuk banner, salin ID dari URL folder
   - `LOKASI_SEKOLAH` — nama sekolah (lokasi kehadiran dikunci)
4. **Deploy > New deployment > Web app**: Execute as **Me**, Who has access **Anyone**. Salin URL (akhiran `/exec`).
5. Jalankan fungsi `doGet` sekali dan benarkan kebenaran (Drive, Sheets, pihak luar).

## Langkah 4 — Tetapan app

Dalam `js/config.js`, tukar:
- `API_URL` — URL Web app dari langkah 3
- `GOOGLE_CLIENT_ID` — Client ID yang sama
- `NAMA_SEKOLAH`

## Langkah 5 — Buat repo baharu di GitHub

Cara A — melalui laman web:
1. Log masuk GitHub, klik **+ > New repository**.
2. Nama: contohnya `e-hudur-smkaj`. Pilih **Public** (GitHub Pages percuma untuk repo public).
3. **Jangan** tick *Add a README* atau *.gitignore*. Klik **Create repository**.
4. Dalam folder projek (`e-hudur/`) di komputer, jalankan:
   ```bash
   git init
   git add .
   git commit -m "Versi awal e-Hudur"
   git branch -M main
   git remote add origin https://github.com/USERNAME/e-hudur-smkaj.git
   git push -u origin main
   ```
5. Repo > **Settings > Pages**: Source **Deploy from a branch**, Branch **main**, folder **/ (root)**. Save.
6. Laman app: `https://USERNAME.github.io/e-hudur-smkaj/`

Cara B — guna GitHub CLI (`gh`):
```bash
cd e-hudur
git init && git add . && git commit -m "Versi awal e-Hudur"
gh repo create e-hudur-smkaj --public --source=. --remote=origin --push
gh api -X POST repos/USERNAME/e-hudur-smkaj/pages -f "source[branch]=main" -f "source[path]=/"
```

> Nota: repo ini mesti **repo baharu**. Jangan tolak (`push`) ke repo sedia ada.

## Peranan dan kebenaran

| Fungsi | Admin App / Admin / Pentadbir | Staf lain |
|---|---|---|
| Daftar masuk diri sendiri | Ya | Ya |
| Keberadaan | Ya | Ya |
| Analisis Individu | Semua staf | Diri sendiri sahaja |
| Buku Kehadiran | Semua staf | Semua staf (tanpa lokasi GPS) |
| Analisis Semua | Ya | Tidak |
| Kemaskini Acara & Takwim | Ya | Lihat sahaja |
| Muat naik / padam banner | Ya | Tidak |
| Lantik Admin / Pentadbir (Profil) | Admin App sahaja | Tidak |

## Kemas kini data

- Setiap kali pengguna log masuk, backend baca semula **DatabaseStaff** dan cache 6 jam.
- Paparan Utama dan Kehadiran tunjuk data cache dahulu, kemudian kemas kini dari server (rasa laju).
- Analisis dan data kehadiran segar semula setiap 60 saat.

## Nota tambahan (kemas kini)

- **Tab `Takwim`** mesti ada lajur **ID** di A1 (seperti tab `Event`), supaya butang Padam takwim berfungsi. Jika tab ini salinan lama, tambah lajur ID dan isi UUID untuk baris sedia ada, atau padam baris lama dan tambah semula.
- **Waktu solat** diambil dari e-Solat melalui Apps Script (`action=getWaktuSolat`) dan di-cache 6 jam. Pengguna boleh terus ke e-Solat jika akses terus dibenarkan. Zon lalai MLK01 (Melaka).
- **Lokasi** disimpan dalam format `lat, lng` untuk Kehadiran, Keberadaan dan Key-in admin. Analisis Individu memaparkan lokasi serta pautan Peta.
- **Key-in admin (H / L / T)** untuk setiap guru dan staf dalam halaman Kehadiran. Lokasi key-in ialah lokasi peranti admin ketika simpan.
- **Fungsi `pasang`**: selepas tampal `Code.gs`, pilih fungsi `pasang` di editor Apps Script lalu tekan Run (benarkan kebenaran apabila diminta). Ia cipta tab Kehadiran, Event, Takwim dan Tetapan dengan header, serta menyemak DatabaseStaff dan CFG. Keputusan dalam Execution log. Data sedia ada tidak dipadam.
