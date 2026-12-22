import { languageNames, m } from '../i18n/index.ts'
export interface Count {
	value: number
	label: string
}

export interface Comments {
	count: number
	url: string
	label: string
}

export interface FeedItem {
	id: string
	title: string
	url: string
	description?: string
	score?: Count
	comments?: Comments
	time?: number
	modifiedAt?: number
	tag?: string
	rank?: number
}

export interface FetchContext {
	priority: RequestPriority
}

export interface SourceAdapter {
	fetch(ctx: FetchContext): Promise<FeedItem[]>
}

export type FetchType = 'browser' | 'rss' | 'api'

export const GROUPS = [
	{ id: 'aggregators', label: m.groups.aggregators, color: '#4f7cff' },
	{ id: 'news', label: m.groups.news, color: '#e2574c' },
	{ id: 'design', label: m.groups.design, color: '#c14dd6' },
	{ id: 'security', label: m.groups.security, color: '#d9a520' },
	{ id: 'science', label: m.groups.science, color: '#1f9d74' },
	{ id: 'blogs', label: m.groups.blogs, color: '#8a6cf0' },
] as const

export type GroupId = (typeof GROUPS)[number]['id']

export function groupColor(id: GroupId): string {
	return GROUPS.find((group) => group.id === id)?.color ?? 'transparent'
}

export const LANGUAGES = {
	...languageNames,
	mul: m.filters.multilingual,
} as const

export type Language = keyof typeof LANGUAGES

export interface SourceMeta {
	language: Language
	id: string
	name: string
	tagline: string
	group: GroupId
	mark: string
	badge: readonly [background: string, foreground: string]
	icon?: string
	iconMono?: true
	accent: readonly [light: string, dark: string]
	home: string
	comments: boolean
	fetch: FetchType
	hosted?: boolean
	ttl: number
	refreshHours?: number
}

export const LIMIT = 20
