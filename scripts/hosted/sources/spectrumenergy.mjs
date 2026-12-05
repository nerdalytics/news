import { fetchFeed } from '../lib.mjs'

const ENDPOINT = 'https://spectrum.ieee.org/feeds/topic/energy.rss'

export default () => fetchFeed(ENDPOINT)
