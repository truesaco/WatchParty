# Triggering installation from inside the app

Source: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/How_to/Trigger_install_prompt (MDN source: https://github.com/mdn/content/blob/main/files/en-us/web/progressive_web_apps/how_to/trigger_install_prompt/index.md)
Retrieved: 2026-12-12

## Three mechanisms (MDN, current text)

- `<install>` element: "The easiest method, requiring no JavaScript for basic installation. Renders a browser-provided install button."
- `Navigator.install()`: "Can be used if you want to opt for a more customized install UI."
- `beforeinstallprompt`: "An older mechanism that is less intuitive than `install()` or `<install>`, and should only be used as a fallback for non-supporting browsers."

Support is uneven: feature-detect (`'install' in navigator`, `HTMLElement` for `install`), fall back to `beforeinstallprompt`, and on iOS show the Share-menu hint.

## beforeinstallprompt fallback (quoted code)

```js
let installPrompt = null;
const installBtn = document.querySelector("#install");

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPrompt = event;
  installBtn.removeAttribute("hidden");
});

installBtn.addEventListener("click", async () => {
  if (!installPrompt) {
    return;
  }
  const result = await installPrompt.prompt();
  console.log(`Install prompt was: ${result.outcome}`);
  disableInAppInstallPrompt();
});

function disableInAppInstallPrompt() {
  installPrompt = null;
  installBtn.setAttribute("hidden", "");
}
```

- The button starts `hidden` so browsers that cannot install never see it.
- `prompt()` can be called **once** per event; reset state after.
- The event will not fire if the PWA is installed, fails the criteria, or is "not installable on the current device".
- Listen for `appinstalled` to hide install UI after installation.
