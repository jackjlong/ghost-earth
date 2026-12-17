/* Loaded after the verified local atlas data. No network requests. */
const el = (id) => document.getElementById(id)
const { places, sources, assets, flights, memories } = atlas
const canvas = el('photo'),
  ctx = canvas.getContext('2d')
const cache = new Map()
let place, index, year, split, marks, selected, timer, drag
let cx,
  cy,
  span,
  width,
  height,
  ratio = 0.56
const pad = (n) => String(n).padStart(2, '0')
const clamp = (v, a, b) => Math.max(a, Math.min(v, b))
const label = (k) => (k === 'map' ? place.map : ['61', '68'].includes(k) ? '19' + k : '20' + k)
const screen = ([x, y]) => [
  width / 2 + ((x - cx) * width) / span,
  height / 2 + ((cy - y) * width) / span,
]
function photo(k, site = place) {
  const key = site.id + k
  if (!cache.has(key)) {
    const img = new Image()
    img.onload = paint
    img.src = assets[key]
    cache.set(key, img)
  }
  return cache.get(key)
}
function paint() {
  if (!place || !width || !height) return
  const [w, s, e, n] = place.box
  span = clamp(span, 380, Math.max(e - w, ((n - s) * width) / height))
  const half = Math.min(span / 2, (e - w) / 2),
    high = Math.min((span * height) / width / 2, (n - s) / 2)
  cx = clamp(cx, w + half, e - half)
  cy = clamp(cy, s + high, n - high)
  const [x, y] = screen([w, n]),
    k = width / span
  ctx.clearRect(0, 0, width, height)
  function draw(date, from, to) {
    const img = photo(date)
    if (!img.naturalWidth) return
    ctx.save()
    ctx.beginPath()
    ctx.rect(from, 0, to - from, height)
    ctx.clip()
    ctx.drawImage(img, x, y, (e - w) * k, (n - s) * k)
    ctx.restore()
  }
  const cut = ratio * width
  draw(year, 0, split ? cut : width)
  if (split) draw('22', cut, width)
  if (marks) {
    ctx.save()
    ctx.strokeStyle = '#ffad58'
    ctx.fillStyle = '#ff973226'
    ctx.lineWidth = 2
    ctx.shadowColor = '#231600'
    ctx.shadowBlur = 3
    ctx.setLineDash([7, 4])
    for (const path of place.lines) {
      ctx.beginPath()
      path.xy.forEach((p, i) => (i ? ctx.lineTo(...screen(p)) : ctx.moveTo(...screen(p))))
      if (path.polygon) ctx.fill()
      ctx.stroke()
    }
    for (const p of place.points) {
      const point = el('pin' + p.id)
      const earlier = screen(p.byYear?.[year] || p.xy)
      const [u, v] = split && earlier[0] >= cut ? screen(p.xy) : earlier
      if (p.kind === 'area') {
        ctx.beginPath()
        ctx.arc(u, v, 130 * k, 0, Math.PI * 2)
        ctx.stroke()
      }
      point.style.left = u + 'px'
      point.style.top = v + 'px'
      point.classList.toggle('hot', p === selected)
    }
    ctx.restore()
  }
  el('divider').style.left = 100 * ratio + '%'
  el('slider').value = Math.round(100 * ratio)
  const length =
    [5000, 2000, 1000, 500, 200, 100, 50, 20, 10].find(
      (l) => l * k <= Math.min(width * 0.16, 98),
    ) || 10
  el('scale').innerHTML = length + ' ft<i style="width:' + length * k + 'px"></i>'
}
new ResizeObserver(() => {
  width = canvas.clientWidth
  height = canvas.clientHeight
  const dpr = Math.min(devicePixelRatio, 2)
  canvas.width = Math.round(width * dpr)
  canvas.height = Math.round(height * dpr)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  paint()
}).observe(canvas)
function resetFrame() {
  ;[cx, cy, span] = place.focus
  if (place.id === 'chaha') span = Math.max(span, (6000 * canvas.clientWidth) / canvas.clientHeight)
  ratio = place.id === 'chaha' ? 0.66 : 0.56
  clearSelection()
  paint()
}
function zoom(amount, x = width / 2, y = height / 2) {
  const old = span
  span = clamp(old * amount, 380, place.box[2] - place.box[0])
  cx += ((x - width / 2) * (old - span)) / width
  cy -= ((y - height / 2) * (old - span)) / width
  paint()
}
canvas.onpointerdown = (e) => {
  if (drag) return
  canvas.setPointerCapture(e.pointerId)
  drag = {
    id: e.pointerId,
    x: e.offsetX,
    y: e.offsetY,
    slide: split && Math.abs(e.offsetX - ratio * width) < 28,
  }
}
canvas.onpointermove = (e) => {
  if (!drag) {
    canvas.style.cursor = split && Math.abs(e.offsetX - ratio * width) < 28 ? 'ew-resize' : 'grab'
    return
  }
  if (drag.id !== e.pointerId) return
  if (drag.slide) ratio = clamp(e.offsetX / width, 0, 1)
  else {
    cx -= ((e.offsetX - drag.x) * span) / width
    cy += ((e.offsetY - drag.y) * span) / width
    drag.x = e.offsetX
    drag.y = e.offsetY
  }
  paint()
}
canvas.onlostpointercapture = () => {
  drag = null
}
canvas.onwheel = (e) => {
  e.preventDefault()
  zoom(Math.exp(clamp(e.deltaY * 0.002, -0.5, 0.5)), e.offsetX, e.offsetY)
}
el('slider').oninput = (e) => {
  ratio = +e.target.value / 100
  paint()
}
el('plus').onclick = () => zoom(0.65)
el('minus').onclick = () => zoom(1 / 0.65)
el('reset').onclick = resetFrame
el('tog').onclick = () => {
  const large = document.body.classList.toggle('expand')
  el('tog').setAttribute('aria-label', large ? 'Collapse image' : 'Expand image')
  el('tog').textContent = large ? '×' : '⛶'
}
function stamp(k) {
  const name = { map: 'USGS map', 68: 'Aerial', 61: 'Lake plan' }[k]
  const water = place.id === 'bridge' && flights[k]
  return '<b>' + label(k) + '</b> ' + (name || (water ? water.level.toFixed(2) + ' ft' : 'Aerial'))
}
function show() {
  for (const id of ['divider', 'late', 'slider']) el(id).hidden = !split
  el('early').innerHTML = stamp(year)
  el('late').innerHTML = stamp('22')
  el('pinlayer').hidden = !marks
  for (const [id, on] of [
    ['split', split],
    ['marks', marks],
  ]) {
    el(id).classList.toggle('on', on)
    el(id).setAttribute('aria-pressed', on)
  }
  for (const b of el('years').children) {
    b.classList.toggle('active', b.dataset.key === year)
    b.classList.toggle('later', split && b.dataset.key === '22')
  }
  const type =
    {
      map: 'USGS · map symbols',
      68: '1968 mosaic · filling era',
      61: 'Proposed lake · 399 ft fit error',
    }[year] || 'USDA · NAIP'
  el('caption').textContent = type + (split ? '  /  Drag the divider' : '  /  Drag to pan')
  if (place.id === 'bridge') {
    for (const b of el('bars').children) b.classList.toggle('chosen', b.dataset.key === year)
    const f = flights[year]
    el('detail').textContent = f
      ? f.date +
        '  ·  ' +
        f.level.toFixed(2) +
        ' ft' +
        (split
          ? '  /  2022-07-04  ·  ' + (flights['22'].level - f.level).toFixed(2) + ' ft difference'
          : '')
      : 'Choose a bar to see the water on that flight date.'
  }
  paint()
}
function stop() {
  clearInterval(timer)
  timer = null
  el('tour').textContent = '▶ Play'
}
function choose(k) {
  stop()
  year = k
  if (year === '22') split = false
  show()
}
el('split').onclick = () => {
  stop()
  if (year === '22') year = place.compare[0]
  split = !split
  if (ratio <= 0.03 || ratio >= 0.97) ratio = 0.56
  show()
}
el('marks').onclick = () => {
  marks = !marks
  if (!marks) clearSelection()
  show()
}
el('tour').onclick = () => {
  if (timer) return stop()
  split = false
  let frame = 0
  year = place.years[frame]
  show()
  el('tour').textContent = 'Ⅱ Pause'
  timer = setInterval(() => {
    year = place.years[++frame]
    show()
    if (frame === place.years.length - 1) stop()
  }, 2000)
}
function clearSelection() {
  selected = null
  el('note').hidden = true
  document.querySelectorAll('.pt').forEach((b) => b.classList.remove('on'))
}
function inspect(p, closeUp = false) {
  stop()
  clearSelection()
  selected = p
  marks = true
  if (closeUp) {
    const target = p.byYear?.[year] || p.xy
    span = Math.min(place.focus[2], p.id === 'T14' ? 3400 : 1450)
    cx = target[0]
    cy = target[1] - (0.14 * span * height) / width
    ratio = 0.77
    if (innerWidth <= 820) window.scrollTo(0, 0)
  }
  el('pt' + p.id)?.classList.add('on')
  const depth =
    p.depth == null
      ? ''
      : '<p><b>' +
        p.depth +
        ' ft below full pool</b> · modeled bed. Nearest sounding ' +
        p.reading +
        ' ft, ' +
        p.distance +
        ' ft away (row ' +
        p.index +
        ').</p>'
  el('note').innerHTML =
    '<div class="row"><small>' +
    p.id +
    ' · ' +
    p.kind +
    '</small><button id="dismiss" aria-label="Close note">×</button></div><strong>' +
    p.title +
    '</strong><p>' +
    p.detail +
    '</p>' +
    depth +
    '<div class="row"><button id="sheetOpen">All years</button><button id="focus">Zoom</button></div>'
  el('note').hidden = false
  el('dismiss').onclick = () => {
    clearSelection()
    paint()
  }
  el('sheetOpen').onclick = () => compareSpot(p)
  el('focus').onclick = () => {
    inspect(p, true)
    el('note').hidden = true
  }
  show()
}
function control(text, onclick, cls = '', id = '') {
  const b = document.createElement('button')
  b.className = cls
  if (id) b.id = id
  b.textContent = text
  b.onclick = onclick
  return b
}

