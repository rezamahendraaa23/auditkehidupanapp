# Panduan setup cadangan Google Sheet RÉKA

Panduan ini menyambungkan aplikasi RÉKA di HP ke Google Sheet milikmu sendiri, lengkap dengan dashboard web untuk dibuka di laptop. Data tidak lewat server lain: semuanya tersimpan di Google Drive akunmu.

Siapkan:

- Laptop atau komputer dengan browser (Chrome paling aman). Bisa lewat HP, tapi layar Apps Script terpotong.
- Akun Google pribadi yang sudah login di browser itu.
- Aplikasi RÉKA di HP.
- Sekitar 15 menit.

Link template: https://docs.google.com/spreadsheets/d/1eWQ8m_avpPfQsSwhZl4KFW5zrz8GPBckKrRjfGv3q4M/copy

Di aplikasi, link yang sama ada di Pengaturan, Cadangan, Cara menyiapkan Google Sheet. Tekan "Salin link template" atau "Kirim link ke WA / catatan" untuk mengirimnya ke laptop.

---

## Aturan SYNC_KEY

SYNC_KEY adalah kata sandi antara aplikasi dan Google Sheet-mu.

- Kunci buatan sendiri: minimal 6, maksimal 32 huruf (A-Z) dan/atau angka (0-9). Tanpa simbol.
- Huruf besar/kecil, spasi, dan tanda hubung tidak dihitung. `abcd-1234`, `ABCD1234`, dan `Abcd 1234` dianggap kunci yang sama.
- Kunci otomatis: 12 karakter acak tanpa huruf atau angka yang mirip (tidak ada 0/O, 1/I/L), ditampilkan seperti `K7QM-3VXP-9HDT`. Tanda hubungnya cuma untuk memudahkan membaca.
- Kunci dari versi lama (misalnya `ak_` diikuti deretan huruf dan angka) tetap berlaku. Tidak perlu diganti.

---

## Langkah 1. Buat salinan template Google Sheet

1. Buka link template di atas di browser laptop.
2. Kalau diminta, login dengan akun Google pribadimu.
3. Muncul layar "Buat salinan dokumen?" (Copy document). Boleh ganti nama, misalnya `RÉKA Cadangan`.
4. Klik tombol biru **Buat salinan** (Make a copy).
5. Google Sheet salinanmu terbuka di tab baru. Sheet ini dan kode Apps Script-nya sekarang milikmu.

## Langkah 2. Buka Apps Script

1. Di Google Sheet salinan tadi, klik menu atas **Ekstensi** (Extensions).
2. Pilih **Apps Script**.
3. Tab baru terbuka berisi editor kode. Kalau muncul pesan error, tutup tab itu lalu ulangi dari menu Ekstensi.

## Langkah 3. Pastikan kodenya ada dan terbaru

1. Lihat panel kiri, bagian **File** (Files). Harus ada dua file: `Code.gs` dan `Dashboard.html`.
2. Kalau keduanya sudah ada dan kamu baru saja membuat salinan template, lanjut ke langkah 4.
3. Kalau `Code.gs` belum ada isinya atau versinya lama:
   - Klik `Code.gs`.
   - Tekan `Ctrl + A` (Mac: `Cmd + A`) lalu `Delete` untuk mengosongkan.
   - Tempel isi file `apps-script/Code.gs` dari paket RÉKA terbaru.
4. Kalau `Dashboard.html` belum ada:
   - Klik ikon **+** di samping tulisan File, pilih **HTML**.
   - Beri nama persis `Dashboard` (tanpa `.html`, huruf D besar), tekan Enter.
   - Kosongkan isinya, lalu tempel isi file `apps-script/Dashboard.html`.
5. Kalau `Dashboard.html` sudah ada tapi versinya lama, kosongkan dan tempel ulang seperti di atas.
6. Tekan `Ctrl + S` (atau ikon disket) untuk menyimpan.

