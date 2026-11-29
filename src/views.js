import {
  COMPANY,
  CUISINES,
  DISTANCES,
  LOOKS,
  MEALS,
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

const VIBE_WORDS = { quiet: 'quiet', balanced: 'relaxed', lively: 'lively' };

const STATUS_MESSAGES = {
  connect: 'Connect your Swiggy Dineout to see places near you.',
  locate: 'Choose where you are to see places near you.',
  loading: 'Finding places near you…',
  failed: 'Could not load places. Try again.',
  empty:
    'Nothing fits all of that. Try a wider distance or a different cuisine.',
};

function monogram(name) {
  return name
    .replace(/^The /, '')
    .split(/\s+/)
    .filter((word) => /^[A-Za-z]/.test(word))
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase();
}

function hueOf(id) {
  let hue = 0;
  for (const char of String(id)) hue = (hue * 31 + char.charCodeAt(0)) % 360;
  return hue;
}

function slotTime(slot) {
  return slot.displayTime ||
    slot.at.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
}

function reservePanel(reserve, name) {
  const note = (text) => `<p class="reserve-note">${escapeHtml(text)}</p>`;
  const back = '<button type="button" class="btn btn-quiet" ' +
    'data-action="cancel-reserve">Close</button>';
  const { status } = reserve;
  let body = '';
  if (status === 'loading') body = note('Checking tables for today…');
  else if (status === 'error') {
    body = note('Could not check tables right now. Try again.') + back;
  } else if (status === 'slots') {
    const open = reserve.slots.filter((slot) => slot.deal);
    const times = open.map((slot) =>
      chip(
        slotTime(slot),
        `data-action="pick-slot" data-value="${slot.slotId}"`,
        false
      )
    );
    body = open.length
      ? `<div class="chips">${times.join('')}</div>`
      : note('No free tables today. Paid deals are booked in the Swiggy app.');
    body += back;
  } else if (status === 'confirm' || status === 'booking') {
    const busyNow = status === 'booking';
    const lock = busyNow ? 'disabled' : '';
    const n = reserve.guests;
    const guests = `${n} ${n === 1 ? 'guest' : 'guests'}`;
    body = `
      <p class="reserve-note">Book a free table at ${escapeHtml(name)} today at
        <strong>${escapeHtml(slotTime(reserve.pick))}</strong>? It is reserved
        in your Swiggy account.</p>
      <div class="reserve-guests">
        <button type="button" class="btn btn-quiet" data-action="guests-less"
          aria-label="Fewer guests">−</button>
        <span>${guests}</span>
        <button type="button" class="btn btn-quiet" data-action="guests-more"
          aria-label="More guests">+</button>
      </div>
      <button type="button" class="btn" data-action="confirm-booking"
        ${lock}>${busyNow ? 'Booking…' : 'Confirm booking'}</button>
      <button type="button" class="btn btn-quiet" data-action="back-to-slots"
        ${lock}>Back</button>`;
  } else if (status === 'done') {
    const when = reserve.booked?.reservationTime || slotTime(reserve.pick);
    body = note(`Booked. Table for ${reserve.guests} at ${name}, ${when}. ` +
      'See it in your Swiggy account.') + back;
  } else if (status === 'failed') {
    body = note('The booking did not go through. Nothing was reserved.') +
      '<button type="button" class="btn btn-quiet" ' +
      'data-action="back-to-slots">Back</button>';
  }
  return `<div class="reserve" aria-live="polite">${body}</div>`;
}

function reserveArea(r, canReserve, reserve) {
  if (!canReserve) return '';
  if (reserve?.id === r.id) return reservePanel(reserve, r.name);
  return `<button type="button" class="btn btn-quiet card-reserve"
    data-action="reserve" data-value="${escapeHtml(r.id)}">Reserve</button>`;
}

function restaurantCard({ restaurant: r, why }, { canReserve, reserve }) {
  const photo = r.photo
    ? `<img class="card-photo" src="${escapeHtml(r.photo)}" alt="">`
    : `<div class="card-photo card-mono" style="--hue: ${hueOf(r.id)}">
        ${monogram(r.name)}</div>`;
  const meta = [
    r.distanceKm == null ? '' : `${r.distanceKm} km`,
    r.area,
    (r.cuisineNames || r.cuisines).join(', '),
    r.costForTwo ? `₹${r.costForTwo.toLocaleString('en-IN')} for two` : '',
    r.timings,
  ];
  const details = meta.filter(Boolean).join(' · ');
  const rating = r.rating ? `<span class="rating">★ ${r.rating}</span>` : '';
  const offer = r.offer
    ? `<span class="card-offer">${escapeHtml(r.offer)}</span>`
    : '';

  return `
    <article class="card">
      ${photo}
      <div class="card-body">
        <h3>${escapeHtml(r.name)}</h3>
        <p class="card-meta">${escapeHtml(details)}</p>
        <div class="why">
          ${why.map((reason) => `<span>${escapeHtml(reason)}</span>`).join('')}
        </div>
        <p class="card-foot">${rating}${offer}</p>
        ${reserveArea(r, canReserve, reserve)}
      </div>
    </article>`;
}

function connectCard({ connectError, signedIn }) {
  const error = connectError
    ? `<p class="note">${escapeHtml(connectError)}</p>`
    : '';
  const action = signedIn
    ? `<span class="connect-state">Connected</span>
       <button type="button" class="btn btn-quiet"
         data-action="sign-out">Disconnect</button>`
    : '<button type="button" class="btn" data-action="connect">' +
      'Connect your Swiggy Dineout</button>';
  return `
    <section class="connect">
      <span class="connect-logo" aria-hidden="true">S</span>
      <span class="connect-name">Swiggy Dineout</span>
      ${action}
      ${error}
    </section>`;
}

const PLACEHOLDER_STATUSES = ['connect', 'locate', 'loading'];

// Empty cards hold the space until there are places to show.
function placeholderCards(status) {
  const card = `
    <div class="card card-placeholder">
      <div class="card-photo"></div>
      <div class="card-body">
        <span class="bar bar-title"></span>
        <span class="bar"></span>
        <span class="bar bar-short"></span>
      </div>
    </div>`;
  const loading = status === 'loading' ? ' is-loading' : '';
  return `<div class="cards${loading}" aria-hidden="true">
    ${card.repeat(6)}</div>`;
}

function resultsSection({ status, ranked, meal, vibe, canReserve, reserve }) {
  const message = status === 'ready' && !ranked.length ? 'empty' : status;
  if (message !== 'ready') {
    const cards = PLACEHOLDER_STATUSES.includes(message)
      ? placeholderCards(message)
      : '';
    return `<section class="results">
      <p class="results-note">${STATUS_MESSAGES[message]}</p>
      ${cards}</section>`;
  }

  const count = ranked.length;
  const mealName = MEALS.find((m) => m.id === meal).label.toLowerCase();
  return `
    <section class="results">
      <h2>${count} ${count === 1 ? 'place' : 'places'} for
        ${VIBE_WORDS[vibe]} ${mealName}</h2>
      <div class="cards">${ranked
        .map((item) => restaurantCard(item, { canReserve, reserve }))
        .join('')}</div>
    </section>`;
}

function looksStep(selected) {
  const cards = LOOKS.map(
    (look) => `
      <button type="button" class="look" data-set="look"
        data-value="${look.id}" aria-pressed="${look.id === selected}">
        <span class="look-swatch" aria-hidden="true">
          ${look.swatch.map((c) => `<i style="background:${c}"></i>`).join('')}
        </span>
        <span class="look-text">
          <span class="look-name">${look.label}</span>
          <span class="look-blurb">${look.blurb}</span>
        </span>
      </button>`
  ).join('');
  return `<div class="looks" role="group" aria-label="Look">${cards}</div>`;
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
  const summary = [
    DISTANCES.find((d) => d.km === state.maxKm).label,
    ...state.cuisines,
  ].join(' · ');

  const distance = DISTANCES.map((d) =>
    chip(d.label, `data-set="maxKm" data-value="${d.km}"`, state.maxKm === d.km)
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
        ${group('Cuisine', cuisine)}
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
        ${looksStep(state.look)}
      </section>
      <div class="picker">
        ${connectCard(state)}
        ${step('Who’s coming?', company)}
        ${step('Where are you?', locationStep(state))}
        ${step('What’s the meal?', meal)}
        ${filtersStep(state)}
      </div>
      ${resultsSection(state)}
    </main>`;
}
