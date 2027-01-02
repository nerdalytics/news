import { afterEach, describe, expect, it, vi } from 'vitest'

const PROBES = [
	['anriku', 'https://anriku.com/en/patterns/feed.xml'],
	['computerbaseforum', 'https://www.computerbase.de/forum/forums/-/index.rss'],
	['huggingnews', 'https://huggingnews.com/feed.xml'],
	['awwwards', 'http://feeds.feedburner.com/awwwards-sites-of-the-day'],
	['booooooom', 'https://www.booooooom.com/feed/'],
	['colossal', 'https://www.thisiscolossal.com/feed/'],
	['creativeboom', 'https://www.creativeboom.com/feed/'],
	['csstricks', 'http://feeds.feedburner.com/CssTricks'],
	['landbook', 'https://land-book.com/feed/'],
	['sidebar', 'https://sidebar.io/feed.xml'],
	['siteinspire', 'https://www.siteinspire.com/websites/feed'],
	['smashing', 'https://www.smashingmagazine.com/feed/'],
	['techcrunch', 'https://techcrunch.com/feed/'],
	['wired', 'https://www.wired.com/feed/rss'],
	['thehackernews', 'https://feeds.feedburner.com/TheHackersNews'],
	['bleepingcomputer', 'https://www.bleepingcomputer.com/feed/'],
	['krebs', 'https://krebsonsecurity.com/feed/'],
	['securityweek', 'https://www.securityweek.com/feed/'],
	['darkreading', 'https://www.darkreading.com/rss.xml'],
	['schneier', 'https://www.schneier.com/feed/atom'],
	['troyhunt', 'https://www.troyhunt.com/rss/'],
	['grahamcluley', 'https://www.grahamcluley.com/feed/'],
	['sans', 'https://isc.sans.edu/rssfeed_full.xml'],
	['portswigger', 'https://portswigger.net/research/rss'],
	['cisa', 'https://www.cisa.gov/cybersecurity-advisories/all.xml'],
	['talos', 'https://blog.talosintelligence.com/rss/'],
	['projectzero', 'https://googleprojectzero.blogspot.com/feeds/posts/default'],
	['mssecurity', 'https://www.microsoft.com/security/blog/feed/'],
	['cloudflare', 'https://blog.cloudflare.com/rss/'],
	['trailofbits', 'https://blog.trailofbits.com/feed/'],
	['githubsecurity', 'https://github.blog/security/feed/'],
	['unit42', 'https://unit42.paloaltonetworks.com/feed/'],
	['sentinellabs', 'https://www.sentinelone.com/labs/feed/'],
	['huntress', 'https://www.huntress.com/blog/rss.xml'],
	['awssecurity', 'https://aws.amazon.com/blogs/security/feed/'],
	['detectify', 'https://blog.detectify.com/feed/'],
	['hackthebox', 'https://www.hackthebox.com/blog/rss.xml'],
	['socket', 'https://socket.dev/api/blog/feed.atom'],
	['aikido', 'https://www.aikido.dev/blog/rss.xml'],
	['snyk', 'https://snyk.io/blog/feed/'],
	['endorlabs', 'https://www.endorlabs.com/blog/rss.xml'],
	['chainguard', 'https://www.chainguard.dev/api/rss'],
	['stepsecurity', 'https://www.stepsecurity.io/blog/rss.xml'],
	['gitguardian', 'https://blog.gitguardian.com/rss/'],
	['sonatype', 'https://blog.sonatype.com/rss.xml'],
	['mend', 'https://www.mend.io/blog/feed/'],
	['wiz', 'https://www.wiz.io/blog/rss.xml'],
	['sysdig', 'https://sysdig.com/feed/'],
	['censys', 'https://censys.com/feed/'],
	['vulncheck', 'https://www.vulncheck.com/feed/blog/atom.xml'],
	['greynoise', 'https://www.greynoise.io/blog/rss.xml'],
	['binarly', 'https://binarly.io/blog/rss.xml'],
	['bishopfox', 'https://bishopfox.com/blog/rss.xml'],
	['doyensec', 'https://blog.doyensec.com/atom.xml'],
	['rustsec', 'https://rustsec.org/feed.xml'],
	['heise', 'https://www.heise.de/security/rss/news-atom.xml'],
	['golem', 'https://rss.golem.de/rss.php?feed=RSS2.0'],
	['ingenieur', 'https://www.ingenieur.de/feed/'],
	['slashdot', 'https://rss.slashdot.org/Slashdot/slashdotMain'],
	['spectrum', 'https://spectrum.ieee.org/feeds/feed.rss'],
	['spectrumai', 'https://spectrum.ieee.org/feeds/topic/artificial-intelligence.rss'],
	['spectrumrobotics', 'https://spectrum.ieee.org/feeds/topic/robotics.rss'],
	['spectrumenergy', 'https://spectrum.ieee.org/feeds/topic/energy.rss'],
	['spectrumhealth', 'https://spectrum.ieee.org/feeds/topic/biomedical.rss'],
	['spectrumcomputing', 'https://spectrum.ieee.org/feeds/topic/computing.rss'],
	['spectrumsemiconductors', 'https://spectrum.ieee.org/feeds/topic/semiconductors.rss'],
	['spectrumelectronics', 'https://spectrum.ieee.org/feeds/topic/consumer-electronics.rss'],
	['spectrumtelecom', 'https://spectrum.ieee.org/feeds/topic/telecommunications.rss'],
	['spectrumaerospace', 'https://spectrum.ieee.org/feeds/topic/aerospace.rss'],
	['spectrumtransport', 'https://spectrum.ieee.org/feeds/topic/transportation.rss'],
	['spectrumclimate', 'https://spectrum.ieee.org/feeds/topic/climate-tech.rss'],
	['spectrumhistory', 'https://spectrum.ieee.org/feeds/topic/tech-history.rss'],
	['spectrumcareers', 'https://spectrum.ieee.org/feeds/topic/careers.rss'],
	['spectrumdiy', 'https://spectrum.ieee.org/feeds/topic/diy.rss'],
] as const

