# Kemampuan MIRA — Catatan Resmi

Dokumen ini mencatat **apa saja yang bisa MIRA lakukan** dan **keputusan penting di baliknya**.
Tujuannya supaya kemampuan MIRA tidak hilang atau berubah tanpa sengaja saat ada perubahan
berikutnya.

> **Sebelum mengubah `worker.js`, jalankan:** `node test-mira.js`
> **Sesudah mengubah, jalankan lagi.** Kalau ada yang GAGAL, itu berarti sebuah kemampuan yang
> dulu pernah rusak dan sudah diperbaiki, kini rusak lagi. Jangan deploy sebelum hijau.

---

## 1. Cara MIRA bekerja (ringkas)

```
Pertanyaan  ->  [Gerbang kode akses]  ->  [32 fungsi pencari data]  ->  Gemini  ->  Jawaban
                                                   |
                                          hanya data yang RELEVAN
                                          yang dikirim, bukan semua
```

Dua hal penting:

1. **Yang menentukan benar/salahnya jawaban adalah lapisan pencari data**, bukan Gemini. Kalau
   data yang tepat tidak ikut terkirim, Gemini cenderung mengarang untuk menutupi kekosongan.
   Ini penyebab hampir semua kesalahan yang pernah dilaporkan.
2. **Pertanyaan stok per kode dan piutang per nama dijawab tanpa Gemini sama sekali** (jalur
   template). Untuk dua hal itu, kesalahan penyampaian secara struktural mustahil.

**Tahun data (saklar 2026 / 2027).** `TAHUN_AKTIF` di `wrangler.toml` bernilai `"auto"` (bawaan): MIRA membaca
workbook *Sistem Integrasi Makassar 2026* selama 2026, lalu **pindah sendiri ke *Makassar 2027* pada 1 Januari 2027
pukul 00.00 WITA** (diuji dengan jam palsu di batas tahun). Nilai `"2026"`/`"2027"` mengunci tahunnya. Sheet 2027 punya kolom
**Kode Pelanggan** tambahan di Rev SUM, AR, Grand Data, dan sheet Jan-Des; perbedaan posisi kolom dikumpulkan di objek
`LAYOUT` dalam `worker.js`. Nama field internal netral tahun: `...Ini` = tahun aktif, `...Lalu` = tahun sebelumnya.
**Kode pelanggan 2027**: kolom Kode Pelanggan di Grand Data, Rev SUM, dan AR 2027 kini disimpan (field `kodePelanggan`); MIRA bisa menjawab "kode C001 itu siapa / belanjanya berapa / piutangnya" (profil per kode, `kodePelangganRelevan`) dan "kode pelanggan Budi apa?"; kode di arsip piutang lampau 2015-2025 ikut dikenali. Transaksi 2026 tidak punya kode. **Arsip 2026**: selama worker membaca 2026, tiap sinkron menyalin transaksi, pembayaran, dan piutang ke KV `arsip2026:*`; setelah pindah ke 2027 salinan itu membeku di sinkron terakhir 2026 dan dipakai untuk pertanyaan yang menyebut 2026 / "tahun lalu" (field `arsipTahunLalu`: transaksi, pembayaran, piutang akhir 2026, invoice, performa, pembeli produk, dst). Total & bulanan resmi 2026 tetap dari blok perbandingan tahun. Baris "CONTOH" di sheet 2027 sudah bersih (dicek 9 Des 2026). **Stok 2027** dibaca dari tab *Stock GD MKS* workbook 2027 (sudah berisi stok awal; judul kolom sama dengan 2026). **FORM RETUR** (tab baru, hanya 2027, gid 1001612851): disinkron ke KV `data:formRetur`, dijawab lewat field `formReturRelevan` (jumlah invoice unik, alasan retur, per customer/company/kode barang/bulan); kalau form masih kosong MIRA bilang belum ada retur. Retur 2026 tetap dari invoice berawalan "R-". Baris penampung kosong Grand Data ("#N/A") tidak lagi dihitung sebagai transaksi.

---

## 2. Daftar kemampuan

