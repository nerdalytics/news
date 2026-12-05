import { beforeEach, describe, expect, it } from 'vitest'
import {
	compileBlocklist,
	escapeKeyword,
	isKeywordBlocked,
	keywordsToPattern,
} from '../src/blocklist'
import { getBlocklist, parseBlocklists, setBlocklist } from '../src/settings'
import { parseKeywords } from '../src/ui/blocklist-dialog'

beforeEach(() => {
	localStorage.clear()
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
		setBlocklist('hn', { keywords: ['rust'], advanced: '' })
		expect(isKeywordBlocked('hn', 'Rust 2.0 released', 'https://a.example')).toBe(true)
		expect(isKeywordBlocked('hn', 'Release', 'https://rust-lang.org')).toBe(true)
		expect(isKeywordBlocked('hn', 'Gardening', 'https://a.example')).toBe(false)
		expect(isKeywordBlocked('github', 'Rust 2.0 released', 'https://a.example')).toBe(false)
	})

	it('round-trips through settings and clears when emptied', () => {
		setBlocklist('hn', { keywords: ['rust'], advanced: '' })
		expect(getBlocklist('hn').keywords).toEqual(['rust'])
		setBlocklist('hn', { keywords: [], advanced: '' })
		expect(getBlocklist('hn').keywords).toEqual([])
		expect(isKeywordBlocked('hn', 'Rust', 'https://a.example')).toBe(false)
	})

	it('parses stored blocklists defensively', () => {
		expect(
			parseBlocklists({
				hn: { keywords: [' rust ', 'rust', '', 3], advanced: '' },
				bad: 'nope',
				github: { keywords: [], advanced: '^x' },
			})
		).toEqual({
			hn: { keywords: ['rust'], advanced: '' },
			github: { keywords: [], advanced: '^x' },
		})
		expect(parseBlocklists(null)).toEqual({})
	})
})