const FEED_ACCEPT = 'application/rss+xml, application/atom+xml, application/xml;q=0.9'

const RSS =
	'<?xml version="1.0"?><rss><channel><item><title>One</title><link>https://example.com/1</link></item></channel></rss>'

afterEach(() => {
	vi.unstubAllGlobals()
})

describe('hosted feed probes', () => {
	it.each(PROBES)(
		'%s fetches its endpoint as a feed and parses the items',
		async (id, endpoint) => {
			const fetchMock = vi.fn(
				async (_url: string, _init: { headers?: Record<string, string> }) =>
					new Response(RSS, { headers: { 'content-type': 'application/rss+xml' } })
			)
			vi.stubGlobal('fetch', fetchMock)
			const { default: fetchItems } = await import(`../scripts/hosted/sources/${id}.mjs`)
			const items = await fetchItems()
			expect(fetchMock).toHaveBeenCalledTimes(1)
			const call = fetchMock.mock.calls[0]
			expect(call?.[0]).toBe(endpoint)
			expect(call?.[1]?.headers).toMatchObject({ Accept: FEED_ACCEPT })
			expect(items).toEqual([
				{ id: 'https://example.com/1', title: 'One', url: 'https://example.com/1' },
			])
		}
	)

	it('links each spectrum topic source to the topic page of its feed', async () => {
		const { sourceById } = await import('../src/sources/index.ts')
		const topics = PROBES.filter(([id]) => id.startsWith('spectrum') && id !== 'spectrum')
		for (const [id, endpoint] of topics) {
			const topic = endpoint.slice(endpoint.lastIndexOf('/') + 1).replace('.rss', '')
			expect(sourceById(id)?.home).toBe(`https://spectrum.ieee.org/topic/${topic}/`)
		}
	})
})

