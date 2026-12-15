type Messages = typeof import('../i18n/en.json')

type Section = keyof Pick<Messages, 'common' | 'welcome' | 'stats' | 'actions'>
export function pageCopy(messages: Messages, key?: string): string {
	const [group, field] = key?.split('.') ?? []
	if (group && field && Object.hasOwn(messages, group)) {
		const section: Record<string, string> = messages[group as Section]
		if (Object.hasOwn(section, field)) return section[field] ?? ''
	}
	throw new Error(`Unknown welcome message: ${key}`)
}
