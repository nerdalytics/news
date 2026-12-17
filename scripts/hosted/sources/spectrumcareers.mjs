import { fetchFeed } from '../lib.mjs'

const ENDPOINT = 'https://spectrum.ieee.org/feeds/topic/careers.rss'

export default () => fetchFeed(ENDPOINT)
