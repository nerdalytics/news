import { TICK_MS } from './motion'

const MIN_LOGO_MS = 300

const started = performance.now()
let finishing = false

export function hideSplash(): void {
	if (finishing) return
	finishing = true
	const splash = document.getElementById('splash')
	if (!splash) return
	const wait = Math.max(0, MIN_LOGO_MS - (performance.now() - started))
	setTimeout(() => {
		splash.classList.add('is-logo-done')
		setTimeout(() => splash.classList.add('is-done'), TICK_MS)
	}, wait)
}

export function coverUpdate(): void {
	const splash = document.getElementById('splash')
	splash?.classList.remove('is-done', 'is-logo-done')
}