## Langkah 4. Jalankan fungsi awal dan beri izin

1. Di bilah atas editor ada kotak pilihan nama fungsi. Pilih **setupAuditKehidupan**.
2. Klik **Jalankan** (Run).
3. Muncul jendela "Otorisasi diperlukan" (Authorization required). Klik **Tinjau izin** (Review permissions).
4. Pilih akun Google-mu.
5. Muncul layar **"Google hasn't verified this app"** (Google belum memverifikasi aplikasi ini). Ini normal: script ini buatanmu sendiri dan hanya berjalan di akunmu.
   - Klik **Lanjutan** (Advanced) di kiri bawah.
   - Klik **Buka (nama proyek) (tidak aman)** atau **Go to (nama proyek) (unsafe)**.
6. Muncul daftar izin (melihat dan mengubah spreadsheet, menyambung ke layanan luar untuk hari libur). Klik **Izinkan** (Allow).
7. Di bawah muncul **Log eksekusi** (Execution log). Tunggu sampai tertulis selesai, dengan pesan "Tab sheet RÉKA sudah siap".
8. Kembali ke tab Google Sheet: sekarang ada tab Transactions, Categories, SavingsGoals, dan lainnya.

## Langkah 5. Deploy sebagai web app

1. Di editor Apps Script, klik tombol biru **Terapkan** (Deploy) di kanan atas.
2. Pilih **Deployment baru** (New deployment).
3. Klik ikon gerigi di samping "Pilih jenis" (Select type), lalu pilih **Aplikasi web** (Web app).
4. Isi:
   - **Deskripsi**: bebas, misalnya `RÉKA`.
   - **Jalankan sebagai** (Execute as): **Saya** (Me, alamat email-mu).
   - **Yang memiliki akses** (Who has access): **Siapa saja** (Anyone). Jangan pilih "Siapa saja yang memiliki akun Google", karena aplikasi di HP tidak bisa login.
5. Klik **Terapkan** (Deploy).
6. Kalau diminta izin lagi, ulangi alur izin di langkah 4.

## Langkah 6. Salin URL web app

1. Setelah deploy, muncul kotak **URL aplikasi web** (Web app URL) yang berakhiran `/exec`.
2. Klik **Salin** (Copy). Simpan sementara, misalnya di catatan atau kirim ke WhatsApp sendiri.
3. Pastikan akhirannya `/exec`, bukan `/dev`. URL `/dev` hanya untuk pengujian dan tidak bisa dipakai aplikasi.
4. Klik **Selesai** (Done).

## Langkah 7. Buat SYNC_KEY

Cara utama, lewat dashboard:

1. Buka URL `/exec` tadi di tab baru browser laptop.
2. Muncul halaman "Siapkan sheet dan kunci sinkron".
3. Pilih salah satu:
   - Ketik kunci sendiri di kolom SYNC_KEY (ikuti aturan di atas; tulisan di bawah kolom langsung memberi tahu kalau belum benar, misalnya "Minimal 6 huruf atau angka").
   - Klik **Buat otomatis** untuk dibuatkan 12 karakter acak.
   - Biarkan kosong, nanti dibuatkan otomatis.
4. Kolom API key hari libur boleh dikosongkan.
5. Klik **Siapkan sheet dan buat kunci**.
6. Muncul SYNC_KEY dan URL web app. Klik **Salin** pada keduanya dan simpan baik-baik.

Cara cadangan, lewat pengaturan proyek (kalau halaman dashboard tidak mau terbuka):

1. Di editor Apps Script, klik ikon gerigi **Setelan Project** (Project Settings) di menu kiri.
2. Gulir ke **Properti skrip** (Script properties), klik **Tambahkan properti skrip** (Add script property).
3. Properti: `SYNC_KEY`. Nilai: kuncimu (6 sampai 32 huruf atau angka).
4. Klik **Simpan properti skrip** (Save script properties).

