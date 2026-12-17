import { describe, expect, it } from 'vitest'
import { parse as parseRepositories } from '../src/sources/github.ts'
import { parse as parseStories } from '../src/sources/hackernews.ts'
import { parse as parseModels } from '../src/sources/huggingface.ts'
import { parse as parsePosts } from '../src/sources/lemmy.ts'
import { parse as parseLinks } from '../src/sources/mastodon.ts'
import { parse as parseQuestions } from '../src/sources/stackoverflow.ts'
import { parse as parsePages } from '../src/sources/wikipedia.ts'
import { parse as parseWordPress } from '../src/sources/wordpress.ts'

describe('public JSON feed parsers', () => {
	it('checks nested data before sorting, formatting or reading fields', () => {
		const good = { post: { id: 5, name: 'Update' }, counts: { comments: 1, score: 2 } }
		expect(
			parsePosts({ posts: [null, {}, { post: 5 }, { ...good, counts: null }, good] }).map(
				(item) => item.id
			)
		).toEqual(['5'])
		const page = {
			pageid: 1,
			views: 7,
			titles: { normalized: 'Article' },
			content_urls: { desktop: { page: 'https://example.org/article' } },
		}
		expect(
			parsePages({ mostread: { articles: [{ ...page, content_urls: {} }, page] } }).map(
				(item) => item.title
			)
		).toEqual(['Article'])
	})
	it('checks JSON types before building paths, decoding text and computing scores', () => {
		const url = 'https://example.org/'
		expect(parseModels([{ id: 4 }, { id: 'valid/model' }]).map((item) => item.title)).toEqual([
			'valid/model',
		])
		const question = { question_id: 1, link: url, score: 1, answer_count: 2, title: 'A &amp; B' }
		expect(
			parseQuestions({ items: [{ ...question, title: 5 }, question] }).map((item) => item.title)
		).toEqual(['A & B'])
		expect(parseLinks([{ url, title: 'Story', history: [null] }])[0]?.score?.value).toBe(0)
	})
	it('requires safe integer IDs and well-formed titles without rejecting valid Unicode', () => {
		const good = {
			id: 8,
			full_name: 'café/🔍',
			html_url: 'https://example.org/',
			stargazers_count: 7,
		}
		const items = [
			{ ...good, id: Number.MAX_SAFE_INTEGER + 1 },
			{ ...good, id: 1.5 },
			{ ...good, full_name: '\ud800' },
			{ ...good, full_name: '' },
			good,
		]
		expect(parseRepositories({ items }).map((entry) => entry.title)).toEqual([good.full_name])
	})

	it('drops malformed optional values without losing the article or mutating the response', () => {
		const link = 'https://example.org/article'
		const article = {
			id: false,
			title: { rendered: 'Post', extra: 1 },
			link,
			excerpt: { rendered: 2 },
			extra: true,
		}
		const copy = structuredClone(article)
		expect(parseWordPress([article])).toEqual([{ id: link, title: 'Post', url: link }])
		expect(article).toEqual(copy)
	})

	it('rejects malformed envelopes and keeps valid siblings in a response', () => {
		expect(() => parseRepositories({ items: 'no list' })).toThrow()
		const repo = {
			id: 1,
			full_name: 'one/report',
			html_url: 'https://example.org/report',
			stargazers_count: 10,
		}
		expect(
			parseRepositories({ items: [false, null, { ...repo, full_name: {} }, repo] }).map(
				(item) => item.id
			)
		).toEqual(['1'])
		expect(
			parseStories([42], { hits: [{}, null, { objectID: '42', title: 'News' }] }).map(
				(item) => item.id
			)
		).toEqual(['42'])
	})
})
