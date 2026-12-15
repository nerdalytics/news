import { destination } from './route'

const standalone =
	matchMedia('(display-mode: standalone)').matches ||
	(navigator as Navigator & { standalone?: boolean }).standalone === true

location.replace(destination(new URL(location.href), standalone))
