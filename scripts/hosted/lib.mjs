import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { env, stderr } from 'node:process'
import { byPublication, revision } from '../../src/article-dates.ts'
import { responseBytes, webUrl } from '../../src/feed-input.mjs'

const XML_CHARSET_PATTERN = /<\?xml[^>]*encoding=["']([\w-]+)["']/i
const HTTP_CHARSET_PATTERN = /charset=([\w-]+)/i
const ALTERNATE_LINK_PATTERN = /<link[^>]*rel="alternate"[^>]*href="([^"]+)"/
const REVERSED_LINK_PATTERN = /<link[^>]*href="([^"]+)"[^>]*rel="alternate"/
const LINK_HREF_PATTERN = /<link[^>]*href="([^"]+)"/
const ENTRY_BOUNDARY_PATTERN = /<item[\s>]|<entry[\s>]/

const TIMEOUT_MS = 20_000
const MIN_ITEMS = 5
export const LIMIT = 20

function userAgent() {
	const repository = env.GITHUB_REPOSITORY
	return repository ? `feed-fetcher (+https://github.com/${repository})` : 'feed-fetcher'
}

const MAX_RETRY_WAIT_MS = 120_000
const SECONDS_PATTERN = /^\d+$/
const RETRY_STATUSES = new Set([403, 429, 503])

function retryDelay(value) {
	if (SECONDS_PATTERN.test(value)) return Number(value) * 1000
	const date = new Date(value)
	if (date.toUTCString() !== value || !Number.isFinite(date.getTime())) return null
	return Math.max(0, date.getTime() - Date.now())
}

function remainingTime() {
	const deadline = env.HOSTED_FETCH_DEADLINE_MS
	if (deadline === undefined) return Infinity
	const remaining = Number(deadline) - Date.now()
	if (!Number.isSafeInteger(remaining) || remaining <= 0) {
		throw new Error('Hosted source fetch deadline reached or invalid')
	}
	return remaining
}

async function request(url, init = {}) {
	const send = () =>
		fetch(url, {
			...init,
			headers: { 'User-Agent': userAgent(), ...init.headers },
			signal: AbortSignal.timeout(Math.min(TIMEOUT_MS, remainingTime())),
		})
	const response = await send()
	if (response.ok) return response

	const message = `${new URL(url).host} answered HTTP ${response.status}`
	const delay = retryDelay(response.headers.get('retry-after'))
	await response.body?.cancel()
	if (!RETRY_STATUSES.has(response.status) || delay === null) {
		throw new Error(message)
	}
	if (delay > MAX_RETRY_WAIT_MS || delay + TIMEOUT_MS > remainingTime()) {
		throw new Error(`${message}, Retry-After exceeds the job's retry budget`)
	}
	stderr.write(`${message}, retrying once after ${delay} ms\n`)
	await new Promise((resolve) => {
		setTimeout(resolve, delay)
	})
	const retry = await send()
	if (retry.ok) return retry
	await retry.body?.cancel()
	throw new Error(`${new URL(url).host} answered HTTP ${retry.status} after retry`)
}

export async function getJson(url, init) {
	const response = await request(url, {
		...init,
		headers: { Accept: 'application/json', ...init?.headers },
	})
	return JSON.parse(new TextDecoder().decode(await responseBytes(response)))
}

function xmlEncoding(buffer) {
	const head = new TextDecoder('windows-1252').decode(buffer.slice(0, 256))
	return XML_CHARSET_PATTERN.exec(head)?.[1]
}

export async function getText(url, init) {
	const response = await request(url, init)
	const buffer = await responseBytes(response)
	const charset =
		response.headers.get('content-type')?.match(HTTP_CHARSET_PATTERN)?.[1] ?? xmlEncoding(buffer)
	return new TextDecoder(charset ?? 'utf-8').decode(buffer)
}

export async function fetchFeed(endpoint, { chronological = false } = {}) {
	const feed = await getText(endpoint, {
		headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml;q=0.9' },
	})
	const items = parseFeed(feed)
	return chronological ? items.sort(byPublication) : items
}

export function validate(items) {
	const valid = items.filter(
		(item) => typeof item?.title === 'string' && item.title.trim() && webUrl(item.url)
	)
	if (valid.length < MIN_ITEMS) {
		throw new Error(`Only ${valid.length} usable entries, expected at least ${MIN_ITEMS}`)
	}
	return valid.slice(0, LIMIT)
}

export async function writeFeed(path, source, items) {
	const feed = { generatedAt: Date.now(), items: validate(items), source }
	await mkdir(dirname(path), { recursive: true })
	await writeFile(path, `${JSON.stringify(feed)}\n`)
	return feed
}

const ENTITIES = { amp: '&', apos: "'", gt: '>', lt: '<', quot: '"' }

export function decodeXml(text) {
	return text.replace(/&(#\d+|#x[0-9a-fA-F]+|[a-z]+);/g, (match, body) => {
		if (body.startsWith('#')) {
			const code = body.startsWith('#x')
				? Number.parseInt(body.slice(2), 16)
				: Number.parseInt(body.slice(1), 10)
			return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match
		}
		return Object.hasOwn(ENTITIES, body) ? ENTITIES[body] : match
	})
}

function unwrapCdata(text) {
	return text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
}

function xmlTag(block, name) {
	const match = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(block)
	return match ? decodeXml(unwrapCdata(match[1]).trim()) : ''
}

function atomLink(block) {
	const alternate = ALTERNATE_LINK_PATTERN.exec(block) ?? REVERSED_LINK_PATTERN.exec(block)
	const any = LINK_HREF_PATTERN.exec(block)
	return decodeXml((alternate ?? any)?.[1] ?? '')
}

function stripHtml(text) {
	return text
		.replace(/<[^>]*>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()
}

export function parseFeed(xml) {
	const items = []
	for (const block of xml.split(ENTRY_BOUNDARY_PATTERN).slice(1)) {
		const title = stripHtml(xmlTag(block, 'title'))
		const url = xmlTag(block, 'link') || atomLink(block)
		if (!title || !url) continue
		const item = { id: xmlTag(block, 'guid') || xmlTag(block, 'id') || url, title, url }
		const published = Date.parse(xmlTag(block, 'pubDate') || xmlTag(block, 'published'))
		const updated = Date.parse(xmlTag(block, 'updated') || xmlTag(block, 'atom:updated'))
		const time = Number.isFinite(published) ? published : updated
		Object.assign(item, revision(published, updated))
		if (!Number.isNaN(time)) item.time = time
		const description = stripHtml(
			xmlTag(block, 'description') || xmlTag(block, 'summary') || xmlTag(block, 'content')
		)
		if (description) item.description = description
		items.push(item)
	}
	return items
}
