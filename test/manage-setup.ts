import { afterEach, beforeEach, vi } from 'vitest'
import { setGeneratedAt } from '../src/availability.ts'
import { updateSettings } from '../src/settings.ts'
import { DESC_MAX } from '../src/storage/settings-codecs.ts'

vi.mock('../src/refresh-hosted-feeds.ts', () => ({ checkHosted: vi.fn(async () => undefined) }))
vi.mock('../src/reset.ts', () => ({ startFresh: vi.fn(async () => undefined) }))

beforeEach(() => {
	vi.clearAllMocks()
	localStorage.clear()
	vi.stubGlobal(
		'matchMedia',
		vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
	)
	vi.stubGlobal(
		'ResizeObserver',
		class {
			observe = vi.fn()
			unobserve = vi.fn()
			disconnect = vi.fn()
		}
	)
	Element.prototype.scrollIntoView = vi.fn()
	Element.prototype.getAnimations = vi.fn(() => [])
	HTMLDialogElement.prototype.showModal = function () {
		this.setAttribute('open', '')
	}
	HTMLDialogElement.prototype.close = function () {
		this.removeAttribute('open')
		this.dispatchEvent(new Event('close'))
	}
	setGeneratedAt('hn', Date.now())
	updateSettings({
		theme: 'auto',
		layout: 'focus',
		newTab: false,
		descLines: DESC_MAX,
		showStatus: true,
		blockedMode: 'dim',
		swipe: {},
		sources: [
			{ id: 'hn', enabled: true },
			{ id: 'github', enabled: false },
		],
	})
})

afterEach(() => {
	vi.useRealTimers()
	vi.unstubAllGlobals()
	Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
	Reflect.deleteProperty(Element.prototype, 'getAnimations')
	Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal')
	Reflect.deleteProperty(HTMLDialogElement.prototype, 'close')
	document.body.replaceChildren()
	localStorage.clear()
})
