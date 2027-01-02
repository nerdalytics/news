import { requiredElement } from './required.ts'
import './manage-setup.ts'
import { describe, expect, it, vi } from 'vitest'
import { setGeneratedAt } from '../src/availability.ts'
import { getSettings, updateSettings } from '../src/settings.ts'
import { SOURCES } from '../src/sources/index.ts'
import { recordRead } from '../src/temperature.ts'
import { openManageDialog } from '../src/ui/settings/dialog.ts'
import { row, setChecked, sheet } from './manage-controls.ts'

it('opens search from the header even when Sources is collapsed and filters without changing picks', () => {
	openManageDialog('github')
	const sources = requiredElement<HTMLButtonElement>('.sources-head', sheet())
	const body = requiredElement<HTMLElement>('.sheet-body', sheet())
	body.scrollTop = 380
	sources.click()
	const button = requiredElement<HTMLButtonElement>(
		'.sheet-head [aria-label="Search sources"]',
		sheet()
	)
	button.click()
	const search = requiredElement<HTMLInputElement>('.src-search', sheet())
	expect(sources.getAttribute('aria-expanded')).toBe('true')
	expect(document.activeElement).toBe(search)
	expect(body.scrollTop).toBe(0)
	expect(button.getAttribute('aria-controls')).toBe(search.id)
	search.value = 'githbu'
	search.dispatchEvent(new Event('input'))
	expect(row('github').hidden).toBe(false)
	expect(row('hn').hidden).toBe(true)
	button.click()
	expect(search.value).toBe('githbu')
	search.value = ''
	search.dispatchEvent(new Event('input'))
	expect(row('hn').hidden).toBe(false)
	expect(
		getSettings()
			.sources.filter((source) => source.enabled)
			.map((source) => source.id)
	).toEqual(['hn'])
})

it('keeps search and sorting together and shows the first result from deep in the list', () => {
	openManageDialog('github')
	const body = requiredElement<HTMLElement>('.sheet-body', sheet())
	const toolbar = requiredElement<HTMLElement>('.src-search-wrap', body)
	const query = requiredElement<HTMLInputElement>('.src-search', toolbar)
	const sort = requiredElement<HTMLButtonElement>('.source-sort', toolbar)
	expect(sort.popoverTargetElement).toBe(sheet().querySelector('.source-tools'))
	body.scrollTop = 800
	query.focus()
	expect(body.scrollTop).toBe(800)
	query.value = 'github'
	query.dispatchEvent(new Event('input'))
	expect(body.scrollTop).toBe(0)
	expect(document.activeElement).toBe(query)
	expect(row('github').hidden).toBe(false)
	expect(row('hn').hidden).toBe(true)
	expect(sheet().querySelector<HTMLButtonElement>('.temp-sort')?.disabled).toBe(true)
})

it('highlights the requested row, scrolls only as needed and clears the highlight on pointerdown', () => {
	openManageDialog('hn')
	expect(row('hn').classList.contains('is-highlighted')).toBe(true)
	expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' })
	sheet().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
	expect(row('hn').classList.contains('is-highlighted')).toBe(false)
})

it('keeps only the initial source rendered through the first filter tap', () => {
	openManageDialog('hn')
	const initial = row('hn')
	const filter = requiredElement<HTMLButtonElement>('.src-filter', initial)
	const press = { bubbles: true, isPrimary: true, pointerId: 1 }
	filter.dispatchEvent(new PointerEvent('pointerdown', press))
	expect(initial.classList.contains('is-highlighted')).toBe(false)
	expect(Array.from(sheet().querySelectorAll('.is-initial-source'))).toEqual([initial])
	filter.dispatchEvent(new PointerEvent('pointerup', press))
	expect(initial.classList.contains('is-initial-source')).toBe(true)
	filter.click()
	expect(requiredElement('#blocklist-title').textContent).toContain('Hacker News')
	expect(getSettings().sources.filter((source) => source.enabled)).toEqual([
		{ id: 'hn', enabled: true },
	])
})

it('clears the initial highlight by keyboard and ignores missing source ids', () => {
	openManageDialog('hn')
	sheet().dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }))
	expect(row('hn').classList.contains('is-highlighted')).toBe(false)
	openManageDialog('unavailable')
	expect(sheet().querySelector('.is-initial-source')).toBeNull()
})

it('writes checkbox changes back and keeps ids that are not listed', () => {
	updateSettings({
		sources: [
			{ id: 'hn', enabled: true },
			{ id: 'zzz', enabled: false },
		],
	})
	openManageDialog()
	expect(
		Array.from(sheet().querySelectorAll<HTMLElement>('.src')).map((node) => node.dataset.id)
	).toEqual(['hn'])
	setChecked(row('hn').querySelector<HTMLInputElement>('.check') as HTMLInputElement, false)
	expect(getSettings().sources).toEqual([
		{ id: 'hn', enabled: false },
		{ id: 'zzz', enabled: false },
	])
})

it('previews only enabled sources and refreshes on change', () => {
	openManageDialog()
	const badges = (): string[] =>
		Array.from(sheet().querySelectorAll<HTMLElement>('.preview-badge')).map(
			(node) => node.dataset.id ?? ''
		)
	expect(badges()).toEqual(['hn'])
	setChecked(row('github').querySelector<HTMLInputElement>('.check') as HTMLInputElement, true)
	expect(badges()).toEqual(['hn', 'github'])
})

