import { onAvailabilityChange } from '../../availability.ts'
import { m } from '../../i18n/index.ts'
import { checkHosted } from '../../refresh-hosted-feeds.ts'
import { dialogCloseButton, el, enableOutsideDismiss, icon } from '../dom.ts'
import { readerPreferences } from './preferences.ts'
import { sourcePanel } from './source-panel.ts'

let current: { sheet: HTMLDialogElement; dispose: () => void } | undefined

function createDialog() {
	const sheet = el('dialog', 'sheet')
	sheet.id = 'manage-sheet'
	sheet.setAttribute('aria-labelledby', 'manage-title')
	sheet.setAttribute('closedby', 'any')
	enableOutsideDismiss(sheet)
	const clearHighlight = (): void => {
		sheet.querySelector('.src.is-highlighted')?.classList.remove('is-highlighted')
	}
	sheet.addEventListener('pointerdown', clearHighlight, { once: true })
	sheet.addEventListener('keydown', clearHighlight, { once: true })

	return sheet
}

function sheetHeader(
	sheet: HTMLDialogElement,
	panel: ReturnType<typeof sourcePanel>,
	openSources: (position: number) => void
) {
	const { search, controls } = panel
	const head = el('header', 'sheet-head')
	const heading = el('div', 'sheet-heading')
	const title = el('h2', undefined, m.common.manageSources)
	title.id = 'manage-title'
	heading.append(title, el('p', 'sheet-subtitle', m.order.help))
	const done = dialogCloseButton(sheet, 'link-btn done', m.common.done)
	head.append(heading, done)
	const find = el('button', 'icon-btn find-source')
	find.type = 'button'
	find.title = m.common.search
	find.setAttribute('aria-label', m.common.search)
	find.setAttribute('aria-controls', search.id)
	find.append(icon('search'))
	find.addEventListener('click', () => {
		openSources(0)
		controls.scrollTop = 0
		search.focus({ preventScroll: true })
	})
	done.before(find)
	return head
}

function addSections(sheet: HTMLDialogElement, panel: ReturnType<typeof sourcePanel>): void {
	const { sourcesWrap, body, refresh } = panel
	const prefs = readerPreferences(refresh)
	const settingsSection = el('details', 'sheet-section')
	const sourcesHead = el('button', 'section-head sources-head', m.common.sources)
	sourcesHead.type = 'button'
	sourcesWrap.id = 'manage-sources'
	sourcesHead.setAttribute('aria-controls', sourcesWrap.id)
	sourcesHead.setAttribute('aria-expanded', 'true')
	const settingsHead = el('summary', 'section-head', m.common.settings)
	let sourceScrollTop: number | undefined
	const showSources = (expanded: boolean): void => {
		sourcesWrap.hidden = !expanded
		sourcesHead.setAttribute('aria-expanded', String(expanded))
	}
	const openSources = (position = sourceScrollTop ?? 0): void => {
		settingsSection.open = false
		showSources(true)
		body.scrollTop = position
		sourceScrollTop = undefined
	}
	sourcesHead.addEventListener('click', () => {
		if (sourcesWrap.hidden) openSources()
		else showSources(false)
	})
	settingsSection.addEventListener('toggle', () => {
		if (!sheet.isConnected || !sheet.open) return
		if (settingsSection.open) {
			sourceScrollTop = sourcesWrap.hidden ? undefined : body.scrollTop
			showSources(false)
			prefs.scrollTop = 0
		} else if (sourceScrollTop !== undefined) openSources()
	})
	settingsSection.append(settingsHead, prefs)
	sheet.append(sheetHeader(sheet, panel, openSources), sourcesHead, sourcesWrap, settingsSection)
}

export function openManageDialog(focusSource?: string, onEnable?: (id: string) => void): void {
	current?.dispose()
	current?.sheet.remove()
	const sheet = createDialog()
	const panel = sourcePanel(onEnable)
	addSections(sheet, panel)
	document.body.append(sheet)
	const unsubscribe = onAvailabilityChange(() => {
		if (sheet.open) panel.refresh()
	})
	const dispose = (): void => {
		unsubscribe()
		panel.disconnect()
	}
	current = { sheet, dispose }
	sheet.addEventListener('close', dispose, { once: true })
	panel.refresh()
	sheet.showModal()
	if (focusSource) {
		const row = Array.from(sheet.querySelectorAll<HTMLElement>('.src')).find(
			(item) => item.dataset.id === focusSource
		)
		row?.classList.add('is-highlighted')
		row?.scrollIntoView({ block: 'nearest' })
	}
	void checkHosted()
}
