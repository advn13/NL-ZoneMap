// The directory and regional panel remain usable when map scripts or geometry fail.
export async function createFinderMap({ offices, postcodes, locations, onOffice, onCode }) {
  if (!globalThis.L || !globalThis.topojson) throw new Error('Kaartbibliotheek niet beschikbaar');
  const L = globalThis.L, NL = [[50.72,3.22],[53.62,7.24]];
  const map = L.map('map', { zoomControl:false, scrollWheelZoom:false, preferCanvas:true, zoomSnap:.25, dragging:!matchMedia('(max-width:899px)').matches });
  const controls = L.control.zoom().addTo(map);
  document.getElementById('map-controls').append(controls.getContainer());
  map.attributionControl.setPrefix('<a href="https://leafletjs.com/">Leaflet</a>');
  const tiles = L.tileLayer('https://service.pdok.nl/kadaster/brt-achtergrondkaart/wmts/v2_0/grijs/EPSG:3857/{z}/{x}/{y}.png', {maxZoom:18, attribution:'Achtergrond: <a href="https://www.pdok.nl/">PDOK / Kadaster</a>'}).addTo(map);
  let failures = 0;
  tiles.on('tileerror', () => { if (++failures === 4) message('De achtergrondkaart is niet beschikbaar. Je kunt de werkgebieden en vestigingen wel kiezen.'); });
  const message = text => { const el = document.getElementById('map-message'); el.hidden = false; el.textContent = text; };
  const regions = new Map(), markers = new Map();
  let selected = null, activeCode = null, destroyed = false;
  const style = id => ({color:id === selected ? '#a32222' : '#657d71', weight:id === selected ? 2.5 : 1.2, fillColor:id === selected ? '#d73c3c' : '#9ab5a6', fillOpacity:id === selected ? .32 : .18});
  map.fitBounds(NL,{padding:[15,20],animate:false});
  for (const record of locations.values()) {
    const office = offices.get(String(record.officeId)); if (!office) continue;
    const list = [];
    for (const point of record.locations) {
      const marker = L.marker([point.lat,point.lng], {title:office.title, alt:office.title, icon:L.divIcon({className:'office-marker',html:'<span class="office-pin" aria-hidden="true"></span>',iconSize:[44,44],iconAnchor:[22,32]})}).addTo(map);
      marker.on('click', () => onOffice(office.id));
      const el = marker.getElement(); el.setAttribute('role','button'); el.setAttribute('aria-label',office.title);
      el.addEventListener('keydown', event => { if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); onOffice(office.id); } });
      list.push(marker);
    }
    markers.set(office.id,list);
  }
  function fit() { map.invalidateSize({pan:false}); map.fitBounds(NL,{padding:[15,20],animate:false}); }
  fit();
  const observer = new ResizeObserver(() => { map.invalidateSize({pan:false}); if (!selected) fit(); });
  observer.observe(document.getElementById('map'));
  const api = {
    select(id, code, zoom=true) {
      const previous = selected; selected = id; activeCode = code;
      for (const key of [previous,id]) {
        regions.get(key)?.setStyle(style(key));
        for (const m of markers.get(key) || []) m.getElement()?.classList.toggle('is-selected',key === id);
      }
      if (!zoom) return;
      const region = regions.get(id);
      if (region) map.fitBounds(region.getBounds(),{padding:[24,24],maxZoom:12,animate:false});
      else if (markers.get(id)?.length) map.setView(markers.get(id)[0].getLatLng(),10,{animate:false});
    },
    destroy() { destroyed = true; observer.disconnect(); map.remove(); },
    reset() { api.select(null,null,false); fit(); },
    resize() { map.invalidateSize({pan:false}); if (selected) api.select(selected,activeCode); else fit(); },
  };
  // Return the working pin map immediately; boundary loading cannot block search.
  (async () => {
    try {
      const response = await fetch('data/pc4.topojson'); if (!response.ok) throw new Error('Kaartvlakken ontbreken');
      const topology = await response.json(), grouped = new Map();
      if (destroyed) return;
      for (const g of topology.objects.pc4.geometries) {
        const id = postcodes.get(g.properties.pc4)?.officeId;
        if (id) { if (!grouped.has(id)) grouped.set(id,[]); grouped.get(id).push(g); }
      }
      for (const [id,geometries] of grouped) regions.set(id,L.geoJSON(topojson.merge(topology,geometries),{interactive:false,style:style(id)}).addTo(map));
      L.geoJSON(topojson.feature(topology,topology.objects.pc4), {style:{stroke:false,fillOpacity:0},onEachFeature(feature,layer) { layer.on('click', () => onCode(feature.properties.pc4)); }}).addTo(map);
      map.attributionControl.addAttribution(`PC4 ${topology.sourceYear}: <a href="https://www.cbs.nl/nl-nl/dossier/nederland-regionaal/geografische-data/gegevens-per-postcode">CBS / Esri Nederland</a>`);
      document.getElementById('map-message').hidden = true;
      if (selected) api.select(selected,activeCode);
    } catch { if (destroyed) return; message('De werkgebieden op de kaart zijn niet beschikbaar. Zoek op postcode of kies uit de lijst met vestigingen.'); }
  })();
  return api;
}
