import { OFFICE_URL, indexOffices, nearestOffice, normalize, postcodeFromQuery, safeLink, safeVacancyLink } from './model.mjs';
document.documentElement.classList.add('js');
if (new URLSearchParams(location.search).get('embed') === '1') {
  document.documentElement.classList.add('embed-map');
  document.getElementById('office-schema')?.remove();
  const robots = document.createElement('meta');
  robots.name = 'robots'; robots.content = 'noindex, follow'; document.head.append(robots);
}

const $ = id => document.getElementById(id);
// Keep the reset control recognizable when externally hosted media is unavailable.
const resetImage = document.querySelector('#reset-map img');
const resetImageFallback = () => { $('reset-map').textContent = '↺'; };
resetImage.addEventListener('error', resetImageFallback);
if (resetImage.complete && !resetImage.naturalWidth) resetImageFallback();
const NL = [[50.72, 3.22], [53.62, 7.24]];
const REFRESH_MS = 15 * 60 * 1000;
const theme = getComputedStyle(document.documentElement);
const brandColor = token => theme.getPropertyValue(token).trim();
const mapColors = { activeBorder: brandColor('--color-accent'), boundary: brandColor('--color-map-boundary'), activeFill: brandColor('--color-accent'), neutralFill: brandColor('--color-map-neutral'), uncovered: '#ffffff', exterior: brandColor('--color-map-water') };
let data = null, dataTime = null, lastAttempt = 0, refreshing = false, sourceState = 'loading';
let selected = null, highlighted = null, activePin = null, hoveredArea = null;
let closeTimer, highlightTimer, searchTimer, searchVersion = 0;
let topology, polygons, geometryReady = false, regionSignature = '', markerSignature = '';
const layers = new Map(), officeLayers = new Map(), regions = new Map(), locations = new Map(), officeLinks = new Map();
const officeRatings = new Map();
let ratingsDate = '';
const escape = text => String(text ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

const map = L.map('map', { zoomControl: false, preferCanvas: true, minZoom: 6, maxZoom: 18, zoomSnap: .25, zoomDelta: .5, scrollWheelZoom: false, touchZoom: true, doubleClickZoom: false });
map.createPane('country-mask').style.zIndex = 350;
map.createPane('territories').style.zIndex = 390;
const regionGroup = L.layerGroup().addTo(map), markerGroup = L.layerGroup().addTo(map);
// Trackpad pinch commonly arrives as Ctrl+wheel. Consume it inside the map only.
$('map').addEventListener('wheel', event => { if (event.ctrlKey) event.preventDefault(); }, { passive: false });
const zoomControl = L.control.zoom({ position: 'bottomright' }).addTo(map);
$('map-controls').append(zoomControl.getContainer());
zoomControl.getContainer().querySelectorAll('a').forEach(button => button.setAttribute('aria-controls', 'map'));
let fullViewZoom;
function fitNetherlands(reset = false) {
  const wasFull = fullViewZoom === undefined || map.getZoom() <= fullViewZoom + .01;
  map.invalidateSize({ pan: false });
  fullViewZoom = map.getBoundsZoom(NL, false, L.point(32, 64));
  map.setMinZoom(fullViewZoom);
  if (reset || wasFull) map.setView(L.latLngBounds(NL).getCenter(), fullViewZoom, { animate: false });
}
fitNetherlands(true);
map.setMaxBounds(L.latLngBounds(NL).pad(.18));
map.on('click', () => map.scrollWheelZoom.enable());
$('map').addEventListener('focus', () => map.scrollWheelZoom.enable());
$('map').addEventListener('mouseleave', () => map.scrollWheelZoom.disable());
$('map').addEventListener('blur', () => map.scrollWheelZoom.disable());
map.attributionControl.setPrefix('<a href="https://leafletjs.com/">Leaflet</a>');
const tiles = L.tileLayer('https://service.pdok.nl/kadaster/brt-achtergrondkaart/wmts/v2_0/grijs/EPSG:3857/{z}/{x}/{y}.png', {
  maxZoom: 18, maxNativeZoom: 19, attribution: 'Achtergrond: <a href="https://www.pdok.nl/">PDOK / Kadaster</a>',
}).addTo(map);
map.attributionControl.addAttribution('PC4: <a href="https://www.cbs.nl/nl-nl/dossier/nederland-regionaal/geografische-data/gegevens-per-postcode">CBS / Esri Nederland</a>');
let tileFailures = 0;
tiles.on('tileerror', () => { if (++tileFailures >= 4 && geometryReady) showMapMessage('De achtergrondkaart is tijdelijk niet beschikbaar. De postcodegebieden blijven bruikbaar.'); });
tiles.on('tileload', () => { if (tileFailures >= 4 && geometryReady) $('map-message').hidden = true; tileFailures = 0; });

const popup = L.popup({ className: 'office-popup', maxWidth: 230, maxHeight: 180, offset: [0, -18], autoPan: false, closeButton: false, closeOnClick: false });
function fitPinPopup() {
  if (!map.hasLayer(popup)) return;
  const box = popup.getElement().getBoundingClientRect(), area = $('map').getBoundingClientRect(), margin = 16;
  const x = box.left < area.left + margin ? box.left - area.left - margin : Math.max(0, box.right - area.right + margin);
  const y = box.top < area.top + margin ? box.top - area.top - margin : Math.max(0, box.bottom - area.bottom + margin);
  if (x || y) {
    const offset = L.point(popup.options.offset);
    popup.options.offset = L.point(offset.x - x, offset.y - y);
    popup.getElement().classList.add('pin-popup-shifted');
    popup.update();
  }
}
function cancelPinClose() { clearTimeout(closeTimer); closeTimer = null; }
function delayPinClose() {
  if (closeTimer) return;
  closeTimer = setTimeout(() => {
    closeTimer = null;
    const element = popup.getElement();
    if (element?.matches(':hover') || (!hoveredArea && element?.contains(document.activeElement)) || activePin?.marker.getElement()?.matches(':hover')) return;
    map.closePopup();
  }, 600);
}
map.on('resize', () => {
  if (map.hasLayer(popup)) {
    popup.options.offset = L.point(0, -18); popup.update(); fitPinPopup();
  }
});
map.on('popupopen', () => {
  const element = popup.getElement();
  element.addEventListener('mouseenter', cancelPinClose);
  element.addEventListener('mouseleave', delayPinClose);
  element.addEventListener('focusin', cancelPinClose);
  element.addEventListener('focusout', delayPinClose);
});
map.on('popupclose', () => {
  cancelPinClose(); activePin = null;
  if (hoveredArea) choose(hoveredArea.code, null, hoveredArea.latlng);
  else setHighlight(null);
});
map.on('click movestart', () => { hoveredArea = null; map.closePopup(); setHighlight(null); });

function showMapMessage(text) { $('map-message').textContent = text; $('map-message').hidden = false; }
function showDefaultCard() {
  $('details').replaceChildren();
}
function styleFor(officeId) {
  const active = !!officeId && officeId === highlighted;
  const uncovered = !!data && !officeId;
  return { color: active ? mapColors.activeBorder : mapColors.boundary, weight: active ? 1.7 : .8,
    fillColor: active ? mapColors.activeFill : uncovered ? mapColors.uncovered : mapColors.neutralFill, fillOpacity: active ? .30 : uncovered ? .7 : officeId ? .035 : .08, opacity: active ? .9 : officeId ? .55 : 0 };
}
function setHighlight(id) {
  if (id === highlighted) return;
  const previous = highlighted; highlighted = id;
  for (const officeId of [previous, id]) {
    regions.get(officeId)?.setStyle(styleFor(officeId));
  }
}
function regroup() {
  if (!topology) return;
  const signature = [...(data?.postcodes.values() || [])].map(row => `${row.code}:${row.officeId}`).sort().join(',');
  if (signature === regionSignature && regions.size) return;
  officeLayers.clear();
  for (const [code, layer] of layers) {
    const id = data?.postcodes.get(code)?.officeId;
    if (id) { if (!officeLayers.has(id)) officeLayers.set(id, []); officeLayers.get(id).push(layer); }
  }
  regionSignature = signature; regionGroup.clearLayers(); regions.clear();
  const grouped = new Map();
  for (const geometry of topology.objects.pc4.geometries) {
    const id = data?.postcodes.get(geometry.properties.pc4)?.officeId || null;
    if (!grouped.has(id)) grouped.set(id, []);
    grouped.get(id).push(geometry);
  }
  for (const [id, geometries] of grouped) {
    const shape = topojson.merge(topology, geometries);
    const region = L.geoJSON(shape, { pane: 'territories', interactive: false, style: styleFor(id) }).addTo(regionGroup);
    if (id) regions.set(id, region);
  }
}
function updateMarkers() {
  const signature = JSON.stringify([...locations.values()].map(record => {
    const office = data?.offices.get(record.officeId);
    return [record, office?.title, office?.link];
  }));
  if (signature === markerSignature) return;
  markerSignature = signature;
  map.closePopup();
  markerGroup.clearLayers();
  for (const record of locations.values()) {
    const office = data?.offices.get(record.officeId);
    if (!office) continue;
    for (const location of record.locations) {
      const link = office.link ? `<a class="office-marker-link" href="${escape(office.link)}" target="_blank" rel="noopener" aria-label="${escape(office.title)}, open de lokale website"><span class="office-pin" aria-hidden="true"></span></a>` : '<span class="office-pin" aria-hidden="true"></span>';
      const icon = L.divIcon({ className: 'office-marker', html: link, iconSize: [28, 34], iconAnchor: [14, 32] });
      const marker = L.marker([location.lat, location.lng], { icon, keyboard: false, riseOnHover: true }).addTo(markerGroup);
      marker.on('mouseover', () => showPin(marker, data.offices.get(record.officeId)));
      marker.on('mouseout', delayPinClose);
      marker.getElement().addEventListener('focusin', () => showPin(marker, data.offices.get(record.officeId)));
      marker.getElement().addEventListener('focusout', delayPinClose);
    }
  }
}
function pinHTML(office) {
  return `<div class="pin-preview"><strong>${escape(office.title)}</strong>${office.link ? `<a href="${escape(office.link)}" target="_blank" rel="noopener">Naar de vestiging</a>` : ''}</div>`;
}
function showPin(marker, office) {
  cancelPinClose(); clearTimeout(highlightTimer); hoveredArea = null;
  activePin = { marker, officeId: office.id };
  choose(null, office.id, marker.getLatLng());
  popup.options.offset = L.point(0, -18);
  popup.setLatLng(marker.getLatLng()).setContent(pinHTML(office)).openOn(map);
  popup.getElement().classList.remove('pin-popup-shifted');
  requestAnimationFrame(fitPinPopup);
}
function nearestFor(code, point) {
  const reference = layers.get(code)?.getBounds().getCenter() || point;
  return nearestOffice(reference, locations, data?.offices);
}
function ratingsHTML(officeId) {
  const profiles = officeRatings.get(String(officeId));
  if (!profiles?.length) return '';
  return `<section class="office-ratings" aria-label="Waarderingen op ZorgkaartNederland"><h3>ZorgkaartNederland</h3>${profiles.map(profile => `<p>${profiles.length > 1 ? `<span>${escape(profile.name)}</span><br>` : ''}<a href="${escape(profile.url)}" target="_blank" rel="noopener">${profile.score === null ? 'Nog geen waarderingen' : `<strong>${escape(String(profile.score).replace('.', ','))}/10</strong> · ${profile.reviewCount} ${profile.reviewCount === 1 ? 'waardering' : 'waarderingen'}`}</a></p>`).join('')}<small>Bijgewerkt ${escape(ratingsDate)}</small></section>`;
}
function contactHTML(code, officeId) {
  const record = code ? data?.postcodes.get(code) : null;
  const nearby = code && !record ? nearestFor(code, selected?.reference) : null;
  const office = data?.offices.get(officeId ?? record?.officeId ?? nearby?.officeId);
  const uncovered = !!code && !record;
  const stale = sourceState === 'stale' ? '<p class="note">Live gegevens niet bereikbaar. Dit is de laatst beschikbare versie.</p>' : '';
  if (!data) return '<div class="contact-card"><h2>Dekking nog niet bekend</h2><p class="location">Vestigingsgegevens zijn niet beschikbaar. Probeer opnieuw of bekijk de <a href="https://dovida.nl/overzicht-van-onze-vestigingen/" target="_blank" rel="noopener">vestigingen op dovida.nl</a>.</p></div>';
  if (!office) return `<div class="contact-card"><h2>Verzorgingsgebied nog niet gekoppeld</h2><p class="location">Neem contact op met Dovida om de mogelijkheden in dit gebied te bespreken.</p>${stale}<div class="contact-links"><a class="primary-link" href="https://dovida.nl/aanvragen/#formulier" target="_blank" rel="noopener">Contact opnemen</a></div></div>`;
  const tel = office.phone.replace(/[^\d+]/g, '');
  const mail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(office.mail) ? office.mail : '';
  const addresses = locations.get(office.id)?.locations || [];
  const links = officeLinks.get(office.id);
  const contact = safeLink(links?.contact) || 'https://dovida.nl/aanvragen/#formulier';
  const vacancies = safeVacancyLink(links?.vacancies) || 'https://dovida.nl/werken-bij-dovida/';
  const actions = [['Contact opnemen', contact], ['Vacatures', vacancies], ['Diensten', safeLink(links?.services) || 'https://dovida.nl/onze-diensten/']];
  return `<div class="contact-card" data-office-id="${escape(office.id)}"><h2>${escape(office.title)}</h2><dl class="office-contact-list">
    <div><dt>Contactgegevens</dt><dd>${tel ? `<a href="tel:${escape(tel)}">${escape(office.phone)}</a>` : '—'}${mail ? `<br><a href="mailto:${escape(mail)}">${escape(mail)}</a>` : ''}</dd></div>
    ${addresses.slice(0, 2).map((item, index) => `<div class="office-address"><dt>${index ? 'Tweede adres' : 'Adres'}</dt><dd>${escape(item.address)}</dd></div>`).join('') || '<div class="office-address"><dt>Adres</dt><dd>—</dd></div>'}
    </dl>${ratingsHTML(office.id)}${uncovered ? '<p class="coverage-note">Dit gebied is nog niet officieel gekoppeld aan een Dovida-vestiging. Neem contact op met het dichtstbijzijnde kantoor om de mogelijkheden te bespreken.</p>' : ''}${stale}${code && geometryReady && !layers.has(code) ? '<p class="note">Deze postcode heeft nog geen gebied in deze editie van de CBS-kaart.</p>' : ''}<nav class="office-actions" aria-label="${escape(office.title)} informatie">${actions.map(([label, href], index) => `<a class="${index < 2 ? 'primary-link' : 'secondary-link'}" href="${escape(href)}" target="_blank" rel="noopener">${label}</a>`).join('')}</nav></div>`;
}
function choose(code, officeId, latlng) {
  clearTimeout(highlightTimer);
  const id = officeId ?? data?.postcodes.get(code)?.officeId ?? nearestFor(code, latlng)?.officeId ?? null;
  const state = !data ? 'unknown' : code && !data.postcodes.has(code) ? 'uncovered' : code && geometryReady && !layers.has(code) ? 'missing-boundary' : 'covered';
  const changed = !selected || selected.officeId !== id || selected.state !== state;
  selected = { code, officeId: id, reference: latlng, state };
  setHighlight(code && !data?.postcodes.has(code) ? null : selected.officeId);
  if (changed) $('details').innerHTML = contactHTML(code, selected.officeId);
}
function showCode(code) {
  hoveredArea = null; map.closePopup();
  const layer = layers.get(code);
  if (layer) {
    map.fitBounds(layer.getBounds(), { padding: [60, 80], maxZoom: 13 });
    choose(code, null, layer.getBounds().getCenter());
  } else {
    map.closePopup(); choose(code, null, null);
    $('search-status').textContent = data?.postcodes.has(code) ? 'Vestiging gevonden; geen kaartvlak beschikbaar voor deze postcode.' : 'Geen resultaat voor deze postcode.';
  }
}
function showOffice(id) {
  const group = officeLayers.get(id) || [];
  map.closePopup(); choose(null, id, null);
  if (group.length) {
    const bounds = L.latLngBounds([]); group.forEach(layer => bounds.extend(layer.getBounds()));
    map.fitBounds(bounds, { padding: [50, 80], maxZoom: 12 });
  }
}
function resetMap() {
  hoveredArea = null; map.closePopup(); selected = null; setHighlight(null); showDefaultCard();
  map.stop(); fitNetherlands(true); $('search').value = ''; clearSearch();
}
$('reset-map').addEventListener('click', resetMap);
function setMenuExpanded(expanded) {
  const collapsed = !expanded;
  $('sidebar').hidden = collapsed;
  document.querySelector('.workspace').classList.toggle('menu-collapsed', collapsed);
  $('toggle-menu').setAttribute('aria-expanded', String(!collapsed));
  $('toggle-menu').setAttribute('aria-label', collapsed ? 'Menu uitklappen' : 'Menu inklappen');
  $('toggle-menu').title = collapsed ? 'Menu uitklappen' : 'Menu inklappen';
  map.invalidateSize({ pan: false });
}
$('toggle-menu').addEventListener('click', () => setMenuExpanded($('sidebar').hidden));
const navigationBreakpoint = matchMedia('(max-width: 1100px)');
const syncNavigation = () => { $('site-navigation').open = !navigationBreakpoint.matches; };
navigationBreakpoint.addEventListener('change', syncNavigation);
syncNavigation();
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    if (navigationBreakpoint.matches) $('site-navigation').open = false;
    document.querySelector('.site-search').open = false;
  }
});