// Each panel samples a fixed-size north-up window directly from the corresponding layer.
function compareSpot(p) {
  const extent = p.width || { bridge: 2300, park: 3200, glen: 2800, ranch: 850 }[place.id] || 1200
  const depth =
    p.depth == null
      ? ''
      : '<p><b>' +
        p.depth +
        ' ft below full pool</b> at the modeled lakebed. Nearest measured depth ' +
        p.reading +
        ' ft, ' +
        p.distance +
        ' ft away. The survey cannot establish whether a structure remains.</p>'
  const origin = p.byYear
    ? 'Frames centered separately using the road junction and features in each image.'
    : 'Same grid center in each frame. Local image shifts can move a feature off center.'
  openPanel(
    place.place + ' · ' + (p.id || 'Map selection'),
    '<h2>' +
      p.title +
      '</h2><p>' +
      p.detail +
      '</p><div id="sheet"></div><p id="sheetSource">' +
      extent.toLocaleString('en-US') +
      ' ft across each frame · ' +
      origin +
      ' Select a frame to open it.</p>' +
      depth +
      '<div class="under">' +
      place.limit +
      '</div><div id="sheetNav" class="flex"></div>',
  )
  for (const k of place.years) {
    const [x, y] = p.byYear?.[k] || p.xy
    const b = control('', () => {
      el('modal').close()
      clearSelection()
      cx = x
      cy = y
      span = extent * Math.max(1, (width / height) * 0.72)
      split = false
      marks = false
      choose(k)
      window.scrollTo(0, 0)
    })
    const title =
      { map: 'Map', 68: 'Filling era', 61: 'Plan' }[k] ||
      (place.id === 'bridge' ? flights[k].level.toFixed(2) + ' ft' : 'Aerial')
    b.innerHTML =
      '<canvas width="660" height="454"></canvas><span>' + label(k) + ' · ' + title + '</span>'
    const c = b.firstChild.getContext('2d')
    frame(c, place, p, k, extent)
    el('sheet').append(b)
  }
  if (place.points.length > 1 && p.id) {
    const pts = place.points
    const next = pts[(pts.indexOf(p) + 1) % pts.length]
    el('sheetNav').append(control('Next · ' + next.id + ' →', () => compareSpot(next), 'btn'))
  }
  el('sheetNav').append(
    control(
      'Show on map',
      () => {
        el('modal').close()
        if (p.id) {
          inspect(p, true)
          el('note').hidden = true
        }
        window.scrollTo(0, 0)
      },
      'btn major',
    ),
  )
}
function spotAt(u, v) {
  const x = cx + (span * (u - width / 2)) / width
  const y = cy - (span * (v - height / 2)) / width
  const [w, s, e, n] = place.box
  if (x < w || x > e || y < s || y > n) return
  compareSpot({
    title: 'One spot through time',
    xy: [x, y],
    width: Math.round(clamp(span * 0.42, 700, 3200) / 100) * 100,
    detail:
      'Grid center ' +
      Math.round(x).toLocaleString('en-US') +
      ' E, ' +
      Math.round(y).toLocaleString('en-US') +
      ' N · Texas North Central, US survey feet. This is your selection. No building or occupant is inferred.',
  })
}
canvas.ondblclick = (e) => spotAt(e.offsetX, e.offsetY)
el('spot').onclick = () => spotAt(width / 2, height / 2)

