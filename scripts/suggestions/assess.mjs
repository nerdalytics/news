import { JSDOM } from 'jsdom'
import { webUrl } from '../../src/feed-input.mjs'
import { parseFeed, validate } from '../hosted/lib.mjs'
import { endpoint, inspectUrl } from './public.mjs'

const unsafeCharacter = /[^a-zA-Z0-9:/%.~-]/g
const punctuation = /[.,;:!?\])]+$/
const heading = /^### /m
const www = /^www\./

const domain = (href) => new URL(href).hostname.replace(www, '')
const linkPattern = /https?:\/\/[^\s<>"'\x60]+/gi
const feedPath = /(?:\.(?:xml|rss|atom|json)$|\/(?:rss|atom|feeds?)\/?$)/i
const feedType = /^application\/(?:rss\+xml|atom\+xml|feed\+json)/i
const maxPages = 5
const maxFeeds = 12

function input(value) {
	if (!value || value === '_No response_') return
	return endpoint(value.includes('://') ? value : `https://${value}`)
}

export function suggestion(body) {
	const fields = body
		.replaceAll('\r', '')
		.split(heading)
		.slice(1)
		.map((section) => {
			const [name, ...lines] = section.split('\n')
			return [name, lines.join('\n').trim()]
		})
	const data = new Map(fields)
	const site = input(data.get('Website URL'))
	const feed = input(data.get('RSS, Atom or API URL'))
	const pages = new Set()
	if (site) {
		pages.add(site)
		for (const [raw] of body.matchAll(linkPattern)) {
			const href = endpoint(raw.replace(punctuation, ''))
			if (href && href !== feed && domain(href) === domain(site) && pages.size < maxPages)
				pages.add(href)
		}
	}
	return { site, feed, pages }
}

function discover(page, feeds, icons) {
	const { window } = new JSDOM(page.body, { url: page.href })
	try {
		for (const el of window.document.querySelectorAll('link[href],a[href]')) {
			const href = endpoint(el.href)
			if (!href) continue
			if (
				el.localName === 'link' &&
				(el.relList.contains('icon') || el.relList.contains('apple-touch-icon'))
			) {
				icons.add(href)
				continue
			}
			if (feeds.size >= maxFeeds) continue
			if (
				feedType.test(el.type) ||
				(el.localName === 'a' &&
					domain(href) === domain(page.href) &&
					feedPath.test(new URL(href).pathname))
			)
				feeds.add(href)
		}
	} finally {
		window.close()
	}
}

function articles(body) {
	if (body.trimStart().startsWith('{') || body.trimStart().startsWith('[')) {
		const data = JSON.parse(body)
		const rows = Array.isArray(data) ? data : data?.items
		if (!Array.isArray(rows)) return { format: 'JSON API', items: [], total: 0 }
		return {
			format: 'JSON',
			total: rows.length,
			items: rows.map((entry) => ({
				title: entry?.title,
				url: entry?.url ?? entry?.link,
				time: Date.parse(entry?.date_published ?? entry?.published_at ?? entry?.date),
			})),
		}
	}
	const { window } = new JSDOM(body, { contentType: 'text/xml' })
	try {
		const root = window.document.documentElement.localName
		if (!['rss', 'RDF', 'feed'].includes(root)) throw new Error('Unsupported XML')
		const atom = root === 'feed'
		return {
			format: atom ? 'Atom' : 'RSS',
			total: window.document.getElementsByTagNameNS('*', atom ? 'entry' : 'item').length,
			items: parseFeed(body),
		}
	} finally {
		window.close()
	}
}

function quality(body) {
	const { format, items, total } = articles(body)
	const unique = new Map()
	let duplicates = 0
	for (const item of items) {
		const key = webUrl(item.url)
		if (!key || typeof item.title !== 'string' || !item.title.trim()) continue
		if (unique.has(key)) duplicates++
		else unique.set(key, item)
	}
	const dates = Array.from(unique.values(), (item) => item.time).filter(Number.isFinite)
	const latest = dates.length ? new Date(Math.max(...dates)).toISOString().slice(0, 10) : '—'
	let result = 'Pass'
	try {
		validate([...unique.values()])
	} catch {
		result = 'Review'
	}
	return [format, result, `${unique.size}/${total}`, duplicates, dates.length, latest]
}

function label(href) {
	const { origin, pathname } = new URL(href)
	return (
		'<' +
		(origin + pathname).replace(unsafeCharacter, (c) => `%${c.charCodeAt(0).toString(16)}`) +
		'>'
	)
}

async function probe(href, read) {
	try {
		return await read(href)
	} catch {
		return { href, status: 0 }
	}
}

function status(page) {
	return page.status ? `HTTP ${page.status}` : 'Unavailable or blocked'
}

function row(page) {
	const cells = [label(page.href), status(page)]
	if (page.status === 200) {
		try {
			cells.push(...quality(page.body), page.cors ? 'Browser' : 'Hosted')
		} catch {
			cells.push('Unrecognized or invalid feed')
		}
	}
	return `| ${cells.join(' | ')} |`
}

const svg = /<svg[\s>]/i
async function batch(urls, read) {
	const pending = [...urls]
	const results = new Map()
	async function worker() {
		const href = pending.shift()
		if (!href) return
		results.set(href, await probe(href, read))
		await worker()
	}
	await Promise.all([worker(), worker()])
	return [...urls].map((href) => results.get(href))
}

async function iconReport(icons, read) {
	const candidates = [...icons]
		.sort((a, b) => Number(b.endsWith('.svg')) - Number(a.endsWith('.svg')))
		.slice(0, 3)
	for (const icon of await batch(candidates, read)) {
		if (icon.status !== 200) continue
		if (icon.type.startsWith('image/svg+xml') && svg.test(icon.body))
			return `Scalable icon ${label(icon.href)}`
		if (icon.type.startsWith('image/')) return `Raster icon ${label(icon.href)} (verify resolution)`
	}
	return 'No usable icon found. Use a text mark.'
}

async function feedReport(feeds, cache, read) {
	if (!feeds.size) return ['No feed discovered. Please add a direct RSS, Atom or API URL.']
	const lines = [
		'| Endpoint | Access | Format | Check | Usable / total | Repeated URLs | Dated | Newest UTC | Access route |',
		'|---|---|---|---|---|---|---|---|---|',
	]
	const seen = new Set()
	for (const page of await batch(feeds, (url) => cache.get(url) ?? read(url))) {
		if (!seen.has(page.href)) lines.push(row(page))
		seen.add(page.href)
	}
	lines.push(
		'Pass requires five distinct article URLs with titles. Browser access is estimated from CORS headers. Dates describe the current sample. Query strings are omitted.'
	)
	if (seen.size > 1)
		lines.push('Multiple endpoints found. Review their scope before choosing which to add.')
	return lines
}

export async function assess(body, sources, read = inspectUrl) {
	const { site, feed, pages } = suggestion(body)
	if (!site) return 'Please supply a public HTTPS website in the Website URL field.'
	const feeds = new Set(feed ? [feed] : [])
	const icons = new Set()
	const cache = new Map()
	const lines = []
	const hosts = new Set([domain(site)])
	for (const page of await batch(pages, read)) {
		cache.set(page.href, page)
		hosts.add(domain(page.href))
		lines.push(`${label(page.href)} · ${status(page)}`)
		if (page.status !== 200) continue
		if (page.type.includes('text/html')) discover(page, feeds, icons)
		else if (feeds.size < maxFeeds) feeds.add(page.href)
	}
	for (const page of cache.values()) {
		if (page.type?.includes('text/html')) feeds.delete(page.href)
	}
	const matches = sources
		.filter((source) => hosts.has(domain(source.home)))
		.map((source) => source.id)
	lines.push(
		`Catalog domain matches — ${matches.join(', ') || 'none'}`,
		await iconReport(icons, read)
	)
	lines.push(...(await feedReport(feeds, cache, read)))
	lines.push(
		'Checked up to ' +
			maxPages +
			' site pages and ' +
			maxFeeds +
			' endpoints. A maintainer decides whether to add the source.'
	)
	return lines.join('\n\n').replaceAll('|\n\n|', '|\n|')
}
