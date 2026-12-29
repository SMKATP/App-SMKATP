/* e-Hudur — lapisan API + cache setempat (papar data lama dulu, kemudian segar). */
(function () {
  const TOKEN_KEY = 'eh_token';
  const CACHE_PREFIX = 'eh_cache_';

  function getToken() { return localStorage.getItem(TOKEN_KEY) || ''; }
  function setToken(t) { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); }

  // Tamat tempoh token ID Google (1 jam)
  function tokenTamat(t) {
    if (!t) return true;
    if (t.charAt(0) === 'S' && t.indexOf('.') === -1) return false; // sesi 30 hari (diperiksa di server)
    try {
      const p = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      return p.exp * 1000 < Date.now();
    } catch (e) { return true; }
  }

  async function panggil(url, opsi) {
    const r = await fetch(url, opsi);
    const j = await r.json();
    if (!j.ok) {
      if (/Token tamat|Sila log masuk/.test(j.error || '')) setToken('');
      throw new Error(j.error || 'Ralat tidak diketahui');
    }
    return j;
  }

  const api = {
    getToken, setToken, tokenTamat,
    // Baca (GET). Parameter lain ditambah dalam objek params.
    async baca(action, params = {}) {
      const qs = new URLSearchParams({ action, idToken: getToken(), ...params }).toString();
      return panggil(EH_CONFIG.API_URL + '?' + qs);
    },
    // Tulis (POST text/plain elak preflight CORS)
    async tulis(action, body = {}) {
      return panggil(EH_CONFIG.API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action, idToken: getToken(), ...body })
      });
    },
    // Papar cache dulu (rasa laju), kemudian kemas kini dari server
    async swr(key, action, params, onData) {
      const c = localStorage.getItem(CACHE_PREFIX + key);
      if (c) { try { onData(JSON.parse(c), true); } catch (e) {} }
      const data = await api.baca(action, params);
      try { localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(data)); } catch (e) { /* storan penuh: papar data tanpa cache */ }
      onData(data, false);
      return data;
    },
    kosongkanCache() {
      Object.keys(localStorage).filter(k => k.indexOf(CACHE_PREFIX) === 0).forEach(k => localStorage.removeItem(k));
    }
  };

  window.ehApi = api;
})();
