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
	{ id: 'aggregators', label: 'Aggregators & community' },
	{ id: 'news', label: 'Tech news' },
	{ id: 'design', label: 'Design & creative' },
	{ id: 'security', label: 'Security' },
	{ id: 'science', label: 'Science & engineering' },
	{ id: 'blogs', label: 'Blogs & people' },
] as const

export type GroupId = (typeof GROUPS)[number]['id']

export interface SourceMeta {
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
