/**
 * e-Hudur — Backend Google Apps Script
 * Tampal fail ini dalam projek Apps Script (Code.gs), tukar nilai CFG, kemudian Deploy > Web app.
 * Execute as: Me | Who has access: Anyone
 */

const CFG = {
  SPREADSHEET_ID: '14QhBD0becWR-hFMmSlvJY8h--XzgDiUXHHjm6wsMHKg', // Sheet "App SMKATP"
  GOOGLE_CLIENT_ID: '1060993346407-q3uj2m4jjgafm444bb5n16maifsalks7.apps.googleusercontent.com',
  BANNER_FOLDER_ID: '1YpDnMrhoqQw16iQA_QOCTkCBZYxw6X0d',
  LOKASI_SEKOLAH: 'SMKA Tun Perak, Jasin', // lokasi kehadiran dikunci
  LEWAT_SELEPAS: '07:45',
  TZ: 'Asia/Kuala_Lumpur',
  ROLE_ADMIN: ['admin app', 'admin', 'pentadbir'],
  STAFF_CACHE_SAAT: 21600,
  BANNER_MAX_BYTES: 2 * 1024 * 1024,
  CUTI_API_URL: 'https://tallyfy.com/national-holidays/api/MY/', // tahun ditambah di hujung: 2026.json
  SHEET: { STAFF: 'DatabaseStaff', KEHADIRAN: 'Kehadiran', EVENT: 'Event', TAKWIM: 'Takwim', TETAPAN: 'Tetapan' },
  HEADERS: {
    Kehadiran: ['Tarikh', 'Tarikh Tamat', 'Masa', 'Emel', 'Nama', 'Jawatan', 'Status', 'Lokasi', 'Jenis', 'Catatan'],
    Event: ['ID', 'Tajuk', 'Tarikh Mula', 'Tarikh Tamat', 'Masa', 'Lokasi', 'Keterangan', 'Dikemaskini Oleh', 'Dikemaskini Pada', 'Kategori'],
    Takwim: ['ID', 'Tarikh', 'Tajuk', 'Jenis'],
    Tetapan: ['Kunci', 'Nilai']
  },
  /* NOTA TAB AKAN DATANG — belum dicipta lagi, pasang TIDAK cipta tab ini.
     Banner disimpan dalam Tetapan (kunci BANNER), jadi tiada tab Banner.
     Bila page baru diperlukan: pindahkan nama tab ke HEADERS (dengan header lajur),
     buang dari senarai ini, kemudian run pasang semula. */
  TAB_AKAN_DATANG: ['DatabaseMurid', 'PelanTrader', 'Reward', 'NotifBaca', 'Notifikasi', 'GuruGanti', 'AturcaraMinggu', 'To Do List', 'TetapanAkses', 'JadualGuru']
};

/* ---------- Titik masuk ---------- */
function doGet(e) { return route_(e, 'GET'); }
function doPost(e) { return route_(e, 'POST'); }