const findings = [
  [
    'HW',
    'The old highway',
    'Visible in 2014',
    'The diagonal road is clear in the drought. At a lake level 7.38 ft higher in 2022 it is almost invisible.',
    2300,
    ['68', '14', '22'],
  ],
  [
    'ES',
    'E-Bar-S Ranch',
    'Possible continuity',
    'Cecil Stewart worked here as a boy. A long roof sits in almost the same place relative to the road in both aerials. These could be different buildings.',
    900,
    ['map', '68', '22'],
  ],
  [
    'C4',
    'The loop drive',
    'Remains unknown',
    'Three building symbols beside Chaha Road. A curved drive in 1968. Water even in the drought of 2014. The household remains unidentified.',
    1180,
    ['map', '68', '14'],
  ],
]
function frame(c, site, p, k, extent) {
  const [w, s, e, n] = site.box
  const [x, y] = p.byYear?.[k] || p.xy
  const scale = c.canvas.width / extent
  const img = photo(k, site)
  const render = () =>
    c.drawImage(
      img,
      c.canvas.width / 2 + (w - x) * scale,
      c.canvas.height / 2 + (y - n) * scale,
      (e - w) * scale,
      (n - s) * scale,
    )
  if (img.naturalWidth) render()
  else img.addEventListener('load', render, { once: true })
}
function survival() {
  openPanel(
    'Ghost Earth   /   Lake Ray Hubbard, Texas',
    '<section id="proof"><h2>What survived the flood?</h2><div id="cases"></div><div class="fine">USGS historical maps · USGS 1968 via NCTCOG · USDA NAIP via TxGIO · TWDB daily levels<br>North up. Scale varies by row. Ranch frames centered separately. Last aerial 2022. Local research copy.</div></section>',
  )
  for (const [id, title, status, text, extent, dates] of findings) {
    const i = places.findIndex((s) => s.points.some((p) => p.id === id))
    const site = places[i]
    const p = site.points.find((p) => p.id === id)
    const b = control(
      '',
      () => {
        visit(i)
        compareSpot(p)
      },
      'proofRow',
    )
    b.innerHTML =
      '<div><small>' + status + '</small><h3>' + title + ' ↗</h3><p>' + text + '</p></div>'
    for (const k of dates) {
      const tile = document.createElement('div')
      const date = k === 'map' ? site.map : k === '68' ? '1968' : '20' + k
      tile.innerHTML =
        '<canvas width="600" height="476"></canvas><b>' +
        date +
        (k === 'map' ? ' · Map' : '') +
        '</b>'
      frame(tile.firstChild.getContext('2d'), site, p, k, extent)
      b.append(tile)
    }
    el('cases').append(b)
  }
}
el('survival').onclick = survival

