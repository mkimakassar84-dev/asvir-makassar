#!/usr/bin/env node
/**
 * Regression guard for MIRA's retrieval layer.
 *
 * WHY THIS EXISTS
 * Every capability here was built to fix a real, reported wrong answer. Several were then broken
 * again by a later change and had to be re-fixed — the family greeting, the retur rules, the
 * piutang company split, the multi-code product lookup. This file pins those behaviours down so a
 * regression shows up here instead of in front of the branch team.
 *
 * WHAT IT DOES NOT COVER
 * Only the retrieval layer — the deterministic part that decides WHICH data reaches Gemini. It
 * cannot check how Gemini words an answer; that is guided by the system prompt and is not
 * mechanically testable. If retrieval is right and the wording is wrong, the fix belongs in the
 * prompt, not here.
 *
 * RUN:  node test-mira.js
 * Exits non-zero when anything fails, so it can gate a deploy.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');

// ---- load worker.js as a module (it ships as an ES module for Cloudflare) ----
const workerPath = path.join(__dirname, 'worker.js');
let src = fs.readFileSync(workerPath, 'utf8');
const cut = src.indexOf('export default {');
if (cut < 0) {
  console.error('worker.js: "export default {" not found — file layout changed, update this loader.');
  process.exit(1);
}
src = src.slice(0, cut) + `
module.exports = {
  extractRentangBulan, extractMonthMention, extractAnyDateMention,
  findPerformaPeriode, findPerbandinganTahun, findPencapaianRingkasan, findSisaTarget,
  findCompanyPeriodBreakdown, findInvoiceDetail, findCustomerAktifPeriode, findStockMatches,
  findProductSalesBreakdown, findPiutangByCompany, findPiutangByCustomer, findDuplikasi,
  findPiutangLampau, findReturTransactions, findTransactionMatches, findOnuCredentials,
  findTopPiutangCustomers, findStockValueSummary, findPaymentsByCustomer, findTopProdukByMonth,
  findKabelByCoreCategory, findZonaWilayahMatches, findInvoiceFormatIssues, bentukInvoiceSah, findInvoiceCompanyMismatch, findRekor, findLogistikHarian, findCustomerPembeliProduk, findKodeProdukIssues, selaraskanYoyBulanBerjalan,
  resolveAccessCode, piutangCompanyOf, normText, normCode, nowMakassar,
  bacaFormRetur, findFormRetur, findCustomerByKode, jawabDariArsip, pertanyaanTentangArsip,
};`;
const tmp = path.join(os.tmpdir(), `mira-test-${process.pid}.cjs`);
fs.writeFileSync(tmp, src);
const M = require(tmp);
process.on('exit', () => { try { fs.unlinkSync(tmp); } catch {} });

// ---- fixtures: small, hand-built, independent of live data so results never drift ----
const TAHUN = M.nowMakassar().getFullYear();
const BULAN_INI = M.nowMakassar().getMonth() + 1;
const bln = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const tgl = (d, m, y = TAHUN) => `${d}-${bln[m]}-${y}`;

const TX = [
  { tanggal: tgl(5, 1), invoice: 'INV/MKS/2026/I/001', customer: 'BUDI', kode: 'KSFO028', qty: 10, amount: 1000000, isRetur: false, company: 'MKI', ekspedisi: 'HAND CARRY', lokasi: 'MAKASSAR', stage: 'Complete', status: 'Same Day', tglTerkirim: tgl(5, 1) },
  { tanggal: tgl(5, 1), invoice: 'INV/MKS/2026/I/001', customer: 'BUDI', kode: 'KSFO113', qty: 5, amount: 500000, isRetur: false, company: 'MKI', ekspedisi: 'HAND CARRY', lokasi: 'MAKASSAR', stage: 'Complete', status: 'Same Day', tglTerkirim: tgl(5, 1) },
  { tanggal: tgl(10, 2), invoice: 'R-MKS/2026/II/001', customer: 'BUDI', kode: 'KSFO028', qty: -2, amount: -200000, isRetur: true, company: 'MKI', ekspedisi: 'HAND CARRY', lokasi: 'MAKASSAR', stage: 'Complete', status: 'Same Day', tglTerkirim: tgl(10, 2) },
  { tanggal: tgl(12, 3), invoice: 'INV-CFN/2026/III/007', customer: 'SITI', kode: 'KSFO113', qty: 4, amount: 800000, isRetur: false, company: 'CFN', ekspedisi: 'JNE', lokasi: 'BONE', stage: 'Complete', status: 'Cut Off', tglTerkirim: tgl(13, 3) },
];
const BAYAR = [
  { tanggal: tgl(20, 1), noFaktur: 'INV/MKS/2026/I/001', customer: 'BUDI', amount: 1500000, company: 'MKI' },
  { tanggal: tgl(15, 3), noFaktur: 'INV-CFN/2026/III/007', customer: 'SITI', amount: 300000, company: 'CFN' },
];
const PIUTANG = [
  { tanggal: tgl(12, 3), noFaktur: 'INV-CFN/2026/III/007', customer: 'SITI', nilaiSisa: 500000, agingHari: 40, kategori: '30-45 Hari', company: 'CFN' },
  // Numbered CFN but the Company column says MKI — the real case that made the company split wrong.
  { tanggal: tgl(1, 4), noFaktur: 'INV-CFN/2026/IV/078', customer: 'UMAR', nilaiSisa: 1475000, agingHari: 20, kategori: '0-30 Hari', company: 'MKI' },
];
const STOK = [
  { kode: 'KSFO028', nama: 'Kabel Fiber Optik 1Core Premium', harga: 1030000, stokMKI: 0, stokCFN: 64, stokTotal: 64 },
  { kode: 'KSFO020', nama: 'Kabel Fiber Optik 6 Core', harga: 15670000, stokMKI: 1, stokCFN: 0, stokTotal: 1 },
  { kode: 'KSFO113', nama: 'Kabel Fiber Optik 1Core Cablelink', harga: 940000, stokMKI: 10, stokCFN: 0, stokTotal: 10 },
  // Produk nyata yang namanya memuat kata sehari-hari — inilah yang dulu tersambar oleh kata
  // "kita" dalam kalimat "Kekurangan cabang kita apa saat ini?".
  { kode: 'SFT002', nama: 'Software BASEMAP Kota Makassar', harga: 8000000, stokMKI: 0, stokCFN: 0, stokTotal: 0 },
];
const NAMA_BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
// Includes whichever month is running right now, so "sisa target bulan ini" has something to find
// no matter when the suite is run — an earlier fixture omitted it and the test failed every
// August for a reason that had nothing to do with the code.
const YOY = {
  months: [
    { monthIdx: 0, label: 'Januari', targetSalesRevenue: 1000, salesLalu: 100, salesIni: 120, revLalu: 90, revIni: 100 },
    { monthIdx: 6, label: 'Juli', targetSalesRevenue: 2000, salesLalu: 500, salesIni: 300, revLalu: 400, revIni: 250 },
    { monthIdx: 11, label: 'Desember', targetSalesRevenue: 3000, salesLalu: 700, salesIni: 0, revLalu: 600, revIni: 0 },
  ].concat(
    [0, 6, 11].includes(BULAN_INI - 1)
      ? []
      : [{ monthIdx: BULAN_INI - 1, label: NAMA_BULAN[BULAN_INI - 1], targetSalesRevenue: 5000, salesLalu: 800, salesIni: 400, revLalu: 750, revIni: 350 }]
  ),
  totalSalesLalu: 1300, totalSalesIni: 420, totalRevLalu: 1090, totalRevIni: 350, totalTarget: 6000,
};

const ZONA = {
  wilayah: [
    { nama: 'MAKASSAR', total: 120, zone: 'hijau' },
    { nama: 'BONE', total: 35, zone: 'kuning' },
    { nama: 'PALU', total: 8, zone: 'merah' },
    { nama: 'BERAU', total: 1, zone: 'merah' },
    { nama: 'AMBON', total: 0, zone: 'merah' },
  ],
  tanpaPembelanjaan: ['AMBON'],
  provinsi: [],
};

// ---- runner ----
let lulus = 0;
let gagal = 0;
const t = (nama, fn) => {
  try {
    const pesan = fn();
    if (pesan) { gagal++; console.log(`  GAGAL  ${nama}\n         ${pesan}`); }
    else { lulus++; console.log(`  ok     ${nama}`); }
  } catch (e) {
    gagal++;
    console.log(`  ERROR  ${nama}\n         ${e.message}`);
  }
};
const grup = (nama) => console.log(`\n${nama}`);

grup('Kode akses');
t('kode sah dikenali, huruf kecil & spasi ditoleransi', () => {
  const a = M.resolveAccessCode(' rifqi84 ');
  return a && a.nama === 'Rifqi' ? null : `dapat ${JSON.stringify(a)}`;
});
t('kode tidak sah ditolak', () => (M.resolveAccessCode('TEBAKAN99') === null ? null : 'kode asing diterima'));
t('kode kosong ditolak', () => (M.resolveAccessCode('') === null ? null : 'kode kosong diterima'));
t('10 orang terdaftar termasuk Pak Ricky', () => {
  const perlu = ['RIFQI84', 'ASTRID84', 'ADI84', 'REZA84', 'PUTRI84', 'BURHAMIN84', 'ZUL84', 'ASPAR84', 'TAUFIK84', 'MAKASSAR84'];
  const hilang = perlu.filter((k) => !M.resolveAccessCode(k));
  return hilang.length ? `hilang: ${hilang.join(',')}` : null;
});

grup('Stok — kode harus persis, tanpa toleransi typo');
t('KSFO028 mengembalikan tepat KSFO028', () => {
  const r = M.findStockMatches('stok KSFO028', STOK, []);
  return r.items.length === 1 && r.items[0].kode === 'KSFO028' ? null : `dapat ${r.items.map((x) => x.kode).join(',')}`;
});
t('KSFO028 tidak menarik KSFO020 (beda 1 digit = produk lain)', () => {
  const r = M.findStockMatches('stok KSFO028', STOK, []);
  return r.items.some((x) => x.kode === 'KSFO020') ? 'produk lain ikut terbawa' : null;
});
t('stok per company mengembalikan ringkasan', () => {
  const r = M.findStockMatches('stok CFN', STOK, []);
  return r.items.length ? null : 'ringkasan company kosong';
});

grup('Produk — beberapa kode sekaligus');
t('dua kode diminta, dua-duanya dikembalikan', () => {
  const r = M.findProductSalesBreakdown('penjualan KSFO113 dan KSFO028', TX);
  return r && r.perKode && r.perKode.length === 2 ? null : `dapat ${r ? r.perKode.length : 'null'} kode`;
});
t('bulan tanpa penjualan tetap muncul sebagai 0, bukan hilang', () => {
  const r = M.findProductSalesBreakdown('penjualan KSFO028', TX);
  const p = r.perKode[0].perBulan;
  return p.length >= BULAN_INI ? null : `hanya ${p.length} bulan, seharusnya ${BULAN_INI}`;
});

grup('Invoice');
t('nomor sebagian menemukan invoice penuh', () => {
  const r = M.findInvoiceDetail('CFN/2026/III/007', TX, BAYAR, PIUTANG, STOK);
  return r && r.noInvoice === 'INV-CFN/2026/III/007' ? null : `dapat ${r && r.noInvoice}`;
});
t('nomor tidak ada -> ditemukan:false, bukan mengarang', () => {
  const r = M.findInvoiceDetail('invoice INV/MKS/2026/XII/999', TX, BAYAR, PIUTANG, STOK);
  return r && r.ditemukan === false ? null : `dapat ${JSON.stringify(r && r.ditemukan)}`;
});
t('rincian barang ikut disertakan', () => {
  const r = M.findInvoiceDetail('INV/MKS/2026/I/001', TX, BAYAR, PIUTANG, STOK);
  return r && r.barang && r.barang.length === 2 ? null : `barang: ${r && r.barang && r.barang.length}`;
});
t('MKI diterjemahkan ke MKS saat mencari', () => {
  const r = M.findInvoiceDetail('MKI/2026/I/001', TX, BAYAR, PIUTANG, STOK);
  return r && (r.noInvoice === 'INV/MKS/2026/I/001' || r.modeDaftar) ? null : `dapat ${JSON.stringify(r && r.noInvoice)}`;
});

grup('Piutang per company');
t('company dibaca dari kolom asli, bukan ditebak dari nomor faktur', () => {
  const r = M.findPiutangByCompany('piutang MKI', PIUTANG);
  // INV-CFN/2026/IV/078 is numbered CFN but belongs to MKI.
  return r && r.totalPiutang === 1475000 ? null : `MKI dapat ${r && r.totalPiutang}, seharusnya 1475000`;
});
t('CFN tidak ikut kebagian invoice milik MKI', () => {
  const r = M.findPiutangByCompany('piutang CFN', PIUTANG);
  return r && r.totalPiutang === 500000 ? null : `CFN dapat ${r && r.totalPiutang}, seharusnya 500000`;
});

grup('Retur');
t('retur dikenali dari prefix R-', () => {
  const r = M.findReturTransactions('retur bulan ini', TX);
  return r && r.jumlahBarisRetur >= 1 ? null : 'retur tidak terdeteksi';
});
t('invoice unik tidak menghitung retur', () => {
  const r = M.findTransactionMatches(`transaksi tanggal ${10}/${2}/${TAHUN}`, TX);
  const rs = r.ringkasanTanggal;
  return !rs || rs.jumlahInvoiceUnik === 0 ? null : `retur ikut terhitung: ${rs && rs.jumlahInvoiceUnik}`;
});

grup('Periode & perbandingan');
t('"Mei-Juli" dibaca sebagai satu rentang', () => {
  const r = M.extractRentangBulan('performa Mei-Juli');
  return r && r.mode === 'rentang' && r.periode[0].dari === 5 && r.periode[0].sampai === 7 ? null : JSON.stringify(r);
});
t('"Maret dan Juni" dibaca sebagai dua bulan terpisah', () => {
  const r = M.extractRentangBulan('perbandingan Maret dan Juni');
  return r && r.mode === 'perbandingan' && r.periode.length === 2 ? null : JSON.stringify(r);
});
t('tahun yang ditulis ikut terbaca (Juli 2025 bukan Juli tahun ini)', () => {
  const r = M.extractRentangBulan('bandingkan Juli 2025 dan Juli 2026');
  return r && r.periode[0].tahun === 2025 && r.periode[1].tahun === 2026 ? null : JSON.stringify(r);
});
t('pertanyaan tanpa bulan tidak dianggap punya periode', () => (M.extractRentangBulan('berapa sales hari ini') === null ? null : 'terdeteksi periode padahal tidak ada'));
t('performa tahun lampau ditolak (data mentah hanya tahun berjalan)', () => (M.findPerformaPeriode('performa Juli 2025', TX, BAYAR, STOK) === null ? null : 'dijawab dengan data tahun berjalan'));
t('perbandingan tahun memakai periode setara, bukan setahun penuh', () => {
  const r = M.findPerbandinganTahun('perbandingan sales tahun lalu dan tahun ini', YOY);
  if (!r || r.lingkup !== 'tahun') return `lingkup ${r && r.lingkup}`;
  // Desember has no 2026 figures, so it must be excluded from the like-for-like window.
  return r.periodeSetara.bulanDibandingkan.includes('Desember') ? 'bulan tanpa data ikut dibandingkan' : null;
});
t('perbandingan satu bulan antar tahun', () => {
  const r = M.findPerbandinganTahun('bandingkan Juli 2025 dan Juli 2026', YOY);
  return r && r.lingkup === 'bulan' && r.sales.tahunLalu === 500 && r.sales.tahunIni === 300 ? null : JSON.stringify(r && r.sales);
});

grup('Per company, periode bebas');
t('sales MKI terpisah dari CFN', () => {
  const r = M.findCompanyPeriodBreakdown('sales MKI tahun ini', TX, BAYAR);
  return r && r.company === 'MKI' && r.sales === 1300000 ? null : `dapat ${r && r.sales}, seharusnya 1300000`;
});
t('piutang per company tidak dibajak fungsi ini', () => (M.findCompanyPeriodBreakdown('piutang CFN', TX, BAYAR) === null ? null : 'ikut terpicu, seharusnya lewat piutangPerCompany'));

grup('Duplikasi');
t('nomor sama tanggal beda tetap dilaporkan sebagai duplikasi', () => {
  const p = [
    { tanggal: tgl(1, 5), noFaktur: 'INV/MKS/2026/V/001', customer: 'A', nilaiSisa: 100, agingHari: 5, kategori: '0-30 Hari', company: 'MKI' },
    { tanggal: tgl(20, 5), noFaktur: 'INV/MKS/2026/V/001', customer: 'A', nilaiSisa: 100, agingHari: 5, kategori: '0-30 Hari', company: 'MKI' },
  ];
  const r = M.findDuplikasi('cek duplikasi piutang', TX, BAYAR, p);
  const d = r && r.piutangFakturGanda;
  if (!d || d.totalKasusDuplikasi !== 1) return `kasus: ${d && d.totalKasusDuplikasi}`;
  return d.jumlahNomorSamaTanggalBeda === 1 && d.jumlahTagihGanda === 0 ? null : 'salah kategori';
});
t('tanggal sama + nilai sama = tagih ganda', () => {
  const p = [
    { tanggal: tgl(1, 5), noFaktur: 'INV/MKS/2026/V/002', customer: 'B', nilaiSisa: 100, agingHari: 5, kategori: '0-30 Hari', company: 'MKI' },
    { tanggal: tgl(1, 5), noFaktur: 'INV/MKS/2026/V/002', customer: 'B', nilaiSisa: 100, agingHari: 5, kategori: '0-30 Hari', company: 'MKI' },
  ];
  const r = M.findDuplikasi('cek duplikasi piutang', TX, BAYAR, p);
  const d = r && r.piutangFakturGanda;
  return d && d.jumlahTagihGanda === 1 ? null : `tagih ganda: ${d && d.jumlahTagihGanda}`;
});

grup('Piutang lampau 2015-2025');
t('"piutang terlama" membaca arsip lama, bukan AR tahun berjalan', () => {
  const r = M.findPiutangLampau('siapa piutang terlama?');
  return r && r.tahunPalingLama === 2015 ? null : `tahun terlama ${r && r.tahunPalingLama}`;
});
t('pertanyaan tahun tertentu menyaring arsip', () => {
  const r = M.findPiutangLampau('piutang tahun 2017');
  return r && r.mode === 'perTahun' && r.tahun === 2017 ? null : JSON.stringify(r && r.mode);
});

grup('Kredensial ONU');
t('kode ONU dikenal mengembalikan kredensial', () => {
  const r = M.findOnuCredentials('password ONU FL327D');
  return r && r.daftar && r.daftar.length ? null : 'kredensial tidak ditemukan';
});
t('pertanyaan stok ONU tidak membocorkan kredensial', () => (M.findOnuCredentials('stok ONUA023 berapa') === null ? null : 'kredensial ikut terkirim tanpa diminta'));

// ---------------------------------------------------------------------------
// Phrasing variations.
//
// This section exists because the suite once passed while a capability was
// visibly broken: piutang lampau was checked with one wording only, so a year
// RANGE ("2015 sampai 2025") returning just the first year, and a follow-up
// that dropped the topic word ("kalau tahun 2017") returning nothing, both went
// unnoticed. People do not ask the same question the same way twice, so every
// wording below must reach data — that is what stops "right today, wrong next
// week".
// ---------------------------------------------------------------------------
grup('Variasi kalimat — semua bentuk harus terjawab');
const variasi = (judul, fn, kalimat) => {
  t(judul, () => {
    const gagal = kalimat.filter((k) => !fn(k));
    return gagal.length ? `tidak terjawab: ${gagal.map((x) => `"${x}"`).join(', ')}` : null;
  });
};

variasi('stok per kode', (k) => M.findStockMatches(k, STOK, []).items.length, [
  'stok KSFO028', 'stock KSFO028', 'KSFO028 ada berapa', 'sisa stok KSFO028', 'cek stok KSFO028',
]);
variasi('piutang per company', (k) => M.findPiutangByCompany(k, PIUTANG), [
  'piutang CFN', 'piutang CFN berapa', 'berapa piutang CFN', 'sisa saldo piutang CFN', 'total piutang CFN',
]);
variasi('penjualan per kode', (k) => M.findProductSalesBreakdown(k, TX), [
  'penjualan KSFO028', 'sales KSFO028', 'KSFO028 terjual berapa', 'qty KSFO028',
]);
variasi('performa periode', (k) => M.findPerformaPeriode(k, TX, BAYAR, STOK), [
  'performa Mei-Juli', 'kinerja Mei-Juli', 'bagaimana performa Mei-Juli', 'tren penjualan Mei-Juli',
]);
variasi('perbandingan tahun', (k) => M.findPerbandinganTahun(k, YOY), [
  'perbandingan sales tahun lalu dan tahun ini', 'sales 2025 vs 2026',
  'bandingkan penjualan 2025 dengan 2026', 'pertumbuhan dibanding tahun lalu',
]);
variasi('sisa target', (k) => M.findSisaTarget(k, YOY, []), [
  'sisa target bulan ini', 'kekurangan target bulan ini', 'kurang berapa lagi target bulan ini',
]);
variasi('per company + periode', (k) => M.findCompanyPeriodBreakdown(k, TX, BAYAR), [
  'sales MKI bulan ini', 'penjualan MKI bulan ini', 'omzet MKI bulan ini', 'revenue MKI hari ini',
]);
variasi('customer aktif periode', (k) => M.findCustomerAktifPeriode(k, TX), [
  'persentase customer aktif sejak Mei', 'berapa persen customer aktif sejak Mei', 'customer aktif sejak Mei',
]);
variasi('piutang lampau', (k) => M.findPiutangLampau(k, []), [
  'piutang lampau', 'list piutang 2015 sampai 2025', 'piutang tahun 2017',
  'piutang terlama', 'arsip piutang lama',
]);
variasi('retur', (k) => M.findReturTransactions(k, TX), [
  'retur bulan ini', 'return bulan ini', 'ada retur bulan ini', 'pengembalian barang bulan ini',
]);

grup('Variasi kalimat — kemampuan lainnya');
variasi('detail invoice', (k) => M.findInvoiceDetail(k, TX, BAYAR, PIUTANG, STOK), [
  'INV/MKS/2026/I/001', 'detail invoice INV/MKS/2026/I/001', 'isi invoice MKS/2026/I/001',
  'faktur MKS/2026/I/001 isinya apa', 'invoice MKS/2026/I/001 sudah lunas?',
]);
variasi('siapa belanja pada tanggal', (k) => M.findTransactionMatches(k, TX).items.length, [
  `siapa belanja tanggal 5/1/${TAHUN}`, `siapa yang berbelanja 5/1/${TAHUN}`,
  `transaksi tanggal 5/1/${TAHUN}`, `penjualan tanggal 5/1/${TAHUN}`,
]);
variasi('piutang per customer', (k) => M.findPiutangByCustomer(k, PIUTANG), [
  'piutang SITI', 'piutang SITI berapa', 'berapa tagihan SITI', 'sisa piutang SITI',
]);
variasi('customer piutang tertinggi', (k) => M.findTopPiutangCustomers(k, PIUTANG), [
  'customer piutang tertinggi', 'siapa piutang terbesar', 'piutang paling tinggi siapa',
]);
variasi('nilai stok', (k) => M.findStockValueSummary(k, STOK), [
  'nilai stok gudang', 'berapa nilai stok', 'total nilai stok gudang',
]);
variasi('pembayaran per customer', (k) => M.findPaymentsByCustomer(k, BAYAR, PIUTANG), [
  'kapan BUDI terakhir bayar', 'riwayat pembayaran BUDI', 'pelunasan BUDI',
]);
variasi('produk terlaris per bulan', (k) => M.findTopProdukByMonth(k, TX, STOK), [
  'produk terlaris Januari', 'produk paling laku bulan Januari', 'ranking produk Januari',
]);
variasi('kredensial ONU', (k) => M.findOnuCredentials(k), [
  'password ONU FL327D', 'username ONU FL327D', 'login ONU FL327D apa', 'kredensial ONU FL327D',
]);
variasi('kategori kabel core', (k) => M.findKabelByCoreCategory(k, STOK, TX), [
  'kabel 1 core', 'kabel 1 core apa saja', 'stok kabel 1 core',
]);
variasi('duplikasi', (k) => M.findDuplikasi(k, TX, BAYAR, PIUTANG), [
  'cek duplikasi', 'cek duplikasi piutang', 'ada duplikasi invoice?', 'periksa duplikasi',
]);
variasi('zona wilayah', (k) => M.findZonaWilayahMatches(k, ZONA), [
  'zona wilayah', 'zona wilayah kita bagaimana', 'wilayah zona merah', 'wilayah tanpa pembelanjaan',
]);

t('"wilayah paling lemah" tidak diambil dari ekor daftar teratas', () => {
  const r = M.findZonaWilayahMatches('wilayah mana yang paling lemah', ZONA);
  if (!r || r.tipe !== 'ringkasan') return 'pertanyaan terlemah tidak terjawab';
  if (!Array.isArray(r.wilayahTerlemah) || !r.wilayahTerlemah.length) return 'tidak ada field wilayahTerlemah';
  if (r.wilayahTerlemah[0].nama !== 'BERAU') return `terlemah dilaporkan ${r.wilayahTerlemah[0].nama}, seharusnya BERAU (1 invoice)`;
  if (r.wilayahTerlemah.some((w) => w.total === 0)) return 'wilayah tanpa pembelanjaan ikut masuk daftar terlemah';
  if (r.wilayahTeratas[0].nama !== 'MAKASSAR') return 'urutan teratas ikut rusak';
  return null;
});

grup('Satu bulan = satu angka (sheet vs buku transaksi)');
// Reported live: MIRA answered Rp606.839.800 for August sales while its own ledger said
// Rp597.119.800 — the Sales SUM sheet's YoY column had not refreshed, and BOTH numbers were in
// context at once, so the same question answered differently depending on which field was read.
// Closed months must stay untouched; only the running month follows the ledger.
t('bulan berjalan mengikuti buku transaksi, bukan kolom rekap sheet', () => {
  const kunci = `${TAHUN}-${String(BULAN_INI).padStart(2, '0')}`;
  const perf = { performance: [{ bulan: kunci, sales: 597119800, transaksi: 144 }] };
  const rev = { monthly: [{ bulan: kunci, revenue: 532201150 }] };
  const yoy = {
    months: [{ monthIdx: BULAN_INI - 1, label: NAMA_BULAN[BULAN_INI - 1], targetSalesRevenue: 1766666667, salesLalu: 1, salesIni: 606839800, revLalu: 1, revIni: 999 }],
    totalSalesLalu: 1, totalRevLalu: 1, totalTarget: 1766666667, totalSalesIni: 606839800, totalRevIni: 999,
  };
  const h = M.selaraskanYoyBulanBerjalan(yoy, perf, rev);
  const b = h.months[0];
  if (b.salesIni !== 597119800) return `sales bulan berjalan masih ${b.salesIni}`;
  if (b.revIni !== 532201150) return `revenue bulan berjalan masih ${b.revIni}`;
  if (h.totalSalesIni !== 597119800) return 'total tahunan tidak ikut dihitung ulang';
  if (!h.catatanPenyelarasan) return 'tidak ada catatan penyelarasan untuk Gemini';
  return null;
});
t('bulan yang sudah tutup TIDAK ikut diubah', () => {
  const lain = BULAN_INI === 1 ? 1 : 0; // pastikan bukan bulan berjalan
  const yoy = {
    months: [{ monthIdx: lain, label: NAMA_BULAN[lain], targetSalesRevenue: 100, salesLalu: 1, salesIni: 2157219279, revLalu: 1, revIni: 500 }],
    totalSalesLalu: 1, totalRevLalu: 1, totalTarget: 100, totalSalesIni: 2157219279, totalRevIni: 500,
  };
  const perf = { performance: [{ bulan: `${TAHUN}-${String(lain + 1).padStart(2, '0')}`, sales: 999, transaksi: 1 }] };
  const h = M.selaraskanYoyBulanBerjalan(yoy, perf, null);
  return h.months[0].salesIni === 2157219279 ? null : 'bulan tutup ikut tertimpa';
});
t('tanpa buku transaksi pembanding, angka bulanan tidak disentuh', () => {
  const yoy = { months: [{ monthIdx: BULAN_INI - 1, label: 'X', salesLalu: 4, salesIni: 5, revLalu: 4, revIni: 5 }], totalSalesLalu: 4, totalRevLalu: 4 };
  const h = M.selaraskanYoyBulanBerjalan(yoy, null, null);
  return h.months[0].salesIni === 5 && h.months[0].revIni === 5 ? null : 'angka bulanan ikut berubah padahal tak ada pembanding';
});
// Reported live: asked what the branch's biggest problem was, MIRA answered with a -33,7%
// contraction. That number divides a part-year 2026 by a full-year 2025. The same eight months
// side by side are +1,9%. Growth must always mean like-for-like months.
t('pertumbuhan tahunan memakai periode setara, bukan tahun penuh vs sebagian', () => {
  const months = [
    { monthIdx: 0, label: 'Januari', salesLalu: 100, salesIni: 110, revLalu: 100, revIni: 110 },
    { monthIdx: 1, label: 'Februari', salesLalu: 100, salesIni: 0, revLalu: 100, revIni: 0 },
    { monthIdx: 2, label: 'Maret', salesLalu: 100, salesIni: 0, revLalu: 100, revIni: 0 },
  ];
  const yoy = { months, totalSalesLalu: 300, totalRevLalu: 300, totalSalesIni: 110, totalRevIni: 110, totalTarget: 0 };
  const h = M.selaraskanYoyBulanBerjalan(yoy, null, null);
  if (Math.round(h.growthSalesPersen) !== 10) return `growthSalesPersen ${h.growthSalesPersen} — seharusnya +10% (Januari saja)`;
  if (Math.round(h.growthRevPersen) !== 10) return `growthRevPersen ${h.growthRevPersen} — seharusnya +10%`;
  if (!h.pertumbuhanPeriodeSetara || h.pertumbuhanPeriodeSetara.bulanDibandingkan.join() !== 'Januari') return 'daftar bulan setara salah';
  const tak = h.pertumbuhanTidakSetaraJanganDipakai;
  if (!tak || Math.round(tak.sales) !== -63) return 'angka tidak setara hilang atau salah label';
  return null;
});

grup('Piutang "di bawah/sebelum tahun" (MIRA mengarang daftar pelanggan karena data kosong)');
for (const q of ['Mir? Tinggal berapa piutang dibawah 2026?', 'Siapa saja customer dengan piutang dibawah 2026?', 'piutang di bawah tahun 2026', 'berapa piutang sebelum 2026', 'piutang sebelumnya 2026 siapa saja']) {
  t('"' + q + '" -> seluruh arsip (30 pelanggan, Rp925.019.146)', () => {
    const r = M.findPiutangLampau(q, []);
    if (!r) return 'null: model tidak dapat data sama sekali (inilah penyebab karangan)';
    if (r.mode !== 'rentangTahun') return 'mode ' + r.mode;
    if (r.dariTahun !== 2015 || r.sampaiTahun !== 2025) return 'rentang ' + r.dariTahun + '-' + r.sampaiTahun;
    return r.jumlahPelanggan === 30 && Math.round(r.totalNilai) === 925019147 ? null : r.jumlahPelanggan + ' pelanggan, total ' + r.totalNilai;
  });
}
t('"sebelum 2020" hanya 2015-2019, tidak ikut tahun batas', () => {
  const r = M.findPiutangLampau('piutang sebelum tahun 2020', []);
  if (!r || r.sampaiTahun !== 2019) return 'sampai ' + (r && r.sampaiTahun);
  return r.daftar.every((e) => Object.keys(e.perTahun).every((y) => Number(y) <= 2019)) ? null : 'ada nilai tahun >= 2020';
});
t('"di bawah 30 hari" (umur piutang) tidak disangka arsip tahun', () => {
  const r = M.findPiutangLampau('piutang di bawah 30 hari', []);
  return r === null ? null : 'mode ' + r.mode;
});

grup('Rentang tahun & pertanyaan lanjutan (dua bug nyata)');
t('rentang tahun mengembalikan SELURUH rentang, bukan tahun pertama saja', () => {
  const r = M.findPiutangLampau('list piutang 2015 sampai 2025', []);
  if (!r || r.mode !== 'rentangTahun') return `mode ${r && r.mode}, seharusnya rentangTahun`;
  return r.jumlahPelanggan === 30 ? null : `${r.jumlahPelanggan} pelanggan, seharusnya 30 (seluruh arsip)`;
});
t('tahun tanpa data tidak membuat arsip lain ikut hilang', () => {
  const r = M.findPiutangLampau('piutang tahun 2017', []);
  return r && r.mode === 'perTahun' && r.jumlahPelanggan === 6 ? null : `dapat ${r && r.jumlahPelanggan} pelanggan, seharusnya 6`;
});
t('lanjutan tanpa kata "piutang" tetap terjawab', () => {
  const h = [{ role: 'user', text: 'list piutang lampau 2015 sampai 2025' }, { role: 'model', text: 'arsip piutang lampau 2015-2025' }];
  const r = M.findPiutangLampau('kalau tahun 2017', h);
  return r && r.mode === 'perTahun' && r.tahun === 2017 ? null : 'follow-up tidak terjawab';
});

grup('Format penomoran invoice per company');
// Format ditetapkan langsung oleh Branch Manager. Dikunci di sini supaya daftar bentuk yang sah
// tidak diam-diam berubah dan audit penulisan jadi salah menuduh.
t('enam bentuk resmi dikenali sebagai sah (retur punya dua)', () => {
  const sah = ['INV/MKS/2026/I/001', 'INV/MKS/2026/I/F-001', 'INV/MKS/2026/I/FP-001', 'R-MKS/2026/II/005', 'R/MKS/2026/II/005', 'INV-CFN/2026/VIII/126'];
  const tolak = sah.filter((n) => !M.bentukInvoiceSah(n));
  return tolak.length ? `bentuk resmi ditolak: ${tolak.join(', ')}` : null;
});
t('penulisan menyimpang tertangkap semuanya', () => {
  const salah = ['INV/MKS/2026/V/F001', 'INV/MKS/2026/IV/f-347', 'SC/MKS/2026/I/001',
    'INV/MKS/2026/VII//030', 'INV/MKS/2026/V/005.', 'INV/MKS/2026/VII/fF-035', 'INV-CFN/2026/VI/08-046',
    'IN/MKS/2026/VII/F-107', 'INV/MKS/2026/VII/.029'];
  const lolos = salah.filter((n) => M.bentukInvoiceSah(n));
  return lolos.length ? `penulisan salah dianggap sah: ${lolos.join(', ')}` : null;
});
t('bulan romawi di luar I-XII ditolak', () => {
  const tolak = ['INV/MKS/2026/XIII/001', 'INV/MKS/2026/IIII/001', 'INV/MKS/2026/VIIII/001'];
  const lolos = tolak.filter((n) => M.bentukInvoiceSah(n));
  return lolos.length ? `bulan romawi tak sah diterima: ${lolos.join(', ')}` : null;
});
t('audit menyisir SALES, REVENUE, dan AR sekaligus', () => {
  const tx = [{ invoice: 'RX/MKS/2026/V/001', customer: 'BUDI', tanggal: '1-May-2026', amount: -100 },
    { invoice: 'INV/MKS/2026/I/F-001', customer: 'BUDI', tanggal: '2-Jan-2026', amount: 100 }];
  const bayar = [{ noFaktur: 'SC/MKS/2026/I/001', customer: 'SITI', tanggal: '3-Jan-2026', amount: 50 }];
  const ar = [{ noFaktur: 'INV/MKS/2026/VII//030', customer: 'UMAR', tanggal: '4-Jul-2026', nilaiSisa: 70 }];
  const r = M.findInvoiceFormatIssues('carikan saya penulisan invoice yang salah', tx, bayar, ar);
  if (!r || r.tipe !== 'auditPenulisan') return `tipe ${r && r.tipe}`;
  if (r.jumlahMenyimpang !== 3) return `dapat ${r.jumlahMenyimpang} temuan, seharusnya 3`;
  const s = r.menyimpangPerSumber;
  if (s.SALES !== 1 || s.REVENUE !== 1 || s.AR !== 1) return `sebaran sumber salah: ${JSON.stringify(s)}`;
  if (r.temuan.some((x) => x.noFaktur === 'INV/MKS/2026/I/F-001')) return 'nomor yang sah ikut dilaporkan salah';
  return null;
});
t('satu nomor di dua sumber tidak dihitung dua kali', () => {
  const tx = [{ invoice: 'SC/MKS/2026/I/001', customer: 'BUDI', tanggal: '2-Jan-2026', amount: 100 }];
  const bayar = [{ noFaktur: 'SC/MKS/2026/I/001', customer: 'BUDI', tanggal: '3-Jan-2026', amount: 100 }];
  const r = M.findInvoiceFormatIssues('cek penulisan invoice yang salah', tx, bayar, []);
  if (r.jumlahMenyimpang !== 1) return `dapat ${r.jumlahMenyimpang}, seharusnya 1 nomor unik`;
  const t0 = r.temuan[0];
  return t0.ditemukanDi.length === 2 && t0.ditemukanDi.includes('SALES') && t0.ditemukanDi.includes('REVENUE')
    ? null : `ditemukanDi = ${JSON.stringify(t0.ditemukanDi)}`;
});
t('data bersih dijawab tidak ada temuan, bukan null', () => {
  const tx = [{ invoice: 'INV-CFN/2026/VIII/126', customer: 'BUDI', tanggal: '1-Aug-2026', amount: 100 }];
  const r = M.findInvoiceFormatIssues('carikan penulisan invoice yang salah', tx, [], []);
  return r && r.tipe === 'auditPenulisan' && r.jumlahMenyimpang === 0 ? null : 'data bersih tidak dilaporkan dengan benar';
});
t('lingkup bisa dipersempit ke satu sumber', () => {
  const tx = [{ invoice: 'SC/MKS/2026/I/001', customer: 'BUDI', tanggal: '2-Jan-2026', amount: 100 }];
  const bayar = [{ noFaktur: 'IN/MKS/2026/VII/F-107', customer: 'SITI', tanggal: '3-Jul-2026', amount: 50 }];
  const ar = [{ noFaktur: 'BK/MKS/2026/VI/044', customer: 'UMAR', tanggal: '4-Jun-2026', nilaiSisa: 70 }];
  const kasus = [
    ['carikan no invoice salah di Sales', 'SC/MKS/2026/I/001', 'SALES'],
    ['carikan no invoice salah di Revenue', 'IN/MKS/2026/VII/F-107', 'REVENUE'],
    ['carikan no invoice salah di AR', 'BK/MKS/2026/VI/044', 'AR'],
  ];
  for (const [kalimat, harus, sumber] of kasus) {
    const r = M.findInvoiceFormatIssues(kalimat, tx, bayar, ar);
    if (!r || r.tipe !== 'auditPenulisan') return `"${kalimat}" tidak memicu audit`;
    if (r.jumlahMenyimpang !== 1) return `"${kalimat}" dapat ${r.jumlahMenyimpang} temuan, seharusnya 1`;
    if (r.temuan[0].noFaktur !== harus) return `"${kalimat}" dapat ${r.temuan[0].noFaktur}, seharusnya ${harus}`;
    if (!Array.isArray(r.lingkup) || r.lingkup.join() !== sumber) return `"${kalimat}" lingkup ${JSON.stringify(r.lingkup)}`;
  }
  return null;
});
t('tanpa penyebutan sumber, ketiganya disisir', () => {
  const tx = [{ invoice: 'SC/MKS/2026/I/001', customer: 'BUDI', tanggal: '2-Jan-2026', amount: 100 }];
  const bayar = [{ noFaktur: 'IN/MKS/2026/VII/F-107', customer: 'SITI', tanggal: '3-Jul-2026', amount: 50 }];
  const ar = [{ noFaktur: 'BK/MKS/2026/VI/044', customer: 'UMAR', tanggal: '4-Jun-2026', nilaiSisa: 70 }];
  const r = M.findInvoiceFormatIssues('carikan penulisan invoice yang salah', tx, bayar, ar);
  return r.jumlahMenyimpang === 3 ? null : `dapat ${r.jumlahMenyimpang}, seharusnya 3`;
});
t('nomor bertahun lama bukan kesalahan', () => {
  const sah = ['INV/MKS/2021/X/093', 'INV/MKS/2023/XII/007', 'INV-CFN/2024/V/012'];
  const tolak = sah.filter((n) => !M.bentukInvoiceSah(n));
  return tolak.length ? `tahun lama dianggap salah: ${tolak.join(', ')}` : null;
});
t('jenis tiap bentuk ikut dijelaskan', () => {
  const r = M.findInvoiceFormatIssues('apa format penulisan invoice MKI?', [], [], []);
  const borongan = r.formatResmi.find((f) => f.contoh === 'INV/MKS/2026/I/001');
  const cfn = r.formatResmi.find((f) => f.company === 'CFN');
  if (!borongan || !/borongan/i.test(borongan.jenis)) return 'bentuk tanpa huruf tidak dijelaskan sebagai borongan';
  if (!/tidak bisa diberikan faktur pajak/i.test(borongan.jenis)) return 'batasan faktur pajak pada borongan hilang';
  if (!cfn || !/tidak mengenal borongan/i.test(cfn.jenis)) return 'keterangan CFN tanpa borongan hilang';
  return null;
});
t('pertanyaan penjelasan tidak memicu audit penuh', () => {
  const r = M.findInvoiceFormatIssues('apa format penulisan invoice MKI?', [], [], []);
  return r && r.tipe === 'penjelasanFormat' && r.formatResmi.length === 6 ? null : `tipe ${r && r.tipe}`;
});
t('pertanyaan di luar topik tidak menarik audit', () => {
  return M.findInvoiceFormatIssues('berapa sales bulan ini', [], [], []) === null ? null : 'audit menyala di pertanyaan lain';
});

grup('Penulisan kode produk');
// Fixture meniru kasus nyata di Stock GD MKS.
const KODE_MENTAH = [
  { baris: 3, kode: '24mw', nama: '24mw 1310nm optical transmitter' },
  { baris: 10, kode: 'KSFO028', nama: 'Kabel Fiber Optik 1Core' },
  { baris: 11, kode: 'KSFO108', nama: 'Kabel Fiber Optik 1Core 1,2mm' },
  { baris: 12, kode: 'KC06001', nama: 'Kabel Coaxial' },
  { baris: 13, kode: 'FOTB132', nama: 'ODP' },
  { baris: 20, kode: 'FOT-408A.', nama: 'FOT-408A' },
  { baris: 21, kode: 'SLFO 001', nama: 'selongsong FO' },
  { baris: 22, kode: ' KSFO113', nama: 'Kabel 1 core' },
  { baris: 30, kode: 'FOT423A', nama: '4WAY OUTDOOR TAP' },
  { baris: 31, kode: 'FOT-423A', nama: 'FOT-423A' },
  // Dua produk BERBEDA yang kebetulan kodenya beda tanda hubung — tidak boleh dituduh kembar.
  { baris: 40, kode: 'PRMS003', nama: 'Kaos Oblong CCTV' },
  { baris: 41, kode: 'PRMS-003', nama: 'Kaos FALCOM' },
  { baris: 50, kode: 'PSJOO5', nama: 'Power Supply 45V-110V' },
  // Keluarga kode yang sah walau bentuknya lain dari kebanyakan
  { baris: 60, kode: 'CR1N001', nama: 'Konektor' },
  { baris: 61, kode: 'TO2W01A', nama: 'Tap Off' },
  { baris: 62, kode: 'ADIS006-MC', nama: 'Amplifier' },
  { baris: 70, kode: 'DUPL001', nama: 'Satu' },
  { baris: 71, kode: 'DUPL001', nama: 'Dua' },
];
const TX_KODE = [
  { tanggal: tgl(19, 9), invoice: 'INV/MKS/2026/IX/F-001', customer: 'BUDI', kode: 'KSF0028', qty: 2, amount: 1970000 },
  { tanggal: tgl(20, 9), invoice: 'INV/MKS/2026/IX/F-002', customer: 'SITI', kode: 'KCO6001', qty: 3, amount: 900000 },
  { tanggal: tgl(21, 9), invoice: 'INV/MKS/2026/IX/F-003', customer: 'UMAR', kode: 'FORB132', qty: 1, amount: 500000 },
  { tanggal: tgl(22, 9), invoice: 'INV/MKS/2026/IX/F-004', customer: 'JONI', kode: 'KSFO108', qty: 5, amount: 800000 },
];
const auditKode = (q) => M.findKodeProdukIssues(q, KODE_MENTAH, TX_KODE);
t('kesalahan mekanis di stok tertangkap', () => {
  const r = auditKode('cek kode produk yang salah di stock');
  const pasti = r.penulisanDiStok.pastiSalah.daftar.map((x) => String(x.kode).trim());
  const harus = ['24mw', 'FOT-408A.', 'SLFO 001', 'KSFO113', 'DUPL001'];
  const kurang = harus.filter((k) => !pasti.includes(k));
  return kurang.length ? `tidak tertangkap: ${kurang.join(', ')}` : null;
});
t('keluarga kode yang sah tidak dituduh salah', () => {
  const r = auditKode('cek kode produk yang salah di stock');
  const semua = [...r.penulisanDiStok.pastiSalah.daftar, ...r.penulisanDiStok.perluDicek.daftar].map((x) => String(x.kode).trim());
  const tertuduh = ['CR1N001', 'TO2W01A', 'ADIS006-MC', 'KSFO028', 'KC06001'].filter((k) => semua.includes(k));
  return tertuduh.length ? `kode sah ikut dituduh: ${tertuduh.join(', ')}` : null;
});
t('dua produk berbeda dengan kode beda tanda hubung tidak dituduh kembar', () => {
  const r = auditKode('cek kode produk yang salah di stock');
  const semua = [...r.penulisanDiStok.pastiSalah.daftar, ...r.penulisanDiStok.perluDicek.daftar];
  return semua.some((x) => /PRMS/.test(x.kode)) ? 'PRMS-003 / PRMS003 dituduh padahal produknya berbeda' : null;
});
t('entri kembar yang namanya cuma kode tetap ditandai perlu dicek', () => {
  const r = auditKode('cek kode produk yang salah di stock');
  const x = r.penulisanDiStok.perluDicek.daftar.find((d) => d.kode === 'FOT-423A');
  return x && /kembar dengan FOT423A/.test(x.masalah) ? null : `FOT-423A: ${JSON.stringify(x)}`;
});
t('huruf O di posisi angka ditandai perlu dicek, bukan pasti salah', () => {
  const r = auditKode('cek kode produk yang salah di stock');
  const diPasti = r.penulisanDiStok.pastiSalah.daftar.some((d) => d.kode === 'PSJOO5');
  const diCek = r.penulisanDiStok.perluDicek.daftar.some((d) => d.kode === 'PSJOO5');
  return !diPasti && diCek ? null : `pasti=${diPasti} perluDicek=${diCek}`;
});
t('kode transaksi yang tidak ada di stok tertangkap dengan usulannya', () => {
  const r = auditKode('kode produk salah tulis di sales');
  const b = r.kodeTransaksiTidakAdaDiStok;
  if (!b || b.jumlahKode !== 3) return `dapat ${b && b.jumlahKode} kode, seharusnya 3`;
  const usulan = (k) => ((b.daftar.find((e) => e.kode === k) || {}).kemungkinanMaksudnya || []).map((u) => u.kode);
  if (!usulan('KSF0028').includes('KSFO028')) return 'KSF0028 tidak diusulkan KSFO028';
  if (!usulan('KCO6001').includes('KC06001')) return 'KCO6001 tidak diusulkan KC06001';
  if (!usulan('FORB132').includes('FOTB132')) return 'FORB132 tidak diusulkan FOTB132';
  return b.daftar.some((e) => e.kode === 'KSFO108') ? 'kode yang terdaftar ikut dilaporkan' : null;
});
t('lingkup stok tidak menyisir transaksi, dan sebaliknya', () => {
  const s = auditKode('cek kode produk yang salah di stock');
  const x = auditKode('kode produk salah tulis di sales');
  if (s.kodeTransaksiTidakAdaDiStok !== null) return 'lingkup stok ikut menyisir transaksi';
  if (x.penulisanDiStok !== null) return 'lingkup sales ikut menyisir stok';
  return null;
});
t('"salah penginputan kode barang" ikut terpicu', () => (
  auditKode('salah penginputan kode barang') ? null : 'tidak terpicu'
));
t('per bulan: dibagi menurut bulan transaksi', () => {
  const r = auditKode('salah penginputan kode barang per bulan');
  const pb = r.kodeTransaksiTidakAdaDiStok && r.kodeTransaksiTidakAdaDiStok.perBulan;
  if (!pb || !pb.length) return 'perBulan kosong';
  const total = pb.reduce((s, b) => s + b.jumlahBaris, 0);
  return total === r.kodeTransaksiTidakAdaDiStok.totalBaris ? null : `jumlah per bulan ${total} tidak sama dengan total ${r.kodeTransaksiTidakAdaDiStok.totalBaris}`;
});
t('satu bulan disebut: hanya transaksi bulan itu', () => {
  const nama = NAMA_BULAN[8]; // September — bulan fixture TX_KODE
  const r = auditKode(`salah penginputan kode barang bulan ${nama} ${TAHUN}`);
  const b = r.kodeTransaksiTidakAdaDiStok;
  if (!b || b.jumlahKode !== 3) return `dapat ${b && b.jumlahKode} kode, seharusnya 3`;
  const kosong = auditKode(`salah penginputan kode barang bulan Maret ${TAHUN}`);
  return kosong.kodeTransaksiTidakAdaDiStok.jumlahKode === 0 ? null : 'bulan tanpa kesalahan ikut melaporkan kode bulan lain';
});
t('angka di dalam satu bulan milik bulan itu, bukan total seluruh periode', () => {
  // KSF0028 dipakai di dua bulan berbeda: total 2 baris, tapi tiap bulan cuma 1
  const tx = [
    { tanggal: tgl(10, 6), invoice: 'INV/MKS/2026/VI/F-001', customer: 'A', kode: 'KSF0028', qty: 1, amount: 100 },
    { tanggal: tgl(10, 7), invoice: 'INV/MKS/2026/VII/F-001', customer: 'B', kode: 'KSF0028', qty: 1, amount: 300 },
  ];
  const r = M.findKodeProdukIssues('salah penginputan kode barang per bulan', KODE_MENTAH, tx);
  const pb = r.kodeTransaksiTidakAdaDiStok.perBulan;
  if (pb.length !== 2) return `dapat ${pb.length} bulan, seharusnya 2`;
  for (const b of pb) {
    const x = (b.rincian || []).find((y) => y.kode === 'KSF0028');
    if (!x) return `${b.bulan}: rincian KSF0028 tidak ada`;
    if (x.jumlahBaris !== 1) return `${b.bulan}: ${x.jumlahBaris} baris — terisi total seluruh periode, bukan bulan ini`;
  }
  const juni = pb[0].rincian[0];
  return juni.nilai === 100 && juni.kemungkinanMaksudnya.some((u) => u.kode === 'KSFO028') ? null : `Juni: ${JSON.stringify(juni)}`;
});
const AUDIT_G = {
  diperiksaPerSheet: { Jan: 100, Feb: 80, Jun: 50, Okt: 0 },
  temuan: [
    { sheet: 'Jun', baris: 332, kode: 'KCO6002', masalah: 'tidak terdaftar di Stock GD MKS', invoice: 'INV/MKS/2026/VI/055', tanggal: '24-Jun-2026', customer: 'TK VARCO' },
    { sheet: 'Jun', baris: 338, kode: 'KCO6002', masalah: 'tidak terdaftar di Stock GD MKS', invoice: 'INV/MKS/2026/VI/058', tanggal: '25-Jun-2026', customer: 'ASWANDI' },
    { sheet: 'Jan', baris: 1005, kode: 'JSC-017', masalah: 'tidak terdaftar di Stock GD MKS', invoice: 'SC/MKS/2026/I/001', tanggal: '31-Jan-2026', customer: 'MULYADI' },
  ],
};
const auditG = (q) => M.findKodeProdukIssues(q, KODE_MENTAH, TX_KODE, AUDIT_G);
t('kolom G: temuan membawa sheet dan nomor baris', () => {
  const r = auditG('cek kolom G di setiap bulan kalau ada salah penginputan kode barang');
  const jun = (r.kolomGSheetBulanan || []).find((s) => s.sheet === 'Jun');
  if (!jun) return 'sheet Jun tidak ada';
  const kco = jun.rincian.find((x) => x.kode === 'KCO6002');
  if (!kco || kco.jumlahBaris !== 2) return `KCO6002 di Jun: ${JSON.stringify(kco)}`;
  return kco.lokasi.map((l) => l.baris).join(',') === '332,338' ? null : `baris ${kco.lokasi.map((l) => l.baris).join(',')}`;
});
t('kolom G: status bersih, ada salah input, dan belum ada input dibedakan', () => {
  const r = auditG('cek kolom G di setiap bulan');
  const st = (s) => (r.kolomGSheetBulanan.find((x) => x.sheet === s) || {}).status;
  if (st('Jun') !== 'ada salah input') return `Jun: ${st('Jun')}`;
  if (st('Feb') !== 'bersih') return `Feb: ${st('Feb')}`;
  return st('Okt') === 'belum ada input' ? null : `Okt: ${st('Okt')} — sheet kosong tidak boleh disebut bersih`;
});
t('kolom G: menyebut satu bulan hanya mengembalikan sheet itu', () => {
  const r = auditG(`salah input kode barang bulan Juni ${TAHUN}`);
  const s = r.kolomGSheetBulanan || [];
  return s.length === 1 && s[0].sheet === 'Jun' ? null : `dapat ${s.map((x) => x.sheet).join(',')}`;
});
t('tanpa hasil sinkronisasi kolom G, tetap jatuh ke Grand Data', () => {
  const r = M.findKodeProdukIssues('salah penginputan kode barang per bulan', KODE_MENTAH, TX_KODE, null);
  return r.kolomGSheetBulanan === null && r.kodeTransaksiTidakAdaDiStok ? null : 'jalur cadangan hilang';
});
t('per bulan tidak menyeret audit sheet stok yang tak bertanggal', () => {
  const r = auditKode('salah penginputan kode barang per bulan');
  return r.penulisanDiStok === null && r.catatanPerBulan ? null : 'audit stok ikut atau catatan per bulan hilang';
});
t('pertanyaan stok biasa tidak memicu audit kode', () => (
  auditKode('stok KSFO028 berapa') === null && auditKode('berapa nilai stok gudang') === null ? null : 'audit menyala di pertanyaan stok biasa'
));
t('audit invoice tidak ikut menyala saat yang ditanya kode produk', () => (
  M.findInvoiceCompanyMismatch('kode produk salah input di sales', TX_KODE, [], []) === null ? null : 'audit company invoice ikut menyala'
));

grup('Sisa target dalam persentase');
const YOY_PERSEN = {
  months: [{ monthIdx: BULAN_INI - 1, label: NAMA_BULAN[BULAN_INI - 1], targetSalesRevenue: 1000, salesLalu: 0, salesIni: 500, revLalu: 0, revIni: 900 }],
  totalSalesLalu: 0, totalSalesIni: 500, totalRevLalu: 0, totalRevIni: 900, totalTarget: 1000,
};
const TARGET_HARIAN = {
  sales: { label: 'TOTAL SALES', realisasi: 40, target: 100, status: '' },
  invoice: { label: 'TOTAL INVOICE', realisasi: 3, target: 10, status: '' },
  revenue: { label: 'TOTAL REVENUE', realisasi: 50, target: 200, status: '' },
};
// Dilaporkan dari layar HP: "Untuk revenue 80% berapa lagi yang perlu kita kejar sekarang?"
// tidak memuat kata "target" maupun "capai", jadi tidak pernah terpicu sama sekali.
t('kalimat "berapa lagi yang perlu kita kejar" ikut terpicu', () => {
  const r = M.findSisaTarget('Untuk revenue 80% berapa lagi yang perlu kita kejar sekarang?', YOY_PERSEN, [], null);
  return r ? null : 'tidak terpicu';
});
t('persentase yang disebut dihitung dan ditandai', () => {
  const r = M.findSisaTarget('untuk revenue 80% berapa lagi yang perlu dikejar bulan ini', YOY_PERSEN, [], null);
  const p80 = r.revenue.perPersenTarget.find((x) => x.persen === 80);
  if (!p80) return '80% tidak ada di daftar';
  if (p80.targetPersenIni !== 800) return `target 80% = ${p80.targetPersenIni}, seharusnya 800`;
  if (p80.sisa !== 0 || !p80.sudahTercapai) return `revenue 900 dari target 800 seharusnya sudah tercapai, dapat sisa ${p80.sisa}`;
  return p80.diminta === true ? null : '80% tidak ditandai sebagai yang diminta';
});
t('sisa dihitung benar untuk ambang yang belum tercapai', () => {
  const r = M.findSisaTarget('kalau mau kejar 80% target bulan ini kurang berapa', YOY_PERSEN, [], null);
  const p80 = r.sales.perPersenTarget.find((x) => x.persen === 80);
  // sales 500 dari target 1000 -> 80% = 800, kurang 300
  return p80 && p80.sisa === 300 && p80.sudahTercapai === false ? null : `dapat sisa ${p80 && p80.sisa}, seharusnya 300`;
});
t('tangga baku 60/70/80/90/100 selalu ada', () => {
  const r = M.findSisaTarget('sisa target bulan ini', YOY_PERSEN, [], null);
  const persen = r.sales.perPersenTarget.map((x) => x.persen);
  const kurang = [60, 70, 80, 90, 100].filter((p) => !persen.includes(p));
  return kurang.length ? `tangga kurang: ${kurang.join(',')}` : null;
});
t('persentase tidak lazim tetap dihitung', () => {
  const r = M.findSisaTarget('berapa lagi untuk mengejar 65% target bulan ini', YOY_PERSEN, [], null);
  const p65 = r.sales.perPersenTarget.find((x) => x.persen === 65);
  return p65 && p65.targetPersenIni === 650 && p65.sisa === 150 && p65.diminta ? null : `65% = ${JSON.stringify(p65)}`;
});
t('pertanyaan harian memakai papan KPI, bukan target bulanan', () => {
  const r = M.findSisaTarget('untuk revenue 80% hari ini berapa lagi yang perlu dikejar', YOY_PERSEN, [], TARGET_HARIAN);
  if (!r || r.lingkup !== 'harian') return `lingkup ${r && r.lingkup}`;
  const p80 = r.revenue.perPersenTarget.find((x) => x.persen === 80);
  // target harian revenue 200 -> 80% = 160, realisasi 50, kurang 110
  return p80 && p80.targetPersenIni === 160 && p80.sisa === 110 ? null : `dapat ${JSON.stringify(p80)}`;
});

grup('Siapa customer yang pernah membeli produk tertentu');
const STOK_KABEL = [
  { kode: 'KSFO028', nama: 'Kabel Fiber Optik 1Core G657A 3Seling Messenger 1mm', harga: 1000, stokTotal: 5 },
  { kode: 'KSFO113', nama: 'Kabel Fiber Optik 1 Core GJYXCH 1000 Meter', harga: 1000, stokTotal: 5 },
  { kode: 'KSFO020', nama: 'Kabel Fiber Optik 6 Core', harga: 2000, stokTotal: 5 },
];
const TX_BELI = [
  // BUDI: 25 kumulatif dari dua invoice, tapi sekali beli maksimal cuma 15
  { tanggal: tgl(5, 1), invoice: 'INV/MKS/2026/I/001', customer: 'BUDI', kode: 'KSFO028', qty: 15, amount: 15000, isRetur: false },
  { tanggal: tgl(6, 1), invoice: 'INV/MKS/2026/I/002', customer: 'BUDI', kode: 'KSFO113', qty: 10, amount: 10000, isRetur: false },
  // SITI: 30 sekali beli — lolos di kedua tafsir
  { tanggal: tgl(7, 1), invoice: 'INV/MKS/2026/I/003', customer: 'SITI', kode: 'KSFO028', qty: 30, amount: 30000, isRetur: false },
  // UMAR: cuma 5, tidak lolos
  { tanggal: tgl(8, 1), invoice: 'INV/MKS/2026/I/004', customer: 'UMAR', kode: 'KSFO028', qty: 5, amount: 5000, isRetur: false },
  // JONI: 100 tapi produknya 6 core — tidak boleh ikut terhitung
  { tanggal: tgl(9, 1), invoice: 'INV/MKS/2026/I/005', customer: 'JONI', kode: 'KSFO020', qty: 100, amount: 200000, isRetur: false },
  // retur besar milik SITI — tidak boleh mengurangi/menambah hitungan pembelian
  { tanggal: tgl(10, 1), invoice: 'R-MKS/2026/I/001', customer: 'SITI', kode: 'KSFO028', qty: -25, amount: -25000, isRetur: true },
];
const TANYA_KABEL = 'Siapa Customer yang pernah membeli kabel 1 core diatas 20 roll?';
t('hanya produk kategori yang diminta yang dihitung', () => {
  const r = M.findCustomerPembeliProduk(TANYA_KABEL, TX_BELI, STOK_KABEL);
  if (!r) return 'tidak terjawab';
  if (r.jumlahKodeProdukTercakup !== 2) return `${r.jumlahKodeProdukTercakup} kode tercakup, seharusnya 2`;
  const semua = [...r.memenuhiSecaraKumulatif.daftar, ...r.memenuhiDalamSekaliBeli.daftar].map((c) => c.customer);
  return semua.includes('JONI') ? 'pembeli kabel 6 core ikut terbawa' : null;
});
t('ambang dibaca dan dipakai dengan benar', () => {
  const r = M.findCustomerPembeliProduk(TANYA_KABEL, TX_BELI, STOK_KABEL);
  if (!r.ambang || r.ambang.nilai !== 20) return `ambang ${JSON.stringify(r.ambang)}`;
  if (r.ambang.pembanding !== 'lebih besar dari') return `pembanding ${r.ambang.pembanding}`;
  return r.ambang.satuanDisebut === 'roll' ? null : `satuan ${r.ambang.satuanDisebut}`;
});
t('dua tafsir dipisah: kumulatif lawan sekali beli', () => {
  const r = M.findCustomerPembeliProduk(TANYA_KABEL, TX_BELI, STOK_KABEL);
  const kum = r.memenuhiSecaraKumulatif.daftar.map((c) => c.customer).sort().join(',');
  const sek = r.memenuhiDalamSekaliBeli.daftar.map((c) => c.customer).sort().join(',');
  if (kum !== 'BUDI,SITI') return `kumulatif = ${kum}, seharusnya BUDI,SITI`;
  if (sek !== 'SITI') return `sekali beli = ${sek}, seharusnya SITI saja`;
  return null;
});
t('retur tidak dihitung sebagai pembelian', () => {
  const r = M.findCustomerPembeliProduk(TANYA_KABEL, TX_BELI, STOK_KABEL);
  const siti = r.memenuhiSecaraKumulatif.daftar.find((c) => c.customer === 'SITI');
  return siti && siti.totalQty === 30 ? null : `SITI totalQty ${siti && siti.totalQty}, seharusnya 30 (retur -25 diabaikan)`;
});
t('"minimal" dibaca sebagai lebih besar SAMA DENGAN', () => {
  const r = M.findCustomerPembeliProduk('siapa customer yang pernah membeli kabel 1 core minimal 25 roll', TX_BELI, STOK_KABEL);
  if (r.ambang.pembanding !== 'minimal') return `pembanding ${r.ambang.pembanding}`;
  const kum = r.memenuhiSecaraKumulatif.daftar.map((c) => c.customer).sort().join(',');
  return kum === 'BUDI,SITI' ? null : `dapat ${kum} — BUDI tepat 25 seharusnya ikut`;
});
t('bisa dicari lewat kode barang langsung', () => {
  const r = M.findCustomerPembeliProduk('siapa saja yang pernah beli KSFO113 lebih dari 5', TX_BELI, STOK_KABEL);
  if (!r) return 'tidak terjawab';
  const kum = r.memenuhiSecaraKumulatif.daftar.map((c) => c.customer).join(',');
  return kum === 'BUDI' ? null : `dapat ${kum}, seharusnya BUDI`;
});
t('tanpa ambang, semua pembeli dikembalikan', () => {
  const r = M.findCustomerPembeliProduk('siapa saja customer yang pernah membeli kabel 1 core', TX_BELI, STOK_KABEL);
  return r && r.ambang === null && r.jumlahPembeliSemua === 3 ? null : `ambang ${JSON.stringify(r && r.ambang)}, pembeli ${r && r.jumlahPembeliSemua}`;
});
t('pertanyaan lain tidak menarik field ini', () => (
  M.findCustomerPembeliProduk('berapa stok kabel 1 core', TX_BELI, STOK_KABEL) === null ? null : 'menyala di pertanyaan stok'
));
t('"kabel" tanpa core berarti SELURUH kabel', () => {
  const r = M.findCustomerPembeliProduk('Siapa customer dengan belanja kabel terbanyak?', TX_BELI, STOK_KABEL);
  if (!r) return 'tidak terjawab';
  // ketiga kode di fixture semuanya kabel, termasuk yang 6 core
  return r.jumlahKodeProdukTercakup === 3 && /semua jenis kabel/.test(r.produk) ? null : `${r.jumlahKodeProdukTercakup} kode, label "${r.produk}"`;
});
t('peringkat tersedia menurut nilai, frekuensi, dan qty', () => {
  const r = M.findCustomerPembeliProduk('Siapa customer dengan belanja kabel terbanyak?', TX_BELI, STOK_KABEL);
  // JONI beli 6 core senilai 200.000 -> tertinggi nilainya; BUDI 2 invoice -> paling sering
  if (!r.juara || !r.juara.nilaiTertinggi) return 'juara tidak ada';
  if (r.juara.nilaiTertinggi.customer !== 'JONI') return `juara nilai ${r.juara.nilaiTertinggi.customer}, seharusnya JONI`;
  if (r.juara.palingSeringBelanja.customer !== 'BUDI') return `juara frekuensi ${r.juara.palingSeringBelanja.customer}, seharusnya BUDI`;
  if (r.juara.totalQtyTerbanyak.customer !== 'JONI') return `juara qty ${r.juara.totalQtyTerbanyak.customer}, seharusnya JONI`;
  return r.peringkat.menurutNilaiBelanja.length && r.peringkat.menurutFrekuensiBelanja.length && r.peringkat.menurutQty.length
    ? null : 'salah satu daftar peringkat kosong';
});
t('"pembeli ... terbanyak" ikut memicu, bukan cuma "membeli"', () => {
  const r = M.findCustomerPembeliProduk('Siapa customer pembeli kabel 1 core terbanyak', TX_BELI, STOK_KABEL);
  if (!r) return 'tidak terjawab';
  return r.jumlahKodeProdukTercakup === 2 ? null : `${r.jumlahKodeProdukTercakup} kode, seharusnya 2 (hanya 1 core)`;
});

grup('Qty, koli, dan ekspedisi per periode');
const TX_LOG = [
  { tanggal: tgl(5, 1), invoice: 'INV/MKS/2026/I/001', qty: 10, koli: 3, ekspedisi: 'HAND CARRY', lokasi: 'MAKASSAR', isRetur: false, amount: 100 },
  { tanggal: tgl(5, 1), invoice: 'INV/MKS/2026/I/001', qty: 5, koli: 2, ekspedisi: 'HAND CARRY', lokasi: 'MAKASSAR', isRetur: false, amount: 50 },
  { tanggal: tgl(5, 1), invoice: 'INV/MKS/2026/I/002', qty: 7, koli: 4, ekspedisi: 'JNE', lokasi: 'BONE', isRetur: false, amount: 70 },
  { tanggal: tgl(5, 1), invoice: 'R-MKS/2026/I/001', qty: -2, koli: -1, ekspedisi: 'HAND CARRY', lokasi: 'MAKASSAR', isRetur: true, amount: -20 },
  { tanggal: tgl(6, 1), invoice: 'INV/MKS/2026/I/003', qty: 99, koli: 99, ekspedisi: 'CAMAR', lokasi: 'PALU', isRetur: false, amount: 990 },
];
t('qty dan koli dijumlah untuk tanggal yang diminta, retur dipisah', () => {
  const r = M.findLogistikHarian('berapa qty dan koli tanggal 5 Januari 2026', TX_LOG);
  if (!r) return 'tidak terjawab';
  if (r.totalQty !== 22) return `totalQty ${r.totalQty}, seharusnya 22`;
  if (r.totalKoli !== 9) return `totalKoli ${r.totalKoli}, seharusnya 9`;
  if (!r.retur || r.retur.qty !== -2) return `retur tidak dipisah: ${JSON.stringify(r.retur)}`;
  return null;
});
t('invoice unik tidak dihitung dua kali walau banyak baris barang', () => {
  const r = M.findLogistikHarian('berapa koli tanggal 5 Januari 2026', TX_LOG);
  return r.jumlahInvoiceUnik === 2 ? null : `dapat ${r.jumlahInvoiceUnik}, seharusnya 2`;
});
t('rincian per ekspedisi lengkap dan terurut', () => {
  const r = M.findLogistikHarian('ekspedisi apa saja tanggal 5 Januari 2026', TX_LOG);
  if (r.jumlahEkspedisiBerbeda !== 2) return `dapat ${r.jumlahEkspedisiBerbeda} ekspedisi, seharusnya 2`;
  const hc = r.perEkspedisi.find((e) => e.ekspedisi === 'HAND CARRY');
  if (!hc || hc.qty !== 15 || hc.koli !== 5 || hc.jumlahInvoiceUnik !== 1) return `HAND CARRY salah: ${JSON.stringify(hc)}`;
  return r.perEkspedisi[0].ekspedisi === 'HAND CARRY' ? null : 'tidak urut dari invoice terbanyak';
});
t('tanpa penyebutan waktu, yang dimaksud hari ini', () => {
  const now = M.nowMakassar();
  const hariIni = `${now.getDate()}/${now.getMonth() + 1}/${now.getFullYear()}`;
  for (const kalimat of ['berapa koli hari ini', 'berapa koli', 'ekspedisi apa saja']) {
    const r = M.findLogistikHarian(kalimat, TX_LOG);
    if (!r) return `"${kalimat}" tidak terjawab`;
    if (!r.periode.startsWith(hariIni)) return `"${kalimat}" periode ${r.periode}, seharusnya ${hariIni}`;
  }
  return null;
});
t('wilayah tujuan ikut dirinci', () => {
  const r = M.findLogistikHarian('kirim ke mana saja tanggal 5 Januari 2026', TX_LOG);
  if (!r) return 'tidak terjawab';
  if (r.jumlahWilayahBerbeda !== 2) return `dapat ${r.jumlahWilayahBerbeda} wilayah, seharusnya 2`;
  const mks = r.perWilayah.find((w) => w.wilayah === 'MAKASSAR');
  return mks && mks.qty === 15 && mks.koli === 5 ? null : `MAKASSAR salah: ${JSON.stringify(mks)}`;
});
t('pertanyaan tanpa qty/koli/ekspedisi tidak menarik field ini', () => (
  M.findLogistikHarian('berapa sales bulan ini', TX_LOG) === null ? null : 'menyala di pertanyaan lain'
));

grup('Rekor cabang');
const TX_REKOR = [
  // 5 Jan: sales 1.000 dari 2 invoice unik
  { tanggal: tgl(5, 1), invoice: 'INV/MKS/2026/I/001', amount: 600, isRetur: false },
  { tanggal: tgl(5, 1), invoice: 'INV/MKS/2026/I/002', amount: 400, isRetur: false },
  // 6 Jan: sales 1.500 dari 1 invoice — hari sales tertinggi, tapi invoice-nya lebih sedikit
  { tanggal: tgl(6, 1), invoice: 'INV/MKS/2026/I/003', amount: 1500, isRetur: false },
  // 7 Jan: 3 invoice unik tapi nilainya kecil — hari invoice terbanyak
  { tanggal: tgl(7, 1), invoice: 'INV/MKS/2026/I/004', amount: 100, isRetur: false },
  { tanggal: tgl(7, 1), invoice: 'INV/MKS/2026/I/005', amount: 100, isRetur: false },
  { tanggal: tgl(7, 1), invoice: 'INV/MKS/2026/I/006', amount: 100, isRetur: false },
  // retur pada 6 Jan: mengurangi sales, TIDAK menambah hitungan invoice
  { tanggal: tgl(6, 1), invoice: 'R-MKS/2026/I/001', amount: -200, isRetur: true },
];
const BAYAR_REKOR = [
  { tanggal: tgl(5, 1), noFaktur: 'INV/MKS/2026/I/001', amount: 300 },
  { tanggal: tgl(8, 1), noFaktur: 'INV/MKS/2026/I/002', amount: 900 },
  { tanggal: tgl(8, 1), noFaktur: 'INV/MKS/2026/I/003', amount: 100 },
];
t('rekor sales harian memakai nilai, bukan jumlah invoice', () => {
  const r = M.findRekor('rekor sales harian terbanyak', TX_REKOR, BAYAR_REKOR, YOY);
  const h = r && r.harian && r.harian.rekorSales;
  // 6 Jan = 1500 - 200 retur = 1300, masih tertinggi lawan 1000 dan 300
  return h && h.sales === 1300 ? null : `dapat ${h && h.tanggal} nilai ${h && h.sales}, seharusnya 1300`;
});
t('rekor invoice harian menghitung invoice unik dan mengabaikan retur', () => {
  const r = M.findRekor('rekor invoice harian terbanyak', TX_REKOR, BAYAR_REKOR, YOY);
  const h = r.harian.rekorInvoiceUnik;
  if (h.jumlahInvoiceUnik !== 3) return `dapat ${h.jumlahInvoiceUnik} invoice, seharusnya 3`;
  const enam = r.harian.lima_besar_invoice.find((x) => /^6-/.test(x.tanggal));
  return enam && enam.jumlahInvoiceUnik === 1 ? null : `retur ikut menambah hitungan invoice: ${JSON.stringify(enam)}`;
});
t('rekor revenue harian dari buku pembayaran', () => {
  const r = M.findRekor('rekor revenue harian terbanyak', TX_REKOR, BAYAR_REKOR, YOY);
  const h = r.harian.rekorRevenue;
  return h && h.revenue === 1000 && h.jumlahPembayaran === 2 ? null : `dapat ${JSON.stringify(h)}`;
});
t('rekor bulanan sales mencakup 2025 dan 2026', () => {
  const r = M.findRekor('rekor sales bulanan', TX_REKOR, BAYAR_REKOR, YOY);
  const semua = r.bulanan.lima_besar_sales.map((x) => x.bulan);
  const ada2025 = semua.some((b) => /2025$/.test(b));
  const ada2026 = semua.some((b) => /2026$/.test(b));
  return ada2025 && ada2026 ? null : `hanya memuat ${semua.join(', ')}`;
});
t('batas cakupan ikut dikirim, bukan disembunyikan', () => {
  const r = M.findRekor('rekor sales harian terbanyak', TX_REKOR, BAYAR_REKOR, YOY);
  if (!/2026/.test(r.harian.cakupan || '')) return 'batas rekor harian tidak disebut';
  if (!/invoice unik bulanan hanya 2026/i.test(r.bulanan.cakupan || '')) return 'batas invoice bulanan tidak disebut';
  return null;
});
t('jenis yang ditanya dikenali', () => {
  const kasus = [['rekor sales harian terbanyak', 'harian'], ['rekor invoice bulanan', 'bulanan'],
    ['rekor pertumbuhan dibanding 2025', 'pertumbuhan'], ['rekor cabang kita apa saja', 'semua']];
  for (const [kalimat, harus] of kasus) {
    const r = M.findRekor(kalimat, TX_REKOR, BAYAR_REKOR, YOY);
    if (!r) return `"${kalimat}" tidak terjawab`;
    if (r.yangDitanya !== harus) return `"${kalimat}" dikenali sebagai ${r.yangDitanya}, seharusnya ${harus}`;
  }
  return null;
});
t('pertanyaan biasa tidak menarik rekor', () => (
  M.findRekor('berapa sales bulan ini', TX_REKOR, BAYAR_REKOR, YOY) === null ? null : 'rekor menyala di pertanyaan biasa'
));

grup('Invoice salah input company');
// Kejadian nyata: INV-CFN/2026/VI/078 (UMAR BATARA) bernomor CFN tapi kolom Company-nya MKI,
// membuat pembagian piutang MKI/CFN meleset persis Rp1.475.000 sebelum ketahuan.
const TX_SALAH = [
  { invoice: 'INV-CFN/2026/VIII/999', company: 'MKI', customer: 'UJI SALES', tanggal: '1-Aug-2026', amount: 1000 },
  { invoice: 'INV/MKS/2026/I/F-001', company: 'MKI', customer: 'BENAR', tanggal: '2-Jan-2026', amount: 500 },
];
const BAYAR_SALAH = [{ noFaktur: 'INV/MKS/2026/I/010', company: 'CFN', customer: 'UJI REVENUE', tanggal: '3-Jan-2026', amount: 200 }];
const AR_SALAH = [{ noFaktur: 'R-MKS/2026/II/005', company: 'CFN', customer: 'UJI AR', tanggal: '4-Feb-2026', nilaiSisa: 300 }];

t('nomor CFN tercatat MKI tertangkap', () => {
  const r = M.findInvoiceCompanyMismatch('invoice salah input', TX_SALAH, [], []);
  if (!r || r.jumlahTidakSinkron !== 1) return `dapat ${r && r.jumlahTidakSinkron} temuan`;
  const x = r.temuan[0];
  return x.noFaktur === 'INV-CFN/2026/VIII/999' && x.companyMenurutNomor === 'CFN' && x.companyTercatat === 'MKI'
    ? null : `temuan salah: ${JSON.stringify(x)}`;
});
t('nomor MKS tercatat CFN tertangkap, termasuk retur', () => {
  const r = M.findInvoiceCompanyMismatch('invoice salah input', [], BAYAR_SALAH, AR_SALAH);
  if (r.jumlahTidakSinkron !== 2) return `dapat ${r.jumlahTidakSinkron}, seharusnya 2`;
  const semua = r.temuan.map((x) => x.noFaktur).sort().join(',');
  return semua === 'INV/MKS/2026/I/010,R-MKS/2026/II/005' ? null : `dapat ${semua}`;
});
t('baris yang company-nya sudah cocok tidak ikut dilaporkan', () => {
  const r = M.findInvoiceCompanyMismatch('invoice salah input', TX_SALAH, [], []);
  return r.temuan.some((x) => x.noFaktur === 'INV/MKS/2026/I/F-001') ? 'baris yang benar ikut dituduh' : null;
});
t('lingkup salah input bisa dipersempit per sumber', () => {
  const kasus = [['salah input Sales', 1], ['salah input Revenue', 1], ['salah input AR', 1]];
  for (const [kalimat, harus] of kasus) {
    const r = M.findInvoiceCompanyMismatch(kalimat, TX_SALAH, BAYAR_SALAH, AR_SALAH);
    if (!r || r.jumlahTidakSinkron !== harus) return `"${kalimat}" dapat ${r && r.jumlahTidakSinkron}, seharusnya ${harus}`;
  }
  return null;
});
t('penulisan menyimpang bukan urusan cek company', () => {
  const tx = [{ invoice: 'SC/MKS/2026/I/001', company: 'CFN', customer: 'X', tanggal: '1-Jan-2026', amount: 10 }];
  const r = M.findInvoiceCompanyMismatch('invoice salah input', tx, [], []);
  return r.jumlahTidakSinkron === 0 ? null : 'nomor berformat menyimpang ikut dituduh salah company';
});
t('data sinkron dijawab bersih, bukan null', () => {
  const tx = [{ invoice: 'INV-CFN/2026/VIII/126', company: 'CFN', customer: 'X', tanggal: '1-Aug-2026', amount: 10 }];
  const r = M.findInvoiceCompanyMismatch('invoice salah input', tx, [], []);
  return r && r.tipe === 'auditSalahInputCompany' && r.jumlahTidakSinkron === 0 ? null : 'data bersih tidak dilaporkan';
});
t('dua audit tidak saling tercampur', () => {
  if (M.findInvoiceFormatIssues('invoice salah input', TX_SALAH, [], []) !== null) return 'audit penulisan ikut menyala saat ditanya salah input';
  if (M.findInvoiceCompanyMismatch('carikan penulisan invoice yang salah', TX_SALAH, [], []) !== null) return 'audit company ikut menyala saat ditanya penulisan';
  return null;
});
t('pertanyaan lain tidak menarik audit company', () => (
  M.findInvoiceCompanyMismatch('berapa sales bulan ini', TX_SALAH, [], []) === null ? null : 'audit menyala di pertanyaan lain'
));

grup('Kata sehari-hari tidak boleh tersambar jadi produk');
// Dilaporkan live: ditanya "Kekurangan cabang kita apa saat ini?", MIRA menyebut Software BASEMAP
// Kota Makassar sebagai kekurangan cabang. Produknya nyata dan memang ada di sheet, tapi sama
// sekali tidak relevan — kata "kita" tercocok ke "Kota" lewat toleransi typo pada nama produk.
// Dari sisi pembaca itu terlihat seperti mengarang.
[
  'Kekurangan cabang kita apa saat ini?',
  'apa masalah kita sekarang',
  'piutang kita berapa',
  'target kita bulan ini',
  'bagaimana kinerja kita',
  'rencana kerja kita ke depan',
].forEach((kalimat) => {
  t(`"${kalimat}" tidak menarik produk apa pun`, () => {
    const dapat = (M.findStockMatches(kalimat, STOK, []) || {}).items || [];
    return dapat.length ? `menarik ${dapat.map((x) => x.kode).join(',')} padahal bukan pertanyaan produk` : null;
  });
});
t('pencarian produk sungguhan tetap jalan', () => {
  for (const [kalimat, harus] of [['stok KSFO028', 'KSFO028'], ['KSFO113', 'KSFO113'], ['stok BASEMAP', 'SFT002']]) {
    const dapat = ((M.findStockMatches(kalimat, STOK, []) || {}).items || []).map((x) => x.kode);
    if (!dapat.includes(harus)) return `"${kalimat}" kehilangan ${harus} (dapat: ${dapat.join(',') || 'kosong'})`;
  }
  return null;
});
t('typo pada nama produk tetap dimaafkan kalau pertanyaannya pendek', () => {
  const dapat = (M.findStockMatches('kabell', STOK, []) || {}).items || [];
  return dapat.length ? null : 'typo pendek tidak lagi ditoleransi — terlalu ketat';
});

grup('FORM RETUR 2027');
const HEAD_RETUR = 'NO,NO HP,Order Date,No Invoice,Kode Pelanggan,Nama Customer,Kode Barang,Quantity,Amount,Payment,Company,Alasan Retur,Lokasi,Tanggal Terima Retur';
const csvRetur = (...baris) => [HEAD_RETUR, ...baris].map((b) => b.split(','));
const FORM = M.bacaFormRetur(csvRetur(
  `1,0812,${tgl(3, 1, 2027)},INV/MKS/2027/I/001,C001,BUDI,KSFO028,2,2060000,Transfer,MKI,Kabel cacat,MAKASSAR,${tgl(10, 1, 2027)}`,
  `2,0813,${tgl(4, 2, 2027)},INV-CFN/2027/II/005,C002,SITI,KSFO113,1,940000,Transfer,CFN,Salah kirim,BONE,${tgl(12, 2, 2027)}`,
  `3,0814,${tgl(5, 2, 2027)},INV-CFN/2027/II/006,C002,SITI,KSFO113,3,2820000,Transfer,CFN,Salah kirim,BONE,${tgl(12, 2, 2027)}`,
));
t('sheet FORM RETUR yang hanya berisi judul = kosong, bukan error', () => {
  const kosong = M.bacaFormRetur(csvRetur());
  const r = M.findFormRetur('retur bulan ini', kosong);
  return kosong.items.length === 0 && r && r.kosong === true ? null : `kosong=${JSON.stringify(r)}`;
});
t('sel nyasar tanpa invoice/customer/kode tidak jadi retur palsu', () => {
  const x = M.bacaFormRetur(csvRetur('90,,,,,,,,,,,,,'));
  return x.items.length === 0 ? null : `dapat ${x.items.length} baris`;
});
t('judul kolom hilang (halaman galat) melempar error, data lama tidak ditimpa', () => {
  try { M.bacaFormRetur([['<html>'], ['gagal']]); return 'tidak melempar error'; } catch { return null; }
});
t('tahun 2026 (tanpa FORM RETUR) -> null', () => (M.findFormRetur('retur bulan ini', null) === null ? null : 'harus null'));
t('pertanyaan non-retur -> null', () => (M.findFormRetur('stok KSFO028', FORM) === null ? null : 'harus null'));
t('jumlah retur dihitung per invoice unik + alasan terkumpul', () => {
  const r = M.findFormRetur('retur', FORM);
  const salah = (r.perAlasan.find((a) => a.alasan === 'Salah kirim') || {}).jumlahBaris;
  return r.jumlahInvoiceUnik === 3 && r.jumlahBaris === 3 && r.totalQty === 6 && salah === 2 ? null : JSON.stringify(r);
});
t('filter customer', () => {
  const r = M.findFormRetur('retur siti', FORM);
  return r.jumlahBaris === 2 && r.items.every((i) => i.customer === 'SITI') ? null : JSON.stringify(r.items.map((i) => i.customer));
});
t('filter company CFN', () => {
  const r = M.findFormRetur('retur CFN', FORM);
  return r.jumlahBaris === 2 && r.items.every((i) => i.company === 'CFN') ? null : `jumlah ${r.jumlahBaris}`;
});
t('filter kode barang', () => {
  const r = M.findFormRetur('retur KSFO028', FORM);
  return r.jumlahBaris === 1 && r.items[0].kode === 'KSFO028' ? null : `jumlah ${r.jumlahBaris}`;
});
t('filter bulan (Februari 2027)', () => {
  const r = M.findFormRetur('retur Februari 2027', FORM);
  return r.jumlahBaris === 2 ? null : `jumlah ${r.jumlahBaris}`;
});
t('urut terbaru dulu', () => {
  const r = M.findFormRetur('retur', FORM);
  return r.items[0].tanggalTerimaRetur.includes('Feb') ? null : `pertama ${r.items[0].tanggalTerimaRetur}`;
});

grup('Kode pelanggan 2027');
const TX27 = [
  { tanggal: tgl(5, 1, 2027), invoice: 'INV/MKS/2027/I/001', customer: 'BUDI SANTOSO', kodePelanggan: 'C001', kode: 'KSFO028', qty: 2, amount: 2000000, isRetur: false, company: 'MKI' },
  { tanggal: tgl(5, 1, 2027), invoice: 'INV/MKS/2027/I/001', customer: 'BUDI SANTOSO', kodePelanggan: 'C001', kode: 'KSFO113', qty: 1, amount: 500000, isRetur: false, company: 'MKI' },
  { tanggal: tgl(9, 1, 2027), invoice: 'R-MKS/2027/I/001', customer: 'BUDI SANTOSO', kodePelanggan: 'C001', kode: 'KSFO028', qty: -1, amount: -1000000, isRetur: true, company: 'MKI' },
  { tanggal: tgl(7, 1, 2027), invoice: 'INV-CFN/2027/I/002', customer: 'SITI RAHMA', kodePelanggan: 'MKS - 120', kode: 'KSFO113', qty: 3, amount: 900000, isRetur: false, company: 'CFN' },
];
const BAYAR27 = [{ tanggal: tgl(20, 1, 2027), noFaktur: 'INV/MKS/2027/I/001', customer: 'BUDI SANTOSO', kodePelanggan: 'C001', amount: 2500000, company: 'MKI' }];
const PIUT27 = [{ tanggal: tgl(7, 1, 2027), noFaktur: 'INV-CFN/2027/I/002', customer: 'SITI RAHMA', kodePelanggan: 'MKS - 120', nilaiSisa: 900000, agingHari: 10, kategori: '0-30 Hari', company: 'CFN' }];
t('menyebut kode -> profil customer pemilik kode', () => {
  const r = M.findCustomerByKode('data pelanggan kode C001', TX27, BAYAR27, PIUT27);
  const p = r && r.profil && r.profil[0];
  return p && p.kodePelanggan === 'C001' && p.namaCustomer.includes('BUDI SANTOSO') && p.penjualan.jumlahInvoiceUnik === 1
    && p.penjualan.totalNilai === 2500000 && p.penjualan.jumlahInvoiceRetur === 1 && p.pembayaran.totalDibayar === 2500000 ? null : JSON.stringify(r);
});
t('kode ber-spasi/tanda hubung dikenali ("mks120", "MKS - 120", "MKS-120")', () => {
  for (const k of ['mks120', 'MKS - 120', 'MKS-120']) {
    const r = M.findCustomerByKode(`piutang kode ${k}`, TX27, BAYAR27, PIUT27);
    const p = r && r.profil && r.profil[0];
    if (!p || p.piutangBerjalan.totalSisa !== 900000) return `"${k}" gagal: ${JSON.stringify(r).slice(0, 160)}`;
  }
  return null;
});
t('kode yang ada di arsip piutang lampau dikenali (MKS0285)', () => {
  const r = M.findCustomerByKode('kode MKS0285 piutangnya berapa', TX27, BAYAR27, PIUT27);
  const p = r && r.profil && r.profil[0];
  return p && p.piutangLampau && p.piutangLampau.totalPiutang === 31740000 ? null : JSON.stringify(r);
});
t('menanyakan kode dari NAMA', () => {
  const r = M.findCustomerByKode('kode pelanggan Budi Santoso berapa?', TX27, BAYAR27, PIUT27);
  return r && r.tipe === 'kodeDariNama' && r.hasil[0] && r.hasil[0].kodePelanggan.includes('C001') ? null : JSON.stringify(r);
});
t('nama tanpa kode tercatat -> hasil kosong + catatan jujur, bukan kode karangan', () => {
  const r = M.findCustomerByKode('kode pelanggan Joko Widodo apa?', TX27, BAYAR27, PIUT27);
  return r && r.tipe === 'kodeDariNama' && r.hasil.length === 0 && /JANGAN mengarang/.test(r.catatan) ? null : JSON.stringify(r);
});
t('kalimat biasa tidak memicu pencarian kode', () => {
  for (const k of ['piutang Budi Santoso', 'stok KSFO028', 'penjualan bulan ini', 'retur Januari 2027', 'siapa customer terbesar']) {
    if (M.findCustomerByKode(k, TX27, BAYAR27, PIUT27)) return `"${k}" memicu pencarian kode`;
  }
  return null;
});
t('kode angka murni butuh kata penanda', () => {
  const tx = [{ tanggal: tgl(1, 1, 2027), invoice: 'A', customer: 'ANI', kodePelanggan: '00123', kode: 'X', qty: 1, amount: 1, isRetur: false }];
  if (M.findCustomerByKode('penjualan 00123 unit', tx, [], [])) return 'angka tanpa penanda dianggap kode';
  return M.findCustomerByKode('kode pelanggan 00123', tx, [], []) ? null : 'dengan penanda tidak ketemu';
});

grup('Arsip tahun lalu');
const ARS = {
  transactions: [
    { tanggal: '5-Mar-2026', invoice: 'INV/MKS/2026/III/001', customer: 'BUDI SANTOSO', kode: 'KSFO028', qty: 10, amount: 9000000, isRetur: false, company: 'MKI', ekspedisi: 'HAND CARRY', lokasi: 'MAKASSAR' },
    { tanggal: '9-Nov-2026', invoice: 'INV/MKS/2026/XI/044', customer: 'TOKO MAJU', kode: 'KSFO113', qty: 4, amount: 3760000, isRetur: false, company: 'MKI', ekspedisi: 'JNE', lokasi: 'BONE' },
  ],
  revenue: { detail: [{ tanggal: '20-Mar-2026', noFaktur: 'INV/MKS/2026/III/001', customer: 'BUDI SANTOSO', amount: 9000000, company: 'MKI' }] },
  piutang: { detail: [{ tanggal: '9-Nov-2026', noFaktur: 'INV/MKS/2026/XI/044', customer: 'TOKO MAJU', nilaiSisa: 3760000, agingHari: 52, kategori: '45-60 Hari', company: 'MKI' }] },
  diperbarui: '2026-12-31T15:50:00.000Z',
};
t('mengenali pertanyaan tentang tahun lalu', () => {
  const ya = ['belanja Budi tahun 2026', 'piutang Toko Maju tahun lalu', 'penjualan 2026'];
  const tidak = ['piutang Budi', 'penjualan bulan ini', 'stok KSFO028'];
  for (const k of ya) if (!M.pertanyaanTentangArsip(k)) return `"${k}" tidak dikenali`;
  for (const k of tidak) if (M.pertanyaanTentangArsip(k)) return `"${k}" salah dikenali`;
  return null;
});
t('transaksi customer tahun lalu ditemukan dari arsip', () => {
  const r = M.jawabDariArsip('apa yang dibeli Budi Santoso tahun 2026', ARS, STOK, []);
  const items = (r && r.arsipTransaksi && r.arsipTransaksi.items) || [];
  return items.some((x) => x.invoice === 'INV/MKS/2026/III/001') ? null : JSON.stringify(r && r.arsipTransaksi).slice(0, 200);
});
t('piutang customer tahun lalu dibaca dari arsip (posisi akhir tahun itu)', () => {
  const r = M.jawabDariArsip('piutang Toko Maju tahun 2026', ARS, STOK, []);
  return r && r.arsipPiutangCustomer && r.arsipPiutangCustomer.totalSisaPiutang === 3760000 && /akhir 2026/.test(r.catatan) ? null : JSON.stringify(r && r.arsipPiutangCustomer);
});
t('pembayaran customer tahun lalu dibaca dari arsip', () => {
  const r = M.jawabDariArsip('kapan Budi Santoso terakhir bayar tahun 2026', ARS, STOK, []);
  return r && r.arsipPembayaran && !r.arsipPembayaran.customerCandidatesAmbiguous ? null : JSON.stringify(r && r.arsipPembayaran);
});
t('"bulan ini/tanggal tanpa tahun" dibaca sebagai tahun arsip, lalu jam acuan DILEPAS', () => {
  const r = M.jawabDariArsip('transaksi tanggal 5 Maret 2026', ARS, STOK, []);
  // dibandingkan dengan jam SUNGGUHAN, bukan jam sebelum panggilan (yang bisa sudah bocor dari tes lain)
  const lepas = Math.abs(M.nowMakassar().getTime() - (Date.now() + 8 * 3600 * 1000)) < 5000;
  const ada = ((r && r.arsipTransaksi && r.arsipTransaksi.items) || []).length > 0;
  return lepas && ada ? null : `lepas=${lepas} ada=${ada}`;
});
t('arsip tidak ada -> null (tidak error)', () => (M.jawabDariArsip('belanja Budi 2026', null, STOK, []) === null ? null : 'harus null'));

console.log(`\n${'='.repeat(52)}`);
console.log(`lulus: ${lulus}   gagal: ${gagal}`);
if (gagal) { console.log('ADA REGRESI — jangan deploy sebelum diperbaiki.'); process.exit(1); }
console.log('Semua perilaku inti MIRA masih utuh.');
