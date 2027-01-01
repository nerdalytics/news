import Cookies from 'js-cookie'
import { hasControls } from './feed-input.mjs'
import { projectRoot, validPath } from './project.ts'
import { DAY, SECOND } from './time.ts'

const legacyCookies = Cookies.withConverter({ write: (encoded) => encoded })
const COOKIE_NAME = /^[a-zA-Z0-9_-]+$/
const MAX_COOKIE_BYTES = 4096
const MAX_AGE_MS = 400 * DAY
const MAX_AGE_SECONDS = MAX_AGE_MS / SECOND

function cookiePath(): string {
	return projectRoot().pathname
}

export function parseCookies(header: string): Map<string, string> {
	const cookies = new Map<string, string>()
	for (const part of header.split(';')) {
		const pair = part.trimStart()
		const split = pair.indexOf('=')
		if (split < 1 || pair.length > MAX_COOKIE_BYTES) continue
		const name = pair.slice(0, split)
		if (!COOKIE_NAME.test(name) || cookies.has(name)) continue
		let value: string
		try {
			value = decodeURIComponent(pair.slice(split + 1))
		} catch {
			continue
		}
		if (!hasControls(value)) cookies.set(name, value)
	}
	return cookies
}

export function readCookie(name: string): string | undefined {
	try {
		return parseCookies(document.cookie).get(name)
	} catch {
		return undefined
	}
}

export function encodeCookie(name: string, value: string): string | undefined {
	if (!COOKIE_NAME.test(name) || hasControls(value) || value.length > MAX_COOKIE_BYTES)
		return undefined
	try {
		const encoded = encodeURIComponent(value)
		return encoded.length + name.length + 1 <= MAX_COOKIE_BYTES ? encoded : undefined
	} catch {
		return undefined
	}
}

export function replaceCookie(name: string, value: string | null, path = cookiePath()): void {
	if (!validPath(path) || !COOKIE_NAME.test(name)) return
	if (value === null) {
		deleteLegacy(name, path)
		return
	}
	const encoded = encodeCookie(name, value)
	if (encoded === undefined) return
	legacyCookies.set(name, encoded, {
		path,
		'max-age': String(MAX_AGE_SECONDS),
		sameSite: 'Lax',
		secure: location.protocol === 'https:',
	})
}

export function writeCookie(name: string, value: string): void {
	const encoded = encodeCookie(name, value)
	if (encoded === undefined) return
	const fallback = (): void => {
		try {
			replaceCookie(name, value)
		} catch {
			return
		}
	}
	if (!('cookieStore' in window)) {
		fallback()
		return
	}
	try {
		cookieStore
			.set({
				expires: Date.now() + MAX_AGE_MS,
				name,
				path: cookiePath(),
				sameSite: 'lax',
				value: encoded,
			})
			.catch(fallback)
	} catch {
		fallback()
	}
}

function deleteLegacy(name: string, path = cookiePath()): void {
	legacyCookies.remove(name, { path })
}

export async function deleteCookie(name: string): Promise<void> {
	if (!COOKIE_NAME.test(name)) return
	if (!('cookieStore' in window)) {
		deleteLegacy(name)
		return
	}
	await cookieStore.delete({ name, path: cookiePath() }).catch(() => deleteLegacy(name))
}

export function onCookieChange(names: readonly string[], callback: () => void): void {
	if (!('cookieStore' in window)) return
	cookieStore.addEventListener('change', (event) => {
		const touched = [...event.changed, ...event.deleted]
		if (touched.some((cookie) => cookie.name && names.includes(cookie.name))) callback()
	})
}
