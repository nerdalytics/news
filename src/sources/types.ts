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
	{ id: 'aggregators', label: 'Aggregators & community', color: '#4f7cff' },
	{ id: 'news', label: 'Tech news', color: '#e2574c' },
	{ id: 'design', label: 'Design & creative', color: '#c14dd6' },
	{ id: 'security', label: 'Security', color: '#d9a520' },
	{ id: 'science', label: 'Science & engineering', color: '#1f9d74' },
	{ id: 'blogs', label: 'Blogs & people', color: '#8a6cf0' },
] as const

export type GroupId = (typeof GROUPS)[number]['id']

export function groupColor(id: GroupId): string {
	return GROUPS.find((group) => group.id === id)?.color ?? 'transparent'
}

export const LANGUAGES = {
	en: 'English',
	de: 'Deutsch',
	fr: 'Français',
	es: 'Español',
	mul: 'Multilingual',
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
