import DOMPurify from 'dompurify'
import { webUrl } from './feed-input.mjs'
import { locale, m, message, plural } from './i18n'
import { DAY, HOUR, MINUTE, WEEK } from './time'
import { plainText } from './validation'

const WWW_PATTERN = /^www\./

const MONTH = 30 * DAY
const YEAR = 365 * DAY

const AGE_UNITS: ReadonlyArray<
	readonly [size: number, unit: 'year' | 'month' | 'week' | 'day' | 'hour' | 'minute']
> = [
	[YEAR, 'year'],
	[MONTH, 'month'],
	[WEEK, 'week'],
	[DAY, 'day'],
	[HOUR, 'hour'],
	[MINUTE, 'minute'],
]

export function timeAgo(time: number, now = Date.now()): string {
	const age = now - time
	if (!Number.isFinite(age)) return m.feed.now
	for (const [size, unit] of AGE_UNITS) {
		if (age < size) continue
		const n = Math.floor(age / size)
		const key =
			(unit === 'year' || unit === 'month') && plural.select(n) !== 'one'
				? (`${unit}s` as const)
				: unit
		return message(m.feed[key], { n })
	}
	return m.feed.now
}

const COMPACT = new Intl.NumberFormat(locale, { maximumFractionDigits: 1, notation: 'compact' })

export function compact(value: number): string {
	return COMPACT.format(value)
}

export function count(value: number, noun: string): string {
	if (!Object.hasOwn(m.counts, noun)) return `${compact(value)} ${noun}`
	const forms = m.counts[noun as keyof typeof m.counts]
	return `${compact(value)} ${plural.select(value) === 'one' ? forms.one : forms.other}`
}

export function safeUrl(value: unknown): string | undefined {
	return webUrl(value)
}

export function hostOf(url: string): string {
	return new URL(url).hostname.replace(WWW_PATTERN, '')
}

const MAX_CODE_POINT = 0x10ffff

const NAMED_ENTITIES: Record<string, string> = {
	amp: '&',
	apos: "'",
	gt: '>',
	hellip: '…',
	lsquo: '‘',
	rsquo: '’',
	laquo: '«',
	raquo: '»',
	ldquo: '“',
	rdquo: '”',
	ndash: '–',
	mdash: '—',
	rarr: '→',
	lt: '<',
	nbsp: ' ',
	quot: '"',
}

function decodeEntity(match: string, body: string): string {
	if (body.startsWith('#')) {
		const hex = body[1] === 'x' || body[1] === 'X'
		const code = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10)
		return code > 0 && code <= MAX_CODE_POINT ? String.fromCodePoint(code) : match
	}
	return Object.hasOwn(NAMED_ENTITIES, body) ? (NAMED_ENTITIES[body] ?? match) : match
}

export function decodeEntities(text: string): string {
	return text.replace(/&(#\d+|#[xX][0-9a-fA-F]+|[a-zA-Z]+);/g, decodeEntity)
}

const MAX_HTML_LENGTH = 64 * 1024
const BLOCKS = [
	'p',
	'div',
	'br',
	'li',
	'blockquote',
	'h1',
	'h2',
	'h3',
	'h4',
	'h5',
	'h6',
	'td',
	'th',
	'pre',
]

export function htmlToText(html: string): string {
	if (html.length > MAX_HTML_LENGTH) return ''
	const fragment = DOMPurify.sanitize(html, {
		ALLOWED_TAGS: BLOCKS,
		ALLOWED_ATTR: [],
		ALLOW_DATA_ATTR: false,
		ALLOW_ARIA_ATTR: false,
		RETURN_DOM_FRAGMENT: true,
	})
	if (!fragment) return ''
	for (const block of fragment.querySelectorAll(BLOCKS.join(','))) {
		block.before(' ')
		block.after(' ')
	}
	return plainText(fragment.textContent ?? '')
}

export function utcDatePath(date: Date): string {
	return utcDate(date).replaceAll('-', '/')
}

const ISO_DATE_LENGTH = 10

export function utcDate(date: Date): string {
	return date.toISOString().slice(0, ISO_DATE_LENGTH)
}
