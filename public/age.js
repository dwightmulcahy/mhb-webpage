// 18+ prompt on the home page. Loaded right after the dialog markup so it opens before the page paints.
// The page itself is always in the HTML, so search engines (and visitors without JS) still get the content.
(() => {
  const KEY = 'mhb_age_ok', DAYS = 30;
  const dlg = document.getElementById('ageDlg');
  if (!dlg || typeof dlg.showModal !== 'function') return;
  const confirmed = () => { try { const at = Number(localStorage.getItem(KEY)); return at > 0 && Date.now() - at < DAYS * 864e5; } catch { return false; } };
  if (confirmed()) return;

  let ok = false;
  dlg.showModal();
  dlg.addEventListener('cancel', (e) => e.preventDefault());                 // Esc
  dlg.addEventListener('close', () => { if (!ok) dlg.showModal(); });        // some browsers close on a second Esc
  document.getElementById('ageYes').addEventListener('click', () => {
    ok = true;
    try { localStorage.setItem(KEY, String(Date.now())); } catch { /* storage unavailable: ask again next visit */ }
    dlg.close();
  });
  document.getElementById('ageNo').addEventListener('click', () => {
    document.getElementById('ageAsk').hidden = true;
    const sorry = document.getElementById('ageSorry');
    sorry.hidden = false;
    sorry.focus();
  });
  document.getElementById('ageLang').addEventListener('click', (e) => {
    if (window.I18N) { e.preventDefault(); window.I18N.toggle(); }
  });
})();
