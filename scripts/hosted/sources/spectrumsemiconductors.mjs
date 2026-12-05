import { fetchFeed } from '../lib.mjs'

const ENDPOINT = 'https://spectrum.ieee.org/feeds/topic/semiconductors.rss'

export default () => fetchFeed(ENDPOINT)
