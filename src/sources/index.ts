import { directAdapter } from './adapters.ts'
import {
	developerCommunities,
	regionalCommunities,
	socialPlatforms,
} from './catalog/aggregators.ts'
import { engineeringBlogs, krebs, securityAuthors } from './catalog/blogs.ts'
import { design } from './catalog/design.ts'
import { germanNews } from './catalog/german-news.ts'
import { launches } from './catalog/launches.ts'
import { huggingNews, nextWeb, technologyNews } from './catalog/news.ts'
import { germanEngineering, referenceSites } from './catalog/science.ts'
import { securityHeadlines, securityPress } from './catalog/security-news.ts'
import { securityResearch } from './catalog/security-research.ts'
import { softwareSecurity } from './catalog/software-security.ts'
import { spectrum } from './catalog/spectrum.ts'
import { threatIntelligence } from './catalog/threat-intelligence.ts'
import { wordpressSites } from './catalog/wordpress-sites.ts'
import { hostedAdapter } from './hosted.ts'
import type { SourceAdapter, SourceMeta } from './types.ts'

export const SOURCES: readonly SourceMeta[] = [
	...developerCommunities,
	nextWeb,
	...socialPlatforms,
	huggingNews,
	...referenceSites,
	...launches,
	...technologyNews,
	...design,
	...engineeringBlogs,
	...securityHeadlines,
	krebs,
	...securityPress,
	...securityAuthors,
	...securityResearch,
	...softwareSecurity,
	...threatIntelligence,
	...germanNews,
	germanEngineering,
	...spectrum,
	...regionalCommunities,
	...wordpressSites,
]

const BY_ID = new Map(SOURCES.map((source) => [source.id, source]))

export function hostedSources(): SourceMeta[] {
	return SOURCES.filter((source) => source.hosted)
}

export function sourceById(id: string): SourceMeta | undefined {
	return BY_ID.get(id)
}

export function adapterFor(id: string): SourceAdapter {
	return BY_ID.get(id)?.hosted ? hostedAdapter(id) : directAdapter(id)
}
