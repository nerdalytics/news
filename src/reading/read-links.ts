import { READ_KEY } from '../storage/keys.ts'
import { createUrlList } from '../url-list.ts'

const MAX_ENTRIES = 500

const list = createUrlList(READ_KEY, MAX_ENTRIES)

export const isRead = (url: string): boolean => list.has(url)
export const markRead = (url: string): void => list.add(url)
export const markUnread = (url: string): void => list.delete(url)
export const readCount = (): number => list.size()