function featureBox(box) {
  switch (place.id) {
    case 'bridge':
      box.innerHTML =
        '<small>Lake elevation on seven flight dates · ft</small><div id="bars"></div><p id="detail"></p>'
      for (const [key, f] of Object.entries(flights)) {
        const b = control('', () => {
          choose(key)
          if (innerWidth <= 820) window.scrollTo(0, 0)
        })
        b.innerHTML =
          '<span>' +
          f.level.toFixed(2) +
          '</span><i style="height:' +
          (f.level - 425) * 4 +
          'px"></i>' +
          label(key)
        b.title = f.date + ' · ft above datum, bars begin at 425 ft'
        b.dataset.key = key
        el('bars').append(b)
      }
      break
    case 'zion':
      box.innerHTML =
        '<small>1965 · Appraisals of the same land</small><h3>$1,972 &nbsp; / &nbsp; $21,440</h3><p>Dallas expert &nbsp; / &nbsp; Owners’ expert</p>'
      box.append(
        control(
          'Reveal jury award',
          (e) => {
            e.target.textContent = 'Jury award · $19,757'
          },
          'btn major',
          'jury',
        ),
        control(
          'Read the plat',
          () => {
            openPanel(
              'Zion Road · 2019 survey',
              '<h2>Find case 45933-C</h2><img alt="Street easement survey" src="' +
                assets.plat +
                '">' +
                ref('plat'),
            )
          },
          'btn',
          'plat',
        ),
      )
      break
    case 'barnes':
      box.innerHTML =
        '<small>Cross the bridge at 1877 rates</small><div class="row"><select id="rate" aria-label="Toll class"><option value="40">Two-horse wagon</option><option value="25">Horse and buggy</option><option value="5">On foot</option><option value="10">Horse and rider</option><option value="3">Cattle</option><option value="2">Sheep, goats or hogs</option><option value="5">Loose horses</option></select><input id="qty" aria-label="Quantity" type="number" min="1" max="9999" value="1" style="width:70px"></div><div id="fee"></div>'
      el('rate').onchange = el('qty').oninput = () => {
        el('fee').textContent =
          el('qty').value && el('qty').validity.valid
            ? '$' + ((el('rate').value * el('qty').value) / 100).toFixed(2)
            : '—'
      }
      el('rate').onchange()
      break
    case 'anderson':
      box.innerHTML =
        '<small>Naomi to Thomas · October 16, 1864</small><h3>“I have the prettiest wheat in the neighborhood.”</h3>' +
        ref('letter')
      break
    case 'park':
    case 'farm': {
      const first = place.id === 'park'
      box.innerHTML = '<small>Follow the Herfurth family</small>'
      box.append(
        control(
          first ? 'Visit the second farm →' : '← Return to the first farm',
          () => visit(first ? 7 : 6),
          'btn major',
        ),
      )
      break
    }
    case 'glen':
      box.innerHTML =
        '<small>1961 · Planned inundation</small><p>Wavy lines show the proposed lake. Orange lines trace five approximate land divisions. The marker locates the cemetery.</p>'
      break
    case 'ranch':
      box.innerHTML =
        '<small>Test the roof against the road junction</small><p>1968 &nbsp; 112 ft east · 244 ft north<br>2022 &nbsp; 108 ft east · 256 ft north</p>'
      break
    case 'chaha':
      box.innerHTML =
        '<small>11 mapped buildings · 2 crossings</small><p>Start with the loop drive at C4. J1 takes you to the lost intersection.</p>'
      break
    default:
      box.innerHTML = '<small>Find the frontage</small>'
  }
  if (place.id === 'bridge')
    box.append(
      control(
        'See the crossing in all nine frames →',
        () => compareSpot(place.points[0]),
        'sheetLink',
      ),
    )
  if (!['bridge', 'zion'].includes(place.id)) {
    for (const p of place.points) {
      const b = control(p.id, () => compareSpot(p), 'pt', 'pt' + p.id)
      b.title = p.title
      b.setAttribute('aria-label', p.id + ' · ' + p.title)
      box.append(b)
    }
  }
}
function visit(i) {
  stop()
  if (el('modal').open) el('modal').close()
  document.body.classList.remove('expand')
  el('tog').textContent = '⛶'
  el('tog').setAttribute('aria-label', 'Expand image')
  index = (i + places.length) % places.length
  place = places[index]
  year = place.compare[0]
  split = true
  marks = place.id !== 'bridge'
  el('pinlayer').replaceChildren()
  for (const p of place.points) {
    const b = control(p.id, () => inspect(p), 'pin', 'pin' + p.id)
    b.title = p.title
    b.setAttribute('aria-label', p.id + ' · ' + p.title)
    el('pinlayer').append(b)
  }
  el('years').replaceChildren()
  for (const k of place.years) {
    const b = control(label(k), () => choose(k))
    b.dataset.key = k
    el('years').append(b)
  }
  el('content').innerHTML =
    '<div class="tag">' +
    pad(index + 1) +
    ' / ' +
    pad(places.length) +
    ' &nbsp; · &nbsp; ' +
    place.place +
    '</div><h1>' +
    place.title +
    '</h1><p class="lead">' +
    place.lead +
    '</p><div class="box"></div>' +
    place.story.map((t) => '<p>' + t + '</p>').join('') +
    '<div class="under"><small>What the evidence supports</small>' +
    place.limit +
    '</div>'
  featureBox(document.querySelector('.box'))
  el('content').append(control('See ' + place.refs.length + ' records ↗', records, 'btn'))
  el('content').scrollTop = 0
  el('forward').textContent = 'Next · ' + places[(index + 1) % places.length].place + '  →'
  const rail = el('rail')
  Array.from(rail.children).forEach((b, n) => b.classList.toggle('on', n === index))
  const active = rail.children[index]
  rail.scrollLeft = active.offsetLeft - (rail.clientWidth - active.offsetWidth) / 2
  window.scrollTo(0, 0)
  resetFrame()
  show()
}
function ref(key) {
  const [name, url] = sources[key]
  return (
    '<a class="ref" target="_blank" rel="noopener noreferrer" href="' + url + '">' + name + ' ↗</a>'
  )
}
function openPanel(kind, html) {
  stop()
  el('kind').textContent = kind
  el('inside').innerHTML = html
  if (!el('modal').open) el('modal').showModal()
  el('modal').scrollTop = 0
}
function geo() {
  const features = []
  for (const s of places) {
    const common = {
      place: s.place,
      limit: s.limit,
      sources: s.refs.map((k) => sources[k][1]),
      assessment: s.assessment,
    }
    for (const { xy, lonlat, byYear, ...p } of s.points) {
      features.push({
        type: 'Feature',
        properties: { ...common, ...p },
        geometry: { type: 'Point', coordinates: lonlat },
      })
    }
    for (const p of s.lines) {
      const geometry = p.polygon
        ? { type: 'Polygon', coordinates: [p.lonlat] }
        : { type: 'LineString', coordinates: p.lonlat }
      features.push({ type: 'Feature', properties: { ...common, title: p.title }, geometry })
    }
  }
  return { type: 'FeatureCollection', features }
}
function download() {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(geo(), null, 2)], { type: 'application/geo+json' }),
  )
  a.download = 'ray-hubbard-sites.geojson'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
