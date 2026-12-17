// Local browser regression checks. Screenshots stay in the ignored qa/ folder.
const { chromium } = require('@playwright/test')
const fs = require('node:fs'),
  assert = require('node:assert/strict')
const path = require('node:path'),
  { pathToFileURL } = require('node:url')
const input = path.resolve(process.argv[2] || 'atlas.built.html')
const output = path.join(__dirname, 'qa')
fs.mkdirSync(output, { recursive: true })
;(async () => {
  const browser = await chromium.launch({ headless: true })
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    const errors = []
    p.on('pageerror', (e) => {
      console.error(e)
      errors.push(e)
    })
    p.on('request', (r) => {
      if (/^https?:/.test(r.url())) errors.push(r.url())
    })
    await p.goto(pathToFileURL(input).href)
    const snap = async (name) => {
      await p.waitForTimeout(220)
      await p.screenshot({ path: path.join(output, name + '.jpg'), quality: 93 })
    }
    await snap('home')
    await p.setViewportSize({ width: 1400, height: 1140 })
    await p.click('#survival')
    await p.waitForTimeout(500)
    await p.locator('#modal').screenshot({ path: path.join(output, 'survival.jpg'), quality: 95 })
    await p.locator('.proofRow').nth(1).click()
    assert.equal(await p.locator('#sheet button').count(), 3)
    await p.keyboard.press('Escape')
    await p.click('#home')
    await p.setViewportSize({ width: 1440, height: 900 })
    await p.waitForTimeout(150)
    await p.click('.sheetLink')
    await snap('sheetHome')
    await p.keyboard.press('Escape')
    await p.dblclick('#photo', { position: { x: 200, y: 260 } })
    assert.equal(await p.locator('#sheet button').count(), 9)
    await p.keyboard.press('Escape')
    await p.evaluate(async () => {
      await Promise.all(
        Object.values(assets).map((src) => {
          let i = new Image()
          i.src = src
          return i.decode()
        }),
      )
    })
    const box = await p.locator('#photo').boundingBox()
    await p.mouse.move(box.x + 0.56 * box.width, box.y + box.height / 2)
    await p.mouse.down()
    await p.mouse.move(box.x + 0.24 * box.width, box.y + box.height / 2, { steps: 5 })
    await p.mouse.up()
    assert(await p.evaluate(() => ratio < 0.33))
    await p.click('#reset')
    await p.click('#tour')
    await p.waitForFunction(() => year === '68')
    assert.equal(await p.evaluate(() => year), '68')
    await p.click('#tour')
    for (let i = 0; i < 10; i++) {
      await p.evaluate((i) => visit(i), i)
      await p.waitForTimeout(125)
      console.log(
        await p.evaluate(() => [
          place.id,
          document.documentElement.scrollWidth,
          el('content').scrollHeight,
          el('content').clientHeight,
          el('years').scrollWidth,
          el('years').clientWidth,
        ]),
      )
      if ([1, 2, 4, 8].includes(i)) await snap('place' + i)
      if ([1, 2].includes(i)) {
        await p.click(i === 1 ? '#ptC4' : '#ptES')
        await snap('sheet' + i)
        await p.keyboard.press('Escape')
      }
      await p.evaluate(() => {
        for (const k of place.years) choose(k)
      })
      await p.click('#split')
      await p.click('#marks')
      await p.click('#marks')
      await p.click('#plus')
      await p.click('#minus')
      await p.click('#method')
      await p.click('#close')
    }
    await p.click('#people')
    await p.fill('#search', 'Herfurth')
    assert.equal(await p.locator('#links button').count(), 2)
    await p.locator('#links button').first().click()
    await p.click('#ptT14')
    await snap('strip')
    await p.keyboard.press('Escape')
    await p.click('#browse')
    await snap('index')
    await p.locator('#list button').nth(3).click()
    await p.click('#jury')
    await p.click('#plat')
    await snap('plat')
    await p.keyboard.press('Escape')
    await p.click('#forward')
    await p.fill('#qty', '3')
    assert.equal(await p.textContent('#fee'), '$1.20')
    await p.click('#method')
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#download')])
    const dest = path.join(output, 'ray-hubbard-sites.geojson')
    await dl.saveAs(dest)
    const exported = JSON.parse(fs.readFileSync(dest, 'utf8'))
    assert.equal(exported.features.length, 46)
    assert(exported.features.every((f) => f.properties.limit && f.properties.sources.length > 0))
    await p.keyboard.press('Escape')
    await p.click('#home')
    await p.setViewportSize({ width: 1280, height: 800 })
    await snap('small')
    await p.setViewportSize({ width: 390, height: 844 })
    await snap('mobile')
    await p.click('#forward')
    await p.click('#ptC4')
    await snap('mobileC4')
    await p.click('#sheetNav button:first-child')
    await p.click('#sheet button:nth-child(2)')
    await p.click('#spot')
    await p.keyboard.press('Escape')
    await p.click('#reset')
    await p.click('#marks')
    await p.click('#pinC4')
    await p.click('#dismiss')
    await p.click('#tog')
    await snap('full')
    await p.click('#tog')
    for (let i = 0; i < 10; i++) {
      await p.evaluate((i) => visit(i), i)
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      await p.click('#spot')
      assert(await p.evaluate(() => el('sheet').childElementCount === place.years.length))
      await p.keyboard.press('Escape')
    }
    assert.equal(errors.length, 0)
    console.log('OK')
  } finally {
    await browser.close()
  }
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
