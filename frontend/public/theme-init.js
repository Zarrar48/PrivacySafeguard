(function applyStoredTheme() {
  try {
    var stored = window.localStorage.getItem('pg-theme');
    if (stored === 'light' || stored === 'dark') {
      document.documentElement.setAttribute('data-theme', stored);
    }
  } catch (error) {
    document.documentElement.removeAttribute('data-theme');
  }
})();
