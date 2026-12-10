import { api } from './api.js';
import { layout } from './layout.js';
import {
  amenities, blueprints, escapeHtml, message, money, multiline, num, photos, qs, specs,
  statusBadge, videoEmbed, card, skeletons, safeUrl,
} from './ui.js';
import { t, formatNumber } from './i18n.js';

const root = document.getElementById('detail-root');
// La ficha acepta DOS identificadores: `?hash=` (el de la API) y `?id=` (el propertyId). El segundo
// existe porque el sitemap no puede emitir el hash -- el índice de búsqueda no tiene ese campo --
// así que las URLs que publicamos a los buscadores llevan el id.
const hash = qs('hash');
const propertyId = qs('id');

function facts(property) {
  // The LABEL is ours and gets translated; the VALUE comes from the API already in the account's
  // language (`propertyType`, `ubication`, `heatingType`) and is passed through untouched.
  const rows = [
    [t('facts.type'), property.propertyType || property.typeDesc],
    [t('facts.operation'), property.propertyOperation || property.operationDesc],
    [t('facts.ambiences'), num(property.ambiences)],
    [t('facts.bedrooms'), num(property.bedrooms)],
    [t('facts.bathrooms'), num(property.bathrooms)],
    // 0 means "not informed" on these, so num() drops them instead of claiming there are none.
    [t('facts.toilettes'), num(property.toilettes)],
    [t('facts.garages'), num(property.garages ?? property.garage)],
    [t('facts.builtArea'), num(property.buildingArea) ? `${num(property.buildingArea)} m²` : null],
    [t('facts.landArea'), num(property.landArea) ? `${num(property.landArea)} m²` : null],
    [t('facts.age'), num(property.yearsOld) ? t('facts.ageValue', { n: num(property.yearsOld) }) : null],
    [t('facts.totalFloors'), num(property.totalFloors)],
    [t('facts.apartmentsPerFloor'), num(property.apartmentsPerFloor)],
    [t('facts.ubication'), property.ubication],
    [t('facts.heating'), property.heatingType],
    [t('facts.airConditioning'), property.airConditionerType],
    [t('facts.code'), property.code],
  ].filter(([, value]) => value !== null && value !== undefined && value !== '');

  return `<ul class="facts">${rows
    .map(([label, value]) => `<li><strong>${escapeHtml(label)}</strong>${escapeHtml(String(value))}</li>`)
    .join('')}</ul>`;
}

// ---------------------------------------------------------------------------------------------
// GALLERY: a hero that opens a full-screen viewer with two tabs, Photos and Video.
//
// WHY A VIEWER AND NOT A STRIP OF THUMBNAILS: somebody who clicks into a property came to LOOK at
// it. A 92px thumbnail is the opposite of that. The hero gives the first photo the room it needs
// and everything else lives one click away.
//
// WHY VIDEO IS A TAB AND NOT A SECTION AT THE BOTTOM: it used to be its own block under the map,
// where nobody scrolled to. Photos and video are two different walkthroughs of the same property,
// so they are two tabs of the same viewer -- and the tab carries a pulsing dot, because a word
// next to "Photos (40)" is not something anyone notices.
//
// It is written by hand, with no dependency: the kit has no build step, and a lightbox library
// would be the first thing a fork has to keep up to date.
// ---------------------------------------------------------------------------------------------

// Inline icons (tabler). Inline because there is no icon font and no sprite to fetch.
const ICON = {
  photos: '<path d="M15 8h.01"/><path d="M3 6a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3v12a3 3 0 0 1 -3 3h-12a3 3 0 0 1 -3 -3v-12z"/><path d="M3 16l5 -5c.928 -.893 2.072 -.893 3 0l5 5"/><path d="M14 14l1 -1c.928 -.893 2.072 -.893 3 0l3 3"/>',
  video: '<path d="M15 10l4.553 -2.276a1 1 0 0 1 1.447 .894v6.764a1 1 0 0 1 -1.447 .894l-4.553 -2.276v-4z"/><path d="M3 6m0 2a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2z"/>',
  close: '<path d="M18 6l-12 12"/><path d="M6 6l12 12"/>',
  prev: '<path d="M15 6l-6 6l6 6"/>',
  next: '<path d="M9 6l6 6l-6 6"/>',
};

function icon(name, size = 18) {
  return `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name]}</svg>`;
}

