(() => {
  document.documentElement.lang = 'he';
  document.documentElement.dir = 'rtl';
  document.documentElement.dataset.theme = 'light';
  try {
    if (localStorage.getItem('basketball-theme') === 'dark') document.documentElement.dataset.theme = 'dark';
  } catch { /* Storage is optional. */ }
})();
