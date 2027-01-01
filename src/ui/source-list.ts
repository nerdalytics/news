import { m, message } from '../i18n/index.ts'
import type { GroupId } from '../sources/types.ts'
import type { SourceSetting } from '../storage/settings-codecs.ts'
import type { Window } from '../temperature.ts'
import { el } from './dom.ts'
import { enableReorder } from './reorder.ts'
import { sourceArtwork } from './source-artwork.ts'
import { sourceFilter } from './source-list/filter.ts'
import { renderSources } from './source-list/render.ts'
import { rowsOf } from './source-list/rows.ts'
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
	nodes: [HTMLUListElement, HTMLElement, HTMLElement, HTMLAnchorElement]
	search: HTMLInputElement
	searchWrap: HTMLElement
	languageFilter: HTMLDetailsElement
	bulk: HTMLButtonElement
	visible(): SourceSetting[]
	setAll(enabled: boolean): void
	render(sources: readonly SourceSetting[], window?: Window): void
	read(): SourceSetting[]
}

let listSequence = 0

function sourceOrdering(list: HTMLElement, options: SourceListOptions, read: SourceList['read']) {
	const live = el('p', 'visually-hidden')
	live.setAttribute('aria-live', 'polite')
	let pendingRefresh = false
	const announce = (row: HTMLElement): void => {
		const rows = rowsOf(list)
		const position = rows.indexOf(row) + 1
		const name = row.querySelector('.src-name')?.textContent ?? ''
		live.textContent = message(m.filters.position, { name, position, total: rows.length })
	}

	enableReorder(list, {
		...(options.grouped
			? {
					constrain: (dragged: HTMLElement, other: HTMLElement) =>
						dragged.dataset.group === other.dataset.group,
				}
			: {}),
		onChange: () => options.onChange(read()),
		onMove: (row) => {
			announce(row)
			options.onActive?.(row.dataset.id ?? null)
		},
		scroller: options.scroller,
		onActive: (id) => options.onActive?.(id),
		onSortEnd: () => {
			options.onActive?.(null)
			if (!pendingRefresh) return
			pendingRefresh = false
			options.refresh()
		},
	})

	function deferRefresh(): boolean {
		pendingRefresh = list.classList.contains('is-sorting')
		return pendingRefresh
	}
	return { live, deferRefresh }
}

export function createSourceList(options: SourceListOptions): SourceList {
	const artwork = sourceArtwork(options.artworkRoot)
	const prefix = `source-list-${++listSequence}`
	const list = el('ul', 'src-list')
	list.classList.toggle('is-grouped', options.grouped)
	const headers = new Map<GroupId, HTMLElement>()
	const { bulk, read, visible, setAll, syncBulk } = sourceSelection(list, options)
	const filter = sourceFilter(list, prefix, headers, (filtered, matches) => {
		syncBulk()
		options.onFilter?.(filtered, matches)
	})
	const { live, deferRefresh } = sourceOrdering(list, options, read)
	return {
		artwork,
		nodes: [list, filter.empty, live, sourceSuggestion()],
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
