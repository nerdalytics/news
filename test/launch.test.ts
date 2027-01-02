import { afterEach, expect, it, vi } from 'vitest'
import { launchIntent } from '../src/launch.ts'
import { showInstall } from '../src/ui/install.ts'
import { requiredElement } from './required.ts'

afterEach(() => {
	history.replaceState(null, '', '/')
	document.body.replaceChildren()
	vi.restoreAllMocks()
})
it('consumes first-run picks without writing preferences or leaving them in the install URL', () => {
	history.replaceState(null, '', '/news/app/?debug#pick=github,hn')
	expect(launchIntent()).toEqual({ picks: ['github', 'hn'] })
	expect(location.pathname + location.search + location.hash).toBe('/news/app/?debug')
	expect(launchIntent()).toEqual({})
	expect(document.cookie).toBe('')
})
it('does not consume reader bookmarks', () => {
	history.replaceState(null, '', '/news/app/#hn')
	expect(launchIntent()).toEqual({})
	expect(location.hash).toBe('#hn')
})
it.each(['apple', 'android'] as const)(
	'shows instructions on the clean reader URL for %s',
	async (platform) => {
		history.replaceState(null, '', `/news/app/#install-${platform}`)
		expect(launchIntent()).toEqual({ install: platform })
		expect(location.hash).toBe('')
		HTMLDialogElement.prototype.showModal = vi.fn()
		const closed = showInstall(platform)
		const sheet = requiredElement('dialog')
		expect(sheet.textContent).toContain(platform === 'apple' ? 'Add to Dock' : 'Create shortcut')
		sheet.dispatchEvent(new Event('close'))
		await closed
		expect(document.querySelector('dialog')).toBeNull()
	}
)
