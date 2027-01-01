import { describe, expect, it } from 'vitest'
import { parse as parseDevTo } from '../src/sources/devto.ts'
import { parse as parseGitHubAdvisories } from '../src/sources/ghadvisories.ts'
import { searchUrl as gitHubSearchUrl, parse as parseGitHub } from '../src/sources/github.ts'
import { parse as parseBreaches } from '../src/sources/hibp.ts'
import { parse as parseHuggingFace } from '../src/sources/huggingface.ts'
import { LIMIT } from '../src/sources/types.ts'

describe('GitHub Advisories', () => {
	it('maps advisories with severity as the tag', () => {
		const [item] = parseGitHubAdvisories([
			{
				ghsa_id: 'GHSA-1',
				summary: 'A flaw',
				html_url: 'https://github.com/advisories/GHSA-1',
				published_at: '2026-11-20T00:00:00Z',
				severity: 'high',
			},
		])
		expect(item).toEqual({
			id: 'GHSA-1',
			title: 'A flaw',
			url: 'https://github.com/advisories/GHSA-1',
			time: Date.parse('2026-11-20T00:00:00Z'),
			tag: 'high',
		})
	})

	it('skips advisories without a usable link', () => {
		expect(
			parseGitHubAdvisories([
				{ ghsa_id: 'GHSA-2', summary: 'Bad', html_url: 'javascript:alert(1)' },
			])
		).toEqual([])
	})
})

describe('Have I Been Pwned', () => {
	it('sorts breaches newest first and links the pwned websites page', () => {
		const items = parseBreaches([
			{ Name: 'Old', Title: 'Old Site', AddedDate: '2026-11-01T00:00:00Z' },
			{ Name: 'New', Title: 'New Site', AddedDate: '2026-11-20T00:00:00Z' },
		])
		expect(items.map((item) => item.id)).toEqual(['New', 'Old'])
		expect(items[0]).toEqual({
			id: 'New',
			title: 'New Site',
			url: 'https://haveibeenpwned.com/PwnedWebsites#New',
			time: Date.parse('2026-11-20T00:00:00Z'),
		})
	})
})

describe('GitHub', () => {
	it('searches repositories created in the last week, most starred first', () => {
		const url = new URL(gitHubSearchUrl(new Date('2026-11-15T10:00:00Z')))
		expect(url.searchParams.get('q')).toBe('created:>2026-11-08')
		expect(url.searchParams.get('sort')).toBe('stars')
		expect(url.searchParams.get('per_page')).toBe(String(LIMIT))
	})

	it('maps repositories without comments', () => {
		const items = parseGitHub({
			items: [
				{
					created_at: '2026-11-10T00:00:00Z',
					description: 'A thing',
					full_name: 'octo/thing',
					html_url: 'https://github.com/octo/thing',
					id: 1,
					language: 'Rust',
					stargazers_count: 1234,
				},
				{
					description: null,
					full_name: 'octo/bare',
					html_url: 'https://github.com/octo/bare',
					id: 2,
					language: null,
					stargazers_count: 5,
				},
			],
		})
		expect(items[0]).toEqual({
			description: 'A thing',
			id: '1',
			score: { label: 'star', value: 1234 },
			tag: 'Rust',
			time: Date.parse('2026-11-10T00:00:00Z'),
			title: 'octo/thing',
			url: 'https://github.com/octo/thing',
		})
		expect(items[1]).toEqual({
			id: '2',
			score: { label: 'star', value: 5 },
			title: 'octo/bare',
			url: 'https://github.com/octo/bare',
		})
	})
})

describe('DEV', () => {
	it('maps articles and links comments to the comment section', () => {
		const [item] = parseDevTo([
			{
				comments_count: 6,
				description: 'Short summary',
				id: 9,
				public_reactions_count: 33,
				published_at: '2026-11-15T04:00:28Z',
				title: 'A post',
				url: 'https://dev.to/someone/a-post-1abc',
			},
		])
		expect(item?.comments).toEqual({
			count: 6,
			label: 'comment',
			url: 'https://dev.to/someone/a-post-1abc#comments',
		})
		expect(item?.score).toEqual({ label: 'reaction', value: 33 })
		expect(item?.description).toBe('Short summary')
	})
})

describe('Hugging Face', () => {
	it('builds the model URL from the id', () => {
		const [item] = parseHuggingFace([
			{ createdAt: '2026-11-01T00:00:00.000Z', id: 'org/model-1', likes: 7, pipeline_tag: 'asr' },
		])
		expect(item?.url).toBe('https://huggingface.co/org/model-1')
		expect(item?.score).toEqual({ label: 'like', value: 7 })
		expect(item?.tag).toBe('asr')
	})
})
