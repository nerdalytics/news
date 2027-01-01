import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { describeBackup, exportBackup, parseBackup, restoreBackup } from '../src/backup.ts'
import { deleteCookie, readCookie, replaceCookie, writeCookie } from '../src/cookies.ts'
import { recordClick } from '../src/stats.ts'
import { COOKIE_NAMES } from '../src/storage/keys.ts'
import { recordRead } from '../src/temperature.ts'
import { HOUR, WEEK } from '../src/time.ts'
import { required } from './required.ts'

const EXCLUDED_DATA = /cached|generated|secret/

function clear(): void {
	localStorage.clear()
	for (const name of COOKIE_NAMES) replaceCookie(name, null)
}

beforeEach(clear)
afterEach(() => {
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
	document.head.replaceChildren()
	history.replaceState(null, '', '/')
	clear()
})

it('shares the original cookie path for both APIs across nested reader URLs', async () => {
	history.replaceState(null, '', '/news/')
	document.head.innerHTML = '<link rel="manifest" href="/news/manifest.webmanifest">'
	replaceCookie('thenews_theme', 'dark')
	history.replaceState(null, '', '/news/app/')
	expect(readCookie('thenews_theme')).toBe('dark')
	replaceCookie('thenews_theme', 'light')
	expect(document.cookie.match(/thenews_theme=/g)).toHaveLength(1)
	history.replaceState(null, '', '/news/')
	expect(readCookie('thenews_theme')).toBe('light')
	history.replaceState(null, '', '/news/app/')
	replaceCookie('thenews_theme', null)
	expect(readCookie('thenews_theme')).toBeUndefined()
	const api = { set: vi.fn(async () => undefined), delete: vi.fn(async () => undefined) }
	vi.stubGlobal('cookieStore', api)
	writeCookie('thenews_theme', 'light')
	await deleteCookie('thenews_theme')
	expect(api.set).toHaveBeenCalledWith(expect.objectContaining({ path: '/news/' }))
	expect(api.delete).toHaveBeenCalledWith({ name: 'thenews_theme', path: '/news/' })
})

function seedPersonalData(): void {
	replaceCookie('thenews_sources', 'github.hn.-wired')
	replaceCookie('thenews_swipe', 'left_hide.rightlong_next')
	recordClick('hn')
	recordRead('hn')
	localStorage.setItem('thenews:seen:v1:hn', '["https://example.net"]')
	localStorage.setItem(
		'thenews:blocklists:v1',
		JSON.stringify({ wired: { keywords: ['coupon'], advanced: '', mode: 'hide' } })
	)
}

describe('backup replacement and rollback', () => {
	beforeEach(seedPersonalData)

	it('restores personal data, replacing obsolete state without touching caches or other apps', () => {
		const data = { ...localStorage }
		localStorage.setItem('thenews:feed:v1:hn', 'cached')
		localStorage.setItem('thenews:hosted:v1', 'generated')
		localStorage.setItem('other', 'secret')
		const text = exportBackup()
		expect(text).not.toMatch(EXCLUDED_DATA)
		expect(describeBackup(parseBackup(text))).toContain('2 enabled sources')
		clear()
		localStorage.setItem('thenews:seen:v1:github', '[]')
		localStorage.setItem('other', 'retained')
		localStorage.setItem('thenews:feed:v1:hn', 'retained')
		replaceCookie('thenews_theme', 'dark')
		restoreBackup(text)
		expect({ ...localStorage }).toEqual({
			...data,
			other: 'retained',
			'thenews:feed:v1:hn': 'retained',
		})
		expect(readCookie('thenews_theme')).toBeUndefined()
		expect(readCookie('thenews_sources')).toBe('github.hn.-wired')
		expect(readCookie('thenews_swipe')).toBe('left_hide.rightlong_next')
	})

	it('rolls back a partial import on quota failure', () => {
		const text = exportBackup()
		clear()
		replaceCookie('thenews_sources', '-github.hn')
		recordClick('github')
		localStorage.setItem('thenews:seen:v1:github', '[]')
		const original = { ...localStorage }
		const write = Storage.prototype.setItem
		vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
			if (key === 'thenews:heat:v1') throw new Error('full')
			write.call(this, key, value)
		})
		expect(() => restoreBackup(text)).toThrow('Your data is unchanged.')
		expect({ ...localStorage }).toEqual(original)
		expect(readCookie('thenews_sources')).toBe('-github.hn')
	})
})

