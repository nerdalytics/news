import { fetchFeed } from '../lib.mjs'

const ENDPOINT = 'https://huggingnews.com/feed.xml'

export default () => fetchFeed(ENDPOINT, { chronological: true })
