/* Apply the palette before the first paint. The preference belongs to this
   browser, independently of the app, tenant, environment and draft model. */
const Theme = (() => {
  const key = 'eam-studio-theme';
  const root = document.documentElement;

  function apply(value) {
    const theme = value === 'dark' ? 'dark' : 'light';
    root.dataset.theme = theme;
    const chrome = document.querySelector('meta[name="theme-color"]');
    if (chrome) chrome.content = theme === 'dark' ? '#101922' : '#edf2f5';
    return theme;
  }

  let initial = null;
  try { initial = localStorage.getItem(key); } catch { /* Private browsing. */ }
  if (initial !== 'dark' && initial !== 'light') {
    initial = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  apply(initial);

  return {
    current() { return root.dataset.theme; },
    toggle() {
      const selected = apply(root.dataset.theme === 'dark' ? 'light' : 'dark');
      try { localStorage.setItem(key, selected); } catch { /* Use the session preference. */ }
      return selected;
    }
  };
})();
