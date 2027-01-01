import { afterEach, beforeEach, vi } from 'vitest'
import { updateSettings } from '../src/settings.ts'
import { createSourceList } from '../src/ui/source-list.ts'

const { opened } = vi.hoisted(() => ({ opened: [] as HTMLDialogElement[] }))

vi.mock('../src/ui/blocklist-dialog.ts', () => ({
	openBlocklistDialog: (id: string) => {
		const dialog = document.createElement('dialog')
		dialog.dataset.source = id
		opened.push(dialog)
		return dialog
	},
}))

afterEach(() => {
	document.body.replaceChildren()
	opened.length = 0
})

beforeEach(() => {
	localStorage.clear()
	updateSettings({ blocklists: {} })
})

export const settings = [
	{ id: 'hn', enabled: true },
	{ id: 'github', enabled: false },
]

export function picker(grouped: boolean) {
	const onChange = vi.fn()
	const onEnable = vi.fn()
	const source = createSourceList({
		grouped,
		scroller: document.createElement('div'),
		onChange,
		onEnable,
		refresh: vi.fn(),
	})
	source.nodes[0].setPointerCapture = vi.fn()
	return { source, onChange, onEnable }
}

export function groupedList(grouped = true) {
	const result = picker(grouped)
	result.source.render(settings)
	return result
}
export { opened }
