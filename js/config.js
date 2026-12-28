/* e-Hudur — konfigurasi. Tukar nilai ini untuk setiap sekolah. */
window.EH_CONFIG = {
  NAMA_SEKOLAH: 'SMKA Tun Perak, Jasin',
  NAMA_APP: 'e-Hudur',
  LOGO: 'assets/logo.png',
  // URL Web app dari Apps Script (Deploy > New deployment > Web app)
  API_URL: 'https://script.google.com/macros/s/AKfycbzIjBr2PbFDW-Dj_EkoPUD2rB4C-CzL4yP2a8mQzUDYlfbQIVqcANKnaRj6RUEIEhUG/exec',
  // OAuth Client ID (Google Cloud Console > Credentials > OAuth client ID > Web application)
  GOOGLE_CLIENT_ID: '1060993346407-q3uj2m4jjgafm444bb5n16maifsalks7.apps.googleusercontent.com',
  BANNER_INTERVAL_MS: 5000,
  AUTO_SEGAR_MS: 60000
};

/* Penyesuai untuk modul Waktu Solat (solat.js) */
window.API_URL = EH_CONFIG.API_URL;
window.apiConfigured = function () { return !/GANTI/.test(EH_CONFIG.API_URL); };
