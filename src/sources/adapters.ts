import { atom } from './atom.ts'
import { wordpressSites } from './catalog/wordpress-sites.ts'
import devto from './devto.ts'
import ghadvisories from './ghadvisories.ts'
import github from './github.ts'
import hackernews from './hackernews.ts'
import hibp from './hibp.ts'
import huggingface from './huggingface.ts'
import launchllama from './launchllama.ts'
import lemmy, { community } from './lemmy.ts'
import mastodon from './mastodon.ts'
import nick from './nicklaunches.ts'
import showhn from './showhn.ts'
import stackoverflow from './stackoverflow.ts'
import tnw from './thenextweb.ts'
import type { SourceAdapter } from './types.ts'
import uneed from './uneed.ts'
import wikipedia from './wikipedia.ts'
import { wordpress } from './wordpress.ts'

export const DIRECT_ADAPTERS: Readonly<Record<string, SourceAdapter>> = {
	...Object.fromEntries(
		wordpressSites.map(({ id, home }) => [id, wordpress(home, id !== 'graffica')])
	),
	fedditdach: community('https://lemmy.world', 'dach@feddit.org'),
	jlaifrance: community('https://jlai.lu', 'france'),
	devto,
	ghadvisories,
	github,
	computerbase: atom('https://www.computerbase.de/rss/news.xml'),
	computerbasetests: atom('https://www.computerbase.de/rss/artikel.xml'),
	computerbasedownloads: atom('https://www.computerbase.de/rss/downloads.xml', {
		uniqueByUrl: true,
	}),
	computerbasesmartphones: atom('https://www.computerbase.de/news/smartphones/index.atom'),
	heiseonline: atom('https://www.heise.de/rss/heise-atom.xml'),
	hibp,
	hn: hackernews,
	huggingface,
	launchllama,
	lemmy,
	mastodon,
	nick,
	showhn,
	stackoverflow,
	tnw,
	uneed,
	wikipedia,
}

export function directAdapter(id: string): SourceAdapter {
	const adapter = Object.hasOwn(DIRECT_ADAPTERS, id) && DIRECT_ADAPTERS[id]
	if (!adapter) throw new Error(`Unknown source: ${id}`)
	return adapter
}
