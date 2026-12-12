(async () => {
  if ('serviceWorker' in navigator) await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  try {
    const res = await fetch('/api/matches');
    const { matches } = await res.json();
    document.querySelector('#list').innerHTML = '';
    for (const m of matches) {
      const li = document.createElement('li');
      li.textContent = `${m.home} vs ${m.away}`; // textContent, never innerHTML, for API data
      document.querySelector('#list').append(li);
    }
    document.querySelector('#status').textContent = navigator.onLine ? 'Live' : 'Offline — showing saved matches';
  } catch {
    document.querySelector('#status').textContent = 'Offline and no saved matches yet';
  }
})();