function route_(e, kaedah) {
  try {
    const p = kaedah === 'GET' ? (e.parameter || {}) : JSON.parse((e.postData && e.postData.contents) || '{}');
    const action = p.action || 'ping';
    if (action === 'ping') return json_({ ok: true, app: 'e-Hudur' });
    if (action === 'getWaktuSolat') return json_(waktuSolat_(p.zone, p.period));

    const user = action === 'login' ? sahkanPengguna_(p.idToken, true) : sahkanPengguna_(p.idToken, false);
    const pengendali = {
      login: () => ({ profil: user }),
      profil: () => ({ profil: user }),
      rekod_masuk: () => rekodMasuk_(user, p),
      keberadaan_simpan: () => keberadaanSimpan_(user, p),
      senarai_staf: () => { wajibAdmin_(user); return { staf: bacaStaf_(false).map(x => ({ nama: x.nama, emel: x.emel1 || x.emel2, jawatan: x.jawatan })) }; },
      kehadiran_kemas_kini: () => { wajibAdmin_(user); return kemasKiniKehadiran_(user, p); },
      buku: () => buku_(user, p.bulan),
      analisis_semua: () => { wajibAdmin_(user); return analisisSemua_(p.bulan); },
      analisis_individu: () => analisisIndividu_(user, p.bulan, p.emel),
      events: () => senarai_(CFG.SHEET.EVENT),
      event_simpan: () => { wajibAdmin_(user); return simpanEvent_(user, p.event); },
      event_padam: () => { wajibAdmin_(user); return padamBaris_(CFG.SHEET.EVENT, p.id); },
      takwim: () => senarai_(CFG.SHEET.TAKWIM),
      takwim_simpan: () => { wajibAdmin_(user); return simpanTakwim_(p.item); },
      takwim_padam: () => { wajibAdmin_(user); return padamBaris_(CFG.SHEET.TAKWIM, p.id); },
      banner: () => ({ senarai: bacaBanner_() }),
      banner_muat_naik: () => { wajibAdmin_(user); return muatNaikBanner_(p); },
      banner_padam: () => { wajibAdmin_(user); return padamBanner_(p.url); },
      analisis_harian: () => { wajibAdmin_(user); return analisisHarian_(p.tarikh); },
      cuti_kemaskini: () => { wajibAdmin_(user); return kemaskiniCuti_(); }
    };
    if (!pengendali[action]) throw new Error('Tindakan tidak dikenali: ' + action);
    return json_(Object.assign({ ok: true }, pengendali[action]()));
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- Pengesahan Google ---------- */
function sahkanPengguna_(idToken, segarkan) {
  if (!idToken) throw new Error('Sila log masuk semula.');
  const cache = CacheService.getScriptCache();
  const kunci = 'tok_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, idToken));
  let emel = cache.get(kunci);
  if (!emel) {
    const r = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken), { muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) throw new Error('Token tamat. Sila log masuk semula.');
    const t = JSON.parse(r.getContentText());
    if (t.aud !== CFG.GOOGLE_CLIENT_ID) throw new Error('Client ID tidak sah.');
    if (String(t.email_verified) !== 'true') throw new Error('Emel belum disahkan.');
    emel = String(t.email).toLowerCase();
    cache.put(kunci, emel, 300);
  }
  const staf = cariStaf_(emel, segarkan);
  if (!staf) throw new Error('Akaun ' + emel + ' tiada dalam DatabaseStaff.');
  return {
    emel: emel,
    nama: staf.nama,
    jawatan: staf.jawatan,
    roles: staf.roles,
    isAdmin: staf.roles.some(r => CFG.ROLE_ADMIN.indexOf(r) !== -1)
  };
}

function wajibAdmin_(user) {
  if (!user.isAdmin) throw new Error('Hanya admin app, admin dan pentadbir dibenarkan.');
}

/* ---------- DatabaseStaff (cache + segar semasa log masuk) ---------- */
function cariStaf_(emel, segarkan) {
  const senarai = bacaStaf_(segarkan);
  return senarai.find(s => s.emel1 === emel || s.emel2 === emel) || null;
}

function bacaStaf_(segarkan) {
  const cache = CacheService.getScriptCache();
  if (!segarkan) {
    const c = cache.get('staf_v1');
    if (c) return JSON.parse(c);
  }
  const nilai = ss_().getSheetByName(CFG.SHEET.STAFF).getDataRange().getValues();
  const h = nilai[0].map(x => String(x).trim().toLowerCase());
  const col = nama => h.indexOf(nama);
  const iNama = col('nama'), iJaw = col('jawatan'), iTel = col('telefon');
  const iE1 = col('emel 1'), iE2 = col('emel 2');
  const iRole = h.map((x, i) => (x.indexOf('role') === 0 ? i : -1)).filter(i => i !== -1);
  const senarai = [];
  for (let r = 1; r < nilai.length; r++) {
    const row = nilai[r];
    const nama = String(row[iNama] || '').trim();
    if (!nama) continue;
    senarai.push({
      nama: nama,
      jawatan: String(row[iJaw] || '').trim(),
      telefon: String(row[iTel] || '').trim(),
      emel1: String(row[iE1] || '').trim().toLowerCase(),
      emel2: String(row[iE2] || '').trim().toLowerCase(),
      roles: iRole.map(i => String(row[i] || '').trim().toLowerCase()).filter(Boolean)
    });
  }
  try { cache.put('staf_v1', JSON.stringify(senarai), CFG.STAFF_CACHE_SAAT); } catch (e) { /* lebih 100KB: baca terus dari sheet */ }
  return senarai;
}

/* ---------- Kehadiran ---------- */
function latLngStr_(p) {
  const lat = Number(p.lat), lng = Number(p.lng);
  if (!isFinite(lat) || !isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) throw new Error('Lokasi GPS tidak sah. Benarkan akses lokasi.');
  return lat.toFixed(6) + ', ' + lng.toFixed(6);
}

/* Peraturan masa masuk ikut SMASRA (dbClassifyDay):
   - Jawatan dalam senarai AWAL 7:30 -> had 07:30; selain itu 08:00.
   - GURU KKQ: Isnin & Jumaat had 07:30; Selasa-Khamis had 10:00. */
const AWAL_730 = ['PENGETUA', 'PK PENTADBIRAN', 'PK HAL EHWAL MURID', 'PK KOKURIKULUM', 'PK TINGKATAN 6',
  'GKMP SAINS & MATEMATIK', 'GKMP T&V', 'GKMP KEMANUSIAAN', 'GKMP BAHASA', 'GKMP PAIBA', 'PPP', 'GURU', 'PEMBANTU MAKMAL'];

function hadMinit_(jawatan, tarikh) {
  const j = String(jawatan || '').toUpperCase().trim();
  if (j.indexOf('GURU KKQ') !== -1) {
    const hari = new Date(tarikh + 'T00:00:00').getDay(); // 0=Ahad ... 5=Jumaat
    return (hari === 1 || hari === 5) ? 450 : 600;
  }
  return AWAL_730.some(k => j.indexOf(k) !== -1) ? 450 : 480;
}

function statusMasuk_(jawatan, masa, tarikh) {
  const [h, m] = String(masa).split(':').map(Number);
  return (h * 60 + m) > hadMinit_(jawatan, tarikh) ? 'Lewat' : 'Hadir';
}

function rekodMasuk_(user, p) {
  const sh = sheet_(CFG.SHEET.KEHADIRAN);
  const sekarang = new Date();
  const tarikh = Utilities.formatDate(sekarang, CFG.TZ, 'yyyy-MM-dd');
  const masa = Utilities.formatDate(sekarang, CFG.TZ, 'HH:mm');
  const lokasi = latLngStr_(p);
  const jenis = p.tujuan === 'Masa Keluar' ? 'Keluar' : 'Masuk';
  const rows = bacaRekod_();
  if (rows.some(r => r.tarikh === tarikh && r.emel === user.emel && r.jenis === jenis)) {
    throw new Error('Anda sudah rekod ' + (jenis === 'Masuk' ? 'masa masuk' : 'masa keluar') + ' hari ini.');
  }
  const status = jenis === 'Masuk' ? statusMasuk_(user.jawatan, masa, tarikh) : '';
  sh.appendRow([tarikh, '', masa, user.emel, user.nama, user.jawatan, status, lokasi, jenis, 'Lokasi GPS']);
  return { rekod: { tarikh, masa, status, lokasi, jenis } };
}

function kemasKiniKehadiran_(admin, p) {
  const tarikh = String(p.tarikh || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tarikh)) throw new Error('Tarikh tidak sah.');
  const peta = { H: 'Hadir', L: 'Lewat', T: 'Tak Hadir' };
  const sh = sheet_(CFG.SHEET.KEHADIRAN);
  const staf = bacaStaf_(false);
  const items = Array.isArray(p.items) ? p.items : [];
  const lokasi = latLngStr_(p); // lokasi peranti admin ketika key-in (lat, lng), sama seperti SMASRA
  const baris = [];
  items.forEach(it => {
    const s = staf.find(x => (x.emel1 === it.emel || x.emel2 === it.emel));
    const status = peta[it.status];
    if (!s || !status) return;
    baris.push([tarikh, '', '', s.emel1 || s.emel2, s.nama, s.jawatan, status, lokasi, 'Masuk', 'Key-in admin: ' + admin.nama]);
  });
  if (baris.length) sh.getRange(sh.getLastRow() + 1, 1, baris.length, baris[0].length).setValues(baris);
  return { jumlah: baris.length };
}

