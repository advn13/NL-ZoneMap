import { OFFICE_URL, indexOffices, normalize, postcodeFromQuery, safeLink, safeVacancyLink } from './model.mjs';
import { createFinderMap } from './finder-map.mjs';
const $ = id => document.getElementById(id);
const escape = text => String(text ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const params = new URLSearchParams(location.search);
const frozen = document.querySelector('meta[name="finder-snapshot"]') !== null;
if (params.get('embed') === '1') { document.documentElement.classList.add('embed-map'); $('office-schema')?.remove(); const meta=document.createElement('meta');meta.name='robots';meta.content='noindex, follow';document.head.append(meta); }
const mobile = matchMedia('(max-width:899px)'), navBreakpoint=matchMedia('(max-width:1100px)');
function syncNavigation() { $('site-navigation').open=!navBreakpoint.matches; }
navBreakpoint.addEventListener('change',syncNavigation); syncNavigation();
async function json(url) { const response=await fetch(url,{credentials:'omit',signal:AbortSignal.timeout(20000)}); if(!response.ok) throw new Error(`HTTP ${response.status}`); return response.json(); }
let data, map, selected=null, view='support', expanded=false, searchVersion=0, searchTimer;
let locations=new Map(), links=new Map(), ratings=new Map(), vacancies=null;
const noMatch='We kunnen deze locatie niet vinden. Controleer je postcode of probeer een plaatsnaam.';
const uncertain='Neem contact op om te bespreken wat er mogelijk is op jouw postcode.';
const date = value => new Intl.DateTimeFormat('nl-NL',{dateStyle:'long',timeZone:'Europe/Amsterdam'}).format(new Date(value));
function urlState(replace=false) {
  const url=new URL(location.href);
  for(const key of ['office','postcode','view']) url.searchParams.delete(key);
  if(selected?.officeId) url.searchParams.set('office',selected.officeId);
  if(selected?.code) url.searchParams.set('postcode',selected.code);
  if(view==='work') url.searchParams.set('view','work');
  if(url.href!==location.href) history[replace?'replaceState':'pushState'](null,'',url);
}
function localRatings(id) {
  // No numeric score without an explicitly documented reuse arrangement.
  const profiles=ratings.get(id)||[];
  return profiles.length ? `<p class="office-ratings">${profiles.map(p=>`<a href="${escape(p.url)}" target="_blank" rel="noopener">Bekijk deze vestiging op ZorgkaartNederland${profiles.length>1?' · '+escape(p.name):''}</a>`).join(' · ')}</p>` : '';
}
function vacancyRows(rows) {
  return `<ul class="vacancy-list">${rows.map(row=>{
    const destination=safeVacancyLink(row.url)||safeVacancyLink(row.apply_url);
    const role=row.role_kind==='participation'?'Cliëntenraad · medezeggenschap':row.role_kind==='supervisory'?'Toezichthoudende rol':'';
    return `<li class="vacancy-row"><h3>${escape(row.title)}</h3>${role?`<p class="role-kind">${role}</p>`:''}${row.work_location?`<p>Werklocatie: ${escape(row.work_location)}</p>`:''}${row.hours?`<p>${escape(row.hours)}</p>`:''}${row.salary?`<p>${escape(row.salary)}</p>`:''}${row.application_deadline?`<p>Reageren vóór ${escape(date(row.application_deadline))}</p>`:''}${destination?`<a href="${escape(destination)}" target="_blank" rel="noopener">${role?'Bekijk de rol':'Bekijk vacature'}</a>`:''}</li>`;
  }).join('')}</ul>`;
}
function workHTML(office) {
  const rows=(vacancies?.openings||[]).filter(row=>row.office_ids.includes(office.id));
  const source=vacancies?.offices.find(row=>row.officeId===office.id);
  const complete=vacancies?.refresh_status!=='error' && source?.status==='ok';
  const overview=safeVacancyLink(source?.overview_url)||safeVacancyLink(links.get(office.id)?.vacancies);
  return `<h3>Vacatures in ${escape(office.title.replace(/^Dovida\s*/,''))}</h3>${rows.length?vacancyRows(expanded?rows:rows.slice(0,3)):complete?'<p>Op dit moment staan hier geen vacatures online.</p>':'<p>We kunnen het actuele aanbod hier niet volledig controleren.</p>'}${rows.length>3?`<button type="button" id="all-vacancies" class="${expanded?'text-button':'primary-link'}" aria-expanded="${expanded}">${expanded?'Toon minder vacatures':`Bekijk alle ${rows.length} vacatures in ${escape(office.title.replace(/^Dovida\s*/,''))}`}</button>`:''}${vacancies?.last_successful_check?`<p class="checked">Vacatures laatst gecontroleerd op ${escape(date(source?.checked_at||vacancies.last_successful_check))}</p>`:''}${!complete?'<p class="note">Het aanbod kan gewijzigd zijn. Bekijk ook het officiële overzicht.</p>':''}${overview?`<p><a class="${rows.length>3&&!expanded?'':'primary-link'}" href="${escape(overview)}" target="_blank" rel="noopener">Officieel vacatureoverzicht</a></p>`:''}`;
}
function render() {
  const office=data?.offices.get(selected?.officeId);
  $('change-location').hidden=!selected;
  $('contact-details').hidden=!office;
  $('contact-details').replaceChildren();
  document.body.classList.toggle('has-selection',!!selected);
  if(!office) {
    $('details').innerHTML=selected?`<h2>Ondersteuning op jouw postcode</h2><p>${uncertain}</p><a class="primary-link" href="https://dovida.nl/aanvragen/">Bespreek jouw situatie</a>`:'<h2>Jouw regio, jouw mogelijkheden</h2><p>Vul je postcode of plaats in. Je vindt hier de lokale contactgegevens en vacatures.</p><p>Je kunt ook een kantoor op de kaart kiezen of de lijst met alle vestigingen bekijken.</p>';
    return;
  }
  const local=links.get(office.id), source=vacancies?.offices.find(row=>row.officeId===office.id);
  const tel=office.phone.replace(/[^\d+]/g,''), mail=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(office.mail)?office.mail:'';
  const coverage=selected.code && data.postcodes.get(selected.code)?.officeId===office.id?`Postcode ${selected.code} valt in het gepubliceerde werkgebied van deze vestiging.`:`Deze vestiging heeft ${office.codes.size} postcodes in het gepubliceerde werkgebied.`;
  const services=source?.services||[];
  const support=`${services.length?`<h3>Hulp die bij jouw situatie past</h3><ul class="services">${services.slice(0,3).map(s=>`<li><a href="${escape(safeLink(s.url)||office.link)}">${escape(s.title)}</a></li>`).join('')}</ul>`:`<p><a href="${escape(safeLink(local?.services)||office.link)}">Bekijk de ondersteuning bij deze vestiging</a></p>`}<h3>Een team in jouw regio</h3><p>Vertel het lokale team wat je nodig hebt. Samen bespreek je welke ondersteuning bij jouw situatie past.</p><p class="coverage-note">${uncertain}</p><h3>Kosten en mogelijkheden</h3><p>Welke financiering mogelijk is, hangt af van jouw situatie. <a href="https://dovida.nl/wat-kost-ondersteuning-aan-huis/">Lees meer over kosten en vergoedingen</a>.</p><div class="contact-links"><a class="primary-link" href="${escape(safeLink(local?.contact)||office.contact||office.link||'https://dovida.nl/aanvragen/')}">Bespreek jouw situatie</a></div>`;
  $('contact-details').innerHTML=`<h3>Contactgegevens</h3>${tel?`<p><a href="tel:${escape(tel)}">${escape(office.phone)}</a></p>`:''}${mail?`<p><a href="mailto:${escape(mail)}">${escape(mail)}</a></p>`:''}<dl class="office-contact-list">${(locations.get(office.id)?.locations||[]).map((item,i)=>`<dt>${i?'Tweede kantooradres':'Kantooradres'}</dt><dd>${escape(item.address)}</dd>`).join('')}</dl>`;
  $('details').innerHTML=`<article class="contact-card" data-office-id="${escape(office.id)}"><h2>${escape(office.title)}</h2><p class="coverage-note">${escape(coverage)}</p>${localRatings(office.id)}<div class="view-switch" role="group" aria-label="Wat zoek je in deze regio?"><button type="button" data-view="support" aria-pressed="${view==='support'}">Ondersteuning in deze regio</button><button type="button" data-view="work" aria-pressed="${view==='work'}">Werken in deze regio</button></div><div id="regional-content">${view==='support'?support:workHTML(office)}</div></article>`;
}
function select(officeId,code=null,{push=true,focus=true}={}) {
  selected={officeId,code}; expanded=false;
  render(); map?.select(officeId,code);
  $('regional-map').classList.add('has-selection');
  if(mobile.matches) $('regional-map').open=false;
  $('region-status').textContent=`${data.offices.get(officeId)?.title||'Locatie'} geselecteerd. ${view==='work'?'Vacatures':'Ondersteuning'} bijgewerkt.`;
  if(push) urlState();
  if(focus) $('details').focus({preventScroll:true});
}
function showCode(code) { clearSearch(); select(data.postcodes.get(code)?.officeId||null,code); }
function reset(push=true) { selected=null; render(); map?.reset(); $('regional-map').classList.remove('has-selection'); $('regional-map').open=true; $('search').value=''; clearSearch(); if(push) urlState(); }
function restore() {
  if(!data)return;
  const p=new URLSearchParams(location.search), id=p.get('office'), code=postcodeFromQuery(p.get('postcode')||'');
  view=p.get('view')==='work'?'work':'support';
  if(code) select(data.postcodes.get(code)?.officeId||null,code,{push:false,focus:false});
  else if(data.offices.has(id)) select(id,null,{push:false,focus:false}); else reset(false);
}
window.addEventListener('popstate',restore);
$('details').addEventListener('click',event=>{
  const button=event.target.closest('[data-view]');
  if(button) { view=button.dataset.view;expanded=false;render();urlState();$('details').querySelector(`[data-view="${view}"]`).focus();$('region-status').textContent=`${view==='work'?'Vacatures':'Ondersteuning'} voor ${data.offices.get(selected.officeId).title} bijgewerkt.`; }
  if(event.target.closest('#all-vacancies')) { expanded=!expanded;render();$('all-vacancies').focus(); }
});
$('reset-map').addEventListener('click',()=>reset());
$('change-location').addEventListener('click',()=>{ $('search').focus();$('search').select(); });
$('regional-map').addEventListener('toggle',()=>{if($('regional-map').open) map?.resize();});
mobile.addEventListener('change',()=>{ $('regional-map').open=!mobile.matches||!selected;map?.resize(); });
function clearSearch() { searchVersion++;clearTimeout(searchTimer);$('search-results').replaceChildren();$('search-results').hidden=true;$('search-status').textContent=''; }
function renderResults(results,version,message='') {
  if(version!==searchVersion)return;
  const list=$('search-results');list.replaceChildren();list.hidden=!results.length;
  $('search-status').textContent=message||(results.length?`${results.length} resultaten. Kies een resultaat.`:noMatch);
  let alternatives=false;
  for(const result of results) {
    if(result.secondary&&!alternatives) { const heading=document.createElement('li');heading.className='result-group';heading.textContent='Andere plaatsen';list.append(heading);alternatives=true; }
    const li=document.createElement('li'),button=document.createElement('button'),small=document.createElement('small');
    button.type='button';button.append(document.createTextNode(result.label));small.textContent=result.type;button.append(small);
    button.addEventListener('click',()=>{clearSearch();result.action();});li.append(button);list.append(li);
  }
}
async function search(query) {
  const version=++searchVersion,term=normalize(query),code=postcodeFromQuery(query);
  if(!data) { $('search-status').textContent='Vestigingsgegevens worden geladen. Probeer het zo nog eens.';return; }
  if(!term) {clearSearch();return;}
  if(code) {showCode(code);return;}
  if(term.length<2) {renderResults([],version,'Voer ten minste 2 tekens in.');return;}
  const results=[],seen=new Set();
  for(const office of data.offices.values()) {
    const cities=[...data.postcodes.values()].filter(row=>row.officeId===office.id).flatMap(row=>[...row.cities,...row.regions]);
    if(office.searchText.includes(term)||cities.some(city=>normalize(city).includes(term))) {
      seen.add(office.id); results.push({rank:normalize(office.title.replace(/^Dovida\s*/,''))===term?0:cities.some(city=>normalize(city)===term)?1:2,label:office.title,type:'Vestiging met een gepubliceerd werkgebied',action:()=>select(office.id)});
    }
  }
  results.sort((a,b)=>a.rank-b.rank);
  renderResults(results,version,'Andere plaatsen zoeken…');
  try {
    const url=new URL('https://api.pdok.nl/bzk/locatieserver/search/v3_1/free');url.search=new URLSearchParams({q:query,fq:'type:(woonplaats OR gemeente)',rows:5});
    const response=await json(url);
    for(const doc of response.response.docs) {
      // PDOK locates a place; only the office's published postcode assignments establish coverage.
      const name=normalize(doc.woonplaatsnaam||doc.gemeentenaam||doc.weergavenaam.split(',')[0]);
      const ids=new Set([...data.postcodes.values()].filter(row=>[...row.cities,...row.regions].some(city=>normalize(city)===name)).map(row=>row.officeId));
      results.push({label:doc.weergavenaam,secondary:true,type:ids.size?'Kies het gepubliceerde werkgebied':'Dekking bespreken met Dovida',action:()=>{
        if(ids.size===1) select([...ids][0]);
        else if(ids.size>1) renderResults([...ids].map(id=>({label:data.offices.get(id).title,type:'De dekking verschilt per postcode. Zoek op postcode voor zekerheid.',action:()=>select(id)})),++searchVersion);
        else {map?.reset();select(null,null);}
      }});
    }
    renderResults(results,version);
  } catch {renderResults(results,version,results.length?'Plaatszoeker tijdelijk niet bereikbaar. Kies een gevonden vestiging.':noMatch);}
}
$('search').addEventListener('input',()=>{clearSearch();searchTimer=setTimeout(()=>search($('search').value.trim()),300);});
$('search-form').addEventListener('submit',event=>{event.preventDefault();clearTimeout(searchTimer);search($('search').value.trim());});
$('search').addEventListener('keydown',event=>{if(event.key==='ArrowDown') {event.preventDefault();$('search-results').querySelector('button')?.focus();}if(event.key==='Escape')clearSearch();});
$('search-results').addEventListener('keydown',event=>{
  const buttons=[...$('search-results').querySelectorAll('button')],i=buttons.indexOf(document.activeElement);
  if(['ArrowDown','ArrowUp'].includes(event.key)) {event.preventDefault();buttons[(i+(event.key==='ArrowDown'?1:buttons.length-1))%buttons.length]?.focus();}
  if(event.key==='Escape') {clearSearch();$('search').focus();}
});
document.querySelector('.office-directory').addEventListener('click',event=>{
  const a=event.target.closest('a');if(!a||!data||event.ctrlKey||event.metaKey)return;
  const office=[...data.offices.values()].find(o=>o.link===a.href);if(office) {event.preventDefault();select(office.id);$('details').scrollIntoView({block:'nearest'});}
});
render();
const resources=await Promise.allSettled([json('data/offices-snapshot.json'),json('data/office-locations.json'),json('data/office-links.json'),json('data/office-ratings.json'),json('data/vacancies.json')]);
if(resources[0].status==='fulfilled') data=indexOffices(resources[0].value.offices);
for(const [i,set,key] of [[1,locations,'officeId'],[2,links,'officeId']]) if(resources[i].status==='fulfilled') for(const row of resources[i].value.offices)set.set(String(row[key]),row);
if(resources[3].status==='fulfilled')for(const row of resources[3].value.offices)ratings.set(String(row.officeId),row.profiles.filter(p=>{try{return new URL(p.url).origin==='https://www.zorgkaartnederland.nl';}catch{return false;}}));
if(resources[4].status==='fulfilled')vacancies=resources[4].value;
if(vacancies) $('national-roles').innerHTML=`<details><summary>Landelijke vacatures en rollen</summary>${vacancyRows(vacancies.openings.filter(row=>row.is_national))}<p class="checked">Vacatures laatst gecontroleerd op ${escape(date(vacancies.last_successful_check))}</p><a href="https://dovida.nl/werken-bij-dovida/vacatures-hoofdkantoor/">Officieel landelijk overzicht</a></details>`;
restore();
if(data) {
  $('sync-status').textContent='Werkgebieden uit de gepubliceerde postcodegegevens. Beschikbaarheid bespreek je met het lokale team.';
  try {map=await createFinderMap({...data,locations,onOffice:id=>select(id),onCode:showCode}); if(selected)map.select(selected.officeId,selected.code);}catch(error) { console.warn('Map startup:',error); $('map-message').textContent='De kaart is niet beschikbaar. Zoek op postcode of kies uit de lijst met vestigingen.'; }
  // Reuse the last valid state on failure; vacancy refreshes never run in visitors' browsers.
  async function refreshOffices() {
    try {
      const next=indexOffices(await json(OFFICE_URL));
      const signature=d=>JSON.stringify([...d.offices.values()].map(o=>[o.id,o.title,[...o.codes]]));
      const changed=signature(next)!==signature(data);
      data=next;document.body.dataset.sourceState='live';
      if(selected?.code)selected.officeId=data.postcodes.get(selected.code)?.officeId||null;
      render();
      if(changed&&map) {map.destroy();map=await createFinderMap({...data,locations,onOffice:id=>select(id),onCode:showCode});}
      if(selected)map?.select(selected.officeId,selected.code,false);
    }
    catch {document.body.dataset.sourceState='stale';$('sync-status').textContent='Live vestigingsgegevens zijn niet bereikbaar. We tonen de laatst opgeslagen gegevens.';}
  }
  if (!frozen) { refreshOffices();setInterval(()=>{if(!document.hidden)refreshOffices();},15*60*1000); }
} else $('sync-status').textContent='Vestigingsgegevens zijn niet beschikbaar. Gebruik de links in de lijst met vestigingen.';
