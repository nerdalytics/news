import { reading } from '../reading/source-history.ts'
import { recordScroll } from '../stats.ts'
import { HEAT, recordHeat } from '../temperature.ts'
import type { Column } from './column.ts'
import { ReadingVisit } from './reading-visit.ts'

function atRestoredPosition(top: number): boolean {
	const scroller = document.scrollingElement ?? document.documentElement
	const maximum = Math.max(0, scroller.scrollHeight - scroller.clientHeight)
	return scrollY === top || (maximum < top && scrollY === maximum)
}

export class DeckVisits {
	constructor(private readonly columns: ReadonlyMap<string, Column>) {}

	private readonly visit = new ReadingVisit((id) => reading.read(id))
	private readonly scrollTops = new Map<string, number>()
	private readonly scrollDistance = new Map<string, number>()
	private lastScrollY = 0
	private scrollRevision = 0
	private readonly lastVisitItems = new Map<string, ReadonlySet<string>>()

	private navigation = 0

	invalidate(): number {
		return ++this.navigation
	}

	isCurrent(navigation: number): boolean {
		return this.navigation === navigation
	}

	remove(id: string): void {
		this.visit.visible(id, false)
		this.scrollTops.delete(id)
		this.scrollDistance.delete(id)
		this.lastVisitItems.delete(id)
	}

	visible(id: string, shown: boolean): void {
		this.visit.visible(id, shown)
	}

	select(id: string | undefined): void {
		this.visit.select(id)
	}

	activate(id: string, column: Column, onActivated?: (id: string) => void): void {
		if (!this.lastVisitItems.has(id)) this.lastVisitItems.set(id, column.itemUrls())
		const initial = this.lastVisitItems.get(id)
		const activated = column.activate()
		if (initial?.size === 0) {
			void activated.then(() => {
				if (this.lastVisitItems.get(id) === initial) this.lastVisitItems.set(id, column.itemUrls())
			})
		}
		if (onActivated) void activated.then(() => onActivated(id))
	}

	onScroll(id: string | undefined): void {
		const column = id ? this.columns.get(id) : undefined
		if (!id || !column) return
		const y = scrollY
		const delta = Math.abs(y - this.lastScrollY)
		this.lastScrollY = y
		if (delta === 0) return
		this.scrollRevision++
		this.visit.scroll()
		recordScroll(id, delta)
		const height = column.el.scrollHeight
		if (height <= 0) return
		const distance = (this.scrollDistance.get(id) ?? 0) + delta
		this.scrollDistance.set(id, distance)
		const span = 2 * height
		const rise =
			(Math.min(1, distance / span) - Math.min(1, (distance - delta) / span)) * HEAT.scrollFull
		if (rise > 0) recordHeat(id, rise)
	}

	leave(previous: string | undefined, visible: ReadonlySet<string>): void {
		if (previous) {
			this.scrollTops.set(previous, scrollY)
			if ((this.scrollDistance.get(previous) ?? 0) === 0) recordHeat(previous, HEAT.swipePast)
			this.scrollDistance.delete(previous)
		}
		for (const visibleId of visible) {
			const column = this.columns.get(visibleId)
			const snapshot = this.lastVisitItems.get(visibleId)
			if (column && (snapshot === undefined || !column.hasNewUnseenItems(snapshot))) {
				this.lastVisitItems.set(visibleId, column.itemUrls())
			}
		}
	}

	restore(
		navigation: number,
		id: string | undefined,
		visible: readonly string[],
		applyLayout: (onActivated: (id: string) => void) => void,
		resume = false
	): void {
		const first = visible[0]
		const savedTop = resume ? scrollY : (first && this.scrollTops.get(first)) || 0
		const snapshots = new Map(
			visible.map((sourceId) => [sourceId, this.lastVisitItems.get(sourceId)])
		)
		const hasNewItems = (sourceId: string): boolean => {
			const snapshot = snapshots.get(sourceId)
			return (
				snapshot !== undefined && (this.columns.get(sourceId)?.hasNewUnseenItems(snapshot) ?? false)
			)
		}
		let restoredY = 0
		let scrollRevision = this.scrollRevision
		applyLayout((sourceId) => {
			if (
				navigation !== this.navigation ||
				scrollRevision !== this.scrollRevision ||
				!atRestoredPosition(restoredY)
			)
				return
			restoredY = scrollY
			this.lastScrollY = restoredY
			if (hasNewItems(sourceId) && scrollY > 0) {
				scrollTo({ behavior: 'instant', top: 0 })
				restoredY = scrollY
				this.lastScrollY = restoredY
				if (first) this.scrollTops.set(first, restoredY)
			}
			const column = this.columns.get(sourceId)
			if (column) this.lastVisitItems.set(sourceId, column.itemUrls())
		})
		const target = visible.some(hasNewItems) ? 0 : savedTop
		if (id) this.scrollDistance.delete(id)
		scrollTo({ behavior: 'instant', top: target })
		restoredY = scrollY
		this.lastScrollY = restoredY
		scrollRevision = this.scrollRevision
		for (const sourceId of visible) {
			const column = this.columns.get(sourceId)
			const snapshot = column?.itemUrls()
			if (snapshot && snapshot.size > 0) this.lastVisitItems.set(sourceId, snapshot)
		}
	}
}
