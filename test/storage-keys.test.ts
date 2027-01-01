import { expect, it } from 'vitest'
import {
	COOKIE,
	COOKIE_NAMES,
	FEED_PREFIX,
	HOSTED_KEY,
	READER_KEYS,
	REQUIRED_BACKUP_KEYS,
	SEEN_PREFIX,
} from '../src/storage/keys.ts'

it('preserves preference names across reader upgrades', () => {
	expect(COOKIE).toEqual({
		newTab: 'thenews_newtab',
		sources: 'thenews_sources',
		swipe: 'thenews_swipe',
		theme: 'thenews_theme',
		layout: 'thenews_layout',
		descLines: 'thenews_desclines',
		showStatus: 'thenews_status',
		blockedMode: 'thenews_blockedmode',
	})
	expect(COOKIE_NAMES).toEqual(Object.values(COOKIE))
})

it('preserves version-one backups without requiring newer source history or any cache', () => {
	expect(REQUIRED_BACKUP_KEYS.toSorted((a, b) => a.localeCompare(b))).toEqual([
		'thenews:blocked:v1',
		'thenews:blocklists:v1',
		'thenews:favorites:v1',
		'thenews:heat:v1',
		'thenews:hidden:v1',
		'thenews:read:v1',
		'thenews:stats:v1',
	])
	expect(READER_KEYS).toEqual([...REQUIRED_BACKUP_KEYS, 'thenews:reading:v1'])
	expect(SEEN_PREFIX).toBe('thenews:seen:v1:')
	expect(HOSTED_KEY).toBe('thenews:hosted:v1')
	expect(FEED_PREFIX).toBe('thenews:feed:v1:')
})