### Penjualan & Pendapatan
| Bisa ditanya | Contoh |
|---|---|
| Sales/revenue per hari, tanggal, rentang, bulan, tahun | "sales kemarin", "revenue 4 Agustus" |
| Pencapaian gabungan (sales + revenue + invoice unik sekaligus) | "pencapaian Agustus", "pencapaian 2026" |
| Sisa target (sales, revenue, invoice unik) | "sisa target bulan ini", "sisa target tahunan" |
| Performa satu periode | "performa Mei-Juli", "performa sejak April sampai hari ini" |
| Perbandingan dua periode + persentase | "perbandingan penjualan Maret dan Juni" |
| Perbandingan dengan tahun lalu | "sales 2025 vs 2026", "Juli 2025 vs Juli 2026" |
| Semua di atas dipisah per company | "sales MKI bulan ini", "revenue CFN hari ini" |

### Piutang
| Bisa ditanya | Contoh |
|---|---|
| Total, per kategori umur, per customer, per company | "piutang CFN", "piutang Fatum" |
| Customer piutang tertinggi / paling lama menunggak | "siapa piutang terlama" |
| Piutang lampau 2015-2025 (arsip statis, 30 pelanggan) | "piutang terlama", "piutang tahun 2017" |
| Cek duplikasi faktur | "cek duplikasi piutang" |

### Produk & Stok
| Bisa ditanya | Contoh |
|---|---|
| Stok per kode (jalur tanpa Gemini) | "stok KSFO028" |
| Stok per kategori/nama | "stok OLT", "kabel 1 core", "splicer" |
| Produk terlaris kumulatif / per bulan | "produk terlaris Juli" |
| Penjualan beberapa kode sekaligus + per bulan | "bandingkan KSFO113 dan KSFO128" |
| Nilai rupiah stok, saran restock, stok tidak bergerak | "saran restock" |
| Katalog Falcom: spesifikasi, foto, tutorial | "ODP 8 core" |
| Username/password default 6 model ONU | "password ONU FL327D" |

### Invoice & Transaksi
| Bisa ditanya | Contoh |
|---|---|
| Detail satu invoice: isi barang + status pelunasan | "CFN/2026/VII/010" |
| Pencarian sebagian nomor / satu seri | "MKS/2026/VI/F-" |
| Siapa belanja pada tanggal tertentu (rinci per invoice+produk) | "siapa belanja 5 Januari" |
| Tanggal boleh ditulis angka | "siapa belanja tanggal 5/8/2026" |
| Retur | "retur bulan ini" |

### Customer
| Bisa ditanya | Contoh |
|---|---|
| Jumlah customer unik | "berapa jumlah customer kita" |
| Customer aktif per periode + persentase | "persentase customer aktif sejak Mei" |
| Frekuensi belanja, churn, customer tidak aktif | "customer yang sudah lama tidak berbelanja" |
| Riwayat belanja & pembayaran per customer | "pembelanjaan Delta Sky Tech" |

### Operasional lain
Wilayah & zona (per wilayah maupun **ringkasan sebaran seluruh zona**), delivery & ekspedisi,
PO Gudang, KPI personel & absensi, jabatan, alamat kantor, jam & tanggal sekarang (WITA).

### Non-operasional
Diskusi strategi berbasis data, analisis akar masalah, "dewan penasihat" multi-sudut-pandang,
grafik, dan obrolan biasa.

### Mode Jarvis (khusus PC kantor)
Halaman terpisah `jarvis.html`, dibuka di Chrome PC kantor, bukan di HP. Alur: sebut nama
**"MIRA"** bersama pertanyaannya, tanpa tombol dan tanpa tepukan → MIRA menjawab dengan suara
(ringkas; lengkap di layar) → kembali siaga.

**Aturan nama (inti perlindungan dari obrolan sekitar):** ucapan HANYA diteruskan bila memuat kata
MIRA — di awal, tengah, atau akhir ("MIRA, berapa sales hari ini", "stok KSFO028 berapa, MIRA").
Nama dibuang dari pertanyaan sebelum dikirim. Berlaku di SEMUA keadaan, termasuk sesudah MIRA
menjawab: pertanyaan berikutnya wajib menyebut MIRA lagi, jadi obrolan yang menyusul jawaban tidak
ikut terkirim. Satu-satunya pengecualian: tepat sesudah MIRA dipanggil sendirian ("MIRA." →
"Ya, saya dengar."), SATU ucapan berikutnya boleh tanpa nama, lalu padam. Menyela dengan menyebut
MIRA saat MIRA bicara, atau tekan Esc. Perintah diam: "MIRA, berhenti". Penutup: "MIRA, terima kasih".
- Nama tegas (mira, mirah, mirra, myra): diterima di mana saja, sapaan "Hei" tidak wajib.
- Nama longgar (mia, mila, mera, miera, miya): hanya bila didahului sapaan di awal ("Hai Mia"),
  karena itu juga nama orang dan kata biasa. "Samira", "Amira", "Mirabel" tidak memanggil.