// Photos and floor plans share the viewer -- a plan IS something the visitor wants to see -- but
// `photos()` keeps the plans out of the first slots, so the hero never opens on a floor plan.
function galleryMedia(property) {
  const pics = [...photos(property), ...blueprints(property)];
  const clips = (property.videos || [])
    .map((v) => ({ src: videoEmbed(v.source), desc: String(v.description || '') }))
    .filter((v) => v.src);
  return { pics, clips };
}

function heroCell(image, alt) {
  return `<img src="${escapeHtml(safeUrl(image.image))}" alt="${escapeHtml(alt)}" loading="lazy">`;
}

function gallery(property) {
  const { pics, clips } = galleryMedia(property);
  const plans = blueprints(property);
  if (!pics.length) return `<div class="gallery__main"><div class="card__media--empty">${escapeHtml(t('card.noPhotos'))}</div></div>`;

  const alt = property.title || t('card.property');
  const openLabel = t('gallery.open', { n: pics.length }) + (clips.length ? ` ${t('gallery.plusVideo')}` : '');

  // The first photo is shown WHOLE (`object-fit: contain`) over a blurred copy of itself. With
  // `cover` the hero crops more the wider the screen gets, and on a big monitor that threw away
  // most of the photo the visitor came to see.
  const main = `
    <div class="gal__main">
      <img class="gal__blur" src="${escapeHtml(safeUrl(pics[0].image))}" alt="" aria-hidden="true">
      <img class="gal__first" src="${escapeHtml(safeUrl(pics[0].image))}" alt="${escapeHtml(alt)}">
    </div>`;

  // Right column, desktop only: the video on top -- where it gets noticed and where one click
  // lands straight on it -- and the next photo underneath carrying the "+N" counter.
  const videoSlot = clips.length
    ? `<button type="button" class="gal__video" data-gal-open="video" aria-label="${escapeHtml(t('gallery.watchVideoAria'))}">
         ${heroCell(pics[1] || pics[0], alt)}
         <span class="gal__videoFace">
           <span class="gal__play"><svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4v16l13 -8z"/></svg></span>
           <span class="gal__videoLabel">${escapeHtml(t('gallery.watchVideo'))}</span>
         </span>
       </button>`
    : (pics[1] ? `<div class="gal__cell">${heroCell(pics[1], alt)}</div>` : '<div class="gal__cell"></div>');

  const lastSlot = pics[2]
    ? `<div class="gal__cell">${heroCell(pics[2], alt)}
         ${pics.length > 3 ? `<span class="gal__more">${escapeHtml(t('gallery.more', { n: pics.length - 3 }))}</span>` : ''}
       </div>`
    : '<div class="gal__cell"></div>';

  return `
    <div class="gallery">
      <div class="gal__hero" data-gal-open="photos" role="button" tabindex="0"
           aria-label="${escapeHtml(openLabel)}">
        ${main}
        ${pics.length > 1 ? `<div class="gal__side">${videoSlot}${lastSlot}</div>` : ''}
        <span class="gal__all">${icon('photos', 16)}${escapeHtml(openLabel)}</span>
      </div>
      ${plans.length ? `<p class="form__hint">${escapeHtml(t('detail.blueprints', { n: plans.length }))}</p>` : ''}
    </div>
    ${galleryViewer(property, pics, clips, alt)}`;
}

