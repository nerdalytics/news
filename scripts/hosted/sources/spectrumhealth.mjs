import { fetchFeed } from '../lib.mjs'

const ENDPOINT = 'https://spectrum.ieee.org/feeds/topic/biomedical.rss'

export default () => fetchFeed(ENDPOINT)