- Konsekuensi yang diterima: percakapan yang kebetulan menyebut nama "Mira" ikut terpicu.
- Gema suara MIRA sendiri yang memuat namanya ("Saya MIRA, …") disaring supaya tidak memotong
  atau memanggil dirinya sendiri.

**Tampilan "MIRA on PC"** (diganti 5 Des 2026 dari judul "MIRA · Mode Jarvis"): foto MIRA di tengah,
dikelilingi cincin yang berubah warna/gerak menurut keadaan (siaga, menyimak, berpikir, berbicara);
latar futuristik berwarna lembut (gumpalan cahaya teal/lavender/mawar yang hanyut pelan, kisi tipis,
titik-titik yang saling terhubung) dan warnanya ikut keadaan MIRA. Semua gerak dimatikan bila Windows
diatur "kurangi animasi".

**Chat tulisan:** kotak "Atau ketik pertanyaan di sini…" di bawah percakapan. Tidak wajib menyebut
"MIRA", tidak perlu mikrofon.
- Mode **aktif**: dijawab seperti ucapan (dibacakan, ringkas); bila MIRA sedang bicara, suaranya langsung
  diputus dan pertanyaan ketikan yang dijawab. Perintah "stop/diam" yang diketik juga berlaku.
- Mode **nonaktif**: jawaban hanya tampil di layar; mikrofon tidak pernah dinyalakan oleh ketikan.
- Kegagalan (kode akses habis, backend sibuk) tampil sebagai pesan ⚠ dan kotak tetap bisa dipakai lagi.

Kecepatan: backend butuh 4-12 detik sampai jawabannya utuh (terukur 3 Nov 2026), jadi MIRA **mulai bicara
sambil jawaban masih mengalir**: kalimat berisi dibacakan begitu tiba; sapaan pembuka dan ajakan penutup
tetap dibuang, dan angka tak pernah dibacakan separuh. Yang sudah terlanjur diucapkan tidak pernah salah
(dijaga tes: hasil sebagian selalu awalan dari hasil akhir). Nada konfirmasi berbunyi begitu pertanyaan
diterima. Disela di tengah aliran: sisa jawaban hanya tampil di layar. Mode "bacakan selengkapnya" tetap
menunggu jawaban utuh.

Mengurangi salah dengar:
- Bila beberapa hipotesis pengenal suara memuat nama MIRA, dipilih yang paling berbau urusan kantor (kata bisnis, kode barang); seri dimenangkan hipotesis teratas.
- Ejaan fonetis istilah kantor dikoreksi (kastemer, falkom, piutan, tarjet, retor, dst).
- Bila pengenal suara sendiri ragu (tingkat yakin di bawah 50%), MIRA membacakan ulang "Saya dengar: …. Benar?" dan menunggu "ya"/"tidak" sebelum menjawab. Tingkat yakin tak dilaporkan (0) tidak memicu ini. Obrolan saat menunggu diabaikan.

Riwayat pendengaran (panel kanan bawah): semua yang tertangkap mikrofon beserta hipotesis lain, tingkat
yakin, dan alasan diteruskan/diabaikan, dengan tombol Salin. Dipakai untuk menelusuri salah dengar nyata.

Memahami ucapan dan konteks:
- **Hipotesis ganda** — pengenal suara memberi beberapa kemungkinan teks; panggilan "Hei MIRA"
  dicari di semuanya, jadi salah dengar di hipotesis teratas (mis. "Hai Nira") tidak menghilangkan panggilan.
- **Perapian istilah kantor** — "k s f o nol dua delapan" / "ksfo 028" → `KSFO028`, "c f n" → `CFN`,
  "invois" → invoice. Backend mencocokkan kode PERSIS, jadi ini menentukan apakah produk ditemukan.
  Angka biasa ("stok 028") tidak diubah.