function galleryViewer(property, pics, clips, alt) {
  const tabs = `
    <button type="button" class="galm__tab is-on" data-gal-tab="photos">
      ${icon('photos')}<span class="galm__tabText">${escapeHtml(t('gallery.tabPhotos'))} <i>(${pics.length})</i></span>
    </button>
    ${clips.length
      ? `<button type="button" class="galm__tab" data-gal-tab="video">
           ${icon('video')}<span class="galm__tabText">${escapeHtml(t('gallery.tabVideo'))} <i>(${clips.length})</i></span>
           <span class="galm__dot" title="${escapeHtml(t('gallery.hasVideo'))}"></span>
         </button>`
      : ''}`;

  // The photo grid runs 1 full width then 2 halves, repeating. It is a FIXED rhythm and not one
  // derived from `orientation`: that field comes back as "vertical" for almost everything, so
  // trusting it produced a wall of pairs.
  const grid = pics.map((img, index) => `
    <button type="button" class="galm__shot ${index % 3 === 0 ? 'is-wide' : ''}" data-gal-zoom="${index}"
            aria-label="${escapeHtml(t('gallery.zoom', { n: index + 1 }))}">
      <img src="${escapeHtml(safeUrl(img.image))}" loading="lazy"
           alt="${escapeHtml(img.description || t('detail.photoAlt', { n: index + 1 }))}">
    </button>`).join('');

  // `data-src`, not `src`: a Matterport tour is heavy and would load with the page even though the
  // viewer is closed. The real src is set the first time the Video tab is opened.
  const players = clips.map((clip) => `
    <div class="galm__player">
      <iframe data-src="${escapeHtml(safeUrl(clip.src))}" title="${escapeHtml(t('detail.videoTitle'))}" loading="lazy"
        allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowfullscreen></iframe>
      ${clip.desc ? `<p class="galm__caption">${escapeHtml(clip.desc)}</p>` : ''}
    </div>`).join('');

  return `
    <div class="galm" id="gal-modal" hidden>
      <div class="galm__head">
        <p class="galm__title">${escapeHtml(alt)}</p>
        <button type="button" class="galm__icon" data-gal-close aria-label="${escapeHtml(t('gallery.close'))}">${icon('close', 24)}</button>
      </div>
      <div class="galm__tabs">${tabs}</div>
      <div class="galm__panel" data-gal-panel="photos">${grid}</div>
      ${clips.length ? `<div class="galm__panel galm__panel--video" data-gal-panel="video" hidden>${players}</div>` : ''}
    </div>
    <div class="galz" id="gal-zoom" hidden>
      <button type="button" class="galm__icon galz__close" data-gal-zoom-close aria-label="${escapeHtml(t('gallery.close'))}">${icon('close', 28)}</button>
      ${pics.length > 1 ? `<button type="button" class="galm__icon galz__nav galz__nav--prev" data-gal-step="-1" aria-label="${escapeHtml(t('gallery.prev'))}">${icon('prev', 36)}</button>` : ''}
      ${pics.length > 1 ? `<button type="button" class="galm__icon galz__nav galz__nav--next" data-gal-step="1" aria-label="${escapeHtml(t('gallery.next'))}">${icon('next', 36)}</button>` : ''}
      <img id="gal-zoom-img" src="" alt="">
      <p class="galz__cap" id="gal-zoom-cap"></p>
    </div>`;
}

// Wiring lives apart from the markup so the markup stays a template and nothing else. Everything
// is delegated from the detail root, so re-rendering the sheet never leaves a dead listener.
function wireGallery(property) {
  const { pics, clips } = galleryMedia(property);
  if (!pics.length) return;

  const modal = document.getElementById('gal-modal');
  const zoom = document.getElementById('gal-zoom');
  const zoomImg = document.getElementById('gal-zoom-img');
  const zoomCap = document.getElementById('gal-zoom-cap');
  let current = 0;

  const lockScroll = (on) => { document.body.style.overflow = on ? 'hidden' : ''; };

  function showTab(which) {
    modal.querySelectorAll('[data-gal-panel]').forEach((panel) => {
      panel.hidden = panel.dataset.galPanel !== which;
    });
    modal.querySelectorAll('[data-gal-tab]').forEach((tab) => {
      tab.classList.toggle('is-on', tab.dataset.galTab === which);
    });
    if (which !== 'video') return;
    // The dot is a cue, not a state: once the tab has been opened it has done its job.
    modal.querySelector('.galm__dot')?.remove();
    // Arm the players on first view (see `data-src` above).
    modal.querySelectorAll('.galm__player iframe[data-src]').forEach((frame) => {
      // Round trip through the DOM: the value was escaped when the attribute was written and comes
      // back RAW from `dataset`, so it is validated again here. An <iframe src> frames arbitrary
      // content with the agency's site around it, which is the material of a phishing page.
      frame.src = safeUrl(frame.dataset.src);
      frame.removeAttribute('data-src');
    });
  }

  function openModal(which) {
    modal.hidden = false;
    lockScroll(true);
    showTab(clips.length && which === 'video' ? 'video' : 'photos');
  }

  function closeModal() {
    modal.hidden = true;
    lockScroll(false);
  }

  function openZoom(index) {
    current = ((index % pics.length) + pics.length) % pics.length;
    const shot = pics[current];
    zoomImg.src = safeUrl(shot.image);
    zoomImg.alt = shot.description || t('detail.photoAlt', { n: current + 1 });
    zoomCap.textContent = shot.description || '';
    zoom.hidden = false;
  }

  root.addEventListener('click', (event) => {
    const open = event.target.closest('[data-gal-open]');
    if (open) { openModal(open.dataset.galOpen); return; }
    const tab = event.target.closest('[data-gal-tab]');
    if (tab) { showTab(tab.dataset.galTab); return; }
    const shot = event.target.closest('[data-gal-zoom]');
    if (shot) { openZoom(Number(shot.dataset.galZoom)); return; }
    const step = event.target.closest('[data-gal-step]');
    if (step) { openZoom(current + Number(step.dataset.galStep)); return; }
    if (event.target.closest('[data-gal-zoom-close]')) { zoom.hidden = true; return; }
    if (event.target.closest('[data-gal-close]')) closeModal();
  });

  // The hero is a div so the photos inside it stay plain images; it still has to answer the
  // keyboard, which is what `role="button"` promised.
  root.addEventListener('keydown', (event) => {
    const hero = event.target.closest?.('.gal__hero');
    if (hero && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      openModal('photos');
    }
  });

  document.addEventListener('keydown', (event) => {
    if (!zoom.hidden) {
      if (event.key === 'Escape') { zoom.hidden = true; return; }
      if (event.key === 'ArrowLeft') openZoom(current - 1);
      if (event.key === 'ArrowRight') openZoom(current + 1);
      return;
    }
    if (!modal.hidden && event.key === 'Escape') closeModal();
  });
}

