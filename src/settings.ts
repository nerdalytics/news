import { type AgeRange, validAgeRange } from './age-range'
import { onCookieChange, readCookie, writeCookie } from './cookies'
import { hasControls } from './feed-input.mjs'
import { SOURCES } from './sources/index'
import type { SourceMeta } from './sources/types'
import {
	SWIPE_ACTIONS,
	SWIPE_SLOTS,
	type SwipeAction,
	type SwipeSettings,
	type SwipeSlot,
} from './ui/gestures'
import { isRecord, isSourceId, plainText } from './validation'

export type Theme = 'auto' | 'light' | 'dark'

export type Layout = 'focus' | 'columns'

export type BlockedMode = 'dim' | 'hide'

export interface SourceSetting {
	id: string
	enabled: boolean
}

export interface SourceBlocklist {
	age?: AgeRange
	keywords: readonly string[]
	advanced: string
	mode: BlockedMode
}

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

export const DESC_MAX = 4

const COOKIE = {
	newTab: 'thenews_newtab',
	sources: 'thenews_sources',
	swipe: 'thenews_swipe',
	theme: 'thenews_theme',
	layout: 'thenews_layout',
	descLines: 'thenews_desclines',
	showStatus: 'thenews_status',
	blockedMode: 'thenews_blockedmode',
}
export const COOKIE_NAMES: readonly string[] = Object.values(COOKIE)
const BLOCKED_KEY = 'thenews:blocked:v1'
const FAVORITES_KEY = 'thenews:favorites:v1'
const BLOCKLISTS_KEY = 'thenews:blocklists:v1'
const DISABLED_PREFIX = '-'
const SEPARATOR = '.'
const HOST_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/
const MAX_HOST_LENGTH = 253
const DIGITS = /^\d+$/
export const MAX_KEYWORDS = 8192
export const MAX_EXPRESSION = 512

function isHost(host: unknown): host is string {
	return (
		typeof host === 'string' &&
		host.length <= MAX_HOST_LENGTH &&
		host.split('.').every((part) => HOST_LABEL.test(part))
	)
}

function allOff(catalogue: readonly SourceMeta[]): SourceSetting[] {
	return catalogue.map((source) => ({ enabled: false, id: source.id }))
}

export function parseSources(
	raw: string | undefined,
	catalogue: readonly SourceMeta[] = SOURCES
): SourceSetting[] {
	if (raw === undefined) return allOff(catalogue)
	const known = new Set(catalogue.map((source) => source.id))
	const sources: SourceSetting[] = []
	for (const token of raw.split(SEPARATOR)) {
		const enabled = !token.startsWith(DISABLED_PREFIX)
		const id = enabled ? token : token.slice(DISABLED_PREFIX.length)
		if (known.delete(id)) sources.push({ enabled, id })
	}
	for (const id of known) sources.push({ enabled: false, id })
	return sources
}

export function serializeSources(sources: readonly SourceSetting[]): string {
	return sources
		.map((source) => (source.enabled ? source.id : DISABLED_PREFIX + source.id))
		.join(SEPARATOR)
}

export function parseTheme(raw: string | undefined): Theme {
	return raw === 'light' || raw === 'dark' ? raw : 'auto'
}

export function parseLayout(raw: string | undefined): Layout {
	return raw === 'columns' ? 'columns' : 'focus'
}

export function parseDescLines(raw: string | undefined): number {
	if (!raw || !DIGITS.test(raw)) return DESC_MAX
	const value = Number(raw)
	return Number.isInteger(value) && value >= 0 && value <= DESC_MAX ? value : DESC_MAX
}

export function parseShowStatus(raw: string | undefined): boolean {
	return raw !== '0'
}

export function parseBlockedMode(raw: string | undefined): BlockedMode {
	return raw === 'hide' ? 'hide' : 'dim'
}

function parseHosts(stored: unknown): string[] {
	if (!Array.isArray(stored)) return []
	const hosts = stored.filter(isHost)
	return [...new Set(hosts)]
}

export function parseBlocked(stored: unknown): string[] {
	return parseHosts(stored)
}

export function parseFavorites(stored: unknown): string[] {
	return parseHosts(stored)
}

function readHosts(key: string): string[] {
	try {
		return parseHosts(JSON.parse(localStorage.getItem(key) ?? '[]'))
	} catch {
		return []
	}
}

function writeHosts(key: string, hosts: readonly string[]): void {
	try {
		localStorage.setItem(key, JSON.stringify(hosts))
	} catch {}
}

