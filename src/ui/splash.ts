const SPLASH_MS = 822
const LOGO_LEAD_MS = 31
const SPLASH_LEAD_MS = 11

const started = (window as Window & { __splashT0?: number }).__splashT0 ?? performance.now()
let finishing = false

const box = document.getElementById('splash')
if (box) box.style.height = `${innerHeight}px`

export function hideSplash(): void {
	if (finishing) return
	finishing = true
	const splash = document.getElementById('splash')
	if (!splash) return
	const now = performance.now() - started
	const dismiss = Math.max(SPLASH_MS, now)
	setTimeout(() => splash.classList.add('is-logo-done'), Math.max(0, dismiss - LOGO_LEAD_MS - now))
	setTimeout(() => splash.classList.add('is-done'), Math.max(0, dismiss - SPLASH_LEAD_MS - now))
}

export function coverUpdate(): void {
	const splash = document.getElementById('splash')
	splash?.classList.remove('is-done', 'is-logo-done')
}
