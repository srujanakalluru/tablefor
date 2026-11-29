import {
  COMPANY,
  CUISINES,
  DISTANCES,
  MEALS,
  MUSTS,
  VIBES,
} from './config.js';

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (char) => ESCAPES[char]);
}

function icon(name) {
  return `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

function chip(label, attributes, pressed, iconName) {
  const glyph = iconName
    ? `<svg class="chip-icon" aria-hidden="true">
        <use href="#i-${iconName}"/></svg>`
    : '';
  return `
    <button type="button" class="chip" ${attributes}
      aria-pressed="${pressed}">${glyph}${escapeHtml(label)}</button>`;
}

function tiles(options, key, selected) {
  return options
    .map(
      (o) => `
        <button type="button" class="tile" data-set="${key}"
          data-value="${o.id}" aria-pressed="${o.id === selected}">
          ${icon(o.icon)}
          <span class="tile-label">${o.label}</span>
        </button>`
    )
    .join('');
}

function step(title, body) {
  return `<section class="step"><h2>${title}</h2>${body}</section>`;
}

function locationStep({ location, locationError }) {
  const atDevice = location?.source === 'device';
  const atMap = location?.source === 'map';
  const pinned = atMap ? `Pick on map · ${location.label}` : 'Pick on map';
  const nearMe = atDevice ? `Near me · ${location.label}` : 'Near me';

  const chips = [
    chip(nearMe, 'data-action="near-me"', atDevice, 'pin'),
    chip(pinned, 'data-action="pick-map"', atMap, 'map'),
  ];
  const error = locationError
    ? `<p class="note">${escapeHtml(locationError)}</p>`
    : '';

  return `<div class="chips">${chips.join('')}</div>${error}`;
}

function group(label, chips) {
  return `<div class="group">
    <span class="group-label">${label}</span>
    <div class="chips">${chips.join('')}</div></div>`;
}

function filtersStep(state) {
  const labelOf = (list, id) => list.find((o) => o.id === id).label;
  const summary = [
    DISTANCES.find((d) => d.km === state.maxKm).label,
    labelOf(VIBES, state.vibe),
    ...state.cuisines,
    ...state.musts.map((id) => labelOf(MUSTS, id)),
  ].join(' · ');

  const distance = DISTANCES.map((d) =>
    chip(d.label, `data-set="maxKm" data-value="${d.km}"`, state.maxKm === d.km)
  );
  const vibe = VIBES.map((v) =>
    chip(v.label, `data-set="vibe" data-value="${v.id}"`, state.vibe === v.id)
  );
  const cuisine = [
    chip('Any', 'data-toggle="cuisines" data-value=""', !state.cuisines.length),
    ...CUISINES.map((c) =>
      chip(
        c,
        `data-toggle="cuisines" data-value="${c}"`,
        state.cuisines.includes(c)
      )
    ),
  ];
  const musts = MUSTS.map((m) =>
    chip(
      m.label,
      `data-toggle="musts" data-value="${m.id}"`,
      state.musts.includes(m.id)
    )
  );

  return `
    <section class="step panel">
      <button type="button" class="panel-toggle" data-action="toggle-filters"
        aria-expanded="${state.filtersOpen}">
        <svg class="icon" aria-hidden="true"><use href="#i-sliders"/></svg>
        <span class="panel-title">Fine-tune</span>
        <span class="panel-chevron" aria-hidden="true">
          ${state.filtersOpen ? '−' : '+'}
        </span>
        <span class="panel-summary">${escapeHtml(summary)}</span>
      </button>
      <div class="panel-body" ${state.filtersOpen ? '' : 'hidden'}>
        ${group('Distance', distance)}
        ${group('Vibe', vibe)}
        ${group('Cuisine', cuisine)}
        ${group('Must have', musts)}
      </div>
    </section>`;
}

export function renderPage(state) {
  const company = `<div class="tiles tiles-company">
    ${tiles(COMPANY, 'company', state.company)}</div>`;

  const meal = `<div class="tiles tiles-meal">
    ${tiles(MEALS, 'meal', state.meal)}</div>`;

  return `
    <header class="top">
      <div class="brand">Table for</div>
    </header>
    <main class="layout">
      <section class="hero">
        <h1>Where shall we eat?</h1>
      </section>
      <div class="picker">
        ${step('Who’s coming?', company)}
        ${step('Where are you?', locationStep(state))}
        ${step('What’s the meal?', meal)}
        ${filtersStep(state)}
      </div>
    </main>`;
}
