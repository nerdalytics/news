import { requiredElement } from './required.ts'
import './manage-setup.ts'
import { expect, it } from 'vitest'
import { setGeneratedAt } from '../src/availability.ts'
import { getSettings, updateSettings } from '../src/settings.ts'
import { openManageDialog } from '../src/ui/settings/dialog.ts'
import { row, sheet } from './manage-controls.ts'

function sourcesToggle(): HTMLButtonElement {
	return requiredElement<HTMLButtonElement>('.sources-head', sheet())
}

function settingsSection(): HTMLDetailsElement {
	return requiredElement<HTMLDetailsElement>('details.sheet-section', sheet())
}

it('keeps one source scroller with a compact toolbar and separate Settings', () => {
	openManageDialog()
	const toggle = sourcesToggle()
	const sources = requiredElement<HTMLElement>('.sources-wrap', sheet())
	const body = requiredElement<HTMLElement>('.sheet-body', sources)
	expect(toggle.textContent).toBe('Sources')
	expect(toggle.nextElementSibling).toBe(sources)
	expect(toggle.getAttribute('aria-expanded')).toBe('true')
	expect(toggle.getAttribute('aria-controls')).toBe(sources.id)
	expect(sources.hidden).toBe(false)
	expect(body.contains(row('hn'))).toBe(true)
	const toolbar = requiredElement('.src-search-wrap', body)
	expect(body.firstElementChild).toBe(toolbar)
	for (const selector of ['.src-search', '.source-sort', '.order-undo']) {
		expect(toolbar.querySelector(selector)).not.toBeNull()
	}
	for (const selector of ['.src-search-note', '.strip-row', '.language-filter', '.src-legend']) {
		expect(body.querySelector(selector)).not.toBeNull()
		expect(toolbar.querySelector(selector)).toBeNull()
	}
	expect(sources.nextElementSibling).toBe(settingsSection())
	expect(settingsSection().querySelector('summary')?.textContent).toBe('Settings')
	expect(settingsSection().open).toBe(false)
})

it('collapses only Sources and restores the filtered list when reopened', () => {
	openManageDialog()
	const toggle = sourcesToggle()
	const sources = requiredElement<HTMLElement>('.sources-wrap', sheet())
	const search = requiredElement<HTMLInputElement>('.src-search', sources)
	const body = requiredElement<HTMLElement>('.sheet-body', sources)
	search.value = 'github'
	search.dispatchEvent(new Event('input'))
	body.scrollTop = 90
	toggle.click()
	expect(sources.hidden).toBe(true)
	expect(toggle.getAttribute('aria-expanded')).toBe('false')
	expect(sources.contains(settingsSection())).toBe(false)
	body.scrollTop = 0
	toggle.click()
	expect(body.scrollTop).toBe(90)
	expect(sources.hidden).toBe(false)
	expect(toggle.getAttribute('aria-expanded')).toBe('true')
	expect(sheet().querySelector<HTMLInputElement>('.src-search')?.value).toBe('github')
	expect(row('github').hidden).toBe(false)
	expect(row('hn').hidden).toBe(true)
})

it('toggles Settings from its header', () => {
	openManageDialog()
	const settings = settingsSection()
	settings.querySelector('summary')?.click()
	expect(settings.open).toBe(true)
	settings.querySelector('summary')?.click()
	expect(settings.open).toBe(false)
})

it('gives preferences their own scroll area and restores the source position', () => {
	openManageDialog()
	const settings = settingsSection()
	const body = requiredElement<HTMLElement>('.sources-wrap .sheet-body', sheet())
	const prefs = requiredElement<HTMLElement>('.prefs', settings)
	body.scrollTop = 200
	settings.open = true
	settings.dispatchEvent(new Event('toggle'))
	expect(sourcesToggle().getAttribute('aria-expanded')).toBe('false')
	expect(body.closest('[hidden]')).not.toBeNull()
	prefs.scrollTop = 1200
	settings.open = false
	settings.dispatchEvent(new Event('toggle'))
	expect(sourcesToggle().getAttribute('aria-expanded')).toBe('true')
	expect(body.scrollTop).toBe(200)
	settings.open = true
	settings.dispatchEvent(new Event('toggle'))
	expect(prefs.scrollTop).toBe(0)
})

it('keeps manually collapsed Sources closed after visiting Settings', () => {
	openManageDialog()
	sourcesToggle().click()
	const settings = settingsSection()
	settings.open = true
	settings.dispatchEvent(new Event('toggle'))
	settings.open = false
	settings.dispatchEvent(new Event('toggle'))
	expect(sourcesToggle().getAttribute('aria-expanded')).toBe('false')
})

it('switches directly from Settings to Sources', () => {
	openManageDialog()
	const settings = settingsSection()
	settings.open = true
	settings.dispatchEvent(new Event('toggle'))
	sourcesToggle().click()
	expect(settings.open).toBe(false)
	expect(sourcesToggle().getAttribute('aria-expanded')).toBe('true')
})

it('keeps search at the top after using the search shortcut in Settings', () => {
	openManageDialog('github')
	const settings = settingsSection()
	const body = requiredElement<HTMLElement>('.sheet-body', sheet())
	body.scrollTop = 500
	settings.open = true
	settings.dispatchEvent(new Event('toggle'))
	requiredElement<HTMLButtonElement>('.find-source', sheet()).click()
	expect(document.activeElement).toBe(sheet().querySelector('.src-search'))
	expect(settings.open).toBe(false)
	settings.dispatchEvent(new Event('toggle'))
	expect(body.scrollTop).toBe(0)
})

it('keeps preferences in place when a hosted source becomes available', () => {
	setGeneratedAt('lobsters', undefined)
	updateSettings({
		sources: [...getSettings().sources, { id: 'lobsters', enabled: false }],
	})
	openManageDialog()
	const settings = settingsSection()
	const prefs = requiredElement<HTMLElement>('.prefs', settings)
	settings.open = true
	settings.dispatchEvent(new Event('toggle'))
	prefs.scrollTop = 500
	setGeneratedAt('lobsters', Date.now())
	expect(row('lobsters')).not.toBeNull()
	expect(prefs.scrollTop).toBe(500)
	expect(settings.open).toBe(true)
})

it('starts at the first result after changing languages deep in the list', () => {
	openManageDialog()
	const body = requiredElement<HTMLElement>('.sheet-body', sheet())
	body.scrollTop = 500
	requiredElement<HTMLElement>('.language-filter summary', sheet()).click()
	expect(body.scrollTop).toBe(500)
	requiredElement<HTMLButtonElement>('.language-options [value=en]', sheet()).click()
	expect(body.scrollTop).toBe(0)
})

it('ignores a queued section toggle after the sheet is closed', () => {
	openManageDialog()
	const settings = settingsSection()
	sheet().close()
	settings.open = true
	settings.dispatchEvent(new Event('toggle'))
	expect(sourcesToggle().getAttribute('aria-expanded')).toBe('true')
})
