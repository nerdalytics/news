import { validAgeRange } from './age-range'
import { parseCookies, replaceCookie } from './cookies'
import { safeUrl } from './format'
import { locale, m, message, plural } from './i18n'
import {
	COOKIE_NAMES,
	DESC_MAX,
	parseBlocked,
	parseSources,
	parseSwipe,
	serializeSwipe,
} from './settings'
import { KINDS, PERIODS, type StatsStore, totalsFor } from './stats'
import { WINDOWS } from './temperature'

const SOURCE_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/
const DISABLED_PREFIX_PATTERN = /^-/
const DIGITS_PATTERN = /^\d+$/

const STATS = 'thenews:stats:v1'
const HEAT = 'thenews:heat:v1'
const READ = 'thenews:read:v1'
const HIDDEN = 'thenews:hidden:v1'
const BLOCKED = 'thenews:blocked:v1'
const FAVORITES = 'thenews:favorites:v1'
const BLOCKLISTS = 'thenews:blocklists:v1'
const SEEN = 'thenews:seen:v1:'
const fixedKeys = [STATS, HEAT, BLOCKLISTS, READ, HIDDEN, BLOCKED, FAVORITES]
const isId = (id: string) => SOURCE_ID_PATTERN.test(id) && !Object.hasOwn(Object.prototype, id)
const isSeen = (key: string) => key.startsWith(SEEN) && isId(key.slice(SEEN.length))

interface Snapshot {
	preferences: Record<string, string | null>
	data: Record<string, string | null>
}

interface Backup extends Snapshot {
	format: 'TheNews'
	version: 1
	created: string
}

function snapshot(): Snapshot {
	const cookies = parseCookies(document.cookie)
	const keys = [...fixedKeys, ...Object.keys(localStorage).filter(isSeen)]
	return {
		preferences: Object.fromEntries(COOKIE_NAMES.map((name) => [name, cookies.get(name) ?? null])),
		data: Object.fromEntries(keys.map((key) => [key, localStorage.getItem(key)])),
	}
}

function object(value: unknown): value is Record<string, unknown> {
	return !!value && typeof value === 'object' && !Array.isArray(value)
}

function bySource(value: unknown, valid: (entry: Record<string, unknown>) => boolean): boolean {
	return (
		object(value) &&
		Object.entries(value).every(([id, entry]) => isId(id) && object(entry) && valid(entry))
	)
}

