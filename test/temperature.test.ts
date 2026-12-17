import { beforeEach, describe, expect, it } from 'vitest'
import {
	anyHeat,
	cadenceFactor,
	hasHeat,
	recordHeat,
	recordRead,
	sortByTemperature,
	temperature,
	temperatures,
} from '../src/temperature.ts'

const HOUR = 3_600_000

beforeEach(() => {
	localStorage.clear()
})

describe('temperature', () => {
	it('starts at zero for an unseen source', () => {
		expect(temperature('hn', 'day', 0)).toBe(0)
	})

	it('adds one unit of heat per read', () => {
		recordRead('hn', 0)
		recordRead('hn', 0)
		expect(temperature('hn', 'hour', 0)).toBe(2)
	})

	it('halves after one half-life of the window', () => {
		recordRead('hn', 0)
		expect(temperature('hn', 'hour', HOUR)).toBeCloseTo(0.5)
		expect(temperature('hn', 'hour', 2 * HOUR)).toBeCloseTo(0.25)
	})

	it('cools faster in shorter windows', () => {
		recordRead('hn', 0)
		expect(temperature('hn', 'hour', HOUR)).toBeLessThan(temperature('hn', 'day', HOUR))
	})

	it('all-time never cools', () => {
		recordRead('hn', 0)
		expect(temperature('hn', 'all', 100 * 365 * 24 * HOUR)).toBe(1)
	})

	it('keeps sources independent', () => {
		recordRead('hn', 0)
		recordRead('github', 0)
		recordRead('github', 0)
		expect(temperature('github', 'day', 0)).toBe(2)
		expect(temperature('hn', 'day', 0)).toBe(1)
	})

	it('keeps a consistent snapshot while activity changes and distinguishes zero from absent', () => {
		recordRead('hn', 0)
		recordHeat('github', -1, 0)
		const snapshot = temperatures('hour', HOUR)
		recordRead('hn', HOUR)
		expect(snapshot.get('hn')).toBeCloseTo(0.5)
		expect(snapshot.get('github')).toBe(0)
		expect(snapshot.has('devto')).toBe(false)
		expect(temperatures('hour', HOUR).get('hn')).toBeCloseTo(1.5)
	})

	it('sorts hottest first', () => {
		recordRead('hn', 0)
		recordRead('github', 0)
		recordRead('github', 0)
		expect(sortByTemperature(['hn', 'github'], 'day', 0)).toEqual(['github', 'hn'])
	})

	it('persists across reloads', () => {
		recordRead('hn', 0)
		expect(temperature('hn', 'day', 0)).toBe(1)
	})
})

describe('recordHeat', () => {
	it('cools with a negative amount', () => {
		recordRead('hn', 0)
		recordHeat('hn', -0.5, 0)
		expect(temperature('hn', 'day', 0)).toBe(0.5)
	})

	it('never drops below ambient zero', () => {
		recordHeat('hn', -5, 0)
		expect(temperature('hn', 'day', 0)).toBe(0)
		recordRead('hn', 0)
		recordHeat('hn', -5, 0)
		expect(temperature('hn', 'day', 0)).toBe(0)
	})

	it('accepts fractional heat', () => {
		recordHeat('hn', 0.25, 0)
		recordHeat('hn', 0.25, 0)
		expect(temperature('hn', 'day', 0)).toBe(0.5)
	})

	it('ignores a zero amount', () => {
		recordHeat('hn', 0, 0)
		expect(temperature('hn', 'day', 0)).toBe(0)
	})
})

describe('cadence normalization', () => {
	it('compensates a slow source against an hourly one for equal reads', () => {
		recordRead('cisakev', 0)
		recordRead('spectrumclimate', 0)
		expect(temperature('cisakev', 'day', 0)).toBe(12 * temperature('spectrumclimate', 'day', 0))
		expect(sortByTemperature(['spectrumclimate', 'cisakev'], 'day', 0)).toEqual([
			'cisakev',
			'spectrumclimate',
		])
	})

	it('scales by the hosted refresh interval relative to the fastest hosted cadence', () => {
		expect(cadenceFactor('cisakev') / cadenceFactor('spectrumclimate')).toBe(12)
		expect(cadenceFactor('gitguardian')).toBe(12)
	})

	it('leaves live browser-fetched sources unscaled', () => {
		expect(cadenceFactor('github')).toBe(1)
		expect(cadenceFactor('mastodon')).toBe(1)
	})
})

describe('heat presence', () => {
	it('reports no heat for a fresh profile', () => {
		expect(anyHeat()).toBe(false)
		expect(hasHeat('hn')).toBe(false)
	})

	it('reports heat per source once recorded', () => {
		recordRead('hn', 0)
		expect(hasHeat('hn')).toBe(true)
		expect(anyHeat()).toBe(true)
		expect(hasHeat('github')).toBe(false)
	})
})
