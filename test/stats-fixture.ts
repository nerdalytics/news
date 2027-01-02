import { afterEach, beforeEach, vi } from 'vitest'
import { showAllHidden } from '../src/hidden.ts'
import { markUnread } from '../src/reading/read-links.ts'
import { updateSettings } from '../src/settings.ts'
import { requiredElement } from './required.ts'

export const NOW = new Date(2026, 11, 11, 12).getTime()
export const DAY = 86_400_000
export const READ_URL = 'https://stats-test.example/read'

export function dialog(): HTMLDialogElement {
	return requiredElement<HTMLDialogElement>('.stats-sheet')
}

beforeEach(() => {
	vi.useFakeTimers()
	vi.setSystemTime(NOW)
	localStorage.clear()
	showAllHidden()
	markUnread(READ_URL)
	updateSettings({ blocked: [], favorites: [], sources: [] })
	HTMLDialogElement.prototype.showModal = function () {
		this.setAttribute('open', '')
	}
	HTMLDialogElement.prototype.close = function () {
		this.removeAttribute('open')
		this.dispatchEvent(new Event('close'))
	}
})

afterEach(() => {
	vi.useRealTimers()
	Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal')
	Reflect.deleteProperty(HTMLDialogElement.prototype, 'close')
	document.body.replaceChildren()
})
