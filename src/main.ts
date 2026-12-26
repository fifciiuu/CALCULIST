import './style.css';
import { BRAND_TITLE } from './config/brand.ts';

function renderBootShell(root: HTMLElement): void {
  const shell = document.createElement('main');
  shell.className = 'boot-shell';

  const heading = document.createElement('h1');
  heading.textContent = BRAND_TITLE;

  const subtitle = document.createElement('p');
  subtitle.textContent = 'Foundation initialized.';

  shell.append(heading, subtitle);
  root.replaceChildren(shell);
}

const root = document.getElementById('app');

if (root) {
  if (import.meta.env.DEV) {
    const params = new URLSearchParams(window.location.search);
    if (params.get('lab') === '1' || window.location.hash === '#devlab') {
      void import('./dev/dev_lab.ts').then(({ mountDevLab }) => {
        mountDevLab(root);
      });
    } else {
      renderBootShell(root);
    }
  } else {
    renderBootShell(root);
  }
}
