import { type AgeRange, validAgeRange } from '../age-range.ts'
import { hasControls } from '../feed-input.mjs'
import { SOURCES } from '../sources/index.ts'
import type { SourceMeta } from '../sources/types.ts'
import {
	SWIPE_ACTIONS,
	SWIPE_SLOTS,
	type SwipeAction,
	type SwipeSettings,
	type SwipeSlot,
} from '../ui/gestures.ts'
import { isRecord, isSourceId, plainText } from '../validation.ts'

export type Theme = 'auto' | 'light' | 'dark'

export type Layout = 'focus' | 'columns'

export type BlockedMode = 'dim' | 'hide'

export interface SourceSetting {
	id: string
	enabled: boolean
}

export interface SourceBlocklist {
	age?: AgeRange
	keywords: readonly string[]
	advanced: string
	mode: BlockedMode
}

export const DESC_MAX = 4

const DISABLED_PREFIX = '-'
const SEPARATOR = '.'
const HOST_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/
const MAX_HOST_LENGTH = 253
const DIGITS = /^\d+$/
export const MAX_KEYWORDS = 8192
export const MAX_EXPRESSION = 512

export function isHost(host: unknown): host is string {
	return (
		typeof host === 'string' &&
		host.length <= MAX_HOST_LENGTH &&
		host.split('.').every((part) => HOST_LABEL.test(part))
	)
}

function allOff(catalogue: readonly SourceMeta[]): SourceSetting[] {
	return catalogue.map((source) => ({ enabled: false, id: source.id }))
}

export function parseSources(
	raw: string | undefined,
	catalogue: readonly SourceMeta[] = SOURCES
): SourceSetting[] {
	if (raw === undefined) return allOff(catalogue)
	const known = new Set(catalogue.map((source) => source.id))
	const sources: SourceSetting[] = []
	for (const token of raw.split(SEPARATOR)) {
		const enabled = !token.startsWith(DISABLED_PREFIX)
		const id = enabled ? token : token.slice(DISABLED_PREFIX.length)
		if (known.delete(id)) sources.push({ enabled, id })
	}
	for (const id of known) sources.push({ enabled: false, id })
	return sources
}

export function serializeSources(sources: readonly SourceSetting[]): string {
	return sources
		.map((source) => (source.enabled ? source.id : DISABLED_PREFIX + source.id))
		.join(SEPARATOR)
}

export function parseTheme(raw: string | undefined): Theme {
	return raw === 'light' || raw === 'dark' ? raw : 'auto'
}

export function parseLayout(raw: string | undefined): Layout {
	return raw === 'columns' ? 'columns' : 'focus'
}

export function parseDescLines(raw: string | undefined): number {
	if (!raw || !DIGITS.test(raw)) return DESC_MAX
	const value = Number(raw)
	return Number.isInteger(value) && value >= 0 && value <= DESC_MAX ? value : DESC_MAX
}

export function parseShowStatus(raw: string | undefined): boolean {
	return raw !== '0'
}

export function parseBlockedMode(raw: string | undefined): BlockedMode {
	return raw === 'hide' ? 'hide' : 'dim'
}

function parseHosts(stored: unknown): string[] {
	if (!Array.isArray(stored)) return []
	const hosts = stored.filter(isHost)
	return [...new Set(hosts)]
}

export function parseBlocked(stored: unknown): string[] {
	return parseHosts(stored)
}

export function parseFavorites(stored: unknown): string[] {
	return parseHosts(stored)
}

function parseKeywords(input: unknown): string[] {
	if (!Array.isArray(input) || input.length > MAX_KEYWORDS) return []
	const words = input
		.filter((k): k is string => typeof k === 'string' && !hasControls(k))
		.map(plainText)
		.filter((k) => k !== '')
	const unique = [...new Set(words)]
	return unique.join('\n').length <= MAX_KEYWORDS ? unique : []
}

export function parseBlocklists(stored: unknown): Record<string, SourceBlocklist> {
	if (!isRecord(stored)) return {}
	const out: Record<string, SourceBlocklist> = {}
	for (const [id, entry] of Object.entries(stored)) {
		if (!isSourceId(id) || !isRecord(entry)) continue
		const keywords = parseKeywords(entry.keywords)
		const advanced =
			typeof entry.advanced === 'string' && !hasControls(entry.advanced) ? entry.advanced : ''
		const mode = parseBlockedMode(typeof entry.mode === 'string' ? entry.mode : undefined)
		if (validAgeRange(entry.age))
			out[id] = { keywords, advanced, mode, age: { min: entry.age.min, max: entry.age.max } }
		else if (keywords.length > 0 || advanced !== '' || mode === 'hide')
			out[id] = { keywords, advanced, mode }
	}
	return out
}

const ASSIGNMENT = '_'
function parseAssignment(token: string): [SwipeSlot, SwipeAction] | undefined {
	const [slot, action, excess] = token.split(ASSIGNMENT)
	if (excess !== undefined) return undefined
	const knownSlot = SWIPE_SLOTS.find((known) => known.toLowerCase() === slot)
	const knownAction = SWIPE_ACTIONS.find((known) => known === action)
	return knownSlot && knownAction ? [knownSlot, knownAction] : undefined
}

export function parseSwipe(raw: string | undefined): SwipeSettings {
	const swipe: SwipeSettings = {}
	for (const token of (raw ?? '').split(SEPARATOR)) {
		const assignment = parseAssignment(token)
		if (assignment) swipe[assignment[0]] = assignment[1]
	}
	return swipe
}

export function serializeSwipe(swipe: SwipeSettings): string {
	return SWIPE_SLOTS.flatMap((slot) => {
		const action = swipe[slot]
		return action ? [`${slot.toLowerCase()}${ASSIGNMENT}${action}`] : []
	}).join(SEPARATOR)
}

export function isInitialSelection(raw: string | undefined): boolean {
	if (raw === undefined) return true
	const ids = new Set(SOURCES.map((source) => source.id))
	return (
		raw !== '' &&
		!raw
			.split(SEPARATOR)
			.some((token) => ids.has(token.startsWith(DISABLED_PREFIX) ? token.slice(1) : token))
	)
}
