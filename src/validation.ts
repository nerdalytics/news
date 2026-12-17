import { MINUTE } from './time.ts'

export const MAX_SEARCH_LENGTH = 256
export const CLOCK_SKEW = 5 * MINUTE
const SOURCE_ID = /^[a-z0-9][a-z0-9-]{0,63}$/
const INVISIBLE = /[\p{Cc}\p{Bidi_Control}]/gu

export function parseJson(text: string): unknown {
	return JSON.parse(text)
}

export function storedJson(key: string): unknown {
	try {
		const value = localStorage.getItem(key)
		return value === null ? null : parseJson(value)
	} catch {
		return null
	}
}

export function storeJson(key: string, value: unknown): boolean {
	try {
		localStorage.setItem(key, JSON.stringify(value))
		return true
	} catch {
		return false
	}
}

export function isRecord(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function isSourceId(id: string): boolean {
	return SOURCE_ID.test(id) && !Object.hasOwn(Object.prototype, id)
}

export function counter(value: unknown): value is number {
	return typeof value === 'number' && value >= 0 && value <= Number.MAX_SAFE_INTEGER
}

export function timestamp(value: unknown): value is number {
	return counter(value) && Number.isSafeInteger(value) && Number.isFinite(new Date(value).getTime())
}

export function plainText(value: string): string {
	return value.replace(/\s+/gu, ' ').replace(INVISIBLE, '').trim()
}

export function searchText(value: string): string {
	return plainText(value.slice(0, MAX_SEARCH_LENGTH))
}
