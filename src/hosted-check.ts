import { isAvailable } from './availability.ts'
import { isFresh, peek, refresh } from './cache.ts'
import { hostedSources } from './sources/index.ts'
import type { SourceMeta } from './sources/types.ts'

export async function checkHosted(sources: readonly SourceMeta[] = hostedSources()): Promise<void> {
	await Promise.allSettled(
		sources.map((source) => {
			const cached = peek(source.id)
			if (isAvailable(source) && cached && isFresh(cached, source)) return undefined
			return refresh(source, 'low')
		})
	)
}
