import { deleteCookie } from './cookies.ts'
import { languageCookie } from './i18n/index.ts'
import { currentPage } from './project.ts'
import { reading } from './reading.ts'
import { COOKIE_NAMES } from './settings.ts'

const STORAGE_PREFIX = 'thenews:'

function clearStorage(): void {
	try {
		const keys = Object.keys(localStorage).filter((key) => key.startsWith(STORAGE_PREFIX))
		for (const key of keys) localStorage.removeItem(key)
	} catch {
		return
	}
}

export async function startFresh(): Promise<void> {
	await Promise.all([...COOKIE_NAMES, languageCookie].map(deleteCookie))
	reading.reset()
	clearStorage()
	location.replace(currentPage())
}
