import { isAvailable, onAvailabilityChange } from './availability.ts'
import { locale, m } from './i18n/index.ts'
import { launchIntent } from './launch.ts'
import { READING_KEY, reading } from './reading/source-history.ts'
import { checkHosted } from './refresh-hosted-feeds.ts'
import { navigationQuery } from './route.ts'
import { enabledIds, getSettings, isFirstVisit, type Settings, subscribe } from './settings.ts'
import { hostedSources, sourceById } from './sources/index.ts'
import { DESC_MAX } from './storage/settings-codecs.ts'
import { autoHideBar } from './ui/bar.ts'
import { Deck } from './ui/deck.ts'
import { whenIdle } from './ui/dom.ts'
import { enablePullToRefresh } from './ui/pull.ts'
import { coverUpdate, hideSplash } from './ui/splash.ts'
import { enableSwipe } from './ui/swipe.ts'
import { watchForUpdates } from './update.ts'

if (typeof globalThis.CSS?.registerProperty === 'function') {
	CSS.registerProperty({ name: '--dx', syntax: '<length>', inherits: true, initialValue: '0px' })
	CSS.registerProperty({
		name: '--column-min',
		syntax: '<length>',
		inherits: true,
		initialValue: '384px',
	})
	CSS.registerProperty({ name: '--micro', syntax: '<time>', inherits: true, initialValue: '0s' })
}

const SPLASH_LIMIT_MS = 3000

const THEME_COLOR = { dark: '#171917', light: '#f6f4ee' }

function required<T extends Element>(selector: string): T {
	const node = document.querySelector<T>(selector)
	if (!node) throw new Error(`Missing ${selector}`)
	return node
}

function applyTheme(theme: Settings['theme']): void {
	const root = document.documentElement
	if (theme === 'auto') delete root.dataset.theme
	else root.dataset.theme = theme
	for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
		const system = meta.media.includes('dark') ? 'dark' : 'light'
		meta.content = THEME_COLOR[theme === 'auto' ? system : theme]
	}
}

function loadManage(): Promise<typeof import('./ui/settings/dialog.ts')> {
	return import('./ui/settings/dialog.ts')
}

async function openManage(sourceId?: string): Promise<void> {
	const { openManageDialog } = await loadManage()
	openManageDialog(sourceId, (id) => deck.select(id))
}

async function openSite(site: string, sourceId?: string): Promise<void> {
	const { openSiteDialog } = await import('./ui/site-dialog.ts')
	openSiteDialog(site, sourceId)
}

const intent = launchIntent()
if (new URLSearchParams(navigationQuery(location.search)).has('debug')) void import('./debug.ts')
if (intent.install && !matchMedia('(display-mode: standalone)').matches) {
	const { showInstall } = await import('./ui/install.ts')
	await showInstall(intent.install)
}

const deckElement = required<HTMLElement>('#deck')
const bar = autoHideBar(required<HTMLElement>('.bar'))

const deck = new Deck({
	deck: deckElement,
	onFirstSettled: hideSplash,
	onJump: () => bar.reset(),
	onManage: (sourceId) => void openManage(sourceId),
	onSite: (site, sourceId) => void openSite(site, sourceId),
	tabs: required<HTMLElement>('#tabs'),
})

required('#tabs').setAttribute('aria-label', m.common.sources)
const editionDate = required<HTMLTimeElement>('#edition-date')
const today = new Date()
editionDate.dateTime = today.toISOString()
editionDate.textContent = new Intl.DateTimeFormat(locale, {
	weekday: 'short',
	month: 'short',
	day: 'numeric',
}).format(today)

enablePullToRefresh({ onRefresh: (column) => deck.refresh(column), root: deckElement })
enableSwipe({
	applies: (row, action) => deck.swipeApplies(row, action),
	label: (row, action) => deck.swipeLabel(row, action),
	onAction: (row, action) => deck.swipe(row, action),
	root: deckElement,
	settings: () => getSettings().swipe,
})

function shownIds(settings: Settings): string[] {
	return enabledIds(settings).filter((id) => {
		const source = sourceById(id)
		return source !== undefined && isAvailable(source)
	})
}

function apply(settings: Settings): void {
	applyTheme(settings.theme)
	document.body.dataset.desc = settings.descLines >= DESC_MAX ? 'max' : String(settings.descLines)
	document.body.dataset.status = settings.showStatus ? 'on' : 'off'
	deckElement.classList.toggle('has-swipe', Object.values(settings.swipe).some(Boolean))
	reading.sync(enabledIds(settings))
	const ids = shownIds(settings)
	deck.setLayout(settings.layout)
	deck.sync(ids)
	deck.setNewTab(settings.newTab)
	deck.restyle()
}

async function onboard(): Promise<void> {
	const { showOnboarding } = await import('./ui/onboarding.ts')
	showOnboarding(intent.picks)
	hideSplash()
}

addEventListener('storage', (event) => {
	if (event.key === READING_KEY || event.key === null) reading.refresh()
})
addEventListener('pagehide', () => reading.flush())
document.addEventListener('visibilitychange', () => {
	if (document.visibilityState === 'hidden') reading.flush()
})
apply(getSettings())
deck.showFromHash()
subscribe(apply)
onAvailabilityChange((changed) => {
	if (enabledIds().some((id) => changed.has(id))) apply(getSettings())
})
watchForUpdates(() => {
	coverUpdate()
	location.reload()
})

whenIdle(() => {
	const enabled = new Set(enabledIds())
	void checkHosted(
		hostedSources().filter((source) => enabled.has(source.id) && !isAvailable(source))
	)
})
whenIdle(() => void loadManage().catch(() => undefined))

if (isFirstVisit()) void onboard()
else if (enabledIds().length === 0) hideSplash()
setTimeout(hideSplash, Math.max(0, SPLASH_LIMIT_MS - performance.now()))
