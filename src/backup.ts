import { validAgeRange } from './age-range.ts'
import { compileBlocklist } from './blocklist.ts'
import { encodeCookie, parseCookies, replaceCookie } from './cookies.ts'
import { hasControls } from './feed-input.mjs'
import { safeUrl } from './format.ts'
import { locale, m, message, plural } from './i18n/index.ts'
import { reading, validHistory } from './reading/source-history.ts'
import { PERIODS, parseStats, totalsFor, validBucket } from './stats.ts'
import {
	BLOCKED_KEY,
	BLOCKLISTS_KEY,
	COOKIE,
	COOKIE_NAMES,
	FAVORITES_KEY,
	HEAT_KEY,
	READ_KEY,
	READER_KEYS,
	READING_KEY,
	REQUIRED_BACKUP_KEYS,
	SEEN_PREFIX,
	STATS_KEY,
} from './storage/keys.ts'
import {
	DESC_MAX,
	MAX_KEYWORDS,
	parseBlocked,
	parseSources,
	parseSwipe,
	serializeSwipe,
} from './storage/settings-codecs.ts'
import { validHeat } from './temperature.ts'
import { isRecord, isSourceId, parseJson } from './validation.ts'

export const MAX_BACKUP_BYTES = 16 * 1024 * 1024
const DISABLED_PREFIX_PATTERN = /^-/
const DIGITS_PATTERN = /^\d+$/

const isSeen = (key: string) =>
	key.startsWith(SEEN_PREFIX) && isSourceId(key.slice(SEEN_PREFIX.length))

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
	const keys = [...READER_KEYS, ...Object.keys(localStorage).filter(isSeen)]
	return {
		preferences: Object.fromEntries(COOKIE_NAMES.map((name) => [name, cookies.get(name) ?? null])),
		data: Object.fromEntries(keys.map((key) => [key, localStorage.getItem(key)])),
	}
}

function bySource(value: unknown, valid: (entry: Record<string, unknown>) => boolean): boolean {
	return (
		isRecord(value) &&
		Object.entries(value).every(([id, entry]) => isSourceId(id) && isRecord(entry) && valid(entry))
	)
}

function validData(key: string, raw: unknown): boolean {
	if (key === READING_KEY)
		return raw === null || (typeof raw === 'string' && validHistory(parseJson(raw)))
	if (!REQUIRED_BACKUP_KEYS.includes(key) && !isSeen(key)) return false
	if (raw === null) return REQUIRED_BACKUP_KEYS.includes(key)
	if (typeof raw !== 'string') return false
	const value: unknown = parseJson(raw)
	switch (key) {
		case STATS_KEY:
			return bySource(value, (periods) =>
				Object.entries(periods).every(
					([period, bucket]) => PERIODS.some((p) => p === period) && validBucket(bucket)
				)
			)
		case HEAT_KEY:
			return bySource(value, validHeat)
		case BLOCKLISTS_KEY:
			return bySource(value, (rule) => {
				if (
					(rule.age !== undefined && !validAgeRange(rule.age)) ||
					typeof rule.advanced !== 'string' ||
					!Array.isArray(rule.keywords) ||
					!rule.keywords.every((k) => typeof k === 'string' && !hasControls(k)) ||
					rule.keywords.join('\n').length > MAX_KEYWORDS ||
					(rule.mode !== undefined && rule.mode !== 'dim' && rule.mode !== 'hide')
				)
					return false
				return !rule.advanced || compileBlocklist([], rule.advanced) !== null
			})
		case FAVORITES_KEY:
		case BLOCKED_KEY:
			return Array.isArray(value) && parseBlocked(value).length === value.length
		default:
			return Array.isArray(value) && value.every((url) => safeUrl(url) !== undefined)
	}
}

function validPreference(name: string, value: unknown): boolean {
	if (!COOKIE_NAMES.includes(name)) return false
	if (value === null) return true
	if (typeof value !== 'string' || encodeCookie(name, value) === undefined) return false
	switch (name) {
		case COOKIE.sources: {
			const ids = value.split('.').map((token) => token.replace(DISABLED_PREFIX_PATTERN, ''))
			return ids.every(isSourceId) && new Set(ids).size === ids.length
		}
		case COOKIE.swipe:
			return serializeSwipe(parseSwipe(value)) === value
		case COOKIE.theme:
			return ['auto', 'dark', 'light'].includes(value)
		case COOKIE.layout:
			return ['focus', 'columns'].includes(value)
		case COOKIE.blockedMode:
			return ['hide', 'dim'].includes(value)
		case COOKIE.descLines:
			return DIGITS_PATTERN.test(value) && Number(value) <= DESC_MAX
		default:
			return value === '1' || value === '0'
	}
}

export function parseBackup(text: string): Backup {
	if (
		text.length > MAX_BACKUP_BYTES ||
		new TextEncoder().encode(text).byteLength > MAX_BACKUP_BYTES
	)
		throw new Error('Invalid TheNews backup')
	const value: unknown = parseJson(text)
	if (
		isRecord(value) &&
		value.format === 'TheNews' &&
		value.version === 1 &&
		typeof value.created === 'string' &&
		Number.isFinite(Date.parse(value.created))
	) {
		const { preferences, data } = value
		if (
			isRecord(preferences) &&
			isRecord(data) &&
			COOKIE_NAMES.every((k) => Object.hasOwn(preferences, k)) &&
			REQUIRED_BACKUP_KEYS.every((k) => Object.hasOwn(data, k)) &&
			Object.entries(preferences).every(([key, v]) => validPreference(key, v)) &&
			Object.entries(data).every(([key, v]) => validData(key, v)) &&
			(preferences[COOKIE.sources] !== null || Object.values(data).some((v) => v !== null))
		) {
			return { format: 'TheNews', version: 1, created: value.created, preferences, data } as Backup
		}
	}
	throw new Error('Invalid TheNews backup')
}

export function exportBackup(): string {
	reading.flush()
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
	const sources = parseSources(backup.preferences[COOKIE.sources] ?? undefined).filter(
		(s) => s.enabled
	)
	const stats = parseStats(parseJson(backup.data[STATS_KEY] ?? '{}'))
	const totals = totalsFor(stats, 'all')
	const read = parseJson(backup.data[READ_KEY] ?? '[]')
	return message(m.backup.summary, {
		date,
		sources: `${sources.length} ${plural.select(sources.length) === 'one' ? m.backup.enabledSource : m.backup.enabledSources}`,
		links: (Array.isArray(read) ? read.length : 0).toLocaleString(locale),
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
	reading.flush()
	const original = snapshot()
	try {
		apply(backup, original)
		reading.reset()
	} catch {
		try {
			apply(original, snapshot())
		} catch {
			throw new Error(m.backup.interrupted)
		}
		throw new Error(m.backup.failed)
	}
}
