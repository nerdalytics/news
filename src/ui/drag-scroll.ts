const EDGE = 48
const FRAME = 1000 / 60

export function edgeScroll(scroller: HTMLElement, y: number, elapsed: number, inset = 0): void {
	const { top, bottom } = scroller.getBoundingClientRect()
	const edge = Math.min(EDGE, (bottom - top - inset) / 2)
	if (edge <= 0) return
	const above = top + inset + edge - y
	const below = y - (bottom - edge)
	const depth = Math.min(1, Math.max(above, below) / edge)
	if (depth <= 0) return
	const speed = Math.max(1, depth * depth * 14)
	scroller.scrollTop += Math.sign(below - above) * speed * (Math.min(elapsed, 50) / FRAME)
}
