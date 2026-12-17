import { describe, expect, it } from 'vitest'
import { thermo } from '../src/ui/thermo.ts'

describe('thermo gauge', () => {
	it('stores the fraction for CSS to turn into geometry and color', () => {
		expect(thermo(0.5).style.getPropertyValue('--heat')).toBe('0.5')
		expect(thermo(0.25).style.getPropertyValue('--heat')).toBe('0.25')
	})

	it('clamps out-of-range fractions', () => {
		expect(thermo(2).style.getPropertyValue('--heat')).toBe('1')
		expect(thermo(-1).style.getPropertyValue('--heat')).toBe('0')
	})

	it('renders a vertical thermometer with a bulb', () => {
		const svg = thermo(0.5)
		expect(svg.getAttribute('viewBox')).toBe('0 0 12 32')
		expect(svg.querySelectorAll('circle')).toHaveLength(2)
	})
})
