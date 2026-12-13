# Panduan Pasang & Cara Pakai: Audit Kehidupan (v1.1.0)

Panduan ringkas ini menjelaskan cara memasang aplikasi Android **Audit Kehidupan**, fitur lengkap versi **v1.1.0**, serta cara menghubungkan cadangan ke **Google Sheet + Dashboard Web (Apps Script)** secara aman tanpa menyimpan rahasia di dalam kode aplikasi.

---

## 1. Cara Memasang / Update APK di HP Android

1. Unduh **`AuditKehidupan-v1.1.0.apk`** dari [GitHub Releases](https://github.com/rezamahendraaa23/auditkehidupanapp/releases) atau salin dari folder `android-release/AuditKehidupan-v1.1.0.apk`.
   - Jika kamu sudah memasang `v1.0.0`, cukup buka **Pengaturan -> Umum -> Cek Pembaruan Sekarang** lalu ketuk **Unduh & Pasang v1.1.0** (data lokal di HP tetap aman).
2. Ketuk file `.apk` di File Manager HP.
3. Jika Android meminta izin pemasangan dari sumber tidak dikenal, ketuk **Setelan -> Izinkan dari sumber ini**, lalu ketuk **Pasang / Perbarui**.
4. Saat pertama kali dibuka (pengguna baru), wizard **Onboarding 5 langkah** otomatis memandu pengaturan tanggal gajian, kebijakan hari libur, sumber pemasukan, target tabungan (bebas 0-100%), kategori pengeluaran, dan preferensi backup.

---

## 2. Fitur & Cara Pakai Sehari-hari

### A. Siklus Gajian Dinamis & Update Hari Libur Resmi
- Ketuk tombol **`+`** -> tab **Pemasukan** -> kategori **Gaji** untuk memulai periode baru dari nol. Pemasukan lain (Bonus, Sampingan, dll.) tetap masuk periode berjalan tanpa memotong siklus.
- Tanggal bawaan (`28`) otomatis disesuaikan (mundur/maju/tetap sesuai pilihanmu) saat jatuh pada akhir pekan atau Hari Libur Nasional Indonesia.
- Untuk memperbarui jadwal libur SKB 3 Menteri bila ada revisi pemerintah, buka **Pengaturan -> Libur**, tempel API Key pribadimu dari `apiindonesia.id` (hanya tersimpan lokal di HP), lalu ketuk **Perbarui Libur**.

### B. Catat Pengeluaran Satu Tangan (Keyboard Angka HP + VN)
1. Ketuk **`+`** di tengah navigasi bawah (tab **Pengeluaran** dan kategori bawaan **Konsumsi** otomatis terpilih, tanpa pilihan rekening/cash).
2. Ketik nominal dengan keyboard angka bawaan HP yang langsung muncul; titik ribuan terpasang otomatis (`1500000` tampil `1.500.000`). Bisa juga ketuk chip cepat (`+10rb`, `+25rb`, `+50rb`, `+100rb`).
3. **Mode Buru-buru VN (Suara / Ketik Cepat)**: tekan tombol hijau **`VN`** di pojok kanan bawah dan ucapkan misalnya `"parkir 2rb"` atau `"kopi 25 ribu"`. Aplikasi otomatis mencocokkan kata kunci ke kategori (`Transportasi Rp2.000`). Kata kunci tiap kategori bisa diubah di editor kategori.

### C. Anggaran 3D, Tagihan Logo Resmi App Store, & Split Bill WA
Buka menu **Anggaran**:
- **Kategori**: pantau kesehatan anggaran lewat cincin radial dan kartu 3D geser (`Kartu 3D` / `Daftar`). Tambah kategori baru atau nonaktifkan (`Aktif`/`Off`) kategori lama juga bisa dilakukan cepat di **Pengaturan -> Siklus -> Kelola Kategori**.
- **Tagihan**: ketuk **+ Tagihan** untuk mencatat tagihan rutin dengan nominal bebas (misal `66500` atau `89000`). Tersedia pencarian **Logo Resmi App Store** (ketik `PLN Mobile`, `Mobile JKN`, `myXL`, `Netflix`, `Canva`, dll.) atau **Upload Logo** dari galeri HP. Geser kartu ke kanan untuk menandai **Lunas**.
- **Tabungan**: pantau kantong target jangka panjang dan progres persen tabungan per periode.
- **Split Bill**: tersedia di tab **Split Bill** (dan pintasan di `Ringkasan`). Upload screenshot struk (via Gemini API Key gratis Google AI Studio yang disimpan lokal di HP) atau tempel teks / input manual offline. Item `Take Away` / `Ongkir` otomatis dibagi rata, diskon dibagi proporsional menuju Harga Final dengan jaminan **Rp0 selisih**, lengkap dengan **Buku Kontak WA**, tombol **`Kirim WA`** per teman, **`Salin Rekap Grup`**, pelacak **Lunas**, dan **`Catat Porsi Saya`** ke Pengeluaran.

### D. Kalender Tanggal 1-31 & Audit Bulanan
Buka menu **Kalender**:
- **Kalender Harian**: langsung menampilkan tanggal `1-31` lengkap dengan total pengeluaran per tanggal (juga tersedia mode Heatmap Matrix). Ketuk tanggal mana saja untuk melihat atau menambah transaksi.
- **Audit Bulanan**: memantau perkembangan pengeluaran antarbulan, kategori paling dominan tiap bulan dan sepanjang tahun, bulan terhemat vs tertinggi, serta catatan audit dalam kalimat sederhana.

---

## 3. Pasang Cadangan Google Sheet & Dashboard Web (1-Klik Auto Key)

Paket **`Code.gs`** dan **`Dashboard.html`** bisa diunduh atau disalin langsung dari dalam aplikasi (**Pengaturan -> Cadangan -> Unduh Apps Script & Tutorial Pasang** atau **Onboarding Langkah 4**):

1. Buat **Google Spreadsheet baru** di Google Drive, lalu klik **Ekstensi -> Apps Script**.
2. Hapus isi `Code.gs` dan tempel kode **`Code.gs`** dari proyek ini. Klik **`+` -> HTML**, beri nama persis **`Dashboard`**, lalu tempel isi **`Dashboard.html`**, dan simpan (Ctrl+S).
3. Klik **Deploy -> New deployment -> Web app** (`Execute as: Me`, `Who has access: Anyone`) -> klik **Deploy** dan buka **URL Web App** tersebut di browser.
4. Saat Dashboard Web terbuka pertama kali, langsung muncul tombol **`Build Sheet & Create SYNC_KEY Otomatis`**. Klik 1 kali untuk membuat seluruh tab Sheet dan menghasilkan `SYNC_KEY` acak aman tanpa perlu masuk Project Settings manual.
5. Salin **URL Web App** dan **`SYNC_KEY`** ke menu **Pengaturan -> Cadangan** di aplikasi HP, lalu ketuk **Simpan** dan **Cadangkan**. Gunakan tombol **Buka Dashboard** atau **Salin Link** untuk membuka Web Dashboard kapan saja (memiliki tab **Ringkasan Periode** dan **Audit Bulanan** yang rata kiri-kanan di segala tingkat zoom).

---

## 4. Build Lokal APK Android

Proyek ini memakai Gradle 9.3.1 + AGP 8.13.1 (kompatibel langsung dengan Android Studio JBR 25 maupun JDK 21):

```powershell
npm run build
npx cap sync android
cd android
$env:JAVA_HOME = 'C:\Program Files\Android\Android Studio\jbr'
$env:ANDROID_HOME = 'C:\Users\bumam\AppData\Local\Android\Sdk'
.\gradlew.bat assembleDebug --no-daemon
```

File APK hasil kompilasi berada di `android\app\build\outputs\apk\debug\app-debug.apk`.
