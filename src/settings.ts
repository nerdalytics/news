import { onCookieChange, readCookie, writeCookie } from './cookies.ts'
import { BLOCKED_KEY, BLOCKLISTS_KEY, COOKIE, COOKIE_NAMES, FAVORITES_KEY } from './storage/keys.ts'
import {
	type BlockedMode,
	isHost,
	isInitialSelection,
	type Layout,
	parseBlocked,
	parseBlockedMode,
	parseBlocklists,
	parseDescLines,
	parseFavorites,
	parseLayout,
	parseShowStatus,
	parseSources,
	parseSwipe,
	parseTheme,
	type SourceBlocklist,
	type SourceSetting,
	serializeSources,
	serializeSwipe,
	type Theme,
} from './storage/settings-codecs.ts'
import type { SwipeSettings } from './ui/gestures.ts'
import { isSourceId, storedJson, storeJson } from './validation.ts'

export interface Settings {
	sources: readonly SourceSetting[]
	theme: Theme
	layout: Layout
	newTab: boolean
	swipe: SwipeSettings
	blocked: readonly string[]
	blockedMode: BlockedMode
	favorites: readonly string[]
	blocklists: Readonly<Record<string, SourceBlocklist>>
	descLines: number
	showStatus: boolean
}

export function withHiddenSources(
	visible: readonly SourceSetting[],
	draft: readonly SourceSetting[]
): SourceSetting[] {
	const shown = new Set(visible.map((source) => source.id))
	return [...visible, ...draft.filter((source) => !shown.has(source.id))]
}

function read(): Settings {
	return {
		blocked: parseBlocked(storedJson(BLOCKED_KEY)),
		blockedMode: parseBlockedMode(readCookie(COOKIE.blockedMode)),
		favorites: parseFavorites(storedJson(FAVORITES_KEY)),
		blocklists: parseBlocklists(storedJson(BLOCKLISTS_KEY)),
		newTab: readCookie(COOKIE.newTab) === '1',
		sources: parseSources(readCookie(COOKIE.sources)),
		swipe: parseSwipe(readCookie(COOKIE.swipe)),
		theme: parseTheme(readCookie(COOKIE.theme)),
		layout: parseLayout(readCookie(COOKIE.layout)),
		descLines: parseDescLines(readCookie(COOKIE.descLines)),
		showStatus: parseShowStatus(readCookie(COOKIE.showStatus)),
	}
}

export function isFirstVisit(): boolean {
	return isInitialSelection(readCookie(COOKIE.sources))
}

type Listener = (settings: Settings) => void

let current = read()
const listeners = new Set<Listener>()

function emit(): void {
	for (const listener of listeners) listener(current)
}

export function getSettings(): Settings {
	return current
}

export function enabledIds(settings: Settings = current): string[] {
	return settings.sources.filter((source) => source.enabled).map((source) => source.id)
}

export function subscribe(listener: Listener): void {
	listeners.add(listener)
}

const PATCH_WRITERS: Record<keyof Settings, (settings: Settings) => void> = {
	sources: ({ sources }) => writeCookie(COOKIE.sources, serializeSources(sources)),
	theme: ({ theme }) => writeCookie(COOKIE.theme, theme),
	layout: ({ layout }) => writeCookie(COOKIE.layout, layout),
	newTab: ({ newTab }) => writeCookie(COOKIE.newTab, newTab ? '1' : '0'),
	descLines: ({ descLines }) => writeCookie(COOKIE.descLines, String(descLines)),
	showStatus: ({ showStatus }) => writeCookie(COOKIE.showStatus, showStatus ? '1' : '0'),
	swipe: ({ swipe }) => writeCookie(COOKIE.swipe, serializeSwipe(swipe)),
	blocked: ({ blocked }) => storeJson(BLOCKED_KEY, blocked),
	blockedMode: ({ blockedMode }) => writeCookie(COOKIE.blockedMode, blockedMode),
	favorites: ({ favorites }) => storeJson(FAVORITES_KEY, favorites),
	blocklists: ({ blocklists }) => storeJson(BLOCKLISTS_KEY, blocklists),
}
const FIELDS = Object.keys(PATCH_WRITERS) as (keyof Settings)[]

export function updateSettings(patch: Partial<Settings>): void {
	current = { ...current, ...patch }
	for (const field of FIELDS) {
		if (patch[field] !== undefined) PATCH_WRITERS[field](current)
	}
	emit()
}

export function isBlocked(host: string): boolean {
	return current.blocked.includes(host)
}

export function setBlocked(host: string, blocked: boolean): void {
	if (!isHost(host)) return
	const others = current.blocked.filter((entry) => entry !== host)
	updateSettings({ blocked: blocked ? [...others, host] : others })
}

export function isFavorite(host: string): boolean {
	return current.favorites.includes(host)
}

export function setFavorite(host: string, favorite: boolean): void {
	if (!isHost(host)) return
	const others = current.favorites.filter((entry) => entry !== host)
	updateSettings({ favorites: favorite ? [...others, host] : others })
}

export function getBlocklist(sourceId: string): SourceBlocklist {
	return current.blocklists[sourceId] ?? { keywords: [], advanced: '', mode: 'dim' }
}

export function setBlocklist(sourceId: string, blocklist: SourceBlocklist): void {
	if (!isSourceId(sourceId)) return
	const next = { ...current.blocklists }
	if (
		!blocklist.age &&
		blocklist.keywords.length === 0 &&
		blocklist.advanced === '' &&
		blocklist.mode === 'dim'
	)
		delete next[sourceId]
	else next[sourceId] = blocklist
	updateSettings({ blocklists: next })
}

function sameSettings(a: Settings, b: Settings): boolean {
	return (
		a.theme === b.theme &&
		a.layout === b.layout &&
		a.newTab === b.newTab &&
		a.descLines === b.descLines &&
		a.showStatus === b.showStatus &&
		serializeSwipe(a.swipe) === serializeSwipe(b.swipe) &&
		a.blocked.join() === b.blocked.join() &&
		a.blockedMode === b.blockedMode &&
		a.favorites.join() === b.favorites.join() &&
		JSON.stringify(a.blocklists) === JSON.stringify(b.blocklists) &&
		serializeSources(a.sources) === serializeSources(b.sources)
	)
}

function reload(): void {
	const next = read()
	if (sameSettings(current, next)) return
	current = next
	emit()
}

onCookieChange(COOKIE_NAMES, reload)
addEventListener('storage', (event) => {
	if (
		event.key === BLOCKED_KEY ||
		event.key === FAVORITES_KEY ||
		event.key === BLOCKLISTS_KEY ||
		event.key === null
	)
		reload()
})
