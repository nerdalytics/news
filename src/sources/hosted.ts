import { type } from 'arktype'
import { isRecent, setGeneratedAt } from '../availability'
import { getJson, HttpError, STATUS } from '../net'
import { timestamp } from '../validation'
import { normalizeItems } from './items'
import { feedValue } from './schema'
import type { FeedItem, SourceAdapter } from './types'

export function hostedUrl(id: string): string {
	return `https://raw.githubusercontent.com/${__REPOSITORY__}/data-${id}/feed.json`
}

export class HostedFeedError extends Error {}

export interface HostedFeed {
	generatedAt: number
	items: FeedItem[]
}

const snapshot = type({ '+': 'delete', generatedAt: 'number', items: 'unknown[]' })

export function parse(input: unknown): HostedFeed {
	const file = feedValue(input, snapshot)
	if (!file || !timestamp(file.generatedAt)) {
		throw new HostedFeedError('The feed file has no generation time or no list of entries')
	}
	const items = normalizeItems(file.items)
	if (items.length === 0) throw new HostedFeedError('The feed file has no usable entries')
	return { generatedAt: file.generatedAt, items }
}

function hasNoFeed(error: unknown): boolean {
	if (error instanceof HostedFeedError) return true
	return error instanceof HttpError && error.status === STATUS.notFound
}

export function hostedAdapter(id: string): SourceAdapter {
	return {
		async fetch(ctx) {
			try {
				const feed = parse(await getJson(hostedUrl(id), ctx))
				if (!isRecent(feed.generatedAt)) throw new HostedFeedError('The feed file is too old')
				setGeneratedAt(id, feed.generatedAt, 'frame')
				return feed.items
			} catch (error) {
				if (hasNoFeed(error)) setGeneratedAt(id, undefined, 'frame')
				throw error
			}
		},
	}
}