describe('backup data validation', () => {
	beforeEach(seedPersonalData)

	it('restores age-only filters and rejects crossed or unsupported limits before writing', () => {
		const key = 'thenews:blocklists:v1'
		const rules = (min: number, max: number | null) =>
			JSON.stringify({ hn: { keywords: [], advanced: '', age: { min, max } } })
		const original = rules(2 * HOUR, 4 * WEEK)
		localStorage.setItem(key, original)
		const backup = parseBackup(exportBackup())
		localStorage.removeItem(key)
		restoreBackup(JSON.stringify(backup))
		expect(localStorage.getItem(key)).toBe(original)
		for (const bad of [rules(HOUR, HOUR), rules(WEEK, HOUR), rules(-1, null), rules(0, 123)]) {
			backup.data[key] = bad
			expect(() => restoreBackup(JSON.stringify(backup))).toThrow()
			expect(localStorage.getItem(key)).toBe(original)
		}
	})

	it('rejects invalid and unrecognized data before writing anything', () => {
		const backup = parseBackup(exportBackup())
		const saved = { ...localStorage }
		for (const patch of [
			{ version: 0 },
			{ data: {} },
			{ preferences: {} },
			{ preferences: { ...backup.preferences, unrelated: '1' } },
			...Object.entries({
				other: '[]',
				'thenews:stats:v1': '{"hn":{"all":{}}}',
				'thenews:seen:v1:__proto__': '[]',
				'thenews:read:v1': '["javascript:x"]',
				'thenews:heat:v1': '[]',
				'thenews:blocklists:v1': '{"hn":{"keywords":[],"advanced":"("}}',
			}).map(([k, v]) => ({ data: { ...backup.data, [k]: v } })),
		])
			expect(() => restoreBackup(JSON.stringify({ ...backup, ...patch }))).toThrow()
		expect({ ...localStorage }).toEqual(saved)
	})
})

describe('display preferences and site lists', () => {
	beforeEach(seedPersonalData)

	it('restores display preferences and site lists and refuses invalid values before overwriting them', () => {
		const backup = parseBackup(exportBackup())
		Object.assign(backup.preferences, {
			thenews_theme: 'dark',
			thenews_layout: 'columns',
			thenews_blockedmode: 'hide',
			thenews_desclines: '4',
			thenews_newtab: '1',
			thenews_status: '0',
		})
		const blocked = 'thenews:blocked:v1'
		const favorites = 'thenews:favorites:v1'
		backup.data[blocked] = '["example.org"]'
		backup.data[favorites] = '["news.example.org"]'
		restoreBackup(JSON.stringify(backup))
		const current = document.cookie
		expect(readCookie('thenews_theme')).toBe('dark')
		expect(readCookie('thenews_desclines')).toBe('4')
		expect(localStorage.getItem(favorites)).toBe(backup.data[favorites])
		for (const [key, value] of Object.entries({
			thenews_theme: 'blue',
			thenews_layout: 'list',
			thenews_blockedmode: 'remove',
			thenews_desclines: '5',
			thenews_newtab: 'yes',
			thenews_status: '2',
		})) {
			const preferences = { ...backup.preferences, [key]: value }
			expect(() => restoreBackup(JSON.stringify({ ...backup, preferences }))).toThrow()
		}
		for (const invalid of ['["example.org","example.org"]', '["not a host"]', '{}']) {
			const data = { ...backup.data, [blocked]: invalid }
			expect(() => restoreBackup(JSON.stringify({ ...backup, data }))).toThrow()
		}
		expect(document.cookie).toBe(current)
		expect(localStorage.getItem(blocked)).toBe(backup.data[blocked])
	})
})

it('includes pending reading days, validates bitsets and accepts backups from before tracking', async () => {
	const { reading, READING_KEY } = await import('../src/reading/source-history.ts')
	replaceCookie('thenews_sources', 'hn')
	const old = parseBackup(exportBackup())
	delete old.data[READING_KEY]
	reading.sync(['hn'])
	reading.read('hn')
	const saved = exportBackup()
	const invalid = parseBackup(saved)
	const data = JSON.parse(required(invalid.data[READING_KEY]))
	data.sources.hn.days = 'f'.repeat(23)
	invalid.data[READING_KEY] = JSON.stringify(data)
	expect(() => restoreBackup(JSON.stringify(invalid))).toThrow()
	restoreBackup(JSON.stringify(old))
	expect(localStorage.getItem(READING_KEY)).toBeNull()
	restoreBackup(saved)
	expect(reading.report(['hn']).entries[0]?.days).toBe(1)
	reading.reset()
})
