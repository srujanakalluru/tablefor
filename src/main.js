import { renderPage } from './views.js';

const app = document.getElementById('app');

function render() {
  app.innerHTML = renderPage();
}

render();
