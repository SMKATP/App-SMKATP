/* e-Hudur — logik utama: log masuk Google, navigasi, Home (Utama), Profil & tema, banner.
   Modul kehadiran di e-hudur.js; modul Event/kalendar di event.js. */
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const api = window.ehApi;
  let profil = null;
  let bannerTimer = null, bannerIdx = 0, autoTimer = null, jamTimer = null;
  let senaraiAcara = [], senaraiTakwim = [];
  let rkBulan = null; // bulan dipaparkan dalam kad "Rekod Kehadiran Saya"

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const hariIni = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const bulanIni = () => hariIni().slice(0, 7);
  const BULAN = ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogo', 'Sep', 'Okt', 'Nov', 'Dis'];
  const BULAN_PENUH = ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'];

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('buka');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('buka'), 2400);
  }

  /* ---------- Tema: Cerah (lalai) atau Gelap ---------- */
  function pasangTema(t) {
    const v = t === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', v);
    localStorage.setItem('eh_theme', v);
  }
  pasangTema(localStorage.getItem('eh_theme') || 'light');

  /* ---------- Log masuk ---------- */
  let gsiSiap = false, cubaLepas = false;
  function initGsi() {
    if (!(window.google && google.accounts && google.accounts.id)) return setTimeout(initGsi, 200);
    google.accounts.id.initialize({ client_id: EH_CONFIG.GOOGLE_CLIENT_ID, callback: onCredential, auto_select: true, cancel_on_tap_outside: false });
    google.accounts.id.renderButton($('#gsi-btn'), { theme: 'outline', size: 'large', shape: 'pill', text: 'signin_with', locale: 'ms', width: 280 });
    gsiSiap = true;
    if (cubaLepas) cubaSenyap();
  }

  /* Dapatkan token baharu secara senyap (One Tap / auto-select) — tak minta pilih akaun semula */
  function cubaSenyap() {
    if (!gsiSiap) { cubaLepas = true; return; }
    google.accounts.id.prompt(n => {
      if (n.isNotDisplayed() || n.isSkippedMoment()) {
        if (!api.getToken() || api.tokenTamat(api.getToken())) tunjukLogMasuk();
      }
    });
  }

  function tunjukLogMasuk() {
    $('#app').hidden = true;
    $('#login').hidden = false;
  }

  async function onCredential(resp) {
    $('#login-err').textContent = '';
    api.setToken(resp.credential);
    await masuk();
  }

  async function masuk() {
    try {
      const r = await api.baca('login');
      if (r.sesi) api.setToken(r.sesi); // simpan sesi 30 hari; token Google tak diperlukan lagi
      tunjukApp(r.profil);
    } catch (e) {
      if (!api.getToken()) {
        // Token tamat/tiada: cuba semula secara senyap jika profil sudah ada, jangan minta pilih akaun
        if (profil) return cubaSenyap();
        $('#login-err').textContent = e.message;
      } else {
        $('#login-err').textContent = e.message;
      }
    }
  }

  function tunjukApp(p) {
    profil = p;
    localStorage.setItem('eh_profil', JSON.stringify(p));
    $('#login').hidden = true;
    $('#app').hidden = false;
    $('#dr-guru').textContent = p.nama + ' · ' + (p.jawatan || '');
    document.querySelectorAll('[data-admin]').forEach(el => { el.hidden = !p.isAdmin; });
    mulaJam();
    if (!location.hash) location.hash = '#utama';
    route();
  }

  function logKeluar() {
    api.setToken('');
    api.kosongkanCache();
    localStorage.removeItem('eh_profil');
    if (window.google && google.accounts && google.accounts.id) google.accounts.id.disableAutoSelect();
    location.hash = '';
    location.reload();
  }

  /* ---------- Jam langsung (header) ---------- */
  function mulaJam() {
    const papar = () => {
      const d = new Date();
      const el = $('#jam');
      if (el) el.textContent = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    };
    papar();
    clearInterval(jamTimer);
    jamTimer = setInterval(papar, 1000);
  }

  /* ---------- Penghala ---------- */
  const PAPARAN = {
    utama: viewUtama,
    kehadiran: () => window.ehErks.kehadiran(),
    analisis: () => window.ehErks.analisis(),
    buku: () => window.ehErks.buku(),
    acara: () => window.ehEvent.kalendar(),
    takwim: () => window.ehEvent.kalendar(),
    laporan: viewAkanDatang,
    profil: viewProfil
  };
  const AUTO_SEGAR = ['utama', 'kehadiran', 'analisis'];
  const TAJUK_AKAN = { laporan: 'Laporan' };

  /* Bar tab Kehadiran: e-Hudur | Analisis e-Hudur | Buku Kehadiran */
  const TAB_KH = [['kehadiran', 'e-Hudur'], ['analisis', 'Analisis e‑Hudur'], ['buku', 'Buku Kehadiran']];
  function tabKh(aktif) {
    return `<div class="bahagian">Kehadiran Staf</div><div class="tab-switch">${TAB_KH.map(([k, l]) =>
      `<a href="#${k}" class="tab-btn ${k === aktif ? 'active' : ''}">${l}</a>`).join('')}</div>`;
  }

  function route() {
    if (!profil) return;
    if (!api.getToken() || api.tokenTamat(api.getToken())) cubaSenyap(); // token 1 jam: segarkan senyap
    let r = (location.hash || '#utama').slice(1);
    if (!PAPARAN[r]) r = 'utama';
    clearInterval(autoTimer);
    clearInterval(bannerTimer);
    document.querySelectorAll('[data-r]').forEach(a => a.classList.toggle('aktif', a.dataset.r === r));
    tutupMenu();
    window.scrollTo(0, 0);
    try { PAPARAN[r](); }
    catch (e) { $('#view').innerHTML = `<div class="kad muted">Ralat memuatkan halaman: ${esc(e.message)}</div>`; }
    if (r === 'buku') autoTimer = setInterval(() => window.ehErks.bukuSegar(), 60000);
    if (AUTO_SEGAR.includes(r)) autoTimer = setInterval(() => PAPARAN[r](), 60000); // segar data langsung
  }

  window.addEventListener('hashchange', route);
  // Jangan lukis semula Profil bila app kembali nampak: pemilih fail (gambar banner) menyebabkan
  // halaman "hidden" lalu "visible", dan lukisan semula akan kosongkan pilihan fail.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && (location.hash || '#utama') !== '#profil') route();
  });

  /* ---------- Menu sisi ---------- */
  function bukaMenu() { $('#drawer').classList.add('buka'); $('#overlay').classList.add('buka'); }
  function tutupMenu() { $('#drawer').classList.remove('buka'); $('#overlay').classList.remove('buka'); }
  $('#burger').onclick = bukaMenu;
  $('#overlay').onclick = tutupMenu;
  $('#btn-kehadiran-menu').onclick = () => {
    $('#sub-kehadiran').classList.toggle('buka');
    $('#chev-kehadiran').classList.toggle('buka');
  };
  $('#btn-keluar').onclick = logKeluar;

  /* ---------- Banner (3:1, sembunyi jika tiada) ---------- */
  function bannerPaparkan(list) {
    const slot = $('#banner-slot');
    if (!slot) return;
    clearInterval(bannerTimer);
    if (!list.length) { slot.innerHTML = ''; return; }
    slot.innerHTML = `<div class="banner" id="banner">${list.map((u, i) =>
      `<div class="banner-slide ${i === 0 ? 'aktif' : ''}"><img src="${esc(u)}" alt="Banner sekolah" loading="lazy"></div>`).join('')}
      ${list.length > 1 ? `<div class="banner-titik">${list.map((_, i) => `<i class="${i === 0 ? 'aktif' : ''}"></i>`).join('')}</div>` : ''}</div>`;
    bannerIdx = 0;
    $('#banner').onclick = () => lightbox(list[bannerIdx]);
    if (list.length > 1) {
      bannerTimer = setInterval(() => {
        bannerIdx = (bannerIdx + 1) % list.length;
        document.querySelectorAll('#banner .banner-slide').forEach((s, i) => s.classList.toggle('aktif', i === bannerIdx));
        document.querySelectorAll('#banner .banner-titik i').forEach((s, i) => s.classList.toggle('aktif', i === bannerIdx));
      }, EH_CONFIG.BANNER_INTERVAL_MS);
    }
  }

  function lightbox(url) {
    const d = document.createElement('div');
    d.className = 'lightbox';
    d.innerHTML = `<img src="${esc(url)}" alt="Banner diperbesar">`;
    d.onclick = () => d.remove();
    document.body.appendChild(d);
  }

  /* ---------- Acara akan datang: jalur teks bergerak kanan ke kiri (di bawah banner) ---------- */
  // Warna teks ikut kategori (sepadan kalendar), ditentukan oleh tema Cerah/Gelap dalam style.css
  const WARNA_ACARA = {
    'Pengurusan': '--t-pengurusan', 'Pentadbiran': '--t-pentadbiran', 'Kurikulum': '--t-kurikulum',
    'Pengurusan Ting.6': '--t-t6', 'HEM': '--t-hem', 'Kokurikulum': '--t-kokurikulum',
    'Cuti Umum': '--t-cuti-umum', 'Cuti Sekolah': '--t-cuti-sekolah'
  };
  function teksAcara(e) {
    const [, m, d] = String(e['Tarikh Mula'] || '').split('-');
    const tarikh = d ? `${Number(d)} ${BULAN[Number(m) - 1] || ''}` : '';
    const warna = WARNA_ACARA[e.Kategori] ? `var(${WARNA_ACARA[e.Kategori]})` : 'var(--text)';
    return `<span class="jalur-item" style="color:${warna}"><b>${esc(tarikh)}</b> ${esc(e.Tajuk)}${e.Masa ? ' · ' + esc(e.Masa) : ''}${e.Lokasi ? ' · ' + esc(e.Lokasi) : ''}</span>`;
  }

  function acaraAkanDatang() {
    const today = hariIni();
    return senaraiAcara
      .filter(e => (e['Tarikh Tamat'] || e['Tarikh Mula'] || '') >= today)
      .sort((a, b) => String(a['Tarikh Mula']).localeCompare(String(b['Tarikh Mula'])));
  }

  function acaraPaparkan() {
    const jalur = $('#acara-jalur');
    if (!jalur) return;
    const akan = acaraAkanDatang();
    const sep = '<span class="jalur-sep">•</span>';
    const isi = akan.length ? akan.map(teksAcara).join(sep) : '<span class="jalur-item">Tiada acara akan datang.</span>';
    const blok = `<span class="jalur-blok">${isi}${sep}</span>`;
    jalur.innerHTML = `<div class="jalur-track">${blok}${blok}</div>`;
    // Ukur supaya gerakan sentiasa bermula dari tepi kanan dan berulang tanpa putus
    requestAnimationFrame(() => {
      const trk = jalur.querySelector('.jalur-track');
      const w = trk.querySelector('.jalur-blok').getBoundingClientRect().width;
      const c = jalur.clientWidth;
      trk.style.setProperty('--mula', c + 'px');
      trk.style.setProperty('--akhir', (-w) + 'px');
      trk.style.animationDuration = ((c + w) / 40) + 's'; // kelajuan ~40px/saat
    });
  }

  /* ---------- Menu Utama (ikut screenshot) ---------- */
  const IKON = {
    pengurusan: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 9h8M8 13h5"/></svg>',
    kurikulum: '<svg viewBox="0 0 24 24"><path d="M3 6.5l9-3.5 9 3.5-9 3.5z"/><path d="M7 8.8V14c0 1.2 2.2 2.6 5 2.6s5-1.4 5-2.6V8.8"/></svg>',
    hem: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/></svg>',
    koku: '<svg viewBox="0 0 24 24"><circle cx="8" cy="8" r="3"/><circle cx="16" cy="8" r="3"/><path d="M3 20c.8-3 2.6-4.5 5-4.5s4.2 1.5 5 4.5M11 20c.8-3 2.6-4.5 5-4.5s4.2 1.5 5 4.5"/></svg>',
    staf: '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 10h16M9 3v4M15 3v4M9 15l2 2 4-4"/></svg>'
  };
  const MENU_UTAMA = [
    { label: 'Pengurusan', ikon: IKON.pengurusan, akan: true },
    { label: 'Kurikulum', ikon: IKON.kurikulum, akan: true },
    { label: 'HEM', ikon: IKON.hem, akan: true },
    { label: 'KOKU', ikon: IKON.koku, akan: true },
    { label: 'Kehadiran Staf', ikon: IKON.staf, href: '#kehadiran' }
  ];

  function viewUtama() {
    $('#view').innerHTML = `
      <div class="salam">Selamat Datang, <b>${esc(profil.nama)}</b></div>
      <div id="banner-slot"></div>
      <div class="jalur" id="acara-jalur" aria-label="Acara akan datang"></div>
      <div class="label">Menu Utama</div>
      <div class="menu-grid">${MENU_UTAMA.map(m => m.href
        ? `<a class="menu-tile" href="${m.href}"><span class="ikon">${m.ikon}</span>${esc(m.label)}</a>`
        : `<button class="menu-tile akan" type="button" data-akan="${esc(m.label)}"><span class="ikon">${m.ikon}</span>${esc(m.label)}<span class="muted" style="font-size:11px">Akan datang</span></button>`
      ).join('')}</div>
      <div class="solat-strip" id="solat-strip" onclick="solatOpenModal()"><div class="solat-msg">Memuatkan waktu solat...</div></div>
      <div class="label">Rekod Kehadiran Saya</div>
      <div class="kad">
        <div class="kal-head">
          <div class="kal-nav"><button type="button" id="rk-prev" aria-label="Bulan sebelum">‹</button></div>
          <b id="rk-tajuk"></b>
          <div class="kal-nav"><button type="button" id="rk-next" aria-label="Bulan seterusnya">›</button></div>
        </div>
        <div id="status-hari" class="muted" style="margin:10px 0 8px">Memuatkan…</div>
        <button class="btn" id="btn-masuk" type="button">Daftar masuk e-Hudur</button>
        <div class="kotak" id="rk-senarai" style="margin-top:10px"><div class="baris muted">Memuatkan…</div></div>
      </div>
      `;

    document.querySelectorAll('[data-akan]').forEach(b => b.onclick = () => toast(b.dataset.akan + ' · Akan datang'));
    if (!rkBulan) rkBulan = bulanIni();
    $('#rk-prev').onclick = () => { rkBulan = tukarBulan(rkBulan, -1); muatRekodSaya(); };
    $('#rk-next').onclick = () => { rkBulan = tukarBulan(rkBulan, 1); muatRekodSaya(); };
    $('#btn-masuk').onclick = () => window.ehErks.bukaKehadiran(); // borang Kehadiran (sama seperti halaman e-Hudur)
    api.swr('banner', 'banner', {}, d => bannerPaparkan(d.senarai || [])).catch(() => {});
    api.swr('events', 'events', {}, d => { senaraiAcara = d.senarai || []; acaraPaparkan(); }).catch(() => {});
    muatRekodSaya();
    if (window.solatInit) solatInit();
  }

  function tukarBulan(b, n) {
    const [y, m] = b.split('-').map(Number);
    const d = new Date(y, m - 1 + n, 1);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  }

  function muatRekodSaya() {
    const bulan = rkBulan;
    const [y, m] = bulan.split('-').map(Number);
    const tj = $('#rk-tajuk');
    if (tj) tj.textContent = `${BULAN_PENUH[m - 1]} ${y}`;
    $('#rk-next').disabled = bulan >= bulanIni();
    api.swr('saya_' + bulan, 'buku', { bulan, skop: 'saya' }, d => {
      const rekod = d.rekod || [];
      if (bulan === bulanIni()) statusHari(rekod);
      else { const s = $('#status-hari'); if (s) s.textContent = ''; const b = $('#btn-masuk'); if (b) b.hidden = true; }
      const el = $('#rk-senarai');
      if (!el) return;
      const saya = rekod.filter(r => r.emel === profil.emel).slice().reverse();
      el.innerHTML = saya.length ? saya.map(r => {
        const kanan = r.jenis === 'Keberadaan'
          ? `<span class="eh-badge eh-rekod">Keberadaan</span>`
          : (r.status ? `<span class="eh-badge eh-${r.status === 'Lewat' ? 'lewat' : (r.status === 'Tak Hadir' ? 'belum' : 'tepat')}">${esc(r.status)}</span>` : '');
        return `<div class="baris"><div style="display:flex;justify-content:space-between;align-items:center;gap:6px"><b>${esc(r.tarikh)}${r.tarikhTamat && r.tarikhTamat !== r.tarikh ? ' – ' + esc(r.tarikhTamat) : ''}</b>${kanan}</div><div class="muted">${esc(r.jenis)} · ${esc(r.masa || '-')} · ${esc(r.lokasi)}</div></div>`;
      }).join('') : '<div class="baris muted">Tiada rekod untuk bulan ini.</div>';
    }).catch(e => { const el = $('#rk-senarai'); if (el) el.innerHTML = `<div class="baris"><b>Gagal baca data kehadiran</b><div class="muted">${esc(e.message)}</div></div>`; });
  }

  function statusHari(rekod) {
    const el = $('#status-hari');
    if (!el) return;
    const r = rekod.find(x => x.tarikh === hariIni() && x.emel === profil.emel && x.jenis === 'Masuk');
    el.textContent = r ? `Sudah daftar masuk · ${r.masa} (${r.status})` : 'Belum daftar masuk hari ini';
    const btn = $('#btn-masuk');
    if (btn) { btn.hidden = false; btn.disabled = !!r; }
  }

  /* ---------- Lokasi GPS (lat, lng) ---------- */
  function dapatkanLokasi() {
    return new Promise((ok, gagal) => {
      if (!navigator.geolocation) return gagal(new Error('Peranti tidak menyokong lokasi GPS.'));
      navigator.geolocation.getCurrentPosition(
        p => ok({ lat: p.coords.latitude, lng: p.coords.longitude }),
        () => gagal(new Error('Lokasi GPS tidak dibenarkan. Sila benarkan akses lokasi.')),
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
    });
  }
  const fmtLatLng = l => `${l.lat.toFixed(6)}, ${l.lng.toFixed(6)}`;
  function lokasiDari(s) {
    const m = String(s || '').match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
    return m ? { lat: Number(m[1]), lng: Number(m[2]) } : null;
  }

  /* ---------- Akan datang (placeholder) ---------- */
  function viewAkanDatang() {
    $('#view').innerHTML = `<h2 class="tajuk">${TAJUK_AKAN.laporan || 'Halaman'}</h2>
      <div class="kad akan-datang"><b>Akan datang</b><span>Halaman ini belum dibina.</span></div>`;
  }

  /* ---------- Profil, tema & banner (admin muat naik) ---------- */
  function viewProfil() {
    const tema = localStorage.getItem('eh_theme') || 'light';
    $('#view').innerHTML = `
      <h2 class="tajuk">Profil</h2>
      <div class="kad" style="display:flex;gap:12px;align-items:center">
        <div class="profil-gambar"><b>${esc((profil.nama || '?').charAt(0))}</b>${profil.gambar ? `<img id="gambar-profil" src="${esc(profil.gambar)}" alt="Gambar profil" referrerpolicy="no-referrer">` : ''}</div>
        <div style="min-width:0"><div style="font-size:17px;font-weight:600">${esc(profil.nama)}</div><div class="muted">${esc(profil.jawatan || '')} · ${esc(profil.emel)}</div>
          <div class="muted" id="gambar-ralat" style="color:var(--red)" hidden>Gambar tidak dapat dibuka. Tetapkan perkongsian fail di Google Drive kepada "Anyone with the link".</div></div>
      </div>
      <div class="label">Tema</div>
      <div class="kotak">
        ${[['light', 'Cerah', 'Apple, latar putih'], ['dark', 'Gelap', 'Apple, latar hitam']].map(([v, n, d]) =>
          `<label class="baris" style="display:flex;justify-content:space-between;align-items:center;cursor:pointer"><div><b>${n}</b><div class="muted">${d}</div></div><input type="radio" name="tema" value="${v}" ${tema === v ? 'checked' : ''}></label>`).join('')}
      </div>
      ${profil.isAdmin ? `<div class="label">Banner Sekolah (3:1)</div>
      <div class="kad"><div id="senarai-banner" class="muted">Memuatkan…</div>
        <div style="margin-top:10px"><input type="file" id="fail-banner" accept="image/*" class="input"></div>
        <div class="muted" style="margin-top:6px">Saiz disyorkan 1500×500 px, maksimum 2MB. Jika tiada banner, ruangan banner disembunyikan.</div>
      </div>` : ''}
      ${profil.isAdminApp ? `<div class="label">Lantik Admin / Pentadbir</div>
      <div class="kad">
        <input type="search" class="input" id="lantik-cari" placeholder="Cari nama staf" aria-label="Cari nama staf" autocomplete="off">
        <div class="muted" style="margin-top:8px">Admin dan pentadbir boleh lihat analisis semua staf, key-in kehadiran, urus event dan banner.</div>
        <div id="lantik-senarai" style="margin-top:6px"><div class="muted">Memuatkan…</div></div>
      </div>` : ''}
      <button class="btn bahaya" id="btn-keluar2">Log Keluar</button>`;
    document.querySelectorAll('input[name=tema]').forEach(r => r.onchange = () => pasangTema(r.value));
    const gbr = $('#gambar-profil');
    if (gbr) gbr.onerror = () => { gbr.remove(); const r = $('#gambar-ralat'); if (r) r.hidden = false; }; // kembali ke huruf nama
    $('#btn-keluar2').onclick = logKeluar;
    if (profil.isAdminApp) muatLantikan();
    if (profil.isAdmin) {
      $('#fail-banner').onchange = muatNaikBanner;
      api.swr('banner', 'banner', {}, d => senaraiBannerAdmin(d.senarai || [])).catch(() => {});
    }
  }

  /* Lantikan Admin / Pentadbir (admin app sahaja; server juga menyemak) */
  let stafLantik = [];
  function muatLantikan() {
    $('#lantik-cari').oninput = paparLantikan;
    api.baca('peranan_senarai').then(d => { stafLantik = d.staf || []; paparLantikan(); })
      .catch(e => { const el = $('#lantik-senarai'); if (el) el.innerHTML = `<div class="muted">${esc(e.message)}</div>`; });
  }
  function paparLantikan() {
    const el = $('#lantik-senarai');
    if (!el) return;
    const q = $('#lantik-cari').value.trim().toLowerCase();
    // Tanpa carian: papar yang sudah dilantik. Dengan carian: semua staf yang sepadan.
    const list = stafLantik.filter(s => (q ? s.nama.toLowerCase().includes(q) : (s.adminApp || s.admin || s.pentadbir)));
    el.innerHTML = list.map(s => `<div class="lantik-baris">
        <div class="teks"><b>${esc(s.nama)}</b><div class="muted">${esc(s.jawatan)}${s.adminApp ? ' · Admin App' : ''}</div></div>
        <div class="seg">${[['admin', 'Admin'], ['pentadbir', 'Pentadbir']].map(([k, t]) =>
          `<button type="button" class="${s[k] ? 'aktif' : ''}" aria-pressed="${!!s[k]}" data-lantik="${k}" data-emel="${esc(s.emel)}">${t}</button>`).join('')}</div>
      </div>`).join('') || `<div class="muted" style="padding:8px 0">${q ? 'Tiada staf dengan nama itu.' : 'Belum ada lantikan. Cari nama staf untuk melantik.'}</div>`;
    el.querySelectorAll('[data-lantik]').forEach(b => b.onclick = async () => {
      const s = stafLantik.find(x => x.emel === b.dataset.emel);
      const k = b.dataset.lantik, aktif = !s[k], nama = k === 'admin' ? 'Admin' : 'Pentadbir';
      if (!confirm(aktif ? `Lantik ${s.nama} sebagai ${nama}?` : `Buang lantikan ${nama} bagi ${s.nama}?`)) return;
      el.querySelectorAll('button').forEach(x => { x.disabled = true; });
      try {
        const r = await api.tulis('peranan_simpan', { emel: s.emel, peranan: k, aktif });
        stafLantik = r.staf;
        toast(aktif ? `${s.nama} dilantik sebagai ${nama}.` : `Lantikan ${nama} dibuang.`);
      } catch (e) { toast(e.message); }
      paparLantikan();
    });
  }

  function senaraiBannerAdmin(list) {
    const el = $('#senarai-banner');
    if (!el) return;
    el.innerHTML = list.length ? list.map((u, i) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px"><img src="${esc(u)}" alt="" style="width:120px;aspect-ratio:3/1;object-fit:cover;border-radius:8px"><button class="link-kembang" data-padam-b="${i}" style="color:var(--red)">Padam</button></div>`).join('') : 'Tiada banner. Ruangan banner disembunyikan di Utama.';
    el.querySelectorAll('[data-padam-b]').forEach(b => b.onclick = async () => {
      try {
        const r = await api.tulis('banner_padam', { url: list[Number(b.dataset.padamB)] });
        api.kosongkanCache(); senaraiBannerAdmin(r.senarai);
        toast('Banner dipadam.');
      } catch (e) { toast(e.message); }
    });
  }

  async function muatNaikBanner() {
    const f = $('#fail-banner').files[0];
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) { toast('Saiz banner melebihi 2MB.'); return; }
    toast('Memuat naik banner…');
    try {
      const base64 = await new Promise((ok, gagal) => {
        const r = new FileReader();
        r.onload = () => ok(String(r.result).split(',')[1]);
        r.onerror = gagal;
        r.readAsDataURL(f);
      });
      // Sesetengah telefon beri f.type kosong: tentukan jenis fail dari sambungan nama fail
      const ext = (f.name.split('.').pop() || '').toLowerCase();
      const mimeIkut = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };
      const mime = f.type || mimeIkut[ext] || 'image/jpeg';
      const r = await api.tulis('banner_muat_naik', { base64, mime, nama: f.name });
      api.kosongkanCache();
      senaraiBannerAdmin(r.senarai);
      toast('Banner dimuat naik.');
    } catch (e) { toast(e.message); }
  }

  /* ---------- Konteks untuk e-hudur.js & event.js ---------- */
  window.ehCtx = {
    api, toast, esc, route, tabKh, hariIni, bulanIni, fmtLatLng, lokasiDari, dapatkanLokasi,
    pad, BULAN, BULAN_PENUH,
    get profil() { return profil; }
  };

  /* ---------- Permulaan ---------- */
  document.addEventListener('DOMContentLoaded', () => {
    $('#login-logo').onerror = () => { $('#login-logo').style.display = 'none'; };
    initGsi();
    const simpanan = localStorage.getItem('eh_profil');
    const token = api.getToken();
    if (simpanan) {
      tunjukApp(JSON.parse(simpanan)); // papar terus dari cache, tanpa pilih akaun
      if (token && !api.tokenTamat(token)) masuk(); // kemas kini staf/profil dari DatabaseStaff
      else cubaSenyap();                             // token tamat: dapatkan semula secara senyap
    } else if (token && !api.tokenTamat(token)) {
      masuk();
    } else {
      api.setToken('');
    }
  });
})();
