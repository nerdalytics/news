import { fetchFeed } from '../lib.mjs'

const ENDPOINT = 'https://spectrum.ieee.org/feeds/topic/transportation.rss'

export default () => fetchFeed(ENDPOINT)
