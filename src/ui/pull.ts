import { el, icon } from './dom.ts'
import { PULL_COMMIT_PX, pullCommits, pullDistance, SLOP_PX } from './gestures.ts'

interface PullOptions {
	root: HTMLElement
	onRefresh: (column: HTMLElement) => Promise<void>
}

class PullController {
	private readonly indicator = el('div', 'pull')
	private readonly options: PullOptions
	private column: HTMLElement | null = null
	private startX = 0
	private startY = 0
	private distance = 0
	private pulling: boolean = false
	private refreshing: boolean = false

	constructor(options: PullOptions) {
		this.options = options
		this.indicator.setAttribute('aria-hidden', 'true')
		this.indicator.append(icon('refresh'))
		this.indicator.style.setProperty('--pull-rest', `${PULL_COMMIT_PX}px`)
	}

	bind(): void {
		document.body.append(this.indicator)
		this.options.root.addEventListener(
			'touchstart',
			(event) => {
				const touch = event.touches[0]
				if (!touch || event.touches.length > 1 || this.refreshing || scrollY > 0) return
				this.column = (event.target as Element).closest<HTMLElement>('.column')
				if (!this.column) return
				this.startX = touch.clientX
				this.startY = touch.clientY
				this.options.root.addEventListener('touchmove', this.onMove, { passive: false })
				this.options.root.addEventListener('touchend', this.onEnd)
				this.options.root.addEventListener('touchcancel', this.onEnd)
			},
			{ passive: true }
		)
	}

	private place(value: number): void {
		this.distance = value
		this.indicator.style.setProperty('--pull', String(value))
		this.indicator.classList.toggle('is-ready', pullCommits(value))
	}

	private release(): void {
		this.options.root.removeEventListener('touchmove', this.onMove)
		this.options.root.removeEventListener('touchend', this.onEnd)
		this.options.root.removeEventListener('touchcancel', this.onEnd)
		this.indicator.classList.remove('is-pulling')
		this.pulling = false
	}

	private async refresh(target: HTMLElement): Promise<void> {
		this.refreshing = true
		this.indicator.classList.add('is-refreshing')
		try {
			await this.options.onRefresh(target)
		} finally {
			this.indicator.classList.remove('is-refreshing')
			this.refreshing = false
			this.place(0)
		}
	}

	private readonly onMove = (event: TouchEvent): void => {
		const touch = event.touches[0]
		if (!touch) return
		const dx = touch.clientX - this.startX
		const dy = touch.clientY - this.startY
		if (!this.pulling) {
			if (dy < 0 || Math.abs(dx) > Math.abs(dy)) {
				this.release()
				return
			}
			if (dy < SLOP_PX) return
			this.pulling = true
			this.indicator.classList.add('is-pulling')
		}
		if (event.cancelable) event.preventDefault()
		this.place(pullDistance(dy))
	}

	private readonly onEnd = (event: TouchEvent): void => {
		const commit =
			event.type === 'touchend' && this.pulling && pullCommits(this.distance) && this.column
		this.release()
		if (commit) {
			void this.refresh(commit).catch(() => undefined)
			return
		}
		this.place(0)
	}
}

export function enablePullToRefresh(options: PullOptions): void {
	new PullController(options).bind()
}