function waktuSolat_(zone, period) {
  const z = String(zone || 'MLK01').replace(/[^A-Za-z0-9]/g, '');
  const per = String(period || 'month').replace(/[^a-z]/g, '');
  const kunci = 'solat_' + z + '_' + per;
  const cache = CacheService.getScriptCache();
  const c = cache.get(kunci);
  if (c) return JSON.parse(c);
  const r = UrlFetchApp.fetch('https://www.e-solat.gov.my/index.php?r=esolatApi/takwimsolat&zone=' + z + '&period=' + per, { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) return { success: false, message: 'Gagal ambil e-Solat' };
  const out = { success: true, data: JSON.parse(r.getContentText()) };
  try { cache.put(kunci, JSON.stringify(out), 21600); } catch (e) {}
  return out;
}

const TUJUAN_KEBERADAAN = ['Cuti Rehat', 'Cuti Rehat Khas', 'Cuti Sakit', 'Cuti Tanpa Rekod',
  'Urusan Rasmi', 'Temu Janji Klinik/Hospital', 'Kebenaran Meninggalkan Pejabat', 'Lain-lain'];

function keberadaanSimpan_(user, p) {
  const lokasi = latLngStr_(p);
  const mula = String(p.tarikhMula || ''), tamat = String(p.tarikhTamat || mula);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(mula)) throw new Error('Tarikh mula tidak sah.');
  if (tamat < mula) throw new Error('Tarikh tamat mesti sama atau selepas tarikh mula.');
  if (TUJUAN_KEBERADAAN.indexOf(p.tujuan) === -1) throw new Error('Sila pilih tujuan yang sah.');
  const catatan = JSON.stringify({
    tujuan: p.tujuan, perkara: String(p.perkara || ''), tempat: String(p.tempat || ''),
    masaMula: String(p.masaMula || ''), masaTamat: String(p.masaTamat || '')
  });
  sheet_(CFG.SHEET.KEHADIRAN).appendRow([mula, tamat, String(p.masaMula || ''), user.emel, user.nama, user.jawatan, 'Di luar', lokasi, 'Keberadaan', catatan]);
  return { ok: true };
}

