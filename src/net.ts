import { responseBytes } from './feed-input.mjs'
import { locale, m, message } from './i18n/index.ts'
import type { FetchContext } from './sources/types.ts'
import { SECOND } from './time.ts'
import { parseJson, timestamp } from './validation.ts'

const TIMEOUT_MS = 12 * SECOND

export const STATUS = { forbidden: 403, notFound: 404, tooManyRequests: 429 } as const

export class HttpError extends Error {
	constructor(
		readonly status: number,
		readonly retryAt?: number
	) {
		super(`HTTP ${status}`)
		this.name = 'HttpError'
	}
}

export function retryAtFrom(headers: Headers, now = Date.now()): number | undefined {
	const retryAfter = Number(headers.get('retry-after'))
	if (retryAfter > 0 && timestamp(now + retryAfter * SECOND)) return now + retryAfter * SECOND
	const reset = Number(headers.get('x-ratelimit-reset'))
	if (reset > 0 && timestamp(reset * SECOND) && headers.get('x-ratelimit-remaining') === '0')
		return reset * SECOND
	return undefined
}

async function request(url: string, ctx: FetchContext, accept: string): Promise<Response> {
	const response = await fetch(url, {
		credentials: 'omit',
		referrerPolicy: 'no-referrer',
		headers: { Accept: accept },
		priority: ctx.priority,
		signal: AbortSignal.timeout(TIMEOUT_MS),
	})
	if (!response.ok) throw new HttpError(response.status, retryAtFrom(response.headers))
	return response
}

export async function getJson(url: string, ctx: FetchContext): Promise<unknown> {
	return parseJson(await getText(url, ctx, 'application/json'))
}

export async function getText(url: string, ctx: FetchContext, accept: string): Promise<string> {
	const response = await request(url, ctx, accept)
	return new TextDecoder().decode(await responseBytes(response))
}

function rateLimitMessage(retryAt: number | undefined): string {
	if (!retryAt) return m.feed.limited
	const time = new Date(retryAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
	return message(m.feed.retryAt, { time })
}

function httpMessage(error: HttpError): string {
	if (error.status === STATUS.forbidden || error.status === STATUS.tooManyRequests) {
		return rateLimitMessage(error.retryAt)
	}
	return message(m.feed.http, { status: error.status })
}

export function describeError(error: unknown, online = navigator.onLine): string {
	if (error instanceof HttpError) return httpMessage(error)
	if (!online) return m.feed.offline
	if (error instanceof DOMException && error.name === 'TimeoutError') {
		return m.feed.timeout
	}
	if (error instanceof TypeError) return m.feed.unreachable
	return m.feed.unreadable
}
