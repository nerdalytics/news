import { fetchFeed } from '../lib.mjs'

const ENDPOINT = 'https://spectrum.ieee.org/feeds/topic/aerospace.rss'

export default () => fetchFeed(ENDPOINT)