function bacaRekod_() {
  const nilai = ss_().getSheetByName(CFG.SHEET.KEHADIRAN).getDataRange().getValues();
  const rows = [];
  const masuk = {};
  for (let r = 1; r < nilai.length; r++) {
    const x = nilai[r];
    if (!x[0] && !x[3]) continue;
    const rec = {
      tarikh: normTarikh_(x[0]), tarikhTamat: normTarikh_(x[1]), masa: normMasa_(x[2]),
      emel: String(x[3] || '').toLowerCase(), nama: String(x[4] || ''), jawatan: String(x[5] || ''),
      status: String(x[6] || ''), lokasi: String(x[7] || ''), jenis: String(x[8] || ''), catatan: String(x[9] || '')
    };
    if (rec.jenis === 'Masuk') {
      masuk[rec.tarikh + '|' + rec.emel] = rec; // rekod terkini (key-in admin) menggantikan yang lama
    } else {
      rows.push(rec);
    }
  }
  return rows.concat(Object.keys(masuk).map(k => masuk[k]));
}

function buku_(user, bulan) {
  const b = bulanSah_(bulan);
  let rows = bacaRekod_().filter(r => {
    const akhir = (r.tarikhTamat || r.tarikh).slice(0, 7);
    return r.tarikh.slice(0, 7) <= b && akhir >= b; // rekod Keberadaan yang merentasi bulan juga termasuk
  });
  let roster = bacaStaf_(false).map(x => ({ emel: x.emel1 || x.emel2, nama: x.nama, jawatan: x.jawatan }));
  if (!user.isAdmin) {
    rows = rows.filter(r => r.emel === user.emel);
    roster = roster.filter(x => x.emel === user.emel);
  }
  return { bulan: b, rekod: rows, roster: roster };
}

