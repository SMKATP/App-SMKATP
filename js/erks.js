/* e-Hudur — eRKS (ikut SMASRA): tab e-Hudur (Kehadiran & Keberadaan), Buku Kehadiran, admin key-in H/L/T.
   Bergantung kepada window.ehCtx yang didedahkan oleh app.js. */
(function () {
  const ctx = () => window.ehCtx;
  const BULAN = ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'];
  const TUJUAN = ['Cuti Rehat', 'Cuti Rehat Khas', 'Cuti Sakit', 'Cuti Tanpa Rekod', 'Urusan Rasmi',
    'Temu Janji Klinik/Hospital', 'Kebenaran Meninggalkan Pejabat', 'Lain-lain'];
  const PER_MUKA = 30;
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const esc = s => ctx().esc(s);
  const $ = id => document.getElementById(id);
  const badge = (t, k) => `<span class="eh-badge eh-${k}">${esc(t)}</span>`;

  let peta = null;          // peta modal semasa
  let kaState = {};         // key-in admin: emel -> 'H' | 'L' | 'T'
  let bukuState = { y: new Date().getFullYear(), m: new Date().getMonth() + 1, tarikh: '', data: null, pageIdx: 0 };

  function fmtAmPm(hhmm) {
    if (!hhmm || hhmm === '-') return '-';
    const [h, m] = String(hhmm).split(':').map(Number);
    return `${(h % 12) || 12}:${pad(m)} ${h >= 12 ? 'PM' : 'AM'}`;
  }
  function catatanInfo(r) { try { return JSON.parse(r.catatan) || {}; } catch (e) { return {}; } }

  /* ---------- Modal ---------- */
  function modal(html) {
    let o = $('eh-modal');
    if (!o) {
      o = document.createElement('div');
      o.id = 'eh-modal';
      o.className = 'eh-modal';
      o.onclick = e => { if (e.target === o) tutup(); };
      document.body.appendChild(o);
    }
    o.innerHTML = `<div class="eh-sheet">${html}</div>`;
    o.querySelector('[data-tutup]').onclick = tutup;
    o.classList.add('buka');
    return o;
  }
  function tutup() {
    const o = $('eh-modal');
    if (o) o.classList.remove('buka');
    if (peta) { peta.map.remove(); peta = null; }
  }
  function petaRingkas(elId, l, onSeret) {
    if (!window.L || !$(elId)) return null;
    const map = L.map(elId, { attributionControl: false }).setView([l.lat, l.lng], 16);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(map);
    const marker = L.marker([l.lat, l.lng], { draggable: !!onSeret }).addTo(map);
    if (onSeret) marker.on('dragend', () => { const p = marker.getLatLng(); onSeret({ lat: p.lat, lng: p.lng }); });
    return { map, marker };
  }

  /* ---------- Kehadiran (Masa Masuk / Masa Keluar, lokasi GPS dikunci) ---------- */
  async function bukaKehadiran() {
    const now = new Date();
    modal(`
      <div class="eh-sheet-head"><b>Kehadiran</b><button class="eh-x" data-tutup type="button">✕</button></div>
      <div class="eh-muted">Masa sekarang: ${fmtAmPm(`${pad(now.getHours())}:${pad(now.getMinutes())}`)}</div>
      <div class="tab-switch" id="eh-tujuan">
        <button type="button" class="tab-btn active" data-t="Masa Masuk">Masa Masuk</button>
        <button type="button" class="tab-btn" data-t="Masa Keluar">Masa Keluar</button>
      </div>
      <div class="eh-label">Lokasi GPS (dikunci)</div>
      <input class="input" id="eh-kh-lok" value="Mendapatkan lokasi…" readonly>
      <div id="eh-peta" class="peta-kecil"></div>
      <div class="eh-err" id="eh-err"></div>
      <button class="btn" id="eh-hantar" type="button">Hantar Rekod</button>`);
    let tujuan = 'Masa Masuk';
    document.querySelectorAll('#eh-tujuan [data-t]').forEach(b => b.onclick = () => {
      tujuan = b.dataset.t;
      document.querySelectorAll('#eh-tujuan [data-t]').forEach(x => x.classList.toggle('active', x === b));
    });
    try {
      const l = await ctx().dapatkanLokasi();
      $('eh-kh-lok').value = ctx().fmtLatLng(l);
      peta = petaRingkas('eh-peta', l, null);
    } catch (e) { $('eh-kh-lok').value = e.message; }

    $('eh-hantar').onclick = async () => {
      const btn = $('eh-hantar');
      btn.disabled = true;
      try {
        const l = await ctx().dapatkanLokasi(); // GPS segar setiap kali hantar
        const r = await ctx().api.tulis('rekod_masuk', { tujuan, lat: l.lat, lng: l.lng });
        ctx().toast(`Berjaya: ${tujuan} · ${r.rekod.masa}${r.rekod.status ? ' (' + r.rekod.status + ')' : ''}`);
        tutup();
        ctx().route();
      } catch (e) {
        $('eh-err').textContent = e.message;
        btn.disabled = false;
      }
    };
  }

  /* ---------- Keberadaan (lokasi boleh diubah: seret penanda atau taip lat, lng) ---------- */
  async function bukaKeberadaan() {
    const t = ymd(new Date());
    modal(`
      <div class="eh-sheet-head"><b>Keberadaan</b><button class="eh-x" data-tutup type="button">✕</button></div>
      <div class="eh-label">Tujuan</div>
      <select class="input" id="eh-k-tujuan"><option value="">Pilih tujuan</option>${TUJUAN.map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join('')}</select>
      <div class="gred">
        <label class="eh-field"><span class="eh-label">Tarikh mula</span><input type="date" class="input" id="eh-k-mula" value="${t}"></label>
        <label class="eh-field"><span class="eh-label">Tarikh tamat</span><input type="date" class="input" id="eh-k-tamat" value="${t}"></label>
      </div>
      <div class="gred">
        <label class="eh-field"><span class="eh-label">Masa mula (pilihan)</span><input type="time" class="input" id="eh-k-mm"></label>
        <label class="eh-field"><span class="eh-label">Masa tamat (pilihan)</span><input type="time" class="input" id="eh-k-mt"></label>
      </div>
      <input class="input" id="eh-k-perkara" placeholder="Perkara (cth: Mesyuarat LPK)">
      <input class="input" id="eh-k-tempat" placeholder="Tempat">
      <div class="eh-label">Lokasi (lat, lng) · seret penanda untuk ubah</div>
      <input class="input" id="eh-k-lok" placeholder="2.436600, 102.239900">
      <div id="eh-peta" class="peta-kecil"></div>
      <div class="eh-err" id="eh-err"></div>
      <button class="btn" id="eh-k-hantar" type="button">Hantar Rekod</button>`);

    let kl = null;
    const setLok = l => {
      kl = l;
      $('eh-k-lok').value = ctx().fmtLatLng(l);
      if (peta) { peta.map.setView([l.lat, l.lng], 16); peta.marker.setLatLng([l.lat, l.lng]); }
    };
    $('eh-k-lok').onchange = () => { const l = ctx().lokasiDari($('eh-k-lok').value); if (l) setLok(l); else ctx().toast('Format lokasi: lat, lng'); };
    try {
      const l = await ctx().dapatkanLokasi();
      kl = l;
      $('eh-k-lok').value = ctx().fmtLatLng(l);
      peta = petaRingkas('eh-peta', l, d => setLok(d));
    } catch (e) { ctx().toast(e.message); }

    $('eh-k-hantar').onclick = async () => {
      const err = msg => { $('eh-err').textContent = msg; };
      err('');
      const tujuan = $('eh-k-tujuan').value;
      const mula = $('eh-k-mula').value, tamat = $('eh-k-tamat').value || mula;
      if (!tujuan || !mula) return err('Sila lengkapkan tujuan dan tarikh mula.');
      if (tamat < mula) return err('Tarikh tamat mesti sama atau selepas tarikh mula.');
      const l = kl || ctx().lokasiDari($('eh-k-lok').value);
      if (!l) return err('Lokasi tidak sah. Guna format: lat, lng');
      const btn = $('eh-k-hantar');
      btn.disabled = true;
      try {
        await ctx().api.tulis('keberadaan_simpan', {
          tujuan, perkara: $('eh-k-perkara').value.trim(), tempat: $('eh-k-tempat').value.trim(),
          tarikhMula: mula, tarikhTamat: tamat, masaMula: $('eh-k-mm').value, masaTamat: $('eh-k-mt').value,
          lat: l.lat, lng: l.lng
        });
        ctx().toast('Keberadaan direkodkan.');
        tutup();
        ctx().route();
      } catch (e) { err(e.message); btn.disabled = false; }
    };
  }

  /* ---------- Halaman e-Hudur (tab pertama) ---------- */
  function kadOpsyen(id, tajuk, sub, ikon) {
    return `<button type="button" class="eh-opsyen" data-buka="${id}">
      <span class="eh-ikon">${ikon}</span>
      <span class="eh-opsyen-teks"><b>${tajuk}</b><span class="eh-muted">${sub}</span></span>
      <span class="eh-chev">›</span></button>`;
  }

  function kehadiran() {
    const p = ctx().profil;
    const bulan = ctx().bulanIni();
    $('view').innerHTML = `
      ${ctx().tabKh('kehadiran')}
      <h2 class="tajuk">e-Hudur</h2>
      ${kadOpsyen('kh', 'KEHADIRAN', 'Rekod masa masuk / keluar + lokasi GPS', '✓')}
      ${kadOpsyen('kb', 'KEBERADAAN', 'Cuti / urusan rasmi / keluar pejabat', '⌖')}
      ${p.isAdmin ? `
        <div class="label" style="margin-top:14px">Key-in Admin · Guru &amp; Staf</div>
        <div class="kotak">
          <div class="baris eh-baris-tarikh"><span>Tarikh</span><input type="date" class="input" id="ka-tarikh" value="${ctx().hariIni()}" style="width:auto"></div>
          <div id="ka-senarai"><div class="baris muted">Memuatkan staf…</div></div>
        </div>
        <button class="btn" id="btn-ka" type="button" style="margin-top:8px">Simpan Key-in</button>` : ''}
      <div class="label" style="margin-top:14px">Rekod Bulan Ini</div>
      <div class="kotak" id="rekod-saya"><div class="baris muted">Memuatkan…</div></div>`;

    document.querySelectorAll('[data-buka]').forEach(b => b.onclick = () => (b.dataset.buka === 'kh' ? bukaKehadiran() : bukaKeberadaan()));

    ctx().api.swr('buku_' + bulan, 'buku', { bulan }, d => {
      const el = $('rekod-saya');
      if (el) {
        const saya = (d.rekod || []).filter(r => r.emel === p.emel && r.jenis !== '').slice().reverse();
        el.innerHTML = saya.length ? saya.map(r => {
          const info = catatanInfo(r);
          const kanan = r.jenis === 'Keberadaan'
            ? badge(info.tujuan || 'Keberadaan', 'rekod') + ` ${esc(info.perkara || '')}`
            : (r.status ? badge(r.status, r.status === 'Lewat' ? 'lewat' : 'tepat') : '');
          return `<div class="baris"><div style="display:flex;justify-content:space-between;align-items:center;gap:6px"><b>${esc(r.tarikh)}${r.tarikhTamat && r.tarikhTamat !== r.tarikh ? ' – ' + esc(r.tarikhTamat) : ''}</b>${kanan}</div><div class="muted">${esc(r.jenis)} · ${esc(r.masa || '-')} · ${esc(r.lokasi)}</div></div>`;
        }).join('') : '<div class="baris muted">Tiada rekod.</div>';
      }
    }).catch(() => {});

    if (p.isAdmin) initKeyIn();
  }

  /* Key-in admin H/L/T — senarai staf dari roster Buku (ikut skop pentadbir) */
  function initKeyIn() {
    $('ka-tarikh').onchange = muatKeyIn;
    $('btn-ka').onclick = simpanKeyIn;
    muatKeyIn();
  }
  function muatKeyIn() {
    const tarikh = $('ka-tarikh').value || ctx().hariIni();
    const bulan = tarikh.slice(0, 7);
    ctx().api.swr('buku_' + bulan, 'buku', { bulan }, d => {
      kaState = {};
      (d.rekod || []).filter(r => r.tarikh === tarikh && r.jenis === 'Masuk' && r.status)
        .forEach(r => { kaState[r.emel] = r.status === 'Lewat' ? 'L' : 'H'; });
      paparKeyIn(d.roster || []);
    }).catch(e => ctx().toast(e.message));
  }
  function paparKeyIn(staf) {
    const el = $('ka-senarai');
    if (!el) return;
    el.innerHTML = staf.map(s => `
      <div class="baris eh-baris-staf">
        <div style="min-width:0"><b>${esc(s.nama)}</b><div class="muted">${esc(s.jawatan)}</div></div>
        <div class="seg">${['H', 'L', 'T'].map(k => `<button type="button" class="${kaState[s.emel] === k ? 'aktif' : ''}" data-emel="${esc(s.emel)}" data-kod="${k}">${k}</button>`).join('')}</div>
      </div>`).join('') || '<div class="baris muted">Tiada staf.</div>';
    el.querySelectorAll('[data-emel]').forEach(b => b.onclick = () => {
      const e = b.dataset.emel, k = b.dataset.kod;
      kaState[e] = kaState[e] === k ? '' : k;
      paparKeyIn(staf);
    });
  }
  async function simpanKeyIn() {
    const tarikh = $('ka-tarikh').value;
    const items = Object.keys(kaState).filter(e => kaState[e]).map(e => ({ emel: e, status: kaState[e] }));
    if (!tarikh) return ctx().toast('Sila pilih tarikh.');
    if (!items.length) return ctx().toast('Pilih H, L atau T untuk sekurang-kurangnya seorang staf.');
    const btn = $('btn-ka');
    btn.disabled = true;
    try {
      const l = await ctx().dapatkanLokasi();
      const r = await ctx().api.tulis('kehadiran_kemas_kini', { tarikh, items, lat: l.lat, lng: l.lng });
      ctx().api.kosongkanCache();
      ctx().toast(`Key-in disimpan: ${r.jumlah} rekod.`);
    } catch (e) { ctx().toast(e.message); } finally { btn.disabled = false; }
  }

  /* ---------- Buku Kehadiran (ikut SMASRA: 30 staf setiap muka, tarikh & status seperti dbCrossRefDay) ---------- */
  function petaBuku(rekod, bulan) {
    const masuk = new Map(), keber = new Map();
    rekod.forEach(r => {
      if (r.jenis === 'Masuk') {
        if (r.tarikh.slice(0, 7) === bulan) masuk.set(r.emel + '|' + r.tarikh, r);
      } else if (r.jenis === 'Keberadaan') {
        const info = catatanInfo(r);
        const a = new Date(r.tarikh + 'T00:00:00'), z = new Date((r.tarikhTamat || r.tarikh) + 'T00:00:00');
        for (let d = a; d <= z; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
          const k = ymd(d);
          if (k.slice(0, 7) === bulan) keber.set(r.emel + '|' + k, info);
        }
      }
    });
    return { masuk, keber };
  }

  function silangRujuk(emel, dk, maps) {
    const m = maps.masuk.get(emel + '|' + dk) || null;
    const k = maps.keber.get(emel + '|' + dk) || null;
    if (m) {
      let catatan = m.status === 'Lewat' ? badge('LEWAT', 'lewat') : badge('TEPAT MASA', 'tepat');
      if (k) {
        catatan += ` ${badge(k.tujuan || 'Keberadaan', 'rekod')} ${esc(k.perkara || '')}`;
        if (k.masaMula || k.masaTamat) catatan += ` <span class="eh-muted">(${fmtAmPm(k.masaMula)} – ${fmtAmPm(k.masaTamat)})</span>`;
      }
      return { masa: fmtAmPm(m.masa), catatan };
    }
    if (k) {
      return {
        masa: k.masaMula ? fmtAmPm(k.masaMula) : '-',
        catatan: badge('REKOD KEBERADAAN', 'rekod') + ` <b>[${esc(k.tujuan || '')}]</b> ${esc(k.perkara || '')}`
      };
    }
    return { masa: '-', catatan: badge('TIDAK / BELUM MENGISI eRKS', 'belum') };
  }

  function susunRoster(list) {
    // Anggota sokongan (jawatan ada "PEMBANTU") diletak selepas guru/pentadbir — sama seperti SMASRA
    return list.slice().sort((a, b) => {
      const as = String(a.jawatan || '').toUpperCase().indexOf('PEMBANTU') !== -1;
      const bs = String(b.jawatan || '').toUpperCase().indexOf('PEMBANTU') !== -1;
      return as === bs ? 0 : (as ? 1 : -1);
    });
  }

  function bangunMuka(d) {
    const bulan = d.bulan;
    const maps = petaBuku(d.rekod || [], bulan);
    const roster = susunRoster(d.roster || []);
    const tahun = +bulan.slice(0, 4), bln = +bulan.slice(5, 7);
    const senaraiTarikh = bukuState.tarikh
      ? [bukuState.tarikh]
      : Array.from({ length: new Date(tahun, bln, 0).getDate() }, (_, i) => `${bulan}-${pad(i + 1)}`);
    const muka = [];
    senaraiTarikh.forEach(dk => {
      const bahagian = roster.length ? [] : [[]];
      for (let i = 0; i < roster.length; i += PER_MUKA) bahagian.push(roster.slice(i, i + PER_MUKA));
      const bilangan = bahagian.length;
      (bahagian.length ? bahagian : [[]]).forEach((ch, idx) => muka.push({ dk, ch, idx, jumlah: bilangan, mula: idx * PER_MUKA + 1, maps }));
    });
    return muka;
  }

  function paparBuku() {
    const muka = bukuState.data ? bangunMuka(bukuState.data) : [];
    const el = $('bk-kandungan');
    if (!el) return;
    if (!muka.length) {
      el.innerHTML = '<div class="baris muted">Tiada data untuk tempoh ini.</div>';
      $('bk-kira').textContent = '';
      return;
    }
    if (bukuState.pageIdx >= muka.length) bukuState.pageIdx = muka.length - 1;
    const p = muka[bukuState.pageIdx];
    const [yy, mm, dd] = p.dk.split('-');
    const label = `${+dd} ${BULAN[+mm - 1]} ${yy}` + (p.jumlah > 1 ? ` · Muka ${p.idx + 1}/${p.jumlah}` : '');
    const baris = p.ch.map((s, i) => {
      const r = silangRujuk(s.emel, p.dk, p.maps);
      return `<tr><td>${pad(p.mula + i)}</td><td class="bk-nama">${esc(s.nama)}</td><td>${esc(s.jawatan)}</td><td>${esc(r.masa)}</td><td>${r.catatan}</td></tr>`;
    }).join('');
    el.innerHTML = `
      <div class="eh-muka-label">${label}</div>
      <div class="jadual-wrap"><table class="bk"><thead><tr><th>Bil</th><th>Nama</th><th>Jawatan</th><th>Masa</th><th>Catatan</th></tr></thead>
        <tbody>${baris || '<tr><td colspan="5" class="muted">Tiada staf.</td></tr>'}</tbody></table></div>`;
    $('bk-kira').textContent = `${bukuState.pageIdx + 1} / ${muka.length}`;
    $('bk-prev').disabled = bukuState.pageIdx === 0;
    $('bk-next').disabled = bukuState.pageIdx >= muka.length - 1;
  }

  function buku() {
    const y = new Date().getFullYear();
    const opsiTahun = [y - 1, y, y + 1].map(v => `<option value="${v}" ${v === bukuState.y ? 'selected' : ''}>${v}</option>`).join('');
    const opsiBulan = BULAN.map((b, i) => `<option value="${i + 1}" ${i + 1 === bukuState.m ? 'selected' : ''}>${b}</option>`).join('');
    $('view').innerHTML = `
      ${ctx().tabKh('buku')}
      <h2 class="tajuk">Buku Kehadiran</h2>
      <div class="kotak">
        <div class="baris eh-baris-tapis">
          <select class="input" id="bk-tahun">${opsiTahun}</select>
          <select class="input" id="bk-bulan">${opsiBulan}</select>
          <input type="date" class="input" id="bk-tarikh" value="${bukuState.tarikh}">
        </div>
        <div class="baris muted">${ctx().profil.isAdmin ? 'Admin: semua staf dipaparkan.' : 'Anda hanya boleh melihat rekod sendiri.'}</div>
      </div>
      <div class="eh-muka-nav">
        <button class="btn lembut" id="bk-prev" type="button">‹ Sebelum</button>
        <span id="bk-kira" class="muted"></span>
        <button class="btn lembut" id="bk-next" type="button">Seterusnya ›</button>
      </div>
      <div id="bk-kandungan"><div class="baris muted">Memuatkan…</div></div>`;

    const muatSemula = () => {
      bukuState.y = +$('bk-tahun').value;
      bukuState.m = +$('bk-bulan').value;
      bukuState.tarikh = $('bk-tarikh').value;
      if (bukuState.tarikh) {
        bukuState.y = +bukuState.tarikh.slice(0, 4);
        bukuState.m = +bukuState.tarikh.slice(5, 7);
      }
      bukuState.pageIdx = 0;
      const bulan = `${bukuState.y}-${pad(bukuState.m)}`;
      ctx().api.swr('buku_' + bulan, 'buku', { bulan }, d => { bukuState.data = d; paparBuku(); })
        .catch(e => ctx().toast(e.message));
    };
    $('bk-tahun').onchange = muatSemula;
    $('bk-bulan').onchange = () => { $('bk-tarikh').value = ''; muatSemula(); };
    $('bk-tarikh').onchange = muatSemula;
    $('bk-prev').onclick = () => { bukuState.pageIdx = Math.max(0, bukuState.pageIdx - 1); paparBuku(); };
    $('bk-next').onclick = () => { bukuState.pageIdx += 1; paparBuku(); };
    muatSemula();
  }

  window.ehErks = { kehadiran, buku };
})();
