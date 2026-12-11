import { fetchFeed } from '../lib.mjs'

const ENDPOINT = 'https://www.smashingmagazine.com/feed/'

export default () => fetchFeed(ENDPOINT)