it('hints how each source is fetched beside the comments mark', () => {
	setGeneratedAt('lobsters', Date.now())
	setGeneratedAt('techcrunch', Date.now())
	updateSettings({
		sources: [
			{ id: 'hn', enabled: true },
			{ id: 'lobsters', enabled: true },
			{ id: 'techcrunch', enabled: true },
		],
	})
	openManageDialog()
	expect(row('hn').querySelector('.src-tag')?.textContent).toBe(
		'English · Top stories · comments · browser'
	)
	expect(row('lobsters').querySelector('.src-tag')?.textContent).toBe(
		'English · Hottest stories · comments · API'
	)
	expect(row('techcrunch').querySelector('.src-tag')?.textContent).toBe(
		'English · Startups and technology · RSS'
	)
})

describe('availability changes', () => {
	it('re-renders the open sheet when a hosted source becomes unavailable', () => {
		const hosted = SOURCES.find((source) => source.hosted)
		if (!hosted) throw new Error('catalogue has no hosted source')
		setGeneratedAt(hosted.id, Date.now())
		updateSettings({
			sources: [
				{ id: 'hn', enabled: true },
				{ id: hosted.id, enabled: true },
			],
		})
		openManageDialog()
		expect(sheet().querySelector(`.src[data-id="${hosted.id}"]`)).not.toBeNull()
		setGeneratedAt(hosted.id, undefined)
		expect(sheet().querySelector(`.src[data-id="${hosted.id}"]`)).toBeNull()
	})
})

describe('source groups', () => {
	it('renders the groups as a color legend instead of list sections', () => {
		openManageDialog()
		const legend = sheet().querySelectorAll('.src-legend .src-legend-item')
		expect(legend.length).toBe(6)
		expect(sheet().querySelectorAll('.src-group')).toHaveLength(0)
	})

	it('tints each source with a dot instead of the whole row', () => {
		openManageDialog()
		expect(row('hn').querySelector('.src-dot')).not.toBeNull()
	})
})

function observe() {
	const targets = new Set<Element>()
	let root: IntersectionObserverInit['root']
	let notify: (entries: { target: Element; isIntersecting: boolean }[]) => void
	vi.stubGlobal(
		'IntersectionObserver',
		class {
			constructor(callback: typeof notify, options: IntersectionObserverInit) {
				root = options.root
				notify = callback
			}
			observe(target: Element) {
				targets.add(target)
			}
			unobserve(target: Element) {
				targets.delete(target)
			}
			disconnect() {
				targets.clear()
			}
		}
	)
	return {
		targets,
		get root() {
			return root
		},
		intersect(target: Element, isIntersecting = true) {
			notify([{ target, isIntersecting }])
		},
	}
}

it('keeps offscreen sources searchable and interactive, then paints their current heat once', () => {
	const observer = observe()
	openManageDialog()
	const github = row('github')
	expect(observer.targets.has(github)).toBe(true)
	observer.intersect(github, false)
	expect(github.querySelector('svg')).toBeNull()
	expect(github.querySelector('.check')?.getAttribute('aria-label')).toBe('GitHub')
	expect(github.querySelector('.src-filter')?.getAttribute('aria-label')).toBeTruthy()
	const input = requiredElement<HTMLInputElement>('.src-search', sheet())
	input.value = 'githbu'
	input.dispatchEvent(new Event('input'))
	expect(row('hn').hidden).toBe(true)
	requiredElement<HTMLButtonElement>('.bulk-toggle', sheet()).click()
	expect(getSettings().sources.find((s) => s.id === 'github')?.enabled).toBe(true)
	recordRead('github')
	const period = requiredElement<HTMLSelectElement>('.temp-window', sheet())
	period.value = 'all'
	period.dispatchEvent(new Event('change'))
	observer.intersect(github)
	observer.intersect(github)
	expect(github.querySelectorAll('.thermo')).toHaveLength(1)
	expect(github.querySelector<SVGElement>('.thermo')?.style.getPropertyValue('--heat')).toBe('1')
	expect(github.querySelectorAll('button .icon')).toHaveLength(2)
	expect(observer.targets.has(github)).toBe(false)
	expect(row('hn').querySelector('.thermo')).toBeNull()
})

it('stops work for replaced previews and closed or replaced sheets', () => {
	const observer = observe()
	openManageDialog()
	const badge = requiredElement('.preview-badge', sheet())
	expect(observer.targets.has(badge)).toBe(true)
	expect(observer.root?.contains(badge)).toBe(true)
	expect(observer.root?.contains(row('hn'))).toBe(true)
	setChecked(requiredElement<HTMLInputElement>('.check', row('github')), true)
	expect(sheet().querySelector('.preview-badge')).toBe(badge)
	setChecked(requiredElement<HTMLInputElement>('.check', row('hn')), false)
	expect(observer.targets.has(badge)).toBe(false)
	const old = row('hn')
	openManageDialog()
	expect(observer.targets.has(old)).toBe(false)
	const fresh = row('hn')
	expect(observer.targets.has(fresh)).toBe(true)
	sheet().close()
	expect(observer.targets.size).toBe(0)
	observer.intersect(fresh)
	expect(fresh.querySelector('svg')).toBeNull()
})
