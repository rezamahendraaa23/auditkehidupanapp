# Panduan Pasang & Cara Pakai — Audit Kehidupan

Panduan singkat ini menjelaskan cara memasang aplikasi Android **Audit Kehidupan**, cara memakainya sehari-hari, serta cara menghubungkan cadangan ke **Google Sheet + Dashboard Web (Apps Script)** tanpa menyimpan rahasia di dalam aplikasi.

---

## 1. Cara Memasang APK di HP Android

1. Salin file **`AuditKehidupan-v1.0.apk`** (ada di folder `android-release/AuditKehidupan-v1.0.apk`) ke HP Android kamu (lewat kabel USB, Google Drive, atau kirim ke diri sendiri).
2. Ketuk file `.apk` tersebut di File Manager HP.
3. Jika Android menampilkan peringatan *"Untuk keamanan, ponsel Anda tidak diizinkan memasang aplikasi yang tidak dikenal dari sumber ini"*:
   - Ketuk **Setelan / Settings**.
   - Aktifkan **Izinkan dari sumber ini**.
   - Kembali, lalu ketuk **Pasang / Install**.
4. Setelah selesai, buka aplikasi **Audit Kehidupan** (ikon hitam-putih monogram **AK**). Aplikasi langsung bisa dipakai 100% tanpa internet.

---

## 2. Cara Pakai Sehari-hari

### A. Memulai Periode Gajian Baru
1. Ketuk tombol **`+`** bulat di tengah navigasi bawah.
2. Pilih tab **Pemasukan**, lalu pastikan kategori **Gaji** terpilih.
3. Masukkan nominal gaji, cek tanggalnya, lalu ketuk **Catat Gaji & Mulai Periode Baru**.
4. Semua ringkasan periode akan langsung dihitung dari nol mulai tanggal gajian tersebut. Pemasukan lain (seperti Bonus atau Sampingan) tetap masuk ke total pemasukan periode berjalan tanpa memotong atau membuat periode baru.
5. Jika kamu belum mencatat Gaji, aplikasi otomatis menghitung periode berdasarkan patokan bawaan tanggal **28** yang mundur otomatis ke hari kerja sebelumnya apabila jatuh pada Sabtu, Minggu, atau Hari Libur Nasional Indonesia (2025-2030).

### B. Mencatat Pengeluaran dalam 2-3 Ketukan
1. Ketuk tombol **`+`** di tengah navigasi bawah (tab **Pengeluaran** dan kategori bawaan **Konsumsi** sudah otomatis terpilih, tanpa perlu memilih rekening atau cash).
2. Ketuk nominal cepat (`+10rb`, `+25rb`, `+50rb`, `+100rb`) atau gunakan kalkulator mini di bawahnya (bisa hitung langsung seperti `25000+12000=`).
3. Opsional: ketuk chip catatan favorit (`Makan siang`, `Kopi`, `Bensin`, dll.).
4. Ketuk **Simpan Pengeluaran**.

### C. Mengatur Kategori, Jatah, Tagihan Rutin, dan Target Tabungan
Buka menu **Anggaran**:
- **Tab Kategori**: ketuk kategori mana saja untuk mengubah jenis jatah:
  - **Tetap (Rp)**: contoh Uang Makan Rp1.500.000.
  - **Persen (%)**: contoh Sedekah 2,5% atau Uang Jajan 5%. Kamu bisa pilih per kategori apakah dihitung dari **Semua Pemasukan** atau **Khusus Gaji Saja**.
  - **Bebas**: dicatat tanpa batas nominal.
  - Centang **"Jadikan kategori bawaan saat tambah pengeluaran"** pada kategori mana saja yang ingin kamu pakai sebagai pilihan otomatis saat mencatat pengeluaran.
- **Tab Tagihan**: catat tagihan rutin tiap periode (listrik, internet, BPJS, kos). Saat sudah bayar, cukup ketuk **Tandai Lunas** agar otomatis tercatat sebagai pengeluaran periode berjalan.
- **Tab Tabungan**: buat kantong target jangka panjang (misal Dana Darurat, Liburan), lalu ketuk **+ Setor** untuk mencatat setoran tabungan sekaligus memantau persentase tabungan periode terhadap target persenmu.

### D. Melihat Kalender, Riwayat, Edit/Hapus, dan Privasi
- **Kalender**: melihat total pengeluaran per tanggal dalam grid visual. Ketuk tanggal mana saja untuk melihat transaksi hari itu atau langsung mencatat transaksi pada tanggal tersebut.
- **Riwayat**: cari berdasarkan catatan atau kategori, saring berdasarkan jenis atau periode, ketuk transaksi mana saja untuk **ubah** atau **hapus** (dengan dialog konfirmasi; seluruh hitungan periode otomatis dihitung ulang secara akurat), atau ketuk tombol **CSV** untuk mengunduh laporan periode ke HP.
- **Tombol Mata (Pojok Kanan Atas)**: sembunyikan atau tampilkan seluruh nominal Rupiah dengan satu ketukan.

---

## 3. Cara Menyiapkan Cadangan Google Sheet & Dashboard Web (Apps Script)

Langkah ini cukup dilakukan **satu kali saja** dari komputer/laptop:

