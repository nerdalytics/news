const pattern = /^[a-z0-9]{1,64}$/

export function validSourceId(id) {
	return typeof id === 'string' && pattern.test(id) && !Object.hasOwn(Object.prototype, id)
}
