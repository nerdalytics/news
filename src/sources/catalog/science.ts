import { m } from '../../i18n/index.ts'
import type { SourceMeta } from '../types.ts'

export const referenceSites: readonly SourceMeta[] = [
	{
		id: 'huggingface',
		group: 'science',
		language: 'mul',
		name: 'Hugging Face',
		tagline: m.taglines.huggingface,
		mark: 'HF',
		badge: ['#ffd21e', '#1f2328'],
		icon: 'https://huggingface.co/favicon.ico',
		accent: ['#a16207', '#ffd21e'],
		home: 'https://huggingface.co/models?sort=trending',
		comments: false,
		fetch: 'browser',
		ttl: 30,
	},
	{
		id: 'wikipedia',
		group: 'science',
		language: 'en',
		name: 'Wikipedia',
		tagline: m.taglines.wikipedia,
		mark: 'W',
		badge: ['#54595d', '#ffffff'],
		accent: ['#54595d', '#c8ccd1'],
		home: 'https://en.wikipedia.org/wiki/Wikipedia:Top_25_Report',
		comments: false,
		fetch: 'browser',
		ttl: 60,
	},
]

export const germanEngineering: SourceMeta = {
	id: 'ingenieur',
	group: 'science',
	language: 'de',
	name: 'ingenieur.de',
	tagline: m.taglines.ingenieur,
	mark: 'IN',
	badge: ['#166963', '#ffffff'],
	icon: 'https://www.ingenieur.de/wp-content/uploads/2026/10/icon-512-300x300.png',
	accent: ['#166963', '#72d4c7'],
	home: 'https://www.ingenieur.de/',
	comments: false,
	fetch: 'rss',
	hosted: true,
	ttl: 30,
}