- **Pertanyaan lanjutan** — "kalau kemarin" setelah "berapa sales hari ini" dikirim sebagai
  "berapa sales kemarin". Hanya bila lanjutan pendek, tanpa topik sendiri, dan pertanyaan sebelumnya
  < 5 menit. Layar menampilkan "dipahami dari: …" agar salah paham terlihat. Topik yang tak
  bermakna menurut waktu (stok, piutang) tidak ditempeli waktu.
- **Alat ukur suara masuk** — batang dB di layar + saran bila suara pelan terus. Dari jarak jauh
  yang bisa disetel adalah mikrofon di tingkat sistem (Mic Boost, perangkat masukan, mikrofon
  konferensi USB).
- **Penguat jarak jauh** (9 Des 2026) — Chrome diberi jalur suara buatan halaman sendiri
  (`SpeechRecognition.start(track)`): mikrofon -> filter -> penguat otomatis (sasaran puncak ~ -13 dB,
  maks x12, naik hanya selagi ada suara, dibatasi x2 selagi MIRA bicara) -> pembatas -> pengenal suara.
  Ada saklar "Penguat jarak jauh" di layar (tersimpan). Bila Chrome tidak mulai menangkap suara dari jalur
  itu dalam 6 detik, jalur dibuang otomatis dan dipakai mikrofon biasa. Belum diukur dengan mikrofon dan
  ruangan kantor sungguhan; batas fisiknya tetap: mikrofon laptop jauh dari mulut tetap kalah dari
  mikrofon konferensi USB.

Privasi: **tanpa gerbang tepukan, pengenal suara Google menyala terus selama mode ini aktif** dan
suara di dekat mikrofon dikirim ke Google untuk jadi teks. Hanya ucapan yang menyebut "MIRA" yang
diteruskan ke MIRA; sisanya dibuang dan ditandai "diabaikan" di layar. Mikrofon aktif ditandai jelas
di halaman. Pemberitahuan panjang tentang Google di halaman dihapus atas permintaan Branch Manager
(5 Des 2026); faktanya tetap berlaku, jadi matikan mode ini saat membicarakan hal yang tidak boleh keluar.

Batas: halaman harus terbuka dan layar PC menyala (layar dijaga tetap menyala hanya selama mode ini
aktif); butuh internet; akurasi pengenalan pada logat, jarak, dan ruangan kantor BELUM terukur —
tes otomatis memakai pengenal suara tiruan dan hanya membuktikan reaksi MIRA atas transkrip tertentu.

---

## 3. Keputusan yang TIDAK BOLEH diubah tanpa alasan kuat

Masing-masing lahir dari kesalahan nyata yang dilaporkan. Semuanya dijaga oleh `test-mira.js`.

