const NS = 'http://www.w3.org/2000/svg'

function part(name: string, attrs: Record<string, string>): SVGElement {
	const node = document.createElementNS(NS, name)
	for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value)
	return node
}

export function thermo(fraction: number): SVGElement {
	const f = Math.max(0, Math.min(1, fraction))
	const svg = part('svg', { viewBox: '0 0 12 32', class: 'thermo', 'aria-hidden': 'true' })
	svg.style.setProperty('--heat', String(f))
	svg.append(
		part('rect', {
			x: '3.5',
			y: '1',
			width: '5',
			height: '25',
			rx: '2.5',
			class: 'thermo-glass',
		}),
		part('circle', { cx: '6', cy: '27', r: '4.5', class: 'thermo-glass' }),
		part('circle', { cx: '6', cy: '27', r: '3', class: 'thermo-bulb' }),
		part('rect', { x: '4.5', width: '3', class: 'thermo-fill' })
	)
	return svg
}
