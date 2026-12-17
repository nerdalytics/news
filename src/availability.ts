import type { SourceMeta } from './sources/types.ts'
import { DAY } from './time.ts'
import { CLOCK_SKEW, isRecord, isSourceId, storedJson, timestamp } from './validation.ts'

const KEY = 'thenews:hosted:v1'
export const HOSTED_MAX_AGE_MS = 3 * DAY

type Listener = (ids: ReadonlySet<string>) => void

let generated: Record<string, number> | undefined
const listeners = new Set<Listener>()

function load(): Record<string, number> {
	try {
		const stored: unknown = storedJson(KEY)
		const values: Record<string, number> = {}
		if (!isRecord(stored)) return values
		for (const [id, at] of Object.entries(stored)) {
			if (isSourceId(id) && timestamp(at)) values[id] = at
		}
		return values
	} catch {
		return {}
	}
}

function save(): void {
	try {
		localStorage.setItem(KEY, JSON.stringify(generated))
	} catch {}
}

export function generatedAt(id: string): number | undefined {
	generated ??= load()
	const value = generated[id]
	return typeof value === 'number' ? value : undefined
}

export function isRecent(time: number, now = Date.now()): boolean {
	return timestamp(time) && time <= now + CLOCK_SKEW && now - time < HOSTED_MAX_AGE_MS
}

export function isAvailable(source: SourceMeta, now = Date.now()): boolean {
	if (!source.hosted) return true
	const time = generatedAt(source.id)
	return time !== undefined && isRecent(time, now)
}

const changed = new Set<string>()
let scheduled = false

function notify(): void {
	if (!changed.size) return
	const ids = new Set(changed)
	changed.clear()
	for (const listener of listeners) listener(ids)
}

export function setGeneratedAt(
	id: string,
	time: number | undefined,
	delivery: 'immediate' | 'frame' = 'immediate'
): void {
	generated ??= load()
	if (!isSourceId(id) || (time !== undefined && !timestamp(time)) || generated[id] === time) return
	const before = isKnownAvailable(id)
	if (time === undefined) delete generated[id]
	else generated[id] = time
	save()
	if (before === isKnownAvailable(id)) return
	changed.add(id)
	if (delivery === 'immediate') {
		notify()
		return
	}
	if (scheduled) return
	scheduled = true
	requestAnimationFrame(() => {
		scheduled = false
		notify()
	})
}

function isKnownAvailable(id: string): boolean {
	const time = generatedAt(id)
	return time !== undefined && isRecent(time)
}

export function onAvailabilityChange(listener: Listener): void {
	listeners.add(listener)
}