async function fetchJSON(url, timeout = 20000) {
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, { signal: controller.signal, credentials: 'omit', cache: url === OFFICE_URL ? 'no-cache' : 'default' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally { clearTimeout(timer); }
}
function updateStatus() {
  document.body.dataset.sourceState = sourceState;
  $('sync-dot').className = `sync-dot ${sourceState}`;
  const timestamp = dataTime ? new Intl.DateTimeFormat('nl-NL', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Amsterdam' }).format(new Date(dataTime)) : '';
  $('sync-dot').hidden = sourceState === 'live';
  $('sync-status').hidden = sourceState === 'live';
  $('sync-status').textContent = sourceState === 'live' ? '' : sourceState === 'stale' ? `Gegevens tijdelijk niet actueel · versie ${timestamp}` : sourceState === 'error' ? 'Vestigingsgegevens niet beschikbaar' : 'Vestigingsgegevens laden…';
  if (selected) {
    selected.officeId = selected.code ? data?.postcodes.get(selected.code)?.officeId ?? nearestFor(selected.code, selected.reference)?.officeId ?? null : selected.officeId;
    highlighted = selected.code && !data?.postcodes.has(selected.code) ? null : selected.officeId;
    $('details').innerHTML = contactHTML(selected.code, selected.officeId);
  }
  regroup();
  updateMarkers();
}
async function refreshOffices() {
  if (refreshing) return;
  refreshing = true; lastAttempt = Date.now();
  try {
    const raw = await fetchJSON(OFFICE_URL);
    // Validate the complete response before replacing the previous usable mapping.
    const next = indexOffices(raw);
    data = next; dataTime = new Date().toISOString(); sourceState = 'live';
  } catch (error) {
    console.warn('Dovida live data unavailable:', error.message);
    if (!data) {
      try {
        const saved = await fetchJSON('data/offices-snapshot.json');
        data = indexOffices(saved.offices); dataTime = saved.retrievedAt;
      } catch (fallbackError) { console.warn('Snapshot unavailable:', fallbackError.message); }
    }
    sourceState = data ? 'stale' : 'error';
  } finally { refreshing = false; updateStatus(); }
}
setInterval(() => { if (!document.hidden) refreshOffices(); }, REFRESH_MS);
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - lastAttempt >= REFRESH_MS) refreshOffices(); });