export function parseBlocklists(stored: unknown): Record<string, SourceBlocklist> {
	if (!isRecord(stored)) return {}
	const out: Record<string, SourceBlocklist> = {}
	for (const [id, entry] of Object.entries(stored)) {
		if (!isSourceId(id) || !isRecord(entry)) continue
		const words =
			Array.isArray(entry.keywords) && entry.keywords.length <= MAX_KEYWORDS
				? [
						...new Set(
							entry.keywords
								.filter((k): k is string => typeof k === 'string' && !hasControls(k))
								.map(plainText)
								.filter((k) => k !== '')
						),
					]
				: []
		const keywords = words.join('\n').length <= MAX_KEYWORDS ? words : []
		const advanced =
			typeof entry.advanced === 'string' && !hasControls(entry.advanced) ? entry.advanced : ''
		const mode = parseBlockedMode(typeof entry.mode === 'string' ? entry.mode : undefined)
		if (validAgeRange(entry.age))
			out[id] = { keywords, advanced, mode, age: { min: entry.age.min, max: entry.age.max } }
		else if (keywords.length > 0 || advanced !== '' || mode === 'hide')
			out[id] = { keywords, advanced, mode }
	}
	return out
}

function readBlocklists(): Record<string, SourceBlocklist> {
	try {
		return parseBlocklists(JSON.parse(localStorage.getItem(BLOCKLISTS_KEY) ?? '{}'))
	} catch {
		return {}
	}
}

function writeBlocklists(blocklists: Readonly<Record<string, SourceBlocklist>>): void {
	try {
		localStorage.setItem(BLOCKLISTS_KEY, JSON.stringify(blocklists))
	} catch {}
}

const ASSIGNMENT = '_'
function parseAssignment(token: string): [SwipeSlot, SwipeAction] | undefined {
	const [slot, action, excess] = token.split(ASSIGNMENT)
	if (excess !== undefined) return undefined
	const knownSlot = SWIPE_SLOTS.find((known) => known.toLowerCase() === slot)
	const knownAction = SWIPE_ACTIONS.find((known) => known === action)
	return knownSlot && knownAction ? [knownSlot, knownAction] : undefined
}

export function parseSwipe(raw: string | undefined): SwipeSettings {
	const swipe: SwipeSettings = {}
	for (const token of (raw ?? '').split(SEPARATOR)) {
		const assignment = parseAssignment(token)
		if (assignment) swipe[assignment[0]] = assignment[1]
	}
	return swipe
}

export function serializeSwipe(swipe: SwipeSettings): string {
	return SWIPE_SLOTS.flatMap((slot) => {
		const action = swipe[slot]
		return action ? [`${slot.toLowerCase()}${ASSIGNMENT}${action}`] : []
	}).join(SEPARATOR)
}

export function withHiddenSources(visible: readonly SourceSetting[]): SourceSetting[] {
	const shown = new Set(visible.map((source) => source.id))
	return [...visible, ...current.sources.filter((source) => !shown.has(source.id))]
}

function read(): Settings {
	return {
		blocked: readHosts(BLOCKED_KEY),
		blockedMode: parseBlockedMode(readCookie(COOKIE.blockedMode)),
		favorites: readHosts(FAVORITES_KEY),
		blocklists: readBlocklists(),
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
	const raw = readCookie(COOKIE.sources)
	if (raw === undefined) return true
	const ids = new Set(SOURCES.map((source) => source.id))
	return (
		raw !== '' &&
		!raw
			.split(SEPARATOR)
			.some((token) => ids.has(token.startsWith(DISABLED_PREFIX) ? token.slice(1) : token))
	)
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

const PATCH_WRITERS: ReadonlyArray<{
	field: keyof Settings
	write: (settings: Settings) => void
}> = [
	{
		field: 'sources',
		write: (settings) => writeCookie(COOKIE.sources, serializeSources(settings.sources)),
	},
	{ field: 'theme', write: (settings) => writeCookie(COOKIE.theme, settings.theme) },
	{ field: 'layout', write: (settings) => writeCookie(COOKIE.layout, settings.layout) },
	{
		field: 'newTab',
		write: (settings) => writeCookie(COOKIE.newTab, settings.newTab ? '1' : '0'),
	},
	{
		field: 'descLines',
		write: (settings) => writeCookie(COOKIE.descLines, String(settings.descLines)),
	},
	{
		field: 'showStatus',
		write: (settings) => writeCookie(COOKIE.showStatus, settings.showStatus ? '1' : '0'),
	},
	{
		field: 'swipe',
		write: (settings) => writeCookie(COOKIE.swipe, serializeSwipe(settings.swipe)),
	},
	{ field: 'blocked', write: (settings) => writeHosts(BLOCKED_KEY, settings.blocked) },
	{
		field: 'blockedMode',
		write: (settings) => writeCookie(COOKIE.blockedMode, settings.blockedMode),
	},
	{ field: 'favorites', write: (settings) => writeHosts(FAVORITES_KEY, settings.favorites) },
	{ field: 'blocklists', write: (settings) => writeBlocklists(settings.blocklists) },
]

export function updateSettings(patch: Partial<Settings>): void {
	current = { ...current, ...patch }
	for (const { field, write } of PATCH_WRITERS) {
		if (patch[field] !== undefined) write(current)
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
