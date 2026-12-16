export const MAX_URL_LENGTH = 8192
const MAX_FEED_BYTES = 8 * 1024 * 1024
const CONTROL = /[\p{Cc}\p{Bidi_Control}]/u

export function hasControls(value) {
	return CONTROL.test(value)
}

const WEB_URL = /^https?:\/\/[^/\\\s]/i

export function webUrl(value) {
	if (
		typeof value !== 'string' ||
		value.length > MAX_URL_LENGTH ||
		!WEB_URL.test(value) ||
		value.includes('\\') ||
		hasControls(value)
	)
		return undefined
	try {
		const url = new URL(value)
		if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined
		if (url.username || url.password || url.href.length > MAX_URL_LENGTH) return undefined
		return url.href
	} catch {
		return undefined
	}
}

export function responseBytes(response, limit = MAX_FEED_BYTES) {
	if (!response.body) return Promise.resolve(new ArrayBuffer(0))
	let size = 0
	const limited = response.body.pipeThrough(
		new TransformStream({
			transform(chunk, controller) {
				size += chunk.byteLength
				if (size > limit) throw new RangeError('Response too large')
				controller.enqueue(chunk)
			},
		})
	)
	return new Response(limited).arrayBuffer()
}
