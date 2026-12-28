/* e-Hudur — logik aplikasi (log masuk Google, peranan, paparan, cache segar) */
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const api = window.ehApi;
  const BULAN = ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogo', 'Sep', 'Okt', 'Nov', 'Dis'];
  let profil = null;
  let bannerTimer = null, bannerIdx = 0, autoTimer = null;

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const hariIni = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const bulanIni = () => hariIni().slice(0, 7);

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('buka');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('buka'), 2400);
  }

  /* ---------- Tema ---------- */
  function pasangTema(t) {
    document.documentElement.setAttribute('data-theme', t === 'light' ? 'light' : t);
    localStorage.setItem('eh_theme', t);
  }
  pasangTema(localStorage.getItem('eh_theme') || 'light');

  /* ---------- Log masuk ---------- */
  function initGsi() {
    if (!(window.google && google.accounts && google.accounts.id)) return setTimeout(initGsi, 200);
    google.accounts.id.initialize({ client_id: EH_CONFIG.GOOGLE_CLIENT_ID, callback: onCredential, auto_select: false });
    google.accounts.id.renderButton($('#gsi-btn'), { theme: 'outline', size: 'large', shape: 'pill', text: 'signin_with', locale: 'ms', width: 280 });
  }

  async function onCredential(resp) {
    $('#login-err').textContent = '';
    api.setToken(resp.credential);
    await masuk();
  }

  async function masuk() {
    try {
      const r = await api.baca('login');
      tunjukApp(r.profil);
    } catch (e) {
      $('#login-err').textContent = e.message;
      if (!api.getToken()) return;
      api.setToken('');
    }
  }

  function tunjukApp(p) {
    profil = p;
    localStorage.setItem('eh_profil', JSON.stringify(p));
    $('#login').hidden = true;
    $('#app').hidden = false;
    $('#top-guru').textContent = p.nama;
    $('#dr-guru').textContent = p.nama + ' · ' + (p.jawatan || '');
    document.querySelectorAll('[data-admin]').forEach(el => { el.hidden = !p.isAdmin; });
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

  /* ---------- Penghala ---------- */
  const PAPARAN = {
    utama: viewUtama, kehadiran: viewKehadiran, keberadaan: viewKeberadaan,
    individu: viewIndividu, buku: viewBuku, analisis: viewAnalisis,
    acara: () => viewAcara('acara'), takwim: () => viewAcara('takwim'), profil: viewProfil
  };
  const AUTO_SEGAR = ['utama', 'individu', 'buku', 'analisis'];

  /* Tab Kehadiran (seperti SMASRA): semua paparan kehadiran ada di bawah satu bar tab */
  const TAB_KH = [['kehadiran', 'Harian'], ['keberadaan', 'Keberadaan'], ['individu', 'Individu'], ['buku', 'Buku'], ['analisis', 'Analisis', true]];
  function tabKh(aktif) {
    return `<div class="tab-switch">${TAB_KH.filter(t => !t[2] || profil.isAdmin).map(([k, l]) =>
      `<a href="#${k}" class="tab-btn ${k === aktif ? 'active' : ''}">${l}</a>`).join('')}</div>`;
  }

  function route() {
    if (!profil) return;
    let r = (location.hash || '#utama').slice(1);
    if (!PAPARAN[r]) r = 'utama';
    if (r === 'analisis' && !profil.isAdmin) {
      toast('Analisis semua hanya untuk admin app, admin dan pentadbir.');
      location.hash = '#utama';
      return;
    }
    clearInterval(autoTimer);
    clearInterval(bannerTimer);
    document.querySelectorAll('[data-r]').forEach(a => a.classList.toggle('aktif', a.dataset.r === r));
    tutupMenu();
    PAPARAN[r]();
    if (AUTO_SEGAR.includes(r)) autoTimer = setInterval(() => PAPARAN[r](), 60000); // segar data analisis & kehadiran
  }

  window.addEventListener('hashchange', route);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) route(); });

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

  /* ---------- Data pembantu ---------- */
  function muatBuku(bulan, cb) {
    return api.swr('buku_' + bulan, 'buku', { bulan }, d => cb(d.rekod || []));
  }

  function chipStatus(s) {
    const kelas = s === 'Hadir' ? 'hadir' : s === 'Lewat' ? 'lewat' : 'luar';
    return `<span class="chip ${kelas}">${esc(s)}</span>`;
  }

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

  /* ---------- Acara ---------- */
  let senaraiAcara = [];

  function kadAcara(e) {
    const [, m, d] = String(e['Tarikh Mula'] || '--').split('-');
    return `<div class="acara-kad">
      <div class="tarikh-kotak"><small>${BULAN[Number(m) - 1] || ''}</small><b>${Number(d) || ''}</b></div>
      <div style="min-width:0"><div style="font-size:15px;font-weight:600">${esc(e.Tajuk)}</div>
      <div class="muted">${esc(e.Masa || '')} ${esc(e.Lokasi || '')}</div></div></div>`;
  }

  function acaraAkanDatang() {
    const today = hariIni();
    return senaraiAcara
      .filter(e => (e['Tarikh Tamat'] || e['Tarikh Mula'] || '') >= today)
      .sort((a, b) => String(a['Tarikh Mula']).localeCompare(String(b['Tarikh Mula'])));
  }

  function acaraPaparkan() {
    const atas = $('#acara-atas');
    if (!atas) return;
    const akan = acaraAkanDatang();
    atas.innerHTML = akan.slice(0, 2).map(kadAcara).join('') || '<div class="kad muted">Tiada acara akan datang.</div>';
    $('#acara-lanjut').innerHTML = akan.slice(2).map(kadAcara).join('');
    $('#btn-lanjut').hidden = akan.length <= 2;
  }

  function togolAcara() {
    const buka = $('#acara-lanjut').classList.toggle('buka');
    $('#btn-lanjut').textContent = buka ? 'Tutup ▴' : 'Lihat lagi ▾';
  }

  /* ---------- Utama ---------- */
  function viewUtama() {
    $('#view').innerHTML = `
      <div id="banner-slot"></div>
      <h2 class="tajuk">Utama</h2>
      <div class="kad utama">
        <div class="tajuk-kad">Kehadiran Hari Ini</div>
        <div class="sub" id="status-hari">Memuatkan…</div>
        <div style="margin-top:12px"><button class="btn" id="btn-masuk" style="background:#fff;color:#007AFF">Daftar masuk e-Hudur</button></div>
      </div>
      <div class="solat-strip" id="solat-strip" onclick="solatOpenModal()"><div class="solat-msg">Memuatkan waktu solat...</div></div>
      <div class="label">Acara Akan Datang</div>
      <div class="acara-senarai" id="acara-atas"></div>
      <div class="acara-lanjut" id="acara-lanjut"></div>
      <button class="link-kembang" id="btn-lanjut" hidden>Lihat lagi ▾</button>`;
    $('#btn-masuk').onclick = daftarMasuk;
    $('#btn-lanjut').onclick = togolAcara;
    api.swr('banner', 'banner', {}, d => bannerPaparkan(d.senarai || [])).catch(() => {});
    api.swr('events', 'events', {}, d => { senaraiAcara = d.senarai || []; acaraPaparkan(); }).catch(() => {});
    muatBuku(bulanIni(), rekod => statusHari(rekod));
    if (window.solatInit) solatInit();
  }

  function statusHari(rekod) {
    const el = $('#status-hari');
    if (!el) return;
    const r = rekod.find(x => x.tarikh === hariIni() && x.emel === profil.emel && x.jenis === 'Masuk');
    el.textContent = r ? `Sudah daftar masuk · ${r.masa} (${r.status})` : 'Belum daftar masuk';
    const btn = $('#btn-masuk');
    if (btn) btn.disabled = !!r;
  }

  async function daftarMasuk() {
    const btn = $('#btn-masuk');
    if (btn) btn.disabled = true;
    try {
      const l = await dapatkanLokasi();
      const r = await api.tulis('rekod_masuk', { lat: l.lat, lng: l.lng });
      toast(`Berjaya: ${r.rekod.status} · ${r.rekod.masa}`);
      route();
    } catch (e) {
      toast(e.message);
      if (btn) btn.disabled = false;
    }
  }

  /* ---------- Lokasi GPS (lat, lng) — sama seperti SMASRA ---------- */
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
  const KOD_KH = { Hadir: 'H', Lewat: 'L', 'Tak Hadir': 'T' };

  /* ---------- Kehadiran (daftar masuk sendiri, lokasi dikunci; admin key-in H/L/T) ---------- */
  let kaStaf = [], kaState = {};
  function viewKehadiran() {
    $('#view').innerHTML = `
      ${tabKh('kehadiran')}
      <h2 class="tajuk">Kehadiran</h2>
      <div class="kad">
        <div class="label">Lokasi GPS (dikunci)</div>
        <div class="bar-lock" style="margin-top:8px"><input class="input" id="lok-kh" value="Mendapatkan lokasi…" readonly>
        <svg width="16" height="16" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2" fill="#8E8E93"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="#8E8E93" stroke-width="2"/></svg></div>
      </div>
      <div class="kad"><div class="tajuk-kad" id="status-kh">Memuatkan…</div>
        <div style="margin-top:12px"><button class="btn" id="btn-daftar">Daftar Masuk</button></div>
      </div>
      ${profil.isAdmin ? `
      <div class="label">Key-in Admin · Guru &amp; Staf</div>
      <div class="kotak">
        <div class="baris" style="display:flex;justify-content:space-between;align-items:center"><span>Tarikh</span><input type="date" class="input" id="ka-tarikh" value="${hariIni()}" style="width:auto"></div>
        <div id="ka-senarai"><div class="baris muted">Memuatkan staf…</div></div>
      </div>
      <button class="btn" id="btn-ka" style="margin-top:8px">Simpan Key-in</button>` : ''}
      <div class="label">Rekod Bulan Ini</div>
      <div class="kotak" id="rekod-saya"></div>`;
    $('#btn-daftar').onclick = daftarMasuk;
    dapatkanLokasi()
      .then(l => { const el = $('#lok-kh'); if (el) el.value = fmtLatLng(l); })
      .catch(e => { const el = $('#lok-kh'); if (el) el.value = e.message; });
    muatBuku(bulanIni(), rekod => {
      statusHari(rekod);
      const saya = rekod.filter(r => r.emel === profil.emel).slice().reverse();
      const el = $('#rekod-saya');
      if (el) el.innerHTML = saya.length ? saya.map(r => `<div class="baris"><div style="display:flex;justify-content:space-between"><b>${esc(r.tarikh)}</b>${chipStatus(r.status)}</div><div class="muted">${esc(r.masa)} · ${esc(r.lokasi)}</div></div>`).join('') : '<div class="baris muted">Tiada rekod.</div>';
      const st = $('#status-kh');
      if (st) st.textContent = $('#status-hari') ? $('#status-hari').textContent : '';
    });
    if (profil.isAdmin) initKeyIn();
  }

  function initKeyIn() {
    $('#ka-tarikh').onchange = () => muatKeyIn();
    $('#btn-ka').onclick = simpanKeyIn;
    api.swr('staf', 'senarai_staf', {}, d => { kaStaf = d.staf || []; muatKeyIn(); }).catch(e => toast(e.message));
  }

  function muatKeyIn() {
    const tarikh = $('#ka-tarikh').value || hariIni();
    muatBuku(tarikh.slice(0, 7), rekod => {
      kaState = {};
      rekod.filter(r => r.tarikh === tarikh && r.jenis === 'Masuk' && KOD_KH[r.status])
        .forEach(r => { kaState[r.emel] = KOD_KH[r.status]; });
      paparKeyIn();
    });
  }

  function paparKeyIn() {
    const el = $('#ka-senarai');
    if (!el) return;
    el.innerHTML = kaStaf.map(s => `
      <div class="baris" style="display:flex;justify-content:space-between;align-items:center;gap:8px">
        <div style="min-width:0"><b>${esc(s.nama)}</b><div class="muted">${esc(s.jawatan)}</div></div>
        <div class="seg">${['H', 'L', 'T'].map(k => `<button type="button" class="${kaState[s.emel] === k ? 'aktif' : ''}" data-emel="${esc(s.emel)}" data-kod="${k}">${k}</button>`).join('')}</div>
      </div>`).join('') || '<div class="baris muted">Tiada staf dalam DatabaseStaff.</div>';
    el.querySelectorAll('[data-emel]').forEach(b => b.onclick = () => {
      const e = b.dataset.emel, k = b.dataset.kod;
      kaState[e] = kaState[e] === k ? '' : k;
      paparKeyIn();
    });
  }

  async function simpanKeyIn() {
    const tarikh = $('#ka-tarikh').value;
    const items = Object.keys(kaState).filter(e => kaState[e]).map(e => ({ emel: e, status: kaState[e] }));
    if (!tarikh) return toast('Sila pilih tarikh.');
    if (!items.length) return toast('Pilih H, L atau T untuk sekurang-kurangnya seorang staf.');
    const btn = $('#btn-ka');
    btn.disabled = true;
    try {
      const l = await dapatkanLokasi();
      const r = await api.tulis('kehadiran_kemas_kini', { tarikh, items, lat: l.lat, lng: l.lng });
      api.kosongkanCache();
      toast(`Key-in disimpan: ${r.jumlah} rekod.`);
    } catch (e) { toast(e.message); } finally { btn.disabled = false; }
  }

  /* ---------- Keberadaan (lokasi lat, lng boleh diubah: taip, seret penanda, atau GPS) ---------- */
  function viewKeberadaan() {
    $('#view').innerHTML = `
      ${tabKh('keberadaan')}
      <h2 class="tajuk">Keberadaan</h2>
      <div class="kad">
        <div class="label" style="margin-bottom:10px">Isi Keberadaan</div>
        <div style="display:flex;flex-direction:column;gap:8px">
          <div class="gred"><label style="flex:1"><span class="muted">Tarikh mula</span><input type="date" class="input" id="k-mula" value="${hariIni()}"></label>
          <label style="flex:1"><span class="muted">Tarikh tamat</span><input type="date" class="input" id="k-tamat" value="${hariIni()}"></label></div>
          <label><span class="muted">Tujuan</span><select class="input" id="k-tujuan"><option>Mesyuarat</option><option>Kursus</option><option>Lawatan</option><option>Lain-lain</option></select></label>
          <label><span class="muted">Perkara</span><input class="input" id="k-perkara" placeholder="Cth: Mesyuarat LPK"></label>
          <label><span class="muted">Lokasi (lat, lng) · boleh diubah</span>
            <div class="gred"><input class="input" id="k-lokasi" placeholder="2.436600, 102.239900" style="flex:1"><button type="button" class="btn lembut" id="k-gps" style="width:auto">GPS</button></div></label>
          <div id="k-peta" class="peta-kecil"></div>
          <button class="btn" id="btn-kb">Simpan</button>
        </div>
      </div>`;
    let peta = null, penanda = null;
    const kLok = $('#k-lokasi');
    function tetapLokasi(l) {
      kLok.value = fmtLatLng(l);
      if (!window.L) return;
      if (!peta) {
        peta = L.map('k-peta', { attributionControl: false }).setView([l.lat, l.lng], 16);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(peta);
        penanda = L.marker([l.lat, l.lng], { draggable: true }).addTo(peta);
        penanda.on('dragend', () => { const p = penanda.getLatLng(); kLok.value = fmtLatLng({ lat: p.lat, lng: p.lng }); });
      } else {
        penanda.setLatLng([l.lat, l.lng]);
        peta.setView([l.lat, l.lng], 16);
      }
    }
    kLok.onchange = () => { const l = lokasiDari(kLok.value); if (l) tetapLokasi(l); else toast('Format lokasi: lat, lng'); };
    $('#k-gps').onclick = async () => { try { tetapLokasi(await dapatkanLokasi()); } catch (e) { toast(e.message); } };
    dapatkanLokasi().then(tetapLokasi).catch(e => toast(e.message));
    $('#btn-kb').onclick = async () => {
      const l = lokasiDari(kLok.value);
      if (!l) return toast('Lokasi tidak sah. Guna format: lat, lng');
      const btn = $('#btn-kb');
      btn.disabled = true;
      try {
        await api.tulis('keberadaan_simpan', {
          tarikhMula: $('#k-mula').value, tarikhTamat: $('#k-tamat').value,
          tujuan: $('#k-tujuan').value, perkara: $('#k-perkara').value.trim(), lat: l.lat, lng: l.lng
        });
        toast('Keberadaan disimpan.');
        $('#k-perkara').value = '';
      } catch (e) { toast(e.message); } finally { btn.disabled = false; }
    };
  }

  /* ---------- Analisis Individu (semua boleh; admin pilih staf; lokasi lat, lng dipaparkan) ---------- */
  async function viewIndividu() {
    const bulan = (document.querySelector('#bulan-ind') || {}).value || bulanIni();
    $('#view').innerHTML = `
      ${tabKh('individu')}
      <h2 class="tajuk">Analisis Individu</h2>
      <div class="kotak">
        <div class="baris" style="display:flex;justify-content:space-between;align-items:center"><span>Bulan</span><input type="month" class="input" id="bulan-ind" value="${bulan}" style="width:auto"></div>
        ${profil.isAdmin ? `<div class="baris" style="display:flex;justify-content:space-between;align-items:center"><span>Staf</span><select class="input" id="pilih-staf" style="width:auto;max-width:60%"></select></div>` : ''}
      </div>
      <div class="gred" id="ring"></div>
      <div class="kotak" id="rekod-ind"></div>`;
    $('#bulan-ind').onchange = () => viewIndividu();
    if (profil.isAdmin) $('#pilih-staf').onchange = () => paparIndividu();
    await paparIndividu();
  }

  async function paparIndividu() {
    const bulan = $('#bulan-ind').value || bulanIni();
    let emel = profil.emel;
    if (profil.isAdmin) {
      if (!$('#pilih-staf').options.length) {
        const s = await api.baca('analisis_semua', { bulan });
        $('#pilih-staf').innerHTML = s.perStaf.map(x => `<option value="${esc(x.emel)}">${esc(x.nama)}</option>`).join('') || `<option value="${esc(profil.emel)}">${esc(profil.nama)}</option>`;
        $('#pilih-staf').value = profil.emel;
      }
      emel = $('#pilih-staf').value || profil.emel;
    }
    await api.swr('ind_' + emel + '_' + bulan, 'analisis_individu', { bulan, emel }, d => {
      const r = d.ringkasan || {};
      const ring = $('#ring');
      if (ring) ring.innerHTML = `<div class="kad"><div class="muted">Hadir</div><div style="font-size:22px;font-weight:700;color:var(--green)">${r.hadir || 0}</div></div><div class="kad"><div class="muted">Lewat</div><div style="font-size:22px;font-weight:700;color:var(--orange)">${r.lewat || 0}</div></div><div class="kad"><div class="muted">Di luar</div><div style="font-size:22px;font-weight:700;color:var(--accent)">${r.luar || 0}</div></div>`;
      const el = $('#rekod-ind');
      if (el) el.innerHTML = (d.rekod || []).length ? d.rekod.map(x => `<div class="baris"><div style="display:flex;justify-content:space-between"><b>${esc(x.tarikh)}</b>${chipStatus(x.status)}</div><div class="muted">${esc(x.jenis === 'Masuk' ? 'Masuk ' + x.masa : 'Keberadaan')} · Lokasi: ${esc(x.lokasi)}${x.lokasi ? ` · <a href="https://www.google.com/maps?q=${encodeURIComponent(x.lokasi)}" target="_blank" rel="noopener" style="color:var(--accent)">Peta</a>` : ''}</div></div>`).join('') : '<div class="baris muted">Tiada rekod untuk bulan ini.</div>';
    });
  }

  /* ---------- Buku Kehadiran (admin lihat semua; lain lihat diri sendiri) ---------- */
  function viewBuku() {
    $('#view').innerHTML = `
      ${tabKh('buku')}
      <h2 class="tajuk">Buku Kehadiran</h2>
      <div class="kotak"><div class="baris" style="display:flex;justify-content:space-between;align-items:center"><span>Bulan</span><input type="month" class="input" id="bulan-bk" value="${bulanIni()}" style="width:auto"></div></div>
      <div class="jadual-wrap"><table class="bk"><thead><tr><th>Bil</th><th>Tarikh</th><th>Nama</th><th>Masa</th><th>Status</th></tr></thead><tbody id="bk-tb"></tbody></table></div>
      <div class="muted">${profil.isAdmin ? 'Admin: semua staf dipaparkan.' : 'Anda hanya boleh melihat rekod sendiri.'}</div>`;
    $('#bulan-bk').onchange = () => viewBuku();
    muatBuku($('#bulan-bk').value, rekod => {
      const tb = $('#bk-tb');
      if (!tb) return;
      const senarai = rekod.slice().sort((a, b) => (a.tarikh + a.nama).localeCompare(b.tarikh + b.nama));
      tb.innerHTML = senarai.length ? senarai.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.tarikh)}</td><td>${esc(r.nama)}</td><td>${esc(r.masa)}</td><td>${chipStatus(r.status)}</td></tr>`).join('') : '<tr><td colspan="5" class="muted">Tiada rekod.</td></tr>';
    });
  }

  /* ---------- Analisis Semua (admin sahaja) ---------- */
  function viewAnalisis() {
    if (!profil.isAdmin) return;
    const bulan = (document.querySelector('#bulan-as') || {}).value || bulanIni();
    $('#view').innerHTML = `
      ${tabKh('analisis')}
      <h2 class="tajuk">Analisis Semua</h2>
      <div class="kotak"><div class="baris" style="display:flex;justify-content:space-between;align-items:center"><span>Bulan</span><input type="month" class="input" id="bulan-as" value="${bulan}" style="width:auto"></div></div>
      <div class="jadual-wrap"><table class="bk"><thead><tr><th>Nama</th><th>Jawatan</th><th>Hadir</th><th>Lewat</th><th>Luar</th><th>%</th></tr></thead><tbody id="as-tb"></tbody></table></div>`;
    $('#bulan-as').onchange = () => viewAnalisis();
    api.swr('analisis_' + bulan, 'analisis_semua', { bulan }, d => {
      const tb = $('#as-tb');
      if (!tb) return;
      tb.innerHTML = (d.perStaf || []).map(s => `<tr><td>${esc(s.nama)}</td><td>${esc(s.jawatan)}</td><td>${s.hadir}</td><td>${s.lewat}</td><td>${s.luar}</td><td>${s.peratus}%</td></tr>`).join('') || '<tr><td colspan="6" class="muted">Tiada rekod.</td></tr>';
    }).catch(e => toast(e.message));
  }

  /* ---------- Acara & Takwim (dua tab seperti SMASRA; admin boleh kemaskini) ---------- */
  let tabAcaraAktif = 'acara';
  function viewAcara(tab) {
    if (tab) tabAcaraAktif = tab;
    const t = tabAcaraAktif;
    $('#view').innerHTML = `
      <h2 class="tajuk">Acara &amp; Takwim</h2>
      <div class="tab-switch">
        <a href="#acara" class="tab-btn ${t === 'acara' ? 'active' : ''}">Acara</a>
        <a href="#takwim" class="tab-btn ${t === 'takwim' ? 'active' : ''}">Takwim Persekolahan</a>
      </div>
      ${t === 'acara' ? `
        ${profil.isAdmin ? `<div class="kad"><div class="label" style="margin-bottom:10px">Tambah / Kemaskini Acara</div>
          <div style="display:flex;flex-direction:column;gap:8px">
            <input class="input" id="e-tajuk" placeholder="Tajuk acara">
            <div class="gred"><input type="date" class="input" id="e-mula"><input type="date" class="input" id="e-tamat"></div>
            <input class="input" id="e-masa" placeholder="Masa Cth: 8.00 pagi"><input class="input" id="e-lokasi" placeholder="Lokasi">
            <textarea class="input" id="e-ket" placeholder="Keterangan" rows="2"></textarea>
            <button class="btn" id="btn-e-simpan">Simpan Acara</button></div></div>` : ''}
        <div class="label">Semua Acara</div><div class="kotak" id="senarai-acara"></div>`
      : `
        ${profil.isAdmin ? `<div class="kad"><div class="label" style="margin-bottom:10px">Tambah ke Takwim</div>
          <div style="display:flex;flex-direction:column;gap:8px">
            <div class="gred"><input type="date" class="input" id="t-tarikh"><select class="input" id="t-jenis"><option>Cuti</option><option>Peperiksaan</option><option>Aktiviti</option></select></div>
            <input class="input" id="t-tajuk" placeholder="Tajuk (Cth: Cuti Penggal 1)"><button class="btn lembut" id="btn-t-simpan">Tambah ke Takwim</button></div></div>` : ''}
        <div class="label">Takwim Persekolahan</div><div class="kotak" id="senarai-takwim"></div>`}`;
    if (profil.isAdmin) {
      const b1 = $('#btn-e-simpan'), b2 = $('#btn-t-simpan');
      if (b1) b1.onclick = simpanAcara;
      if (b2) b2.onclick = simpanTakwim;
    }
    if (t === 'acara') {
      api.swr('events', 'events', {}, d => {
        senaraiAcara = d.senarai || [];
        const el = $('#senarai-acara');
        if (el) el.innerHTML = senaraiAcara.length ? senaraiAcara.map(e => `<div class="baris" style="display:flex;justify-content:space-between;gap:8px"><div style="min-width:0"><b>${esc(e.Tajuk)}</b><div class="muted">${esc(e['Tarikh Mula'])} ${e['Tarikh Tamat'] && e['Tarikh Tamat'] !== e['Tarikh Mula'] ? '– ' + esc(e['Tarikh Tamat']) : ''} · ${esc(e.Masa || '')} · ${esc(e.Lokasi || '')}</div></div>${profil.isAdmin ? `<button class="link-kembang" data-padam-e="${esc(e.ID)}" style="color:var(--red)">Padam</button>` : ''}</div>`).join('') : '<div class="baris muted">Tiada acara.</div>';
        el && el.querySelectorAll('[data-padam-e]').forEach(b => b.onclick = () => padam('event_padam', { id: b.dataset.padamE }));
      }).catch(() => {});
    } else {
      api.swr('takwim', 'takwim', {}, d => {
        const el = $('#senarai-takwim');
        const s = d.senarai || [];
        if (el) el.innerHTML = s.length ? s.map(x => `<div class="baris" style="display:flex;justify-content:space-between;align-items:center;gap:8px"><div style="min-width:0"><b>${esc(x.Tarikh)}</b> · ${esc(x.Jenis)}<div class="muted">${esc(x.Tajuk)}</div></div>${profil.isAdmin && x.ID ? `<button class="link-kembang" data-padam-t="${esc(x.ID)}" style="color:var(--red)">Padam</button>` : ''}</div>`).join('') : '<div class="baris muted">Tiada takwim.</div>';
        el && el.querySelectorAll('[data-padam-t]').forEach(b => b.onclick = () => padam('takwim_padam', { id: b.dataset.padamT }));
      }).catch(() => {});
    }
  }

  async function simpanAcara() {
    const ev = { tajuk: $('#e-tajuk').value.trim(), tarikhMula: $('#e-mula').value, tarikhTamat: $('#e-tamat').value || $('#e-mula').value, masa: $('#e-masa').value.trim(), lokasi: $('#e-lokasi').value.trim(), keterangan: $('#e-ket').value.trim() };
    if (!ev.tajuk || !ev.tarikhMula) return toast('Tajuk dan tarikh mula wajib diisi.');
    try { await api.tulis('event_simpan', { event: ev }); toast('Acara disimpan.'); api.kosongkanCache(); viewAcara(tabAcaraAktif); } catch (e) { toast(e.message); }
  }

  async function simpanTakwim() {
    const item = { tarikh: $('#t-tarikh').value, jenis: $('#t-jenis').value, tajuk: $('#t-tajuk').value.trim() };
    if (!item.tarikh || !item.tajuk) return toast('Tarikh dan tajuk wajib diisi.');
    try { await api.tulis('takwim_simpan', { item }); toast('Takwim ditambah.'); api.kosongkanCache(); viewAcara(tabAcaraAktif); } catch (e) { toast(e.message); }
  }

  async function padam(action, body) {
    if (!confirm('Padam rekod ini?')) return;
    try { await api.tulis(action, body); toast('Dipadam.'); api.kosongkanCache(); viewAcara(tabAcaraAktif); } catch (e) { toast(e.message); }
  }

  /* ---------- Profil, tema & banner (admin muat naik) ---------- */
  function viewProfil() {
    const tema = localStorage.getItem('eh_theme') || 'light';
    $('#view').innerHTML = `
      <h2 class="tajuk">Profil</h2>
      <div class="kad" style="display:flex;gap:12px;align-items:center">
        <div class="tarikh-kotak" style="background:var(--field)"><b>${esc((profil.nama || '?').charAt(0))}</b></div>
        <div style="min-width:0"><div style="font-size:17px;font-weight:600">${esc(profil.nama)}</div><div class="muted">${esc(profil.jawatan || '')} · ${esc(profil.emel)}</div></div>
      </div>
      <div class="label">Tema</div>
      <div class="kotak">
        ${[['light', 'Cerah', 'Apple, latar putih'], ['dark', 'Gelap', 'Apple, latar hitam'], ['purple', 'Gardien Purple', 'Ungu, warna lencana']].map(([v, n, d]) =>
          `<label class="baris" style="display:flex;justify-content:space-between;align-items:center;cursor:pointer"><div><b>${n}</b><div class="muted">${d}</div></div><input type="radio" name="tema" value="${v}" ${tema === v ? 'checked' : ''}></label>`).join('')}
      </div>
      ${profil.isAdmin ? `<div class="label">Banner Sekolah (3:1)</div>
      <div class="kad"><div id="senarai-banner" class="muted">Memuatkan…</div>
        <div style="margin-top:10px"><input type="file" id="fail-banner" accept="image/*" class="input"></div>
        <div class="muted" style="margin-top:6px">Saiz disyorkan 1500×500 px, maksimum 2MB. Jika tiada banner, ruangan banner disembunyikan.</div>
      </div>` : ''}
      <button class="btn bahaya" id="btn-keluar2">Log Keluar</button>`;
    document.querySelectorAll('input[name=tema]').forEach(r => r.onchange = () => pasangTema(r.value));
    $('#btn-keluar2').onclick = logKeluar;
    if (profil.isAdmin) {
      $('#fail-banner').onchange = muatNaikBanner;
      api.swr('banner', 'banner', {}, d => senaraiBannerAdmin(d.senarai || [])).catch(() => {});
    }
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
      const r = await api.tulis('banner_muat_naik', { base64, mime: f.type, nama: f.name });
      api.kosongkanCache();
      senaraiBannerAdmin(r.senarai);
      toast('Banner dimuat naik.');
    } catch (e) { toast(e.message); }
  }

  /* ---------- Permulaan ---------- */
  document.addEventListener('DOMContentLoaded', () => {
    $('#login-logo').onerror = () => { $('#login-logo').style.display = 'none'; };
    initGsi();
    const simpanan = localStorage.getItem('eh_profil');
    if (api.getToken() && !api.tokenTamat(api.getToken()) && simpanan) {
      tunjukApp(JSON.parse(simpanan)); // papar serta-merta dari cache
      masuk();                          // kemas kini staf/profil dari DatabaseStaff
    } else if (api.getToken()) {
      api.setToken('');
    }
  });
})();