function analisisSemua_(bulan) {
  const b = bulanSah_(bulan);
  const rows = bacaRekod_().filter(r => r.tarikh.indexOf(b) === 0);
  const hari = [...new Set(rows.map(r => r.tarikh))].length || 1;
  const ikut = {};
  rows.forEach(r => {
    const k = r.emel;
    ikut[k] = ikut[k] || { nama: r.nama, jawatan: r.jawatan, hadir: 0, lewat: 0, luar: 0 };
    if (r.status === 'Hadir') ikut[k].hadir++;
    else if (r.status === 'Lewat') ikut[k].lewat++;
    else if (r.status === 'Di luar') ikut[k].luar++;
    else if (r.status === 'Tak Hadir') ikut[k].tidak = (ikut[k].tidak || 0) + 1;
  });
  const perStaf = Object.keys(ikut).map(k => {
    const s = ikut[k];
    return Object.assign({ emel: k, peratus: Math.round(((s.hadir + s.lewat) / hari) * 100) }, s);
  });
  return { bulan: b, jumlahHari: hari, perStaf: perStaf };
}

function analisisIndividu_(user, bulan, emelDiminta) {
  const b = bulanSah_(bulan);
  const emel = user.isAdmin && emelDiminta ? String(emelDiminta).toLowerCase() : user.emel;
  const rows = bacaRekod_().filter(r => r.tarikh.indexOf(b) === 0 && r.emel === emel);
  const kira = s => rows.filter(r => r.status === s).length;
  return {
    emel: emel, bulan: b,
    ringkasan: { hadir: kira('Hadir'), lewat: kira('Lewat'), luar: kira('Di luar'), tidakHadir: kira('Tak Hadir') },
    rekod: rows
  };
}

/* ---------- Event & Takwim ---------- */
function simpanEvent_(user, ev) {
  if (!ev || !ev.tajuk) throw new Error('Tajuk event wajib diisi.');
  const sh = sheet_(CFG.SHEET.EVENT);
  const id = ev.id || Utilities.getUuid();
  const baris = [id, ev.tajuk, ev.tarikhMula || '', ev.tarikhTamat || ev.tarikhMula || '', ev.masa || '', ev.lokasi || '', ev.keterangan || '', user.nama, new Date().toISOString(), ev.kategori || 'Pengurusan'];
  const cari = cariBaris_(sh, id);
  if (cari) sh.getRange(cari, 1, 1, baris.length).setValues([baris]); else sh.appendRow(baris);
  return { id: id };
}

function simpanTakwim_(item) {
  if (!item || !item.tarikh || !item.tajuk) throw new Error('Tarikh dan tajuk wajib diisi.');
  const sh = sheet_(CFG.SHEET.TAKWIM);
  sh.appendRow([Utilities.getUuid(), item.tarikh, item.tajuk, item.jenis || 'Aktiviti']);
  return { ok: true };
}

function padamBaris_(namaSheet, id) {
  const sh = sheet_(namaSheet);
  const i = cariBaris_(sh, id);
  if (i) sh.deleteRow(i);
  return { ok: true };
}

function senarai_(namaSheet) {
  const nilai = sheet_(namaSheet).getDataRange().getValues();
  const h = nilai[0];
  const senarai = [];
  for (let r = 1; r < nilai.length; r++) {
    const o = {};
    h.forEach((k, i) => { o[String(k)] = nilai[r][i] instanceof Date ? normTarikh_(nilai[r][i]) : nilai[r][i]; });
    if (o[h[0]]) senarai.push(o);
  }
  return { senarai: senarai };
}

