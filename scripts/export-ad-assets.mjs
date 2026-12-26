import { spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const output = path.join(root, 'ad-assets')
const url = 'http://localhost:4173'

function slugify(value) {
  return value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'drink'
}

async function waitForServer(server) {
  const deadline = Date.now() + 30000
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error('Vite exited before starting.')
    try {
      if ((await fetch(url)).ok) return
    } catch { /* Server is starting. */ }
    await new Promise(resolve => setTimeout(resolve, 300))
  }
  throw new Error('Timed out waiting for Vite.')
}

async function launchBrowser() {
  for (const channel of ['msedge', 'chrome']) {
    try { return await chromium.launch({ channel, headless: true }) }
    catch { /* Try the next installed browser. */ }
  }
  return chromium.launch({ headless: true })
}

async function main() {
  await fs.mkdir(output, { recursive: true })
  const server = spawn(process.execPath, [
    path.join(root, 'node_modules/vite/bin/vite.js'), '--port', '4173', '--strictPort',
  ], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
  let logs = ''
  server.stdout.on('data', data => { logs += data })
  server.stderr.on('data', data => { logs += data })
  let browser
  let context
  try {
    await waitForServer(server)
    const interactive = process.argv.includes('--signin')
    const mobile = process.argv.includes('--mobile')
    const viewport = mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 }
    if (interactive || mobile) {
      const profile = path.join(root, 'node_modules/.cache/ad-export-profile')
      await fs.mkdir(profile, { recursive: true })
      context = await chromium.launchPersistentContext(profile, {
        channel: 'chrome', headless: !interactive,
        viewport, deviceScaleFactor: 3, isMobile: mobile, hasTouch: mobile,
      })
    } else {
      browser = await launchBrowser()
      context = await browser.newContext({
        viewport: { width: 1440, height: 900 }, deviceScaleFactor: 3,
      })
    }
    const page = context.pages()[0] ?? await context.newPage()
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    const cards = page.locator('#menu article')
    await cards.first().waitFor({ state: 'visible', timeout: interactive ? 180000 : 45000 })
    const closeTheme = page.getByRole('button', { name: 'Close theme chooser' })
    if (await closeTheme.isVisible()) await closeTheme.click()
    await page.evaluate(() => document.fonts.ready)
    await page.addStyleTag({ content: `
      html, body, #root, #root > div { background: transparent !important; }
      #menu article { transform: none !important; opacity: 1 !important; }
    ` })
    const count = await cards.count()
    if (!count) throw new Error('No menu cards found.')
    const manifest = []
    const photosOnly = process.argv.includes('--photos')
    const destination = mobile ? path.join(output, 'mobile-cards') : photosOnly ? path.join(output, 'clean-photos') : output
    await fs.mkdir(destination, { recursive: true })
    if (mobile) {
      // Keep the selected card's real responsive styling while excluding
      // neighboring cards, floating widgets and page backgrounds.
      await page.addStyleTag({ content: `
        body * { visibility: hidden !important; }
        #menu article[data-export-selected], #menu article[data-export-selected] * {
          visibility: visible !important;
        }
      ` })
    }
    for (let index = 0; index < count; index++) {
      const card = cards.nth(index)
      await card.scrollIntoViewIfNeeded()
      await card.locator('img').first().waitFor({ state: 'attached', timeout: 20000 })
      await page.waitForFunction(el => {
        const imgs = [...el.querySelectorAll('img')]
        return imgs.length > 0 && imgs.every(img => img.complete && img.naturalWidth > 0)
          && !el.querySelector('[aria-busy="true"]')
      }, await card.elementHandle(), { timeout: 20000 })
      await card.evaluate(el => Promise.all([...el.querySelectorAll('img')].map(img => img.decode())))
      await page.waitForTimeout(450)
      const name = (await card.locator('button').filter({ hasNot: page.locator('svg') }).allTextContents())
        .map(text => text.trim()).find(Boolean) || `drink-${index + 1}`
      if (photosOnly) {
        // Save the actual product image, excluding all interface overlays.
        const src = await card.locator('img').first().getAttribute('src')
        if (!src) throw new Error(`Missing image URL for ${name}.`)
        const response = await context.request.get(new URL(src, url).href)
        if (!response.ok()) throw new Error(`Could not download the photo for ${name}.`)
        const type = response.headers()['content-type']?.split(';')[0]
        const extension = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/avif': 'avif' }[type]
        if (!extension) throw new Error(`Unexpected image type for ${name}: ${type}`)
        const filename = `${String(index + 1).padStart(2, '0')}-${slugify(name)}.${extension}`
        await fs.writeFile(path.join(destination, filename), await response.body())
        manifest.push({ name, file: filename })
        console.log(`[${index + 1}/${count}] ${filename}`)
        continue
      }
      const filename = `${String(index + 1).padStart(2, '0')}-${slugify(name)}.png`
      if (mobile) await card.evaluate(el => el.setAttribute('data-export-selected', ''))
      await card.screenshot({ path: path.join(destination, filename), omitBackground: true, animations: 'disabled' })
      if (mobile) await card.evaluate(el => el.removeAttribute('data-export-selected'))
      manifest.push({ name, file: filename })
      console.log(`[${index + 1}/${count}] ${filename}`)
    }
    await fs.writeFile(path.join(destination, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
    console.log(`Exported ${count} images to ${destination}`)
  } catch (error) {
    if (logs) console.error(logs)
    throw error
  } finally {
    await context?.close()
    await browser?.close()
    server.kill()
  }
}

main().catch(error => { console.error(error); process.exitCode = 1 })