function priceBox(property) {
  const extras = [];
  const expenses = num(property.expensesPrice);
  if (expenses) {
    extras.push(t('detail.expenses', { amount: `${property.expensesCurrency || ''} ${formatNumber(expenses)}`.trim() }));
  }
  const tax = num(property.taxPrice);
  if (tax) {
    extras.push(t('detail.taxes', { amount: `${property.taxCurrency || ''} ${formatNumber(tax)}`.trim() }));
  }

  const alternatives = (property.alternativePrices || []).filter((p) => Number(p.price) > 1);

  return `<div class="price-box">
      <p class="price-box__price">${escapeHtml(money(property.price, property.currency))}</p>
      ${extras.length ? `<p class="price-box__extra">${escapeHtml(extras.join(' · '))}</p>` : ''}
      ${alternatives.length
        ? `<p class="price-box__extra">${alternatives
            .map((p) => escapeHtml(`${p.description}: ${p.currency || ''} ${formatNumber(p.price)}`))
            .join('<br>')}</p>`
        : ''}
    </div>`;
}

// The form that closes the circle. It posts to `POST express-v1/messages`, so the enquiry lands in
// the agency's Mapaprop inbox as a lead: it can be assigned, followed, scored and it shows up in
// their reports. A site that captures enquiries anywhere else leaves the agency loading properties
// into Mapaprop and answering clients outside of it.
function contactForm(property) {
  return `<form class="form" id="enquiry">
      <h3>${escapeHtml(t('enquiry.title'))}</h3>
      <div class="form__row">
        <div><label for="q-name">${escapeHtml(t('enquiry.name'))}</label><input id="q-name" name="name" required minlength="3"></div>
        <div><label for="q-phone">${escapeHtml(t('enquiry.phone'))}</label><input id="q-phone" name="phone" type="tel"></div>
      </div>
      <div><label for="q-email">${escapeHtml(t('enquiry.email'))}</label><input id="q-email" name="email" type="email"></div>
      <div>
        <label for="q-message">${escapeHtml(t('enquiry.message'))}</label>
        <textarea id="q-message" name="message" required>${escapeHtml(t('enquiry.draft', {
          subject: property.code || property.title || t('enquiry.thisProperty'),
        }))}</textarea>
      </div>
      <p class="form__hint">${escapeHtml(t('enquiry.hint'))}</p>
      <button class="btn btn--primary" type="submit">${escapeHtml(t('enquiry.submit'))}</button>
      <div id="enquiry-feedback"></div>
    </form>`;
}

function map(property) {
  const lat = Number(property.location?.lat);
  const lon = Number(property.location?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0)) return '';
  // OpenStreetMap needs no API key, so the starter kit works before the agency configures a map
  // provider. Swap in Google Maps or Mapbox here if you have a key.
  const bbox = [lon - 0.004, lat - 0.003, lon + 0.004, lat + 0.003].join(',');
  return `<section class="section">
      <h2>${escapeHtml(t('detail.location'))}</h2>
      <iframe class="map" loading="lazy" title="${escapeHtml(t('detail.mapTitle'))}"
        src="https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat},${lon}"></iframe>
    </section>`;
}

