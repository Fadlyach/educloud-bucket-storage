# EduCloud — Bucket Storage UAS Cloud Computing

Aplikasi simulasi Bucket Storage berbasis web untuk tugas UAS. Fitur:
- 5 bucket awal sesuai soal: akademik, dosen, materi, administrasi, arsip.
- Folder awal sesuai contoh soal dan folder baru.
- Upload multi-file dan drag-and-drop.
- Format yang diterima: PDF, DOCX, XLSX, JPG/JPEG.
- Pencarian nama file di seluruh bucket.
- Pratinjau langsung untuk PDF/JPG, download untuk semua format, dan hapus file.
- Hapus bucket beserta seluruh isinya.
- Login administrator.

## Persyaratan
- Windows 10/11
- Node.js 20 atau lebih baru
- VS Code
- Browser modern

## Menjalankan di Windows
1. Ekstrak ZIP project.
2. Buka folder `educloud-bucket-storage` di VS Code.
3. Buka Terminal > New Terminal.
4. Jalankan `node -v`. Pastikan versi Node minimal 20.
5. Salin `.env.example` menjadi `.env`.
   - PowerShell: `Copy-Item .env.example .env`
   - Command Prompt: `copy .env.example .env`
6. Buka `.env`, ubah `ADMIN_PASSWORD` dan `JWT_SECRET`.
7. Jalankan `npm install`.
8. Jalankan `npm start`.
9. Buka browser ke `http://localhost:3000`.
10. Login menggunakan username dan password dari `.env`.

Jika file `.env` belum dibuat, aplikasi memakai akun demo `admin` dan `admin123`. Gunakan hanya untuk percobaan lokal, jangan untuk server publik.

## Struktur penyimpanan
- Metadata bucket: `data/buckets.json`
- File fisik: `storage/<nama-bucket>/<nama-folder>/`
- Folder awal dibuat otomatis ketika server dijalankan.

## Pengujian sesuai rubrik UAS
1. Pastikan lima bucket tampil di sidebar.
2. Buka setiap bucket dan pastikan folder awal tersedia.
3. Upload minimal 3 dokumen ke masing-masing bucket (total minimal 15 file).
4. Uji pencarian dengan nama file yang sudah diunggah; hasil pencarian menyediakan tombol Lihat dan Unduh.
5. Uji tombol Lihat pada PDF/JPG. DOCX/XLSX diunduh untuk dibuka dengan aplikasi yang sesuai.
6. Uji download file, hapus file, navigasi kembali ke daftar folder, buat folder, dan hapus bucket uji (jangan hapus bucket wajib).
7. Ambil screenshot setiap tahap untuk laporan.

## Deploy ke server cloud
Aplikasi ini menyimpan file pada disk server. Untuk deploy, gunakan VPS atau layanan yang menyediakan **persistent disk/volume**. Jangan deploy ke filesystem sementara/serverless tanpa volume persisten, karena file dapat hilang saat instance dibuat ulang.

Langkah umum pada VPS Ubuntu:
1. Buat VPS dan arahkan domain/subdomain ke IP server.
2. Instal Node.js 20+, Git, dan Nginx.
3. Upload/clone project ke server.
4. Buat `.env` di server dengan password dan JWT secret yang kuat.
5. Jalankan `npm install --omit=dev`.
6. Jalankan aplikasi menggunakan PM2 atau systemd.
7. Konfigurasikan Nginx reverse proxy ke `127.0.0.1:3000`.
8. Aktifkan HTTPS menggunakan sertifikat TLS (misalnya Let's Encrypt).
9. Pastikan direktori `storage` dan `data` berada pada volume persisten dan rutin di-backup.

Contoh perintah Linux (sesuaikan direktori):
```bash
npm install --omit=dev
npm install -g pm2
pm2 start server.js --name educloud
pm2 save
```

Contoh konfigurasi Nginx:
```nginx
server {
    listen 80;
    server_name domain-anda.example;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

## Catatan keamanan dan batasan
- Semua endpoint pengelolaan membutuhkan token login administrator.
- Ubah kredensial demo sebelum aplikasi dipublikasikan.
- Batasi akses server melalui HTTPS, firewall, backup, dan pembaruan sistem.
- Ini adalah aplikasi simulasi object/bucket storage untuk tugas. Penyimpanan file memakai disk server, bukan layanan object storage terdistribusi seperti Amazon S3 atau Cloudflare R2.
- Untuk skala produksi, gunakan object storage khusus, database metadata sungguhan, dan mekanisme otorisasi/backup yang lebih lengkap.