1. Buka Google Drive dan buat **Google Spreadsheet baru**, beri nama misalnya `Cadangan Audit Kehidupan`.
2. Di menu atas Spreadsheet, klik **Extensions (Ekstensi) -> Apps Script**.
3. Di editor Apps Script yang terbuka:
   - Hapus seluruh kode bawaan di file **`Code.gs`**, lalu salin-tempel seluruh isi file `apps-script/Code.gs` dari proyek ini.
   - Klik tombol **`+`** di samping menu *Files* -> pilih **HTML** -> beri nama persis **`Dashboard`** (tanpa `.html`) -> hapus isinya lalu salin-tempel seluruh isi file `apps-script/Dashboard.html`.
   - Klik ikon **Simpan** (Ctrl+S).
4. Pasang **Kunci Sinkronisasi rahasia** (tidak pernah disimpan di dalam kode APK):
   - Di sidebar kiri Apps Script, klik **Project Settings (ikon roda gigi)**.
   - Gulir ke bagian **Script Properties** -> klik **Add script property**.
   - Isi **Property**: `SYNC_KEY`
   - Isi **Value**: buat kata sandi pribadi yang panjang dan sulit ditebak (contoh: `audit-rahasia-2026-x9k2m7p4`). Catat sandi ini.
   - Klik **Save script properties**.
5. Kembali ke tab **Editor**, pilih file `Code.gs`, pastikan dropdown fungsi di atas memilih **`setupAuditKehidupan`**, lalu klik **Run (Jalankan)**. Berikan izin akses Google Sheet saat diminta. Semua tab rapi (`Transactions`, `Categories`, `SavingsGoals`, `RecurringBills`, `Holidays`, `Periods`, `Settings`, `SyncMeta`) akan otomatis dibuatkan.
6. Publikasikan sebagai Web App:
   - Klik tombol biru **Deploy -> New deployment**.
   - Klik ikon roda gigi di *Select type* -> pilih **Web app**.
   - **Execute as**: `Me` (akun Google kamu).
   - **Who has access**: `Anyone` (agar HP bisa mengirim cadangan tanpa ribet OAuth; seluruh akses API dan Dashboard Web tetap terkunci rapat oleh `SYNC_KEY` milikmu).
   - Klik **Deploy**, lalu salin **Web app URL** (`https://script.google.com/macros/s/.../exec`).

### Menghubungkan HP ke Google Sheet
1. Di aplikasi Android **Audit Kehidupan**, ketuk ikon **Pengaturan** (pojok kanan atas).
2. Pada bagian **Cadangan Google Sheet (Apps Script)**:
   - Tempel **URL Web App** yang baru disalin.
   - Masukkan **Kunci Sinkronisasi (`SYNC_KEY`)** yang kamu buat tadi.
   - Ketuk **Simpan Koneksi**, lalu ketuk **Cadangkan ke Sheet**.
3. Jika **Auto-Sync** aktif, setiap perubahan baru saat HP terhubung ke internet akan dicadangkan otomatis secara senyap. Mengulang cadangan berkali-kali **aman dari data ganda** karena setiap catatan digabungkan berdasarkan ID uniknya.
4. Untuk membuka **Dashboard Web**, cukup buka **URL Web App** yang sama di browser laptop/HP, masukkan `SYNC_KEY`, dan laporan interaktif langsung tampil membaca data dari Google Sheet cadanganmu.

---

## 4. Cara Update Langsung dari Dalam Aplikasi (GitHub Releases)

Aplikasi ini sudah terhubung ke repositori `https://github.com/rezamahendraaa23/auditkehidupanapp` dan dilengkapi **GitHub Actions** otomatis.

1. Di HP, buka menu **Pengaturan -> Pembaruan Aplikasi -> Cek Pembaruan Sekarang** (aplikasi juga otomatis mengecek secara senyap saat online).
2. Jika versi baru tersedia, ketuk **Unduh & Pasang Update**. Data transaksi yang sudah tersimpan di HP tetap aman dan tidak terhapus saat memperbarui APK.
3. Jika suatu saat kamu mengubah kode di komputer dan ingin merilis versi baru (misal `v1.0.1`):
   - Naikkan versi di `src/version.ts` (`APP_VERSION = '1.0.1'`), `package.json`, dan `android/app/build.gradle` (`versionCode` + `versionName`).
   - Commit dan buat tag rilis:
     ```powershell
     git add .
     git commit -m "Rilis v1.0.1"
     git push origin main
     git tag v1.0.1
     git push origin v1.0.1
     ```
   - GitHub Actions akan otomatis mem-build file APK baru dengan JDK 21 dan menerbitkannya di **GitHub Releases** dalam ~2 menit. Begitu terbit, HP langsung mendeteksi update tersebut!

---

## 5. Jika Ingin Membangun Ulang APK Secara Lokal

Gunakan JDK 21 (Capacitor 7 / Gradle 8.11 membutuhkan JDK 21, sedangkan Android Studio terbaru membawa JBR 25) atau jalankan workflow GitHub Actions pada tab **Actions -> Build & Release Android APK**.

```powershell
npm run build
npx cap sync android
cd android
.\gradlew.bat assembleDebug
```

File APK hasil build akan berada di `android\app\build\outputs\apk\debug\app-debug.apk`.