function counter(value: unknown): boolean {
	return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function validData(key: string, raw: unknown): boolean {
	if (!fixedKeys.includes(key) && !isSeen(key)) return false
	if (raw === null) return fixedKeys.includes(key)
	if (typeof raw !== 'string') return false
	const value: unknown = JSON.parse(raw)
	switch (key) {
		case STATS:
			return bySource(value, (periods) =>
				Object.entries(periods).every(
					([period, bucket]) =>
						PERIODS.some((p) => p === period) &&
						object(bucket) &&
						counter(bucket.at) &&
						KINDS.every((k) => counter(bucket[k]))
				)
			)
		case HEAT:
			return bySource(
				value,
				(heat) =>
					counter(heat.at) &&
					Array.isArray(heat.v) &&
					heat.v.length === WINDOWS.length &&
					heat.v.every(counter)
			)
		case BLOCKLISTS:
			return bySource(value, (rule) => {
				if (
					(rule.age !== undefined && !validAgeRange(rule.age)) ||
					typeof rule.advanced !== 'string' ||
					!Array.isArray(rule.keywords) ||
					!rule.keywords.every((k) => typeof k === 'string') ||
					(rule.mode !== undefined && rule.mode !== 'dim' && rule.mode !== 'hide')
				)
					return false
				return !rule.advanced || Boolean(new RegExp(rule.advanced, 'i'))
			})
		case FAVORITES:
		case BLOCKED:
			return Array.isArray(value) && parseBlocked(value).length === value.length
		default:
			return Array.isArray(value) && value.every((url) => safeUrl(url) !== undefined)
	}
}

function validPreference(name: string, value: unknown): boolean {
	if (!COOKIE_NAMES.includes(name)) return false
	if (value === null) return true
	if (typeof value !== 'string' || encodeURIComponent(value).length + name.length > 4096)
		return false
	switch (name) {
		case 'thenews_sources': {
			const ids = value.split('.').map((token) => token.replace(DISABLED_PREFIX_PATTERN, ''))
			return ids.every(isId) && new Set(ids).size === ids.length
		}
		case 'thenews_swipe':
			return serializeSwipe(parseSwipe(value)) === value
		case 'thenews_theme':
			return ['auto', 'dark', 'light'].includes(value)
		case 'thenews_layout':
			return ['focus', 'columns'].includes(value)
		case 'thenews_blockedmode':
			return ['hide', 'dim'].includes(value)
		case 'thenews_desclines':
			return DIGITS_PATTERN.test(value) && Number(value) <= DESC_MAX
		default:
			return value === '1' || value === '0'
	}
}

export function parseBackup(text: string): Backup {
	const value: unknown = JSON.parse(text)
	if (
		object(value) &&
		value.format === 'TheNews' &&
		value.version === 1 &&
		typeof value.created === 'string' &&
		Number.isFinite(Date.parse(value.created))
	) {
		const { preferences, data } = value
		if (
			object(preferences) &&
			object(data) &&
			COOKIE_NAMES.every((k) => Object.hasOwn(preferences, k)) &&
			fixedKeys.every((k) => Object.hasOwn(data, k)) &&
			Object.entries(preferences).every(([key, v]) => validPreference(key, v)) &&
			Object.entries(data).every(([key, v]) => validData(key, v)) &&
			(preferences.thenews_sources !== null || Object.values(data).some((v) => v !== null))
		) {
			return { format: 'TheNews', version: 1, created: value.created, preferences, data } as Backup
		}
	}
	throw new Error('Invalid TheNews backup')
}

export function exportBackup(): string {
	const text = JSON.stringify({
		format: 'TheNews',
		version: 1,
		created: new Date().toISOString(),
		...snapshot(),
	})
	parseBackup(text)
	return text
}

export function describeBackup(backup: Backup): string {
	const date = new Date(backup.created).toLocaleString(locale)
	const sources = parseSources(backup.preferences.thenews_sources ?? undefined).filter(
		(s) => s.enabled
	)
	const stats: StatsStore = JSON.parse(backup.data[STATS] ?? '{}')
	const totals = totalsFor(stats, 'all')
	const read = JSON.parse(backup.data[READ] ?? '[]')
	return message(m.backup.summary, {
		date,
		sources: `${sources.length} ${plural.select(sources.length) === 'one' ? m.backup.enabledSource : m.backup.enabledSources}`,
		links: read.length.toLocaleString(locale),
		opens: totals.opens.toLocaleString(locale),
		clicks: totals.clicks.toLocaleString(locale),
	})
}

function apply(target: Snapshot, previous: Snapshot): void {
	for (const key of Object.keys(previous.data)) {
		if (target.data[key] === null || target.data[key] === undefined) localStorage.removeItem(key)
	}
	for (const [key, value] of Object.entries(target.data)) {
		if (value !== null) localStorage.setItem(key, value)
	}
	for (const [name, value] of Object.entries(target.preferences)) {
		if (value !== previous.preferences[name]) replaceCookie(name, value)
	}
	const saved = parseCookies(document.cookie)
	for (const [name, value] of Object.entries(target.preferences)) {
		if ((saved.get(name) ?? null) !== value) throw new Error('Cookie write failed')
	}
}

export function restoreBackup(text: string): void {
	const backup = parseBackup(text)
	const original = snapshot()
	try {
		apply(backup, original)
	} catch {
		try {
			apply(original, snapshot())
		} catch {
			throw new Error(m.backup.interrupted)
		}
		throw new Error(m.backup.failed)
	}
}