function clearSearch() { searchVersion++; clearTimeout(searchTimer); $('search-results').replaceChildren(); $('search-results').hidden = true; $('search-status').textContent = ''; }
function renderResults(results, version, message = '') {
  if (version !== searchVersion) return;
  const list = $('search-results'); list.replaceChildren(); list.hidden = !results.length;
  $('search-status').textContent = message || (results.length ? `${results.length} resultaten. Kies een resultaat.` : 'Geen resultaat. Probeer een andere postcode of plaats.');
  for (const result of results) {
    const li = document.createElement('li'), button = document.createElement('button'), subtitle = document.createElement('small');
    button.type = 'button'; button.append(document.createTextNode(result.label)); subtitle.textContent = result.type; button.append(subtitle);
    button.addEventListener('click', () => { clearSearch(); result.action(); }); li.append(button); list.append(li);
  }
}
async function search(query) {
  const version = ++searchVersion, term = normalize(query), code = postcodeFromQuery(query);
  if (!term) { clearSearch(); return; }
  if (code) {
    const record = data?.postcodes.get(code), office = data?.offices.get(record?.officeId);
    renderResults([{ label: `${code}${record ? ' · ' + [...record.cities].join(' / ') : ''}`, type: office?.title || (data ? 'Geen vestiging gekoppeld' : 'Vestigingsgegevens nog niet beschikbaar'), action: () => showCode(code) }], version); return;
  }
  if (term.length < 2) { renderResults([], version, 'Voer ten minste 2 tekens in.'); return; }
  const results = [];
  if (/^\d{2,3}$/.test(term)) {
    const codes = new Set([...layers.keys(), ...(data?.postcodes.keys() || [])]);
    for (const pc of [...codes].filter(pc => pc.startsWith(term)).sort().slice(0, 8)) {
      const record = data?.postcodes.get(pc); results.push({ label: `${pc}${record ? ' · ' + [...record.cities].join(' / ') : ''}`, type: data?.offices.get(record?.officeId)?.title || 'Postcodegebied', action: () => showCode(pc) });
    }
    renderResults(results, version); return;
  }
  for (const office of data?.offices.values() || []) {
    if (office.searchText.includes(term)) results.push({ label: office.title, type: 'Lokale vestiging · toon werkgebied', action: () => showOffice(office.id) });
    if (results.length >= 3) break;
  }
  renderResults(results, version, 'Plaatsen en gemeenten zoeken…');
  try {
    const url = new URL('https://api.pdok.nl/bzk/locatieserver/search/v3_1/free');
    url.search = new URLSearchParams({ q: query, fq: 'type:(woonplaats OR gemeente)', rows: '5' });
    const response = await fetchJSON(url.href, 8000);
    for (const doc of response.response.docs) {
      const point = /^POINT\(([-\d.]+) ([-\d.]+)\)$/.exec(doc.centroide_ll || '');
      if (!point) continue;
      results.push({ label: doc.weergavenaam, type: doc.type === 'gemeente' ? 'Gemeente · bekijk postcodegebieden' : 'Woonplaats · bekijk postcodegebieden', action: () => {
        hoveredArea = null; map.closePopup(); setHighlight(null); selected = null;
        map.setView([Number(point[2]), Number(point[1])], doc.type === 'gemeente' ? 11 : 12);
        $('details').innerHTML = `<div class="empty-card" style="display:block"><h2>${escape(doc.weergavenaam)}</h2><p>Selecteer een postcodegebied op de kaart om de bijbehorende vestiging te bekijken. De dekking kan binnen deze plaats of gemeente verschillen.</p></div>`;
      } });
    }
    renderResults(results, version);
  } catch { renderResults(results, version, results.length ? 'Plaatszoeker tijdelijk niet bereikbaar. Gevonden vestigingen:' : 'Plaatszoeker tijdelijk niet bereikbaar. Zoeken op postcode werkt wel.'); }
}
$('search').addEventListener('input', () => { clearSearch(); searchTimer = setTimeout(() => search($('search').value.trim()), 320); });
$('search-form').addEventListener('submit', event => { event.preventDefault(); clearTimeout(searchTimer); const code = postcodeFromQuery($('search').value); if (code) { clearSearch(); showCode(code); } else search($('search').value.trim()); });
$('search').addEventListener('keydown', event => { if (event.key === 'ArrowDown') { const first = $('search-results').querySelector('button'); if (first) { event.preventDefault(); first.focus(); } } if (event.key === 'Escape') clearSearch(); });
$('search-results').addEventListener('keydown', event => {
  const buttons = [...$('search-results').querySelectorAll('button')], index = buttons.indexOf(document.activeElement);
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); buttons[(index + (event.key === 'ArrowDown' ? 1 : buttons.length - 1)) % buttons.length]?.focus(); }
  if (event.key === 'Escape') { clearSearch(); $('search').focus(); }
});
document.addEventListener('keydown', event => { if (event.key === 'Escape') { hoveredArea = null; map.closePopup(); setHighlight(null); } });

