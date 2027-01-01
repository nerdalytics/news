import { m, message } from '../i18n/index.ts'
import { bindSelectionDrag } from './frequency-drag.ts'

type Box = HTMLInputElement
type Snapshot = boolean[]

function setBoxes(boxes: Box[], previous: Snapshot, anchor: number, end: number, checked: boolean) {
	const low = Math.min(anchor, end)
	const high = Math.max(anchor, end)
	for (const [index, box] of boxes.entries()) {
		const next = index >= low && index <= high ? checked : previous[index]
		if (next === undefined || box.checked === next) continue
		box.checked = next
		box.dispatchEvent(new Event('input', { bubbles: true }))
	}
}

export class FrequencySelection {
	private readonly boxes: Box[]
	private last: number | undefined
	private run: { start: number; before: Snapshot; checked: boolean } | undefined
	private timer: number | undefined
	private notifying: boolean = false

	constructor(
		body: HTMLElement,
		private readonly submit: HTMLButtonElement,
		private readonly status: HTMLElement,
		signal: AbortSignal
	) {
		this.boxes = Array.from(body.querySelectorAll<HTMLInputElement>('.check'))
		body.addEventListener('change', (event) => {
			if (!this.notifying) this.update(this.boxes.indexOf(event.target as Box))
		})
		body.addEventListener('keydown', (event) => this.keydown(event))
		body.addEventListener('pointerdown', () => {
			this.run = undefined
			delete body.dataset.keyboard
		})
		bindSelectionDrag(body, this, signal)
		body.addEventListener('click', (event) => this.extendClick(event), true)
		window.addEventListener('pageshow', () => this.update(), { signal })
		signal.addEventListener('abort', () => window.clearTimeout(this.timer))
		this.update()
	}

	selected(): Set<string> {
		return new Set(this.boxes.filter((box) => box.checked).map((box) => box.value))
	}

	private update(changed?: number) {
		if (changed !== undefined) {
			this.last = changed
			this.run = undefined
		}
		const n = this.selected().size
		this.submit.textContent = message(m.frequency.disable, { n })
		this.submit.disabled = n === 0
		window.clearTimeout(this.timer)
		this.timer = window.setTimeout(() => {
			this.status.textContent = message(m.frequency.selected, { n })
		}, 250)
	}

	snapshot(): Snapshot {
		return this.boxes.map((box) => box.checked)
	}

	preview(before: Snapshot, start: number, end: number) {
		setBoxes(this.boxes, before, start, end, !before[start])
		this.update()
	}

	finish(before: Snapshot, end: number) {
		this.notifying = true
		for (const [i, box] of this.boxes.entries()) {
			if (box.checked !== before[i]) box.dispatchEvent(new Event('change', { bubbles: true }))
		}
		this.notifying = false
		this.last = end
		this.update()
	}

	private extendClick(event: MouseEvent) {
		this.run = undefined
		if (!event.shiftKey || this.last === undefined || event.defaultPrevented) return
		const box = (event.target as Element).closest('label')?.querySelector('input')
		if (!box) return
		const index = this.boxes.indexOf(box)
		const direct = event.target === box
		if (!direct) event.preventDefault()
		const before = this.snapshot()
		setBoxes(this.boxes, before, this.last, index, direct ? box.checked : !box.checked)
		this.finish(before, index)
		box.focus()
	}

	private keydown(event: KeyboardEvent) {
		const box = event.target as Box
		const index = this.boxes.indexOf(box)
		if (index < 0 || event.key === 'Shift') return
		const body = event.currentTarget as HTMLElement
		body.dataset.keyboard = ''
		const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
		if (!step || !event.shiftKey) this.run = undefined
		if (!step) return
		event.preventDefault()
		const next = this.boxes[index + step]
		if (!next) return
		if (event.shiftKey) {
			const before = this.snapshot()
			if (!this.run || this.last !== index)
				this.run = { start: index, before, checked: box.checked }
			setBoxes(this.boxes, this.run.before, this.run.start, index + step, this.run.checked)
			this.finish(before, index + step)
		}
		next.focus()
	}
}
