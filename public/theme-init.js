// Applies the saved Day/Night choice before first paint (external file: the CSP allows only 'self' scripts).
(function () {
  try {
    var t = localStorage.getItem('wp-theme');
    if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
  } catch (e) { /* storage blocked: follow the device */ }
})();