it('separates the BetaList tagline and removes only tracking parameters from alternate links', async () => {
	const feed = `<feed><entry>
		<title type="text"> Reader &amp; Co – Local – Offline </title>
		<id>one</id><published>2026-12-16T18:00:00Z</published><updated>2026-12-17T18:00:00Z</updated>
		<link rel="self" href="https://example.org/feed"/>
		<link type="text/html" rel="alternate" title="Visit" href="https://example.org/story?utm_source=a&amp;id=2&amp;utm_medium=b#top"/>
	</entry><entry><title>Standalone</title><link rel="alternate" href="https://example.org/"/></entry><entry><title>Missing URL</title></entry></feed>`
	const fetch = vi.fn().mockResolvedValue(new Response(feed))
	vi.stubGlobal('fetch', fetch)
	const { default: load } = await import('../scripts/hosted/sources/betalist.mjs')
	const items = await load()
	expect(fetch).toHaveBeenCalledExactlyOnceWith(
		'https://betalist.com/startups/feed_original',
		expect.objectContaining({
			headers: expect.objectContaining({ Accept: 'application/atom+xml' }),
		})
	)
	expect(items[0]).toEqual({
		id: 'one',
		title: 'Reader & Co',
		description: 'Local – Offline',
		time: Date.parse('2026-12-16T18:00:00Z'),
		modifiedAt: Date.parse('2026-12-17T18:00:00Z'),
		url: 'https://example.org/story?id=2#top',
	})
	expect(items).toHaveLength(3)
	expect(items[2]?.url).toBe('')
	expect(items[1]).toMatchObject({
		title: 'Standalone',
		id: '',
		description: undefined,
		url: 'https://example.org/',
	})
})

it.each([
	['theverge', 'https://www.theverge.com/rss/index.xml'],
	['behance', 'https://www.behance.net/feeds/projects'],
	['netflixtech', 'https://medium.com/feed/netflix-techblog'],
])('fetches %s and removes Medium referral tags only for Netflix', async (id, url) => {
	const feed = RSS.replace('/1</link>', '/1?source=stream&amp;id=7</link>')
	const fetch = vi.fn().mockResolvedValue(new Response(feed))
	vi.stubGlobal('fetch', fetch)
	const { default: load } = await import(`../scripts/hosted/sources/${id}.mjs`)
	const items = await load()
	expect(fetch).toHaveBeenCalledExactlyOnceWith(url, expect.anything())
	expect(items[0].url).toBe(
		id === 'netflixtech' ? 'https://example.com/1?id=7' : 'https://example.com/1?source=stream&id=7'
	)
})

it.each(['original', 'reversed'])(
	'selects the same 20 Anriku URLs from 27 simultaneous publications with %s feed order',
	async (direction) => {
		const { default: load } = await import('../scripts/hosted/sources/anriku.mjs')
		const { validate } = await import('../scripts/hosted/lib.mjs')
		const entry = (index: number) => `<entry><title>Article ${index}</title>
		<link rel="alternate" href="https://anriku.com/en/patterns/article${index}"/>
		<published>${index === 0 ? '2026-10-12' : '2026-11-15'}T00:00:00Z</published>
		<updated>${index === 0 || index === 27 || index === 9 ? '2026-12-12' : '2026-11-15'}T00:00:00Z</updated></entry>`
		const entries = Array.from({ length: 28 }, (_, index) => entry(index))
		const order = direction === 'reversed' ? entries.toReversed() : entries
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => new Response(`<feed>${order.join('')}</feed>`))
		)
		const items = validate(await load())
		expect(items.map((item: { title: string }) => item.title)).toEqual(
			Array.from({ length: 20 }, (_, i) => `Article ${i + 1}`)
		)
		expect(items[8]).toMatchObject({
			time: Date.UTC(2026, 10, 15),
			modifiedAt: Date.UTC(2026, 11, 12),
		})
	}
)

it('retains the upstream order of ordinary RSS feeds', async () => {
	const entry = (day: number) =>
		`<item><title>Article ${day}</title><link>https://example.org/${day}</link><pubDate>2026-12-${day}</pubDate></item>`
	const xml = `<rss><channel>${entry(10)}${entry(12)}</channel></rss>`
	vi.stubGlobal(
		'fetch',
		vi.fn(async () => new Response(xml))
	)
	const { default: load } = await import('../scripts/hosted/sources/wired.mjs')
	expect((await load())[0]?.title).toBe('Article 10')
})

it('orders BetaList entries by publication even when an older listing has a newer edit', async () => {
	const entry = (day: number) =>
		`<entry><title>Listing ${day}</title><link rel="alternate" href="https://example.org/${day}"/><published>2026-12-${day}</published><updated>2026-12-${day === 10 ? 22 : 14}</updated></entry>`
	vi.stubGlobal(
		'fetch',
		vi.fn(async () => new Response(`<feed>${entry(10)}${entry(12)}</feed>`))
	)
	const { default: load } = await import('../scripts/hosted/sources/betalist.mjs')
	expect((await load())[0]?.title).toBe('Listing 12')
})
