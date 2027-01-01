export const COOKIE = {
	newTab: 'thenews_newtab',
	sources: 'thenews_sources',
	swipe: 'thenews_swipe',
	theme: 'thenews_theme',
	layout: 'thenews_layout',
	descLines: 'thenews_desclines',
	showStatus: 'thenews_status',
	blockedMode: 'thenews_blockedmode',
}
export const COOKIE_NAMES: readonly string[] = Object.values(COOKIE)

export const STATS_KEY = 'thenews:stats:v1'
export const HEAT_KEY = 'thenews:heat:v1'
export const READ_KEY = 'thenews:read:v1'
export const HIDDEN_KEY = 'thenews:hidden:v1'
export const BLOCKED_KEY = 'thenews:blocked:v1'
export const FAVORITES_KEY = 'thenews:favorites:v1'
export const BLOCKLISTS_KEY = 'thenews:blocklists:v1'
export const READING_KEY = 'thenews:reading:v1'
export const SEEN_PREFIX = 'thenews:seen:v1:'

export const REQUIRED_BACKUP_KEYS = [
	STATS_KEY,
	HEAT_KEY,
	BLOCKLISTS_KEY,
	READ_KEY,
	HIDDEN_KEY,
	BLOCKED_KEY,
	FAVORITES_KEY,
]
export const READER_KEYS = [...REQUIRED_BACKUP_KEYS, READING_KEY]

export const HOSTED_KEY = 'thenews:hosted:v1'
export const FEED_PREFIX = 'thenews:feed:v1:'
