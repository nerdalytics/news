import { m } from '../i18n/index.ts'
import type { GroupId } from '../sources/types.ts'
import type { SourceSetting } from '../storage/settings-codecs.ts'
import type { Window } from '../temperature.ts'
import { el } from './dom.ts'
import { enableReorder } from './reorder.ts'
import { sourceArtwork } from './source-artwork.ts'
import { sourceFilter } from './source-list/filter.ts'
import { renderSources } from './source-list/render.ts'
import { readRows } from './source-list/rows.ts'
import { type SelectionOptions, sourceSelection } from './source-list/selection.ts'
import { sourceSuggestion } from './source-suggestion.ts'

interface SourceListOptions extends SelectionOptions {
	grouped: boolean
	scroller: HTMLElement
	artworkRoot?: HTMLElement
	onFilter?: (filtered: boolean, count: number) => void
	refresh: () => void
	onActive?: (id: string | null) => void
}

export interface SourceList {
	artwork: ReturnType<typeof sourceArtwork>
	nodes: [HTMLUListElement, HTMLElement, HTMLElement, HTMLAnchorElement, HTMLElement]
	search: HTMLInputElement
	searchWrap: HTMLElement
	searchNote: HTMLElement
	languageFilter: HTMLDetailsElement
	bulk: HTMLButtonElement
	visible(): SourceSetting[]
	setAll(enabled: boolean): void
	render(sources: readonly SourceSetting[], window?: Window): void
	read(): SourceSetting[]
	preview(): SourceSetting[]
}

let listSequence = 0

function sourceOrdering(list: HTMLElement, options: SourceListOptions, read: SourceList['read']) {
	const live = el('p', 'visually-hidden')
	live.setAttribute('aria-live', 'polite')
	let pendingRefresh = false
	let proposed: HTMLElement[] | undefined

	enableReorder(list, {
		live,
		...(options.grouped
			? {
					constrain: (dragged: HTMLElement, other: HTMLElement) =>
						dragged.dataset.group === other.dataset.group,
				}
			: {}),
		onChange: () => options.onChange(read()),
		onMove: (row) => options.onActive?.(row.dataset.id ?? null),
		onPreview: (rows, row) => {
			proposed = rows
			options.onActive?.(row.dataset.id ?? null)
		},
		scroller: options.scroller,
		onActive: (id) => {
			if (!id) proposed = undefined
			options.onActive?.(id)
		},
		onSortEnd: () => {
			if (!pendingRefresh) return
			pendingRefresh = false
			options.refresh()
		},
	})

	function deferRefresh(): boolean {
		pendingRefresh = list.classList.contains('is-sorting')
		return pendingRefresh
	}
	return { live, deferRefresh, preview: () => (proposed ? readRows(proposed) : read()) }
}

export function createSourceList(options: SourceListOptions): SourceList {
	const artwork = sourceArtwork(options.artworkRoot)
	const prefix = `source-list-${++listSequence}`
	const list = el('ul', 'src-list')
	list.classList.toggle('is-grouped', options.grouped)
	list.setAttribute('aria-label', m.common.sources)
	const help = el('p', 'visually-hidden', m.filters.reorderKeys)
	help.id = `${prefix}-reorder-keys`
	const headers = new Map<GroupId, HTMLElement>()
	const { bulk, read, visible, setAll, syncBulk } = sourceSelection(list, options)
	const filter = sourceFilter(list, prefix, headers, (filtered, matches) => {
		syncBulk()
		options.onFilter?.(filtered, matches)
	})
	const { live, deferRefresh, preview } = sourceOrdering(list, options, read)
	return {
		artwork,
		nodes: [list, filter.empty, live, sourceSuggestion(), help],
		preview,
		searchNote: filter.searchNote,
		search: filter.search,
		searchWrap: filter.searchWrap,
		languageFilter: filter.languageFilter,
		bulk,
		visible,
		setAll,
		read,
		render(sources, window = 'day') {
			if (deferRefresh()) return
			renderSources(list, sources, window, { prefix, grouped: options.grouped, headers, artwork })
			filter.applyFilter()
		},
	}
}
