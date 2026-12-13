import { render } from 'preact';
import './styles/tokens.css';
import './styles/app.css';
import { App } from './app';
import { initInstall } from './pwa/install';
import { registerPwa } from './pwa/register';
import { UpdateToast } from './pwa/UpdateToast';

initInstall();
registerPwa();
render(
  <>
    <App />
    <UpdateToast />
  </>,
  document.getElementById('app')!,
);
