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
	return sheet
}

function revealSource(sheet: HTMLDialogElement, id: string): void {
	const row = Array.from(sheet.querySelectorAll<HTMLElement>('.src')).find(
		(item) => item.dataset.id === id
	)
	if (!row) return
	row.classList.add('is-initial-source', 'is-highlighted')
	row.scrollIntoView({ block: 'nearest' })
	const clearHighlight = (): void => {
		row.classList.remove('is-highlighted')
		sheet.removeEventListener('pointerdown', clearHighlight)
		sheet.removeEventListener('keydown', clearHighlight)
	}
	sheet.addEventListener('pointerdown', clearHighlight)
	sheet.addEventListener('keydown', clearHighlight)
}

function sheetHeader(
	sheet: HTMLDialogElement,
	panel: ReturnType<typeof sourcePanel>,
	openSources: (position: number) => void
) {
	const { search } = panel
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
	let sourceScrollTop = 0
	let resumeSources = false
	const showSources = (expanded: boolean): void => {
		if (!expanded && !sourcesWrap.hidden) sourceScrollTop = body.scrollTop
		sourcesWrap.hidden = !expanded
		sourcesHead.setAttribute('aria-expanded', String(expanded))
	}
	const openSources = (position = sourceScrollTop): void => {
		resumeSources = false
		settingsSection.open = false
		showSources(true)
		body.scrollTop = position
	}
	sourcesHead.addEventListener('click', () => {
		if (sourcesWrap.hidden) openSources()
		else showSources(false)
	})
	settingsSection.addEventListener('toggle', () => {
		if (!sheet.isConnected || !sheet.open) return
		if (settingsSection.open) {
			resumeSources = !sourcesWrap.hidden
			showSources(false)
			prefs.scrollTop = 0
		} else if (resumeSources) openSources()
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
	if (focusSource) revealSource(sheet, focusSource)
	void checkHosted()
}
