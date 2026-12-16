import { SECOND } from '../time'

const WITH_SCROLL = 5 * SECOND
const WITHOUT_SCROLL = 15 * SECOND
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '])

export class ReadingVisit {
	private readonly inView = new Set<string>()
	private readonly events = new AbortController()
	private readonly dialogs = new MutationObserver(() => this.update())
	private current: string | undefined
	private timer: number | undefined
	private started: number | undefined
	private elapsed = 0
	private intent = 0
	private scrolled = false
	private counted = false

	constructor(private readonly read: (id: string) => void) {
		const options = { passive: true, signal: this.events.signal }
		const intent = () => {
			this.intent = performance.now() + SECOND
		}
		window.addEventListener(
			'wheel',
			(event) => {
				if (event.deltaY) intent()
			},
			options
		)
		window.addEventListener('touchmove', intent, options)
		window.addEventListener(
			'keydown',
			(event) => {
				if (SCROLL_KEYS.has(event.key)) intent()
			},
			options
		)
		document.addEventListener(
			'visibilitychange',
			() => {
				if (document.visibilityState === 'hidden') this.restart()
				else this.update()
			},
			options
		)
		this.dialogs.observe(document.body, {
			subtree: true,
			attributes: true,
			attributeFilter: ['open'],
		})
	}

	dispose(): void {
		this.events.abort()
		this.dialogs.disconnect()
		window.clearTimeout(this.timer)
	}

	select(id: string | undefined): void {
		if (this.current === id) return
		this.current = id
		this.restart()
	}

	private restart(): void {
		this.elapsed = 0
		this.started = undefined
		this.scrolled = false
		this.counted = false
		this.update()
	}

	visible(id: string, shown: boolean): void {
		if (shown === this.inView.has(id)) return
		if (shown) this.inView.add(id)
		else this.inView.delete(id)
		if (this.current === id) this.update()
	}

	scroll(): void {
		if (this.scrolled || this.started === undefined || this.intent <= performance.now()) return
		this.scrolled = true
		this.update()
	}

	private update(): void {
		const now = performance.now()
		if (this.started !== undefined) this.elapsed += now - this.started
		this.started = undefined
		this.intent = 0
		window.clearTimeout(this.timer)
		const id = this.current
		if (
			this.counted ||
			!id ||
			!this.inView.has(id) ||
			document.visibilityState !== 'visible' ||
			document.querySelector('dialog[open]')
		)
			return
		const remaining = (this.scrolled ? WITH_SCROLL : WITHOUT_SCROLL) - this.elapsed
		if (remaining <= 0) {
			this.counted = true
			this.read(id)
			return
		}
		this.started = now
		this.timer = window.setTimeout(() => this.update(), remaining)
	}
}
