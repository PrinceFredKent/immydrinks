import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const server = spawn(process.execPath, [
  path.join(root, 'node_modules/vite/bin/vite.js'), '--port', '4173', '--strictPort',
], { cwd: root, stdio: 'ignore' })
let context
try {
  const url = 'http://localhost:4173'
  for (let attempt = 0; attempt < 100; attempt++) {
    try { if ((await fetch(url)).ok) break } catch { /* Starting. */ }
    await new Promise(resolve => setTimeout(resolve, 300))
  }
  context = await chromium.launchPersistentContext(
    path.join(root, 'node_modules/.cache/ad-export-profile'),
    { channel: 'chrome', headless: true },
  )
  const page = context.pages()[0] ?? await context.newPage()
  for (const width of [320, 360, 390, 430, 768]) {
    await page.setViewportSize({ width, height: 844 })
    for (const route of ['/', '/cart', '/orders', '/profile']) {
      await page.goto(url + route, { waitUntil: 'domcontentloaded' })
      if (route === '/') await page.locator('#menu article').first().waitFor({ timeout: 45000 })
      else await page.waitForTimeout(1000)
      const result = await page.evaluate(() => {
        const tag = document.querySelector('.drink-card-tag')?.getBoundingClientRect()
        const heart = document.querySelector('.drink-card-favorite')?.getBoundingClientRect()
        return {
          horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
          badgeOverlap: Boolean(tag && heart && tag.right > heart.left && tag.bottom > heart.top && tag.top < heart.bottom),
        }
      })
      console.log(width, route, JSON.stringify(result))
      if (result.horizontalOverflow || result.badgeOverlap) process.exitCode = 1
    }
  }
} finally {
  await context?.close()
  server.kill()
}
