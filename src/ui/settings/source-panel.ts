import { isAvailable } from '../../availability.ts'
import { m } from '../../i18n/index.ts'
import { getSettings } from '../../settings.ts'
import { sourceById } from '../../sources/index.ts'
import { GROUPS } from '../../sources/types.ts'
import type { SourceSetting } from '../../storage/settings-codecs.ts'
import { el } from '../dom.ts'
import { createSourceList, type SourceList } from '../source-list.ts'
import { createOrderFeedback } from './source-order.ts'
import { renderPreview } from './source-preview.ts'
import { sourceTools } from './source-tools.ts'

function listedSources(): SourceSetting[] {
	return getSettings().sources.filter((setting) => {
		const source = sourceById(setting.id)
		return source !== undefined && isAvailable(source)
	})
}

function renderGroupLegend(): HTMLElement {
	const legend = el('ul', 'src-legend')
	legend.setAttribute('aria-label', m.order.groups)
	for (const group of GROUPS) {
		const item = el('li', 'src-legend-item')
		item.style.setProperty('--group-color', group.color)
		item.append(el('span', 'src-dot'), el('span', undefined, group.label))
		legend.append(item)
	}
	return legend
}

function resetScrollOnFilter(sources: SourceList, body: HTMLElement): void {
	const { search, languageFilter } = sources
	const resetList = (): void => {
		body.scrollTop = 0
	}
	search.addEventListener('input', resetList)
	languageFilter.addEventListener('click', (event) => {
		if (event.target instanceof HTMLButtonElement) resetList()
	})
}

function focusAfterUndo(
	status: HTMLElement,
	body: HTMLElement,
	toolbar: HTMLElement,
	sort: HTMLButtonElement
): void {
	const box = status.getBoundingClientRect()
	const visible =
		box.top >= toolbar.getBoundingClientRect().bottom &&
		box.bottom <= body.getBoundingClientRect().bottom
	const target = visible ? status : sort
	target.focus({ preventScroll: true })
}

function mountPanel(
	body: HTMLElement,
	sources: SourceList,
	preview: HTMLElement,
	order: ReturnType<typeof createOrderFeedback>,
	sort: HTMLButtonElement
): void {
	const { search, searchWrap, searchNote, languageFilter } = sources
	search.after(sort, order.undo)
	const previewWrap = el('div', 'strip-preview')
	previewWrap.append(el('p', 'preview-label', m.order.readingOrder), preview, order.status)
	resetScrollOnFilter(sources, body)
	body.append(
		searchWrap,
		searchNote,
		previewWrap,
		languageFilter,
		renderGroupLegend(),
		...sources.nodes
	)
}

export function sourcePanel(onEnable?: (id: string) => void) {
	const sourcesWrap = el('div', 'sources-wrap')
	const body = el('div', 'sheet-body')
	const preview = el('div', 'strip-row')
	preview.setAttribute('aria-hidden', 'true')
	let activeId: string | null = null
	const order = createOrderFeedback((status) => {
		refresh()
		focusAfterUndo(status, body, sources.searchWrap, actions.trigger)
	})
	const sources = createSourceList({
		grouped: false,
		onChange(next) {
			order.save(next)
			updateSummary(listedSources())
		},
		onFilter: (filtered, count) => actions.updateFilter(filtered, count),
		onEnable: (id) => onEnable?.(id),
		scroller: body,
		artworkRoot: body,
		refresh,
		onActive(id) {
			activeId = id
			renderPreview(preview, sources, id)
		},
	})
	const actions = sourceTools({ save: order.save, sources, refresh })

	function updateSummary(listed: SourceSetting[]): void {
		renderPreview(preview, sources, activeId)
		actions.updateCount(listed)
	}
	function refresh(): void {
		const listed = listedSources()
		sources.render(listed, actions.window)
		updateSummary(listed)
	}
	mountPanel(body, sources, preview, order, actions.trigger)
	sourcesWrap.append(body, actions.tools)
	return {
		sourcesWrap,
		body,
		search: sources.search,
		refresh,
		disconnect: sources.artwork.disconnect,
	}
}
