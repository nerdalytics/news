import { safeUrl } from './format.ts'
import { storedJson } from './validation.ts'

export interface UrlList {
	has(url: string): boolean
	add(url: string): void
	addAll(urls: Iterable<string>): void
	delete(url: string): void
	clear(): void
	size(): number
}

export function createUrlList(key: string, maxEntries: number): UrlList {
	let urls: Set<string> | undefined

	const load = (): Set<string> => {
		try {
			const stored: unknown = storedJson(key)
			const recent = new Set<string>()
			if (Array.isArray(stored)) {
				for (let i = stored.length - 1; i >= 0 && recent.size < maxEntries; i--) {
					const url = safeUrl(stored[i])
					if (url) recent.add(url)
				}
			}
			return new Set([...recent].reverse())
		} catch {
			return new Set()
		}
	}

	const save = (entries: Set<string>): void => {
		try {
			localStorage.setItem(key, JSON.stringify([...entries]))
		} catch {}
	}

	const current = (): Set<string> => {
		urls ??= load()
		return urls
	}

	return {
		add(url) {
			this.addAll([url])
		},
		addAll(added) {
			const entries = current()
			for (const value of added) {
				const url = safeUrl(value)
				if (!url) continue
				entries.delete(url)
				entries.add(url)
			}
			urls = new Set([...entries].slice(-maxEntries))
			save(urls)
		},
		clear() {
			urls = new Set()
			save(urls)
		},
		delete(value) {
			const url = safeUrl(value)
			if (url && current().delete(url)) save(current())
		},
		has: (url) => current().has(safeUrl(url) ?? ''),
		size: () => current().size,
	}
}
