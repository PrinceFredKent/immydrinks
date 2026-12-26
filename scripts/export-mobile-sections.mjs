import { spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const output = path.join(root, 'ad-assets/mobile-sections')
const url = 'http://localhost:4173'
const slug = value => value.toLowerCase().normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'item'

async function waitForServer(server) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (server.exitCode !== null) throw new Error('Vite exited before starting.')
    try { if ((await fetch(url)).ok) return } catch { /* Starting. */ }
    await new Promise(resolve => setTimeout(resolve, 300))
  }
  throw new Error('Timed out waiting for Vite.')
}

async function main() {
  await fs.mkdir(output, { recursive: true })
  const server = spawn(process.execPath, [
    path.join(root, 'node_modules/vite/bin/vite.js'), '--port', '4173', '--strictPort',
  ], { cwd: root, stdio: 'ignore' })
  let context
  const files = []
  try {
    await waitForServer(server)
    context = await chromium.launchPersistentContext(
      path.join(root, 'node_modules/.cache/ad-export-profile'),
      {
        channel: 'chrome', headless: !process.argv.includes('--signin'),
        viewport: { width: 390, height: 844 }, deviceScaleFactor: 3,
        isMobile: true, hasTouch: true, reducedMotion: 'reduce',
      },
    )
    const page = context.pages()[0] ?? await context.newPage()
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    await page.locator('#menu article').first().waitFor({ timeout: process.argv.includes('--signin') ? 180000 : 45000 })
    const closeTheme = page.getByRole('button', { name: 'Close theme chooser' })
    if (await closeTheme.isVisible()) await closeTheme.click()
    await page.evaluate(() => document.fonts.ready)
    await page.addStyleTag({ content: `
      html, body, #root, #root > div { background: transparent !important; }
      [aria-label="Install Immy Drinks"] { display: none !important; }
    ` })

    async function capture(locator, relative, pill = false) {
      await locator.scrollIntoViewIfNeeded()
      await locator.evaluate(async el => {
        await Promise.all([...el.querySelectorAll('img')].map(img =>
          img.decode().catch(() => {})))
      })
      await page.waitForTimeout(450)
      const file = path.join(output, relative)
      await fs.mkdir(path.dirname(file), { recursive: true })
      await locator.evaluate(el => el.setAttribute('data-section-capture', ''))
      const style = await page.addStyleTag({ content: `
        body * { visibility: hidden !important; }
        [data-section-capture], [data-section-capture] * { visibility: visible !important; }
        ${pill ? '.home-category-bar { background: transparent !important; border-color: transparent !important; backdrop-filter: none !important; }' : ''}
      ` })
      try {
        await locator.screenshot({ path: file, omitBackground: true, animations: 'disabled' })
      } finally {
        await style.evaluate(el => el.remove())
        await locator.evaluate(el => el.removeAttribute('data-section-capture'))
      }
      files.push(relative)
      console.log(relative)
    }

    await page.waitForFunction(() => {
      const images = [...document.querySelectorAll('[data-ad-section="home-banner"] img')]
      return images.some(img => img.complete && img.naturalWidth > 0)
    }, null, { timeout: 30000 })
    for (const section of ['home-banner', 'top-header', 'category-sorter', 'bottom-nav', 'search-section']) {
      await capture(page.locator(`[data-ad-section="${section}"]`), `${section}.png`)
    }
    const categories = page.locator('[data-ad-section="category-sorter"] button')
    for (let index = 0; index < await categories.count(); index++) {
      const button = categories.nth(index)
      const name = (await button.textContent())?.trim() || `category-${index + 1}`
      await capture(button, `category-pills/${String(index + 1).padStart(2, '0')}-${slug(name)}.png`, true)
    }
    const cards = page.locator('#menu article')
    const names = []
    for (let index = 0; index < await cards.count(); index++) {
      const card = cards.nth(index)
      const name = (await card.locator('.drink-card-name').textContent())?.trim() || `drink-${index + 1}`
      names.push(name)
    }
    for (const [index, name] of names.entries()) {
      const card = cards.nth(index)
      await card.locator('button[aria-label^="View "]').first().click()
      const dialog = page.locator('[data-ad-section="drink-details"]')
      await dialog.waitFor({ state: 'visible' })
      await capture(dialog, `drink-details/${slug(name)}.png`)
      await dialog.getByRole('button', { name: 'Close details' }).first().click()
      await dialog.waitFor({ state: 'hidden' })
    }
    await fs.writeFile(path.join(output, 'manifest.json'), JSON.stringify(files, null, 2) + '\n')
  } finally {
    await context?.close()
    server.kill()
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