| Aturan | Kenapa | Kalau dilanggar |
|---|---|---|
| **Kode barang harus cocok PERSIS** — tanpa toleransi typo | KSFO028 dan KSFO020 sama-sama produk asli, beda 1 digit | Ditanya satu produk, dijawab produk lain |
| **Company piutang dibaca dari kolom asli**, bukan ditebak dari nomor faktur | Ada faktur bernomor CFN yang company-nya MKI | Pembagian MKI/CFN meleset |
| **Semua kode yang disebut harus dikembalikan** | Dulu hanya kode pertama yang diambil | "Kode kedua tidak punya data" — padahal ada |
| **Bulan tanpa penjualan ditulis 0**, bukan dihilangkan | Bulan hilang dibaca sebagai "data belum tercatat" | Dilaporkan sebagai kerusakan sistem |
| **Field jangan pernah dikosongkan saat ambigu** | Kekosongan memancing Gemini mengarang | Nomor invoice & daftar barang fiktif |
| **Data keluarga hanya milik yang sedang login** | Dulu seluruh daftar dikirim | Rekan kerja disebut sebagai istri |
| **Tahun lampau hanya dari data khusus** | Transaksi mentah cuma tahun berjalan | Angka tahun ini dilabeli tahun lalu |
| **Perbandingan tahun pakai periode setara** | 2025 penuh vs 2026 sebagian = −33,7% (menyesatkan); setara = +1,8% | Rencana kerja disusun atas defisit palsu |
| **"growthSalesPersen"/"growthRevPersen" SUDAH periode setara** | Aturan di atas dulu hanya berlaku saat ditanya langsung soal perbandingan tahun; pada pertanyaan strategi, angka mentah tidak setara ikut terkirim dan dikutip sebagai fakta | MIRA menyebut cabang turun 33% padahal naik 1,9% |
| **Duplikasi dipisah menurut jenis risikonya** | Nomor sama + tanggal beda ≠ tagih ganda | Angka risiko digelembungkan |
| **Retur tidak menambah hitungan invoice** | Retur itu pembalikan, bukan transaksi baru | Jumlah transaksi menggelembung |
| **Sinkronisasi kosong tidak menimpa data lama** | Google Sheets pernah membalas kosong | Seluruh data hilang, MIRA mengarang |
| **Mode Jarvis tidak boleh mengubah MIRA di HP personel** | Permintaan Branch Manager: satu mode baru khusus PC kantor, HP tetap seperti semula | `index.html`, `sw.js`, dan backend tidak disentuh oleh pekerjaan Jarvis; aturan pengucapan hanya DISALIN satu arah (`sinkron-tts-jarvis.js`) |
| **Satu hal = satu angka.** Bulan berjalan ikut buku transaksi, bukan kolom rekap sheet | Sheet Rp606.839.800 vs buku Rp597.119.800 | Pertanyaan sama dijawab beda tiap kali ditanya |
| **Invoice per wilayah dihitung dari buku transaksi**, sheet hanya penyedia daftar nama wilayah | Papan KPI dulu ikut menghitung retur (Makassar 499 vs 482) | Dua angka untuk wilayah yang sama |
| **Yang "terlemah" punya field sendiri**, bukan ekor daftar teratas | Ekor top-20 pernah disebut sebagai wilayah terlemah | Barru (46) disebut terlemah, padahal ada yang 1 |

---

## 4. Batas yang diketahui (bukan bug)

- **Data 2025 hanya total bulanan** — tidak ada rincian invoice/produk/customer tahun lalu.
- **PO Gudang mulai Maret 2026.**
- **Katalog produk & video di-input manual**, tidak sinkron otomatis dari website.
- **Tidak bisa menerima/membuat gambar, PDF, Excel, Word.**
- **Tidak menulis apa pun ke Google Sheets** — hanya membaca.
- **Tidak ada penanda kejadian bisnis** (mis. tanggal kenaikan harga).
- **Sinkronisasi tiap 10 menit**; khusus pertanyaan stok ada penyegaran langsung bila data >2 menit.
- **Butuh internet** — mode offline hanya menampilkan tampilan kosong.
- **Gemini bisa keliru menyampaikan** walau datanya benar. Sudah banyak dikurangi lewat aturan,
  tapi tidak bisa dijamin nol.

---

## 5. Hal yang perlu dipantau

- **Ukuran system prompt: ~51.000 karakter.** Dulu 37.000 pernah membuat MIRA lambat sekali dan
  perlu dipadatkan. Sekarang masih sehat (2–5 detik), tapi kalau bertambah terus dan MIRA mulai
  terasa lambat, inilah tersangka pertama — padatkan kalimatnya, jangan hapus aturannya.
- **Pertanyaan bernada saran memuat banyak data sekaligus** (~33.000 token) — paling boros kuota.
- **Kuota gratis Gemini**; kalau habis, MIRA menjawab dengan pesan khusus, bukan error mentah.

---

## 6. Alur kerja yang aman

```bash
node test-mira.js        # sebelum mengubah — pastikan hijau
# ... lakukan perubahan di worker.js ...
node -c worker.js        # cek sintaks
node test-mira.js        # sesudah mengubah — WAJIB hijau
npx wrangler deploy      # baru deploy
```

Kalau mengubah tampilan (`index.html`), naikkan `CACHE_NAME` di `sw.js` supaya HP memuat versi
baru, lalu `git push` (GitHub Pages).

Mode Jarvis punya penjaga sendiri:

```bash
node test-jarvis.js        # logika: "Hei MIRA" + hipotesis ganda, perapian istilah, konteks lanjutan, gema, ringkasan, keamanan HTML
node test-jarvis-e2e.js    # Chrome sungguhan + pengenal suara tiruan, 31 skenario termasuk tampilan dan chat tulisan (butuh Chrome)
node sinkron-tts-jarvis.js # bila aturan pengucapan di index.html berubah, salin ke jarvis.html
```