function cariBaris_(sh, id) {
  const ids = sh.getRange(1, 1, sh.getLastRow() || 1, 1).getValues();
  for (let i = 1; i < ids.length; i++) if (String(ids[i][0]) === String(id)) return i + 1;
  return 0;
}

/* ---------- Banner (Tetapan) ---------- */
function bacaBanner_() {
  const v = getTetapan_('BANNER');
  try { return v ? JSON.parse(v) : []; } catch (e) { return []; }
}

function muatNaikBanner_(p) {
  if (!p.base64 || !p.mime) throw new Error('Fail banner tiada.');
  const bytes = Utilities.base64Decode(p.base64);
  if (bytes.length > CFG.BANNER_MAX_BYTES) throw new Error('Saiz banner melebihi 2MB.');
  const fail = DriveApp.getFolderById(CFG.BANNER_FOLDER_ID).createFile(Utilities.newBlob(bytes, p.mime, p.nama || 'banner.jpg'));
  fail.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  const url = 'https://drive.google.com/thumbnail?id=' + fail.getId() + '&sz=w1600';
  const senarai = bacaBanner_();
  senarai.push(url);
  setTetapan_('BANNER', JSON.stringify(senarai));
  return { senarai: senarai };
}

function padamBanner_(url) {
  const senarai = bacaBanner_().filter(u => u !== url);
  setTetapan_('BANNER', JSON.stringify(senarai));
  return { senarai: senarai };
}

function getTetapan_(kunci) {
  const nilai = sheet_(CFG.SHEET.TETAPAN).getDataRange().getValues();
  for (let r = 1; r < nilai.length; r++) if (nilai[r][0] === kunci) return String(nilai[r][1]);
  return '';
}

function setTetapan_(kunci, nilai) {
  const sh = sheet_(CFG.SHEET.TETAPAN);
  const data = sh.getDataRange().getValues();
  for (let r = 1; r < data.length; r++) {
    if (data[r][0] === kunci) { sh.getRange(r + 1, 2).setValue(nilai); return; }
  }
  sh.appendRow([kunci, nilai]);
}

/* ---------- Analisis harian (semua staf + lokasi untuk peta) ---------- */
// AKP = jawatan bermula "PEMBANTU" (Pembantu Khidmat Am, Pembantu Tadbir, Pembantu Makmal). Selain itu = Guru.
function isAkp_(jawatan) { return /^PEMBANTU/i.test(String(jawatan || '').trim()); }

function analisisHarian_(tarikh) {
  const t = /^\d{4}-\d{2}-\d{2}$/.test(String(tarikh || '')) ? String(tarikh) : Utilities.formatDate(new Date(), CFG.TZ, 'yyyy-MM-dd');
  const rekod = bacaRekod_();
  const senarai = bacaStaf_(false).map(s => {
    const emel = s.emel1 || s.emel2;
    const masuk = rekod.find(r => r.emel === emel && r.tarikh === t && r.jenis === 'Masuk');
    const luar = rekod.find(r => r.emel === emel && r.jenis === 'Keberadaan' && r.tarikh <= t && (r.tarikhTamat || r.tarikh) >= t);
    let status = 'Belum Isi';
    if (masuk) status = masuk.status === 'Di luar' ? 'Di luar' : (masuk.status || 'Hadir');
    else if (luar) status = 'Di luar';
    const sumber = masuk || luar;
    return {
      nama: s.nama, emel: emel, jawatan: s.jawatan, kategori: isAkp_(s.jawatan) ? 'AKP' : 'Guru',
      status: status, masa: masuk ? masuk.masa : '', lokasi: sumber ? sumber.lokasi : ''
    };
  });
  const kira = kat => {
    const a = senarai.filter(x => x.kategori === kat);
    const c = s => a.filter(x => x.status === s).length;
    return {
      jumlah: a.length,
      hadir: c('Hadir') + c('Lewat'), lewat: c('Lewat'),
      tidak: c('Tak Hadir'), luar: c('Di luar'), belum: c('Belum Isi')
    };
  };
  return { tarikh: t, guru: kira('Guru'), akp: kira('AKP'), staf: senarai };
}