function render(property) {
  const badge = statusBadge(property);
  const tags = amenities(property);
  const isDevelopment = property.development === true;

  root.innerHTML = `
    <nav class="form__hint" style="margin-bottom:1rem">
      <a href="/propiedades">${escapeHtml(t('detail.back'))}</a>
    </nav>
    <div class="detail">
      <div>
        ${gallery(property)}
        <h1 style="margin-top:1.2rem">${escapeHtml(property.title || t('card.property'))}</h1>
        <p class="card__zone">${escapeHtml(property.address || '')}${property.zone ? ` · ${escapeHtml(property.zone)}` : ''}</p>
        ${badge ? `<p><span class="badge badge--status" style="position:static;display:inline-block">${badge}</span></p>` : ''}
        <p class="card__specs">${escapeHtml(specs(property).join(' · '))}</p>
        ${facts(property)}
        <h2>${escapeHtml(t('detail.description'))}</h2>
        <div class="prose">${multiline(property.descriptionFormatted || property.description || '')}</div>
        ${property.conditions ? `<h2>${escapeHtml(t('detail.conditions'))}</h2><div class="prose">${multiline(property.conditions)}</div>` : ''}
        ${tags.length ? `<h2>${escapeHtml(t('detail.amenities'))}</h2><ul class="chips">${tags.map((tag) => `<li>${escapeHtml(tag)}</li>`).join('')}</ul>` : ''}
        ${map(property)}
        ${isDevelopment ? `<section class="section" id="units-section"><h2>${escapeHtml(t('detail.units'))}</h2><div class="grid" id="units"></div></section>` : ''}
      </div>
      <aside class="aside">
        ${priceBox(property)}
        ${contactForm(property)}
      </aside>
    </div>`;

  document.title = property.title || t('card.property');

  wireGallery(property);
  wireEnquiry(property);
  if (isDevelopment) loadUnits(property);
}

function wireEnquiry(property) {
  const form = document.getElementById('enquiry');
  const feedback = document.getElementById('enquiry-feedback');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const email = document.getElementById('q-email').value.trim();
    const phone = document.getElementById('q-phone').value.trim();
    if (!email && !phone) {
      message(feedback, t('enquiry.needContact'), 'error');
      return;
    }

    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    button.textContent = t('enquiry.sending');

    try {
      // ip, userAgent and referer are added by the proxy: the browser cannot know its own IP, and
      // the API requires all three for its antispam check.
      const response = await api.sendMessage({
        propertyHash: property.propertyHash,
        name: document.getElementById('q-name').value.trim(),
        email,
        phone,
        message: document.getElementById('q-message').value.trim(),
        url: window.location.href,
      });

      if (response.success === false) {
        message(feedback, t('enquiry.failed', { code: response.error || 'error' }), 'error');
      } else {
        form.querySelectorAll('input, textarea').forEach((field) => { field.value = ''; });
        message(feedback, t('enquiry.sent'), 'ok');
      }
    } catch (error) {
      message(feedback, t('enquiry.error', { message: error.message }), 'error');
    } finally {
      button.disabled = false;
      button.textContent = t('enquiry.submit');
    }
  });
}

// A development carries the ids of its units in `developmentProperties`, and they are fetched in one
// call. `propertyIds` cannot be empty: the API rejects a blank value instead of returning the whole
// index (that was a cross-customer leak fixed in June 2026).
async function loadUnits(property) {
  const ids = property.developmentProperties || [];
  const host = document.getElementById('units');
  if (!ids.length) {
    document.getElementById('units-section').remove();
    return;
  }
  host.innerHTML = skeletons(3);
  try {
    const { properties = [] } = await api.developmentUnits(ids, { size: 20 });
    host.innerHTML = properties.length
      ? properties.map(card).join('')
      : `<p class="notice">${t('detail.unitsEmpty')}</p>`;
  } catch (error) {
    message(host, t('detail.unitsError', { message: error.message }), 'error');
  }
}

async function start() {
  layout();
  if (!hash && !propertyId) {
    message(root, t('detail.noHash'), 'error');
    return;
  }
  try {
    // The detail response comes at the root of the document, not wrapped in { property: ... }.
    const property = hash ? await api.property(hash) : await api.propertyById(propertyId);
    if (!property || !property.propertyHash) {
      message(root, t('detail.notFound'), 'error');
      return;
    }
    render(property);
  } catch (error) {
    message(root, error.status === 404
      ? t('detail.notFound')
      : t('detail.loadError', { message: error.message }), 'error');
  }
}

start();
