/* e-Hudur — Event: kalendar bulanan (ikut SMASRA), legenda kategori, Kemaskini Cuti (admin), tambah Event/Cuti (admin).
   Bergantung kepada window.ehCtx yang didedahkan oleh app.js. */
(function () {
  const ctx = () => window.ehCtx;
  const $ = id => document.getElementById(id);
  const esc = s => ctx().esc(s);
  const pad = n => String(n).padStart(2, '0');
  const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

  // Kategori Event (warna Apple) — nilai lajur "Kategori" dalam Sheet Event
  const KATEGORI = [
    ['Pengurusan', '#007AFF'], ['Pentadbiran', '#5856D6'], ['Kurikulum', '#34C759'],
    ['Pengurusan Ting.6', '#32ADE6'], ['HEM', '#FF9500'], ['Kokurikulum', '#AF52DE'],
    ['Cuti Umum', '#FF3B30'], ['Cuti Sekolah', '#FFCC00']
  ];
  const WARNA = Object.fromEntries(KATEGORI);
  const WARNA_LAIN = '#8E8E93';
  const JENIS_CUTI = ['Cuti Sekolah', 'Cuti Umum'];
  const HARI = ['Ahd', 'Isn', 'Sel', 'Rab', 'Kha', 'Jum', 'Sab'];

  let kalBulan = null;        // 'YYYY-MM' dipaparkan
  let kalDipilih = null;      // 'YYYY-MM-DD' hari dipilih untuk senarai
  let senaraiEvent = [];
  let senaraiTakwim = [];

  /* ---------- Modal ringkas (bottom sheet) ---------- */
  function modal(html) {
    let o = $('ev-modal');
    if (!o) {
      o = document.createElement('div');
      o.id = 'ev-modal';
      o.className = 'eh-modal';
      o.onclick = e => { if (e.target === o) tutup(); };
      document.body.appendChild(o);
    }
    o.innerHTML = `<div class="eh-sheet">${html}</div>`;
    o.querySelector('[data-tutup]').onclick = tutup;
    o.classList.add('buka');
    return o;
  }
  function tutup() { const o = $('ev-modal'); if (o) o.classList.remove('buka'); }

  /* ---------- Data & pemetaan ---------- */
  function hariDalamJulat(iso, mula, tamat) {
    return !!mula && iso >= mula && iso <= (tamat || mula);
  }

  function itemPada(iso) {
    const ev = senaraiEvent.filter(e => hariDalamJulat(iso, e['Tarikh Mula'], e['Tarikh Tamat']))
      .map(e => ({ jenis: 'event', tajuk: e.Tajuk, masa: e.Masa, lokasi: e.Lokasi, kategori: e.Kategori || '', id: e.ID }));
    const tk = senaraiTakwim.filter(x => x.Tarikh === iso)
      .map(x => ({ jenis: 'takwim', tajuk: x.Tajuk, kategori: x.Jenis, id: x.ID }));
    return ev.concat(tk);
  }

  function warnaItem(it) { return WARNA[it.kategori] || WARNA_LAIN; }

  /* ---------- Kalendar ---------- */
  function kalendar() {
    const p = ctx().profil;
    if (!kalBulan) kalBulan = ctx().bulanIni();
    if (!kalDipilih) kalDipilih = ctx().hariIni();
    const [y, m] = kalBulan.split('-').map(Number);
    const hariBulan = new Date(y, m, 0).getDate();
    const offset = new Date(y, m - 1, 1).getDay();
    const iniIso = ctx().hariIni();

    const sel = [];
    for (let i = 0; i < offset; i++) sel.push('<div class="kal-sel luar"></div>');
    for (let d = 1; d <= hariBulan; d++) {
      const iso = ymd(y, m, d);
      const titik = itemPada(iso).slice(0, 4).map(it => `<i style="background:${warnaItem(it)}"></i>`).join('');
      sel.push(`<button type="button" class="kal-sel ${iso === iniIso ? 'hari-ini' : ''} ${iso === kalDipilih ? 'dipilih' : ''}" data-d="${iso}">
        <span class="no">${d}</span><span class="titik-wrap">${titik}</span></button>`);
    }
    while (sel.length % 7) sel.push('<div class="kal-sel luar"></div>');

    $('view').innerHTML = `
      <div class="kal-head">
        <h2>Kalendar Event</h2>
        <div class="kal-nav">
          <button type="button" id="kal-prev" aria-label="Bulan sebelum">‹</button>
          <span class="muted" id="kal-bulan" style="min-width:86px;text-align:center;font-weight:600;color:var(--text)">${ctx().BULAN_PENUH[m - 1]} ${y}</span>
          <button type="button" id="kal-next" aria-label="Bulan seterusnya">›</button>
        </div>
      </div>
      <div class="legenda">${KATEGORI.map(([n, w]) => `<span><i class="titik-kat" style="background:${w}"></i>${esc(n)}</span>`).join('')}</div>
      ${p.isAdmin ? `<button class="btn lembut" id="kal-cuti" type="button">Kemaskini Cuti</button>` : ''}
      <div class="kal-grid" id="kal-grid">${HARI.map(h => `<div class="kal-hari">${h}</div>`).join('')}${sel.join('')}</div>
      <div class="label">${kalDipilih === iniIso ? 'Hari ini' : esc(kalDipilih)}</div>
      <div class="kal-senarai" id="kal-senarai"></div>
      ${p.isAdmin ? `<button class="fab" id="kal-fab" type="button" aria-label="Tambah">+</button>` : ''}`;

    $('kal-prev').onclick = () => tukarBulan(-1);
    $('kal-next').onclick = () => tukarBulan(1);
    document.querySelectorAll('#kal-grid [data-d]').forEach(b => b.onclick = () => { kalDipilih = b.dataset.d; kalendar(); });
    if (p.isAdmin) {
      $('kal-cuti').onclick = kemaskiniCuti;
      $('kal-fab').onclick = () => bukaTambah(kalDipilih);
    }
    paparSenarai();
    muatData();
  }

  function tukarBulan(n) {
    const [y, m] = kalBulan.split('-').map(Number);
    const d = new Date(y, m - 1 + n, 1);
    kalBulan = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    kalDipilih = `${kalBulan}-01`;
    kalendar();
  }

  function paparSenarai() {
    const el = $('kal-senarai');
    if (!el) return;
    const senarai = itemPada(kalDipilih);
    const p = ctx().profil;
    el.innerHTML = senarai.length ? senarai.map(it => `
      <div class="kal-item">
        <span class="bar" style="background:${warnaItem(it)}"></span>
        <div class="teks"><b>${esc(it.tajuk)}</b>
          <div class="muted">${esc(it.kategori)}${it.masa ? ' · ' + esc(it.masa) : ''}${it.lokasi ? ' · ' + esc(it.lokasi) : ''}</div></div>
        ${p.isAdmin ? `<button class="link-kembang" type="button" data-padam="${esc(it.id)}" data-jenis="${it.jenis}" style="color:var(--red)">Padam</button>` : ''}
      </div>`).join('') : '<div class="kal-item muted">Tiada acara atau cuti pada tarikh ini.</div>';
    el.querySelectorAll('[data-padam]').forEach(b => b.onclick = () => padam(b.dataset.jenis, b.dataset.padam));
  }

  function muatData() {
    const bulan = kalBulan;
    ctx().api.swr('events', 'events', {}, d => { senaraiEvent = d.senarai || []; kemasKiniKalendar(bulan); }).catch(() => {});
    ctx().api.swr('takwim', 'takwim', {}, d => { senaraiTakwim = d.senarai || []; kemasKiniKalendar(bulan); }).catch(() => {});
  }

  // Kemas kini titik dan senarai tanpa menghasilkan semula seluruh halaman
  function kemasKiniKalendar(bulan) {
    if (bulan !== kalBulan || !$('kal-grid')) return;
    document.querySelectorAll('#kal-grid [data-d]').forEach(b => {
      const iso = b.dataset.d;
      b.querySelector('.titik-wrap').innerHTML = itemPada(iso).slice(0, 4).map(it => `<i style="background:${warnaItem(it)}"></i>`).join('');
    });
    paparSenarai();
  }

  /* ---------- Kemaskini Cuti (admin): tarik cuti umum dari API kalendar Malaysia ---------- */
  async function kemaskiniCuti() {
    const btn = $('kal-cuti');
    btn.disabled = true;
    btn.textContent = 'Mengemas kini…';
    try {
      const r = await ctx().api.tulis('cuti_kemaskini');
      ctx().api.kosongkanCache();
      ctx().toast(`Cuti dikemas kini: ${r.baru} baharu, ${r.dikemaskini} dikemas kini (${r.tahun.join(', ')}).`);
      await ctx().api.swr('takwim', 'takwim', {}, d => { senaraiTakwim = d.senarai || []; kemasKiniKalendar(kalBulan); });
    } catch (e) {
      ctx().toast(e.message);
    } finally {
      if ($('kal-cuti')) { $('kal-cuti').disabled = false; $('kal-cuti').textContent = 'Kemaskini Cuti'; }
    }
  }

  /* ---------- Tambah Event atau Cuti (admin, butang +) ---------- */
  function bukaTambah(iso) {
    const pilihan = KATEGORI.map(([n]) => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
    modal(`
      <div class="eh-sheet-head"><b>Tambah ke Kalendar</b><button class="eh-x" data-tutup type="button">✕</button></div>
      <div class="eh-label">Jenis</div>
      <select class="input" id="ke-jenis"><option value="Event">Event</option>${JENIS_CUTI.map(j => `<option value="${j}">${j}</option>`).join('')}</select>
      <input class="input" id="ke-tajuk" placeholder="Tajuk">
      <div class="gred">
        <label class="eh-field"><span class="eh-label">Tarikh mula</span><input type="date" class="input" id="ke-mula" value="${iso}"></label>
        <label class="eh-field"><span class="eh-label">Tarikh tamat</span><input type="date" class="input" id="ke-tamat" value="${iso}"></label>
      </div>
      <div id="ke-event">
        <select class="input" id="ke-kategori">${pilihan}</select>
        <input class="input" id="ke-masa" placeholder="Masa (cth: 8.00 pagi)">
        <input class="input" id="ke-lokasi" placeholder="Lokasi">
        <textarea class="input" id="ke-ket" rows="2" placeholder="Keterangan"></textarea>
      </div>
      <div class="eh-err" id="ke-err"></div>
      <button class="btn" id="ke-simpan" type="button">Simpan</button>`);
    const tukarJenis = () => { $('ke-event').hidden = $('ke-jenis').value !== 'Event'; };
    $('ke-jenis').onchange = tukarJenis;
    tukarJenis();
    $('ke-simpan').onclick = simpanTambah;
  }

  function julatHari(mula, tamat) {
    const senarai = [];
    for (let d = new Date(mula + 'T00:00:00'); senarai.length < 62; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
      const iso = ymd(d.getFullYear(), d.getMonth() + 1, d.getDate());
      if (iso > tamat) break;
      senarai.push(iso);
    }
    return senarai;
  }

  async function simpanTambah() {
    const jenis = $('ke-jenis').value;
    const tajuk = $('ke-tajuk').value.trim();
    const mula = $('ke-mula').value, tamat = $('ke-tamat').value || mula;
    const err = m => { $('ke-err').textContent = m; };
    err('');
    if (!tajuk || !mula) return err('Tajuk dan tarikh mula wajib diisi.');
    if (tamat < mula) return err('Tarikh tamat mesti sama atau selepas tarikh mula.');
    const btn = $('ke-simpan');
    btn.disabled = true;
    try {
      if (jenis === 'Event') {
        await ctx().api.tulis('event_simpan', { event: {
          tajuk, tarikhMula: mula, tarikhTamat: tamat, masa: $('ke-masa').value.trim(),
          lokasi: $('ke-lokasi').value.trim(), keterangan: $('ke-ket').value.trim(), kategori: $('ke-kategori').value
        } });
      } else {
        const hari = julatHari(mula, tamat);
        if (!hari.length) throw new Error('Julat tarikh tidak sah.');
        for (const iso of hari) await ctx().api.tulis('takwim_simpan', { item: { tarikh: iso, jenis, tajuk } });
      }
      tutup();
      ctx().api.kosongkanCache();
      ctx().toast('Disimpan.');
      kalendar();
    } catch (e) { err(e.message); btn.disabled = false; }
  }

  async function padam(jenis, id) {
    if (!confirm('Padam rekod ini?')) return;
    try {
      await ctx().api.tulis(jenis === 'event' ? 'event_padam' : 'takwim_padam', { id });
      ctx().api.kosongkanCache();
      ctx().toast('Dipadam.');
      kalendar();
    } catch (e) { ctx().toast(e.message); }
  }

  window.ehEvent = { kalendar };
})();
