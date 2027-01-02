import { el } from './dom.ts'
import {
	movesSource,
	SWIPE_MAX_PX,
	type SwipeAction,
	type SwipeSettings,
	startsSwipe,
	swipeAction,
	swipeTrack,
} from './gestures.ts'

interface SwipeOptions {
	root: HTMLElement
	settings: () => SwipeSettings
	applies: (row: HTMLElement, action: SwipeAction) => boolean
	label: (row: HTMLElement, action: SwipeAction) => string
	onAction: (row: HTMLElement, action: SwipeAction) => void
}

const CLICK_SUPPRESS_MS = 400
const SETTLE_MS = 200

class SwipeController {
	private readonly root: HTMLElement
	private readonly options: SwipeOptions
	private readonly rowHint = el('span', 'swipe-hint')
	private readonly viewHint = el('span', 'swipe-hint')
	private row: HTMLElement | null = null
	private column: HTMLElement | null = null
	private pointer: number | undefined
	private startX = 0
	private startY = 0
	private dx = 0
	private swiping: boolean | undefined
	private suppressClicksUntil = 0
	private lastMode: string | undefined
	private lastAction: SwipeAction | undefined
	private settleTimer = 0

	constructor(options: SwipeOptions) {
		this.options = options
		this.root = options.root
		this.root.style.setProperty('--swipe-max', `${SWIPE_MAX_PX}px`)
		for (const hint of [this.rowHint, this.viewHint]) hint.setAttribute('aria-hidden', 'true')
	}

	private enabled(): boolean {
		return Object.values(this.options.settings()).some(Boolean)
	}

	bind(): void {
		this.root.addEventListener('pointerdown', (event) => {
			if (!event.isPrimary || event.button !== 0) return
			this.suppressClicksUntil = 0
			if (!this.enabled()) return
			this.cleanup()
			this.row = (event.target as Element).closest<HTMLElement>('.item[data-url]')
			if (!this.row) return
			this.column = this.row.closest<HTMLElement>('.column')
			this.pointer = event.pointerId
			this.swiping = false
			this.startX = event.clientX
			this.startY = event.clientY
			this.dx = 0
		})

		this.root.addEventListener('pointermove', (event) => {
			if (!this.row || event.pointerId !== this.pointer) return
			this.dx = event.clientX - this.startX
			if (!this.swiping) {
				if (!startsSwipe(this.dx, event.clientY - this.startY)) return
				this.swiping = true
				this.row.dataset.swiping = ''
				this.root.append(this.rowHint, this.viewHint)
				this.row.setPointerCapture(this.pointer)
			}
			this.draw(this.row)
		})

		this.root.addEventListener('pointerup', this.release)
		this.root.addEventListener('pointercancel', this.release)

		this.root.addEventListener('dragstart', (event) => {
			if (this.enabled()) event.preventDefault()
		})

		this.root.addEventListener(
			'click',
			(event) => {
				if (event.detail === 0 || performance.now() >= this.suppressClicksUntil) return
				event.preventDefault()
				event.stopPropagation()
			},
			{ capture: true }
		)
	}

	private showHint(
		target: HTMLElement,
		container: HTMLElement,
		action: SwipeAction | undefined,
		direction: 'left' | 'right'
	): void {
		this.rowHint.classList.remove('is-visible')
		this.viewHint.classList.remove('is-visible')
		if (!action) return
		const onColumn = movesSource(action)
		const hint = onColumn ? this.viewHint : this.rowHint
		hint.textContent = this.options.label(target, action)
		hint.classList.toggle('is-unavailable', !this.options.applies(target, action))
		const rowRect = target.getBoundingClientRect()
		const rect = onColumn ? container.getBoundingClientRect() : rowRect
		const pad = onColumn ? getComputedStyle(container) : undefined
		const start = rect.left + (pad ? Number.parseFloat(pad.paddingLeft) : 0)
		const end = rect.right - (pad ? Number.parseFloat(pad.paddingRight) : 0)
		const x = direction === 'left' ? end - hint.offsetWidth : start
		const y = rowRect.top + rowRect.height / 2 - document.documentElement.clientHeight / 2
		hint.style.setProperty('--hint-x', `${x}px`)
		hint.style.setProperty('--hint-y', `${y}px`)
		hint.classList.add('is-visible')
	}

	private track(dx: number, settings: SwipeSettings, direction: 'left' | 'right'): void {
		const track = swipeTrack(dx, settings)
		const mode = track && (track.kind === 'row' ? 'row' : `source-${direction}`)
		if (mode !== this.lastMode) {
			if (mode) this.root.dataset.swipeMode = mode
			else delete this.root.dataset.swipeMode
			if (track?.kind === 'source') {
				this.root.style.setProperty('--swipe-at', `${track.at}px`)
				this.root.style.setProperty('--swipe-rejoin', `${SWIPE_MAX_PX / (SWIPE_MAX_PX - track.at)}`)
			}
			this.lastMode = mode
		}
	}

	private draw(target: HTMLElement): void {
		if (!this.column) return
		const settings = this.options.settings()
		const direction = this.dx < 0 ? 'left' : 'right'
		this.track(this.dx, settings, direction)
		this.root.style.setProperty('--dx', `${this.dx}px`)
		const action = swipeAction(this.dx, settings)
		if (action !== this.lastAction) {
			this.showHint(target, this.column, action, direction)
			this.lastAction = action
		}
	}

	private readonly cleanup = (): void => {
		clearTimeout(this.settleTimer)
		delete this.root.dataset.settling
		delete this.root.dataset.swipeMode
		this.root.style.removeProperty('--dx')
		this.root.style.removeProperty('--swipe-at')
		this.root.style.removeProperty('--swipe-rejoin')
		this.row?.removeAttribute('data-swiping')
		this.rowHint.remove()
		this.viewHint.remove()
		this.rowHint.classList.remove('is-visible')
		this.viewHint.classList.remove('is-visible')
		this.row = null
		this.column = null
		this.lastMode = undefined
		this.lastAction = undefined
	}

	private settle(action: SwipeAction | undefined): void {
		this.rowHint.classList.remove('is-visible')
		this.viewHint.classList.remove('is-visible')
		if (movesSource(action)) {
			this.root.style.setProperty('--dx', `${Math.sign(this.dx) * SWIPE_MAX_PX}px`)
			void this.root.offsetWidth
		}
		this.root.dataset.settling = ''
		this.root.style.setProperty('--dx', '0px')
	}

	private readonly release = (event: PointerEvent): void => {
		if (!this.row || this.pointer !== event.pointerId) return
		const swiped = event.type === 'pointerup' && this.swiping
		const selected = swiped ? swipeAction(this.dx, this.options.settings()) : undefined
		const action = selected && this.options.applies(this.row, selected) ? selected : undefined
		if (swiped) this.suppressClicksUntil = performance.now() + CLICK_SUPPRESS_MS
		this.settle(action)
		this.pointer = undefined
		this.settleTimer = window.setTimeout(this.cleanup, SETTLE_MS)
		if (action) this.options.onAction(this.row, action)
	}
}

export function enableSwipe(options: SwipeOptions): void {
	new SwipeController(options).bind()
}