/* ---------- Cuti umum (Takwim): tarik dari API kalendar Malaysia, tahun ini + tahun depan ---------- */
function kemaskiniCuti_() {
  const tahunIni = Number(Utilities.formatDate(new Date(), CFG.TZ, 'yyyy'));
  const tahun = [tahunIni, tahunIni + 1];
  const sh = sheet_(CFG.SHEET.TAKWIM);
  const data = sh.getDataRange().getValues();
  const indeks = {};
  for (let r = 1; r < data.length; r++) indeks[String(data[r][0])] = r + 1;
  let baru = 0, kemas = 0;
  tahun.forEach(y => {
    const resp = UrlFetchApp.fetch(CFG.CUTI_API_URL + y + '.json', { muteHttpExceptions: true });
    if (resp.getResponseCode() !== 200) throw new Error('Gagal tarik cuti ' + y + ' (HTTP ' + resp.getResponseCode() + ').');
    cutiDariJson_(JSON.parse(resp.getContentText())).forEach(c => {
      const id = 'UMUM-' + c.tarikh;
      const baris = [id, c.tarikh, c.tajuk, 'Cuti Umum'];
      if (indeks[id]) { sh.getRange(indeks[id], 1, 1, 4).setValues([baris]); kemas++; }
      else { sh.appendRow(baris); indeks[id] = sh.getLastRow(); baru++; }
    });
  });
  return { baru: baru, dikemaskini: kemas, tahun: tahun };
}

// Terima pelbagai bentuk JSON: tatasusunan, atau objek dengan kunci holidays/data/items.
function cutiDariJson_(j) {
  let arr = [];
  if (Array.isArray(j)) arr = j;
  else if (j && typeof j === 'object') {
    const k = ['holidays', 'data', 'items', 'cuti'].find(x => Array.isArray(j[x]));
    arr = k ? j[k] : Object.keys(j).map(d => ({ date: d, name: j[d] }));
  }
  const out = [];
  arr.forEach(x => {
    if (!x || typeof x !== 'object') return;
    const tarikh = String(x.date || x.tarikh || x.Date || x.day || '').slice(0, 10);
    const tajuk = String(x.name || x.nama || x.localName || x.title || x.holiday || x.Name || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(tarikh) && tajuk) out.push({ tarikh: tarikh, tajuk: tajuk });
  });
  if (!out.length) throw new Error('Format data cuti tidak dikenali. Semak CFG.CUTI_API_URL.');
  return out;
}

/* ---------- PASANG: jalankan SEKALI dari editor Apps Script (pilih fungsi "pasang" > Run) ----------
   - Cipta tab yang tiada (Kehadiran, Event, Takwim, Tetapan) dengan header lengkap.
   - Tab kosong: header ditulis. Tab sedia ada: data TIDAK dipadam, hanya disemak dan dilapor.
   - Semak tab DatabaseStaff dan tetapan CFG. Keputusan dipaparkan dalam Execution log (Ctrl+Enter). */
function pasang() {
  try {
    return pasangSebenar_();
  } catch (e) {
    const t = 'RALAT PASANG: ' + (e && e.message ? e.message : e) + '\n' + ((e && e.stack) || '');
    Logger.log(t);
    throw new Error(t);
  }
}

