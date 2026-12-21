import { safeUrl } from '../format.ts'
import type { SourceMeta } from '../sources/types.ts'

export function el<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	className?: string,
	text?: string
): HTMLElementTagNameMap[K] {
	const node = document.createElement(tag)
	if (className) node.className = className
	if (text !== undefined) node.textContent = text
	return node
}

export function dialogCloseButton(
	dialog: HTMLDialogElement,
	className: string,
	label: string
): HTMLButtonElement {
	const button = el('button', className, label)
	button.type = 'button'
	button.commandForElement = dialog
	button.command = 'close'
	return button
}

const STROKE =
	'xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"'

export const ICONS = {
	mark: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="48" height="48" aria-hidden="true"><rect width="64" height="64" rx="15" fill="#f0652f"/><path d="M18 22h28M18 32h20M18 42h12" stroke="#fff" stroke-width="6" stroke-linecap="round"/></svg>',
	search: `<svg ${STROKE}><circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/></svg>`,
	arrowUpRight: `<svg ${STROKE}><path d="M5 19 19 5M6 5h13v13"/></svg>`,
	grip: `<svg ${STROKE}><path d="M5 9h14M5 15h14"/></svg>`,
	refresh: `<svg ${STROKE}><path d="M20 11a8 8 0 1 0-2.34 5.66"/><path d="M20 4v7h-7"/></svg>`,
	sliders: `<svg ${STROKE}><path d="M4 7h8M18 7h2M4 17h2M12 17h8"/><circle cx="15" cy="7" r="2.5"/><circle cx="9" cy="17" r="2.5"/></svg>`,
	filter: `<svg ${STROKE}><path d="M4 5h16l-6 7v5l-4 2v-7z"/></svg>`,
} as const

const templates = new Map<string, Element>()

export function staticIcon(name: keyof typeof ICONS): Node {
	const svg = ICONS[name]
	let template = templates.get(svg)
	if (!template) {
		template = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement
		templates.set(svg, template)
	}
	return document.importNode(template, true)
}

export function icon(name: keyof typeof ICONS): HTMLSpanElement {
	const wrapper = el('span', 'icon')
	wrapper.append(staticIcon(name))
	return wrapper
}

export function mountBadgeIcon(badge: HTMLElement, source: SourceMeta): void {
	const url = safeUrl(source.icon)
	if (!url) return
	const image = new Image()
	image.onload = () => {
		image.className = source.iconMono ? 'badge-icon badge-icon-mono' : 'badge-icon'
		image.alt = ''
		badge.replaceChildren(image)
	}
	image.src = url
}

export function popBadge(node: HTMLElement): void {
	node.classList.remove('is-tapped')
	void node.offsetWidth
	node.classList.add('is-tapped')
}

export function prefersReducedMotion(): boolean {
	return matchMedia('(prefers-reduced-motion: reduce)').matches
}

type ViewTransitionDocument = {
	startViewTransition?: (options: { update: () => void; types?: string[] }) => unknown
}

export function slideView(update: () => void, type: 'forward' | 'backward' | 'sort'): void {
	const doc = document as unknown as ViewTransitionDocument
	if (prefersReducedMotion() || typeof doc.startViewTransition !== 'function') {
		update()
		return
	}
	try {
		doc.startViewTransition({ update, types: [type] })
	} catch {
		update()
	}
}

export function enableOutsideDismiss(dialog: HTMLDialogElement): void {
	if ('closedBy' in HTMLDialogElement.prototype) return
	const outside = (event: PointerEvent): boolean => {
		const rect = dialog.getBoundingClientRect()
		return (
			event.clientX < rect.left ||
			event.clientX > rect.right ||
			event.clientY < rect.top ||
			event.clientY > rect.bottom
		)
	}
	let pressedOutside = false
	dialog.addEventListener('pointerdown', (event) => {
		pressedOutside = outside(event)
	})
	dialog.addEventListener('pointerup', (event) => {
		if (pressedOutside && outside(event)) dialog.close()
	})
}

const IDLE_TIMEOUT_MS = 1500
const IDLE_FALLBACK_MS = 200

export function whenIdle(task: () => void): void {
	if ('requestIdleCallback' in window) requestIdleCallback(task, { timeout: IDLE_TIMEOUT_MS })
	else setTimeout(task, IDLE_FALLBACK_MS)
}
