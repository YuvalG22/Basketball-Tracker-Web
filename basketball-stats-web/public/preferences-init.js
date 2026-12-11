(() => {
  document.documentElement.lang = 'he';
  document.documentElement.dir = 'rtl';
  document.documentElement.dataset.theme = 'light';
  try {
    const saved = localStorage.getItem('basketball-theme');
    if (['dark', 'sofascore', 'midnight', 'ember', 'violet'].includes(saved)) document.documentElement.dataset.theme = 'dark';
  } catch { /* Storage is optional. */ }
})();