function pasangSebenar_() {
  const laporan = [];
  const ok = (betul, teks) => laporan.push((betul ? '✔ ' : '✖ ') + teks);
  let ss;
  try { ss = ss_(); }
  catch (e) { throw new Error('Tidak dapat buka Sheet ID ' + CFG.SPREADSHEET_ID + '. Pastikan akaun yang run ada akses Editor. Butiran: ' + e.message); }

  Object.keys(CFG.HEADERS).forEach(nama => {
    const kepala = CFG.HEADERS[nama];
    let sh = ss.getSheetByName(nama);
    if (!sh) {
      sh = ss.insertSheet(nama);
      sh.getRange(1, 1, 1, kepala.length).setValues([kepala]);
      ok(true, 'Tab "' + nama + '" dicipta (' + kepala.length + ' lajur).');
    } else if (sh.getLastRow() === 0 || String(sh.getRange(1, 1).getValue()) === '') {
      sh.getRange(1, 1, 1, kepala.length).setValues([kepala]);
      ok(true, 'Tab "' + nama + '" kosong: header ditulis.');
    } else {
      const lebar = Math.max(sh.getLastColumn(), kepala.length);
      const h = sh.getRange(1, 1, 1, lebar).getValues()[0].map(x => String(x).trim());
      const hilang = kepala.filter(k => h.indexOf(k) === -1);
      const susunan = kepala.every((k, i) => h[i] === k);
      if (hilang.length) ok(false, 'Tab "' + nama + '" tiada lajur: ' + hilang.join(', ') + '. Tambah manual.');
      else if (!susunan) ok(false, 'Tab "' + nama + '" lajur betul tetapi susunan berbeza. Kehadiran & ' + nama + ' perlu susunan: ' + kepala.join(' | '));
      else ok(true, 'Tab "' + nama + '" sedia, header lengkap.');
    }
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, kepala.length).setFontWeight('bold');
  });

  CFG.TAB_AKAN_DATANG.forEach(nama => {
    if (!ss.getSheetByName(nama)) laporan.push('– Tab "' + nama + '" akan datang (belum dicipta, sengaja).');
  });

  const staf = ss.getSheetByName(CFG.SHEET.STAFF);
  if (!staf) {
    ok(false, 'Tab "DatabaseStaff" tiada. Salin tab ini dari Sheet asal.');
  } else {
    const h = staf.getRange(1, 1, 1, staf.getLastColumn()).getValues()[0].map(x => String(x).trim().toLowerCase());
    const hilang = ['nama', 'jawatan', 'telefon', 'emel 1', 'emel 2'].filter(k => h.indexOf(k) === -1);
    if (!h.some(x => x.indexOf('role') === 0)) hilang.push('Role');
    ok(!hilang.length, hilang.length ? 'DatabaseStaff tiada lajur: ' + hilang.join(', ') : 'DatabaseStaff: header lengkap.');
    ok(staf.getLastRow() > 1, 'DatabaseStaff: ' + (staf.getLastRow() - 1) + ' baris staf.');
  }

  if (/GANTI/.test(CFG.GOOGLE_CLIENT_ID)) ok(false, 'CFG.GOOGLE_CLIENT_ID belum diisi (log masuk tidak akan berfungsi).');
  else ok(true, 'CFG.GOOGLE_CLIENT_ID telah diisi.');
  if (/GANTI/.test(CFG.BANNER_FOLDER_ID)) {
    ok(false, 'CFG.BANNER_FOLDER_ID belum diisi (muat naik banner tidak akan berfungsi).');
  } else {
    try { DriveApp.getFolderById(CFG.BANNER_FOLDER_ID); ok(true, 'Folder banner Drive dapat diakses.'); }
    catch (e) { ok(false, 'Folder banner Drive tidak dapat diakses: ' + e.message); }
  }

  const teks = 'PASANG e-Hudur\n' + laporan.join('\n');
  Logger.log(teks);
  return teks;
}

/* ---------- Utiliti ---------- */
function ss_() { return SpreadsheetApp.openById(CFG.SPREADSHEET_ID); }

function sheet_(nama) {
  const ss = ss_();
  let sh = ss.getSheetByName(nama);
  if (!sh) {
    sh = ss.insertSheet(nama);
    if (CFG.HEADERS[nama]) sh.appendRow(CFG.HEADERS[nama]);
  }
  return sh;
}

function normTarikh_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, CFG.TZ, 'yyyy-MM-dd');
  return String(v || '');
}

function normMasa_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, CFG.TZ, 'HH:mm');
  return String(v || '');
}

function bulanSah_(b) {
  const s = String(b || '');
  if (/^\d{4}-\d{2}$/.test(s)) return s;
  return Utilities.formatDate(new Date(), CFG.TZ, 'yyyy-MM');
}