function records() {
  const criteria = [
    'Source reliability',
    'Spatial precision',
    'Temporal precision',
    'Interpretive certainty',
  ]
  const layers = place.years
    .filter((k) => flights[k])
    .map(
      (k) =>
        '<a class="ref" target="_blank" rel="noopener noreferrer" href="https://imagery.geographic.texas.gov/server/rest/services/NAIP/NAIP' +
        k +
        '_NCCIR_' +
        (+k >= 18 ? '60cm' : '1m') +
        '/ImageServer">USDA · ' +
        label(k) +
        ' via TxGIO ↗</a>',
    )
  openPanel(
    'Evidence & methods · ' + place.place,
    '<h2>' +
      place.sub +
      '</h2><p>' +
      place.limit +
      '</p><dl>' +
      criteria.map((c, i) => '<dt>' + c + '</dt><dd>' + place.assessment[i] + '</dd>').join('') +
      '</dl>' +
      place.refs.map(ref).join('') +
      layers.join('') +
      '<h3>Reading the photographs</h3><p>Dallas began deliberate filling on December 1, 1968. The 1968 mosaic already shows water and construction in places. Its exact capture day is unknown. Black edges and striped margins mean coverage ends. The last aerial here is from 2022.</p>' +
      '<p>Double-click any location to see all available years. On a phone, pan to center a location and choose Spot. North is up. Images share a Texas North Central grid in US survey feet. Local shifts of tens of feet occur. Marks carry historical locations across years, even when the original feature is gone. Rings are approximate search areas. Map symbols can be displaced or enlarged.</p>' +
      '<p>At Muddy Creek each water level is the daily reservoir elevation for the central image tile’s date. The chart starts at 425 ft. At Chaha, depths refer to the modeled lakebed below full pool and the nearest measured point. Neither identifies objects on the bottom.</p>' +
      '<p>Local research copy. Consult custodians before redistributing imagery. Locations are unsuitable for navigation, property decisions or site access.</p>' +
      ref('water') +
      ref('level') +
      ref('survey') +
      '<h3>Take the evidence with you</h3><p>WGS84 · ' +
      geo().features.length +
      ' features. Each includes its source links and limits. Approximate sites are exported at their reference centers.</p><button class="btn major" id="download">Export all sites · GeoJSON</button>',
  )
  el('download').onclick = download
}
function placeLink(s, i) {
  const b = control('', () => visit(i), 'place')
  b.innerHTML = '<span>' + pad(i + 1) + ' &nbsp; ' + s.place + '<small>' + s.sub + '</small></span>'
  return b
}
el('browse').onclick = () => {
  openPanel(
    'Lake Ray Hubbard · Texas',
    '<div id="mapIndex"><img alt="Lake outline" src="' +
      assets.lake +
      '"></div><h2>Before the Water</h2><p>Ten places around the East Fork of the Trinity. Choose a crossing, a farm or a community.</p><div id="list"></div>',
  )
  places.forEach((s, i) => {
    el('list').append(placeLink(s, i))
    const b = control(pad(i + 1), () => visit(i))
    b.title = s.place
    b.style.left = (s.focus[0] - 2552400) / 408 + '%'
    b.style.top = (7061760 - s.focus[1]) / 932 + '%'
    el('mapIndex').append(b)
  })
}
el('people').onclick = () => {
  openPanel(
    'Family histories · testimony · land records',
    '<h2>Who lived here?</h2><input id="search" type="search" aria-label="Find a name or place" placeholder="Search Herfurth, Roberts, Stewart…"><div id="stories"></div><h3 id="related">Places in the records</h3><div class="cards" id="links"></div>',
  )
  const filter = () => {
    const q = el('search').value.trim().toLowerCase()
    const hits = memories.filter((m) => JSON.stringify(m).toLowerCase().includes(q))
    el('stories').innerHTML = hits.length
      ? '<p>These accounts identify people and a landscape. None gives enough evidence to put a pin on a home.</p>' +
        hits
          .map(
            (m) =>
              '<div class="box"><small>' +
              m.title +
              '</small><h3>' +
              m.who +
              '</h3><p>' +
              m.body +
              '</p>' +
              ref(m.source) +
              '</div>',
          )
          .join('')
      : ''
    el('links').replaceChildren()
    places.forEach((s, i) => {
      if (
        [s.title, s.place, s.sub, s.lead, ...s.story, s.limit, ...s.points.map((p) => p.detail)]
          .join(' ')
          .toLowerCase()
          .includes(q)
      )
        el('links').append(placeLink(s, i))
    })
    el('related').textContent = el('links').children.length
      ? 'Places in the records'
      : 'No matching place in this edition'
  }
  el('search').oninput = filter
  filter()
}
el('close').onclick = () => el('modal').close()
el('credit').onclick = el('method').onclick = records
el('back').onclick = () => visit(index - 1)
el('forward').onclick = () => visit(index + 1)
el('home').onclick = () => visit(0)
places.forEach((s, i) => {
  const b = control('', () => visit(i))
  b.innerHTML =
    '<img alt="" src="' +
    assets[s.id + s.compare[0]] +
    '"><small>' +
    pad(i + 1) +
    '</small><label>' +
    s.place +
    '</label>'
  el('rail').append(b)
})
visit(0)
