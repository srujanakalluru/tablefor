import { LOOKS } from './config.js';

const LOOK_KEY = 'table-for:look';

export function loadLook() {
  try {
    const id = localStorage.getItem(LOOK_KEY);
    if (LOOKS.some((look) => look.id === id)) return id;
  } catch {
    // Storage can be blocked, so the default look is used.
  }
  return LOOKS[0].id;
}

export function applyLook(id) {
  document.documentElement.dataset.look = id;
}

export function saveLook(id) {
  try {
    localStorage.setItem(LOOK_KEY, id);
  } catch {
    // Storage can be blocked in private windows, so the look is not kept.
  }
}