Lupa kuncinya? Buka tempat yang sama (Setelan Project, Properti skrip): nilai SYNC_KEY terlihat di sana.

## Langkah 8. Tempel URL dan SYNC_KEY di aplikasi RÉKA

1. Buka RÉKA di HP, masuk ke **Pengaturan**, lalu **Cadangan**.
2. Tempel URL `/exec` ke kolom **URL web app Apps Script**.
3. Tempel kunci ke kolom **Kunci sinkron (SYNC_KEY)**. Tulisan kecil di bawahnya memberi tahu kalau kunci terlalu pendek.
4. Tekan **Simpan koneksi**.
5. Kalau mau, nyalakan **Cadangkan otomatis** supaya data dikirim sendiri setiap HP online.

## Langkah 9. Uji dengan Cadangkan

1. Masih di Pengaturan, Cadangan, tekan **Cadangkan**.
2. Kalau berhasil, muncul pesan "Cadangan tersimpan rapi ke Google Sheet (N transaksi)".
3. Buka Google Sheet di laptop, lihat tab **Transactions**: transaksimu sudah ada di sana.
4. Menekan Cadangkan berkali-kali aman: data tidak akan dobel.

## Langkah 10. Buka dashboard

- Dari HP: di Pengaturan, Cadangan, tekan **Buka dashboard**. Dashboard langsung terbuka tanpa mengetik kunci.
- Dari laptop: buka URL `/exec`, ketik SYNC_KEY, klik **Buka dashboard**.
- Di laptop ada pintasan keyboard: panah kiri/kanan untuk pindah periode, `/` untuk mencari transaksi, `H` untuk menyamarkan angka, `?` untuk melihat semua pintasan.

## Langkah 11. Memperbarui kode tanpa mengganti URL

Lakukan ini setiap kali ada `Code.gs` atau `Dashboard.html` versi baru.

1. Buka Google Sheet, **Ekstensi**, **Apps Script**.
2. Ganti isi `Code.gs` dan `Dashboard.html` dengan versi baru (kosongkan dulu, lalu tempel). Tekan `Ctrl + S`.
3. Klik **Terapkan** (Deploy), pilih **Kelola deployment** (Manage deployments).
4. Pilih deployment yang aktif, klik ikon pensil **Edit**.
5. Di kolom **Versi** (Version), pilih **Versi baru** (New version).
6. Klik **Terapkan** (Deploy).
7. URL `/exec` dan SYNC_KEY tetap sama. Aplikasi di HP tidak perlu diubah.

Jangan memakai **Deployment baru** untuk memperbarui: cara itu membuat URL baru, dan aplikasi masih memakai URL lama.

## Mode Keluarga

Satu Google Sheet bisa menyimpan satu buku keluarga, di samping buku pribadimu. Datanya ada di tab berawalan `Kel_` yang dibuat otomatis waktu keluarga dibuat.

**Siapa butuh apa**

- **Pengelola** (yang punya Google Sheet ini): butuh URL `/exec` dan SYNC_KEY di Pengaturan, Cadangan. Dari situ pengelola membuat keluarga di Pengaturan, Keluarga, lalu mengirim undangan lewat WhatsApp.
- **Anggota**: cukup pesan undangan dari pengelola. Anggota tidak perlu SYNC_KEY, tidak perlu akses ke Google Sheet, dan tidak perlu setup apa pun di laptop. Buka Pengaturan, Keluarga, Gabung, lalu tempel pesannya.
- Undangan berisi kunci keluarga, bukan SYNC_KEY. Jangan bagikan ke orang di luar keluarga ya.

**Dashboard keluarga**

