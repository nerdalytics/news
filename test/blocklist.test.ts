import { beforeEach, describe, expect, it } from 'vitest'
import {
	compileBlocklist,
	escapeKeyword,
	isKeywordBlocked,
	keywordsToPattern,
} from '../src/blocklist.ts'
import { getBlocklist, getSettings, setBlocklist, updateSettings } from '../src/settings.ts'
import { parseBlocklists } from '../src/storage/settings-codecs.ts'
import { HOUR } from '../src/time.ts'
import { parseKeywords } from '../src/ui/blocklist-dialog.ts'
import { required } from './required.ts'

beforeEach(() => {
	localStorage.clear()
	updateSettings({ blocklists: {} })
})

describe('keyword compilation', () => {
	it('escapes regex specials so keywords match literally', () => {
		expect(escapeKeyword('a.b+c')).toBe('a\\.b\\+c')
		expect(keywordsToPattern(['foo', 'bar'])).toBe('foo|bar')
	})

	it('compiles keywords to a case-insensitive alternation', () => {
		const pattern = compileBlocklist(['Crypto', 'nft'], '')
		expect(pattern?.flags).toContain('i')
		expect(pattern?.test('Bitcoin vs CRYPTO')).toBe(true)
		expect(pattern?.test('an NFT drop')).toBe(true)
		expect(pattern?.test('gardening')).toBe(false)
	})

	it('lets an advanced regular expression override keywords', () => {
		const pattern = compileBlocklist(['ignored'], '^https://example\\.com/')
		expect(pattern?.test('https://example.com/a')).toBe(true)
		expect(pattern?.test('ignored')).toBe(false)
	})

	it('returns null for an empty or invalid pattern', () => {
		expect(compileBlocklist([], '')).toBeNull()
		expect(compileBlocklist([], '([')).toBeNull()
	})

	it('splits, trims and dedupes keyword input', () => {
		expect(parseKeywords(' foo, bar\nfoo , \n')).toEqual(['foo', 'bar'])
	})
})

describe('per-source blocklists', () => {
	it('blocks matching titles and urls only for the configured source', () => {
		setBlocklist('hn', { keywords: ['rust'], advanced: '', mode: 'dim' })
		expect(isKeywordBlocked('hn', 'Rust 2.0 released', 'https://a.example')).toBe(true)
		expect(isKeywordBlocked('hn', 'Release', 'https://rust-lang.org')).toBe(true)
		expect(isKeywordBlocked('hn', 'Gardening', 'https://a.example')).toBe(false)
		expect(isKeywordBlocked('github', 'Rust 2.0 released', 'https://a.example')).toBe(false)
	})

	it('round-trips through settings and clears when emptied', () => {
		setBlocklist('hn', { keywords: ['rust'], advanced: '', mode: 'dim' })
		expect(getBlocklist('hn').keywords).toEqual(['rust'])
		setBlocklist('hn', { keywords: [], advanced: '', mode: 'dim' })
		expect(getBlocklist('hn').keywords).toEqual([])
		expect(isKeywordBlocked('hn', 'Rust', 'https://a.example')).toBe(false)
		expect(getSettings().blocklists.hn).toBeUndefined()
	})

	it('parses stored blocklists defensively', () => {
		expect(
			parseBlocklists({
				hn: { keywords: [' rust ', 'rust', '', 3], advanced: '', age: { min: HOUR, max: 0 } },
				bad: 'nope',
				github: { keywords: [], advanced: '^x' },
				wired: { age: { min: HOUR, max: null } },
			})
		).toEqual({
			hn: { keywords: ['rust'], advanced: '', mode: 'dim' },
			github: { keywords: [], advanced: '^x', mode: 'dim' },
			wired: { keywords: [], advanced: '', mode: 'dim', age: { min: HOUR, max: null } },
		})
		expect(parseBlocklists(null)).toEqual({})
	})
})

describe('saved blocklist modes', () => {
	it('accepts hide and defaults unknown stored modes to dim', () => {
		const parsed = parseBlocklists({
			hn: { keywords: ['rust'], mode: 'hide' },
			github: { keywords: ['rust'], mode: 'unexpected' },
			devto: { keywords: ['rust'], mode: 42 },
		})
		expect(parsed.hn).toMatchObject({ mode: 'hide' })
		expect(parsed.github).toMatchObject({ mode: 'dim' })
		expect(parsed.devto).toMatchObject({ mode: 'dim' })
		expect(getBlocklist('missing').mode).toBe('dim')
	})

	it('persists an empty hide preference without turning it into an active filter', () => {
		const blocklist = { keywords: [], advanced: '', mode: 'hide' } as const
		setBlocklist('hn', blocklist)
		const stored = JSON.parse(required(localStorage.getItem('thenews:blocklists:v1')))
		expect(parseBlocklists(stored).hn).toEqual(blocklist)
		expect(isKeywordBlocked('hn', 'Rust', 'https://a.example')).toBe(false)
		updateSettings({ blocklists: parseBlocklists(stored) })
		expect(getBlocklist('hn')).toEqual(blocklist)
	})

	it('applies cross-tab mode changes without overwriting another source', () => {
		setBlocklist('hn', { keywords: ['rust'], advanced: '', mode: 'dim' })
		setBlocklist('github', { keywords: ['typescript'], advanced: '', mode: 'dim' })
		const stored = JSON.parse(required(localStorage.getItem('thenews:blocklists:v1')))
		stored.hn.mode = 'hide'
		localStorage.setItem('thenews:blocklists:v1', JSON.stringify(stored))
		window.dispatchEvent(new StorageEvent('storage', { key: 'thenews:blocklists:v1' }))
		expect(getBlocklist('hn').mode).toBe('hide')
		expect(getBlocklist('github')).toEqual({
			keywords: ['typescript'],
			advanced: '',
			mode: 'dim',
		})
	})
})
