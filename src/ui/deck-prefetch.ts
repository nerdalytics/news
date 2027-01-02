import type { Column } from './column.ts'

function savesData(): boolean {
	const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
	return connection?.saveData === true
}

export class DeckPrefetch {
	constructor(
		private readonly columns: ReadonlyMap<string, Column>,
		private readonly pending: () => string[]
	) {}

	private prefetching: boolean = false
	private prefetchAgain: boolean = false
	async run(): Promise<void> {
		if (savesData()) return
		if (this.prefetching) {
			this.prefetchAgain = true
			return
		}
		this.prefetching = true
		try {
			let queue = Promise.resolve()
			for (const id of this.pending()) {
				queue = queue.then(() => this.columns.get(id)?.prefetch())
			}
			await queue
		} finally {
			this.prefetching = false
		}
		if (!this.prefetchAgain) return
		this.prefetchAgain = false
		void this.run()
	}
}

export function othersByDistance(
	order: readonly string[],
	current: string | undefined,
	visible: ReadonlySet<string>
): string[] {
	const origin = current ? order.indexOf(current) : 0
	return order
		.map((id, index) => ({ id, distance: Math.abs(index - origin) }))
		.filter(({ id }) => !visible.has(id))
		.sort((a, b) => a.distance - b.distance)
		.map(({ id }) => id)
}