- Kalau Sheet ini punya keluarga, dashboard langsung terbuka di buku **Keluarga**. Pindah ke buku **Pribadi** lewat tombol di atas.
- Buku Keluarga menampilkan cara gajian, periode yang sedang berjalan, total pemasukan, pengeluaran, tabungan dan sisa, rincian per anggota (termasuk siapa yang tidak punya gaji sendiri), jatah per kategori, dan transaksi terbaru beserta siapa yang mencatatnya.
- Angka di dashboard ikut data terakhir yang sudah disinkron dari HP. Kalau ada yang belum muncul, sinkronkan dulu di HP lalu tekan **Muat ulang**.

**Setelah memperbarui kode**

Mode Keluarga butuh `Code.gs` dan `Dashboard.html` versi terbaru. Setiap kali kodenya diperbarui, tempel keduanya lalu buat **Versi baru** lewat Kelola deployment (langkah 11). Tanpa Versi baru, web app masih menjalankan kode lama dan HP keluarga bisa gagal sinkron. URL `/exec` tetap sama, jadi undangan yang sudah dikirim tetap berlaku.

## Mengganti SYNC_KEY

1. Buka dashboard, klik **Kunci dan API**.
2. Di bagian **Ganti SYNC_KEY**, ketik kunci baru atau klik **Buat otomatis**.
3. Klik **Ganti kunci**, baca konfirmasinya, lalu klik **Ya, ganti kunci**.
4. Kunci lama langsung tidak berlaku. Salin kunci baru, lalu di HP buka Pengaturan, Cadangan, ganti kolom SYNC_KEY, dan tekan **Simpan koneksi**. Sampai itu dilakukan, cadangan dari HP akan ditolak.

---

## Kalau ada masalah

**"SYNC_KEY tidak cocok" atau dashboard menolak kunci**

- Cek lagi kuncinya. Huruf besar/kecil, spasi, dan tanda hubung tidak berpengaruh, tapi huruf atau angka yang salah satu saja sudah ditolak.
- Lihat kunci yang benar di Apps Script: Setelan Project, Properti skrip, SYNC_KEY.
- Kalau kunci baru saja diganti lewat dashboard, kunci di aplikasi HP juga harus diganti.

**"Exception: You do not have permission to call ..." atau "Authorization is required"**

- Script belum diberi izin, atau izinnya berubah setelah kode diperbarui.
- Jalankan lagi fungsi `setupAuditKehidupan` dari editor (langkah 4) dan klik Izinkan.
- Lalu Kelola deployment, Edit, Versi baru, Terapkan (langkah 11).
- Pastikan "Jalankan sebagai" berisi **Saya**.

**Setelah memperbarui kode, tampilannya masih yang lama atau aplikasi tidak tersambung**

- Kemungkinan kamu memakai Deployment baru, sehingga URL-nya berubah. Pilih salah satu: tempel URL `/exec` yang baru ke aplikasi, atau lain kali pakai Kelola deployment, Versi baru.
- Kalau kode sudah ditempel tapi belum dibuat Versi baru, web app masih menjalankan versi lama. Ulangi langkah 11.
- Muat ulang halaman dashboard dengan `Ctrl + Shift + R`.

**Dashboard menulis "Data dari sheet tidak bisa dibaca"**

- `Code.gs` di proyekmu versi lama. Tempel versi terbaru lalu buat Versi baru (langkah 11).

**Aplikasi bilang balasan Apps Script bukan JSON, atau muncul halaman login Google**

- "Yang memiliki akses" belum **Siapa saja** (Anyone). Buka Kelola deployment, Edit, ubah aksesnya, buat Versi baru, Terapkan.
- Pastikan URL yang ditempel berakhiran `/exec`.

**Tidak ada yang tersinkron saat HP offline**

- Cadangan butuh internet. Data tetap aman di HP selama offline.
- Kalau Cadangkan otomatis menyala, cadangan berjalan sendiri begitu HP online lagi. Atau tekan **Cadangkan** setelah tersambung.

**Dashboard terbuka tapi kosong**

- Belum ada cadangan yang masuk. Tekan Cadangkan di HP, lalu **Muat ulang** di dashboard.
