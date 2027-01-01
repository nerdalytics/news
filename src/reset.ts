import { deleteCookie } from './cookies.ts'
import { showAllHidden } from './hidden.ts'
import { languageCookie } from './i18n/index.ts'
import { currentPage } from './project.ts'
import { reading } from './reading/source-history.ts'
import { COOKIE_NAMES } from './storage/keys.ts'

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
	showAllHidden()
	clearStorage()
	location.replace(currentPage())
}
