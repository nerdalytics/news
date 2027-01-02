export class Column {
	el: HTMLElement
	constructor(
		source: { id: string },
		_onSettled: () => void,
		_onSettings: (id: string) => void,
		onUnseenChange: () => void
	) {
		this.el = document.createElement('section')
		this.el.id = `source-${source.id}`
		this.el.addEventListener('unseen-change', onUnseenChange)
	}
	activate(): Promise<void> {
		if (this.el.dataset.loading === 'true') {
			return new Promise((resolve) => {
				this.el.addEventListener('feed-settled', () => resolve(), { once: true })
			})
		}
		return Promise.resolve()
	}
	refresh(): Promise<void> {
		return Promise.resolve()
	}
	prefetch(): Promise<void> {
		return Promise.resolve()
	}
	setVisible(visible: boolean): void {
		this.el.dataset.visible = String(visible)
	}
	endVisit(): void {
		return
	}
	remove(): void {
		this.el.remove()
	}
	observeRows(): void {
		this.el.dataset.observed = String(Number(this.el.dataset.observed ?? '0') + 1)
	}
	restyle(): void {
		this.el.dataset.restyled = String(Number(this.el.dataset.restyled ?? '0') + 1)
	}
	itemUrls(): ReadonlySet<string> {
		return new Set<string>(JSON.parse(this.el.dataset.urls ?? '[]'))
	}
	hasUnseenItems(): boolean {
		return this.hasNewUnseenItems(new Set())
	}
	hasNewUnseenItems(previous: ReadonlySet<string>): boolean {
		const seen = new Set<string>(JSON.parse(this.el.dataset.seen ?? '[]'))
		return [...this.itemUrls()].some((url) => !previous.has(url) && !seen.has(url))
	}
	setNewTab(newTab: boolean): void {
		this.el.dataset.newTab = String(newTab)
	}
}
