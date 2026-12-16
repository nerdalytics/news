export function sourceArtwork(scroller?: HTMLElement) {
	const pending = new Map<Element, () => void>()
	const observer =
		scroller && typeof IntersectionObserver !== 'undefined'
			? new IntersectionObserver(paintVisible, { root: scroller, rootMargin: '100% 0px' })
			: undefined

	function forget(target: Element) {
		if (pending.delete(target)) observer?.unobserve(target)
	}

	function paintVisible(entries: IntersectionObserverEntry[]) {
		for (const { target, isIntersecting } of entries) {
			if (!isIntersecting) continue
			const paint = pending.get(target)
			forget(target)
			paint?.()
		}
	}

	return {
		load(target: Element, paint: () => void) {
			if (!observer) return paint()
			pending.set(target, paint)
			observer.observe(target)
		},
		forget,
		disconnect() {
			pending.clear()
			observer?.disconnect()
		},
	}
}
