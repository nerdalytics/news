import { array, number, object, safeParse, unknown } from 'valibot'
import { isRecent, setGeneratedAt } from '../availability'
import { getJson, HttpError, STATUS } from '../net'
import { timestamp } from '../validation'
import { normalizeItems } from './items'
import type { FeedItem, SourceAdapter } from './types'

export function hostedUrl(id: string): string {
	return `https://raw.githubusercontent.com/${__REPOSITORY__}/data-${id}/feed.json`
}

export class HostedFeedError extends Error {}

export interface HostedFeed {
	generatedAt: number
	items: FeedItem[]
}

const snapshot = object({ generatedAt: number(), items: array(unknown()) })

export function parse(input: unknown): HostedFeed {
	const result = safeParse(snapshot, input)
	if (!result.success || !timestamp(result.output.generatedAt)) {
		throw new HostedFeedError('The feed file has no generation time or no list of entries')
	}
	const file = result.output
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
