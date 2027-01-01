import type { FeedItem } from '../src/sources/types.ts'

export const item = (url: string): FeedItem => ({ id: '1', title: 'A title', url })

interface FakeEntry {
	isIntersecting: boolean
	target: Element
}

export class FakeObserver {
	static all: FakeObserver[] = []
	private targets: Element[] = []
	private readonly cb: (entries: FakeEntry[]) => void
	constructor(cb: (entries: FakeEntry[]) => void) {
		this.cb = cb
		FakeObserver.all.push(this)
	}
	observe(target: Element): void {
		this.targets.push(target)
	}
	unobserve(target: Element): void {
		this.targets = this.targets.filter((t) => t !== target)
	}
	disconnect(): void {
		this.targets = []
	}
	intersect(...urls: string[]): void {
		const entries = urls.flatMap((url) =>
			this.targets
				.filter((target) => (target as HTMLElement).dataset.url === url)
				.map((target) => ({ isIntersecting: true, target }))
		)
		this.deliver(entries)
	}
	deliver(entries: FakeEntry[]): void {
		this.cb(entries)
	}
}
