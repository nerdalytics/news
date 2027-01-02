import { describe, expect, it } from 'vitest'
import { parse as parseLaunchLlama } from '../src/sources/launchllama.ts'
import { parse as parseNickLaunches } from '../src/sources/nicklaunches.ts'
import { LIMIT } from '../src/sources/types.ts'
import { parse as parseUneed } from '../src/sources/uneed.ts'

describe('Uneed', () => {
	it('links to the product and falls back to its Uneed page', () => {
		const items = parseUneed({
			ranking: [
				{
					description: 'Does a thing',
					name: 'Thing',
					slug: 'thing',
					uneed_url: 'https://www.uneed.best/tool/thing',
					url: 'https://thing.example/',
					vote_count: 33,
				},
				{ name: 'No site', slug: 'no-site', uneed_url: 'https://www.uneed.best/tool/no-site' },
				{ name: 'No link at all', slug: 'none' },
			],
		})
		expect(items).toEqual([
			{
				description: 'Does a thing',
				id: 'thing',
				score: { label: 'vote', value: 33 },
				title: 'Thing',
				url: 'https://thing.example/',
			},
			{
				id: 'no-site',
				score: { label: 'vote', value: 0 },
				title: 'No site',
				url: 'https://www.uneed.best/tool/no-site',
			},
		])
	})
})

describe('Nick Launches', () => {
	it('links the title to the product and the comments to its launch page', () => {
		const [item] = parseNickLaunches({
			items: [
				{
					commentCount: 3,
					name: 'PageThing',
					productUrl: 'https://nicklaunches.com/products/pagething/',
					slug: 'pagething',
					tagline: 'See your site',
					upvotes: 38,
					url: 'https://pagething.example/',
				},
			],
		})
		expect(item).toEqual({
			comments: { count: 3, label: 'comment', url: 'https://nicklaunches.com/products/pagething/' },
			description: 'See your site',
			id: 'pagething',
			score: { label: 'upvote', value: 38 },
			title: 'PageThing',
			url: 'https://pagething.example/',
		})
	})

	it('never returns more than the limit', () => {
		const items = Array.from({ length: 93 }, (_, index) => ({
			name: `Product ${index}`,
			slug: `p${index}`,
			url: `https://example.com/${index}`,
		}))
		expect(parseNickLaunches({ items })).toHaveLength(LIMIT)
	})
})

describe('Launch Llama', () => {
	it('prefers the product site over the listing page', () => {
		const [item] = parseLaunchLlama({
			results: [
				{
					created_at: '2026-11-08T19:06:01.270767+00:00',
					id: 'abc',
					name: 'Formthing',
					tagline: 'Data rooms',
					upvotes: 15,
					url: 'https://tools.launchllama.co/products/formthing',
					website_url: 'https://formthing.example/?utm_source=directory',
				},
			],
		})
		expect(item?.url).toBe('https://formthing.example/?utm_source=directory')
		expect(item?.score).toEqual({ label: 'upvote', value: 15 })
		expect(item?.time).toBe(Date.parse('2026-11-08T19:06:01.270Z'))
	})
})