showDefaultCard();
const officeLoading = refreshOffices();
const locationLoading = fetchJSON('data/office-locations.json').then(result => {
  for (const office of result.offices) locations.set(String(office.officeId), office);
  updateStatus();
}).catch(error => console.warn('Kantoorlocaties niet beschikbaar:', error.message));
const linksLoading = fetchJSON('data/office-links.json').then(result => {
  for (const office of result.offices) officeLinks.set(String(office.officeId), office);
  updateStatus();
}).catch(error => console.warn('Vestigingslinks niet beschikbaar:', error.message));
const ratingsLoading = fetchJSON('data/office-ratings.json').then(result => {
  const date = new Date(result.retrievedAt);
  if (!Number.isFinite(date.getTime()) || !Array.isArray(result.offices)) throw new Error('Ongeldige waarderingsgegevens');
  const validated = new Map();
  for (const office of result.offices) {
    if (!Array.isArray(office.profiles)) throw new Error('Ongeldige profielen');
    for (const profile of office.profiles) {
      const url = new URL(profile.url);
      if (url.origin !== 'https://www.zorgkaartnederland.nl' || !url.pathname.startsWith('/zorginstelling/') ||
          !Number.isSafeInteger(profile.reviewCount) || profile.reviewCount < 0 ||
          (profile.score === null ? profile.reviewCount !== 0 : !Number.isFinite(profile.score) || profile.score < 1 || profile.score > 10 || profile.reviewCount === 0)) throw new Error('Ongeldig waarderingsprofiel');
    }
    validated.set(String(office.officeId), office.profiles);
  }
  ratingsDate = date.toLocaleDateString('nl-NL');
  for (const [id, profiles] of validated) officeRatings.set(id, profiles);
  if (selected) $('details').innerHTML = contactHTML(selected.code, selected.officeId);
}).catch(error => console.warn('Waarderingen niet beschikbaar:', error.message));
try {
  topology = await fetchJSON('data/pc4.topojson', 60000);
  const geo = topojson.feature(topology, topology.objects.pc4);
  if (geo.type !== 'FeatureCollection' || !geo.features?.length) throw new Error('Geen kaartvlakken ontvangen');
  // Hide the tile provider's irregular extent outside the official PC4 outline.
  // This presentation mask never adds or changes coverage geometry.
  const outline = topojson.merge(topology, topology.objects.pc4.geometries);
  const rings = outline.coordinates.flatMap(polygon => polygon.map(ring => ring.map(([lng, lat]) => [lat, lng])));
  L.polygon([[[85, -180], [85, 180], [-85, 180], [-85, -180]], ...rings], {
    pane: 'country-mask', interactive: false, stroke: false, smoothFactor: 0,
    fillColor: mapColors.exterior, fillOpacity: 1, fillRule: 'evenodd',
  }).addTo(map);
  // Invisible PC4 hit areas preserve exact lookups; only dissolved office regions are drawn.
  polygons = L.geoJSON(geo, { smoothFactor: 1, bubblingMouseEvents: false, style: { stroke: false, fillOpacity: 0 }, onEachFeature(feature, layer) {
    const code = feature.properties.pc4; layers.set(code, layer);
    layer.on('mouseover mousemove', event => {
      if (!matchMedia('(hover: hover)').matches) return;
      if (!data?.postcodes.has(code)) {
        hoveredArea = null; clearTimeout(highlightTimer); setHighlight(null);
        if (activePin) delayPinClose();
        return;
      }
      hoveredArea = { code, latlng: event.latlng };
      if (activePin) { delayPinClose(); return; }
      choose(code, null, event.latlng);
    });
    layer.on('mouseout', () => {
      hoveredArea = null;
      clearTimeout(highlightTimer);
      highlightTimer = setTimeout(() => { if (!activePin) setHighlight(null); }, 100);
    });
    layer.on('click', event => {
      L.DomEvent.stopPropagation(event);
      hoveredArea = null; map.closePopup();
      choose(code, null, event.latlng); setMenuExpanded(true);
    });
  } }).addTo(map);
  geometryReady = true; regroup();
  map.attributionControl.addAttribution(`PC4-grenzen ${topology.sourceYear}`);
  $('map-message').hidden = true;
} catch (error) { console.error(error); showMapMessage('De postcodekaart kon niet worden geladen. Vernieuw de pagina. Je kunt wel een postcode zoeken voor contactgegevens.'); }
await Promise.all([officeLoading, locationLoading, linksLoading, ratingsLoading]);
// Recompute map dimensions when embedded containers resize, without parent-page access.
new ResizeObserver(() => fitNetherlands()).observe($('map'));
