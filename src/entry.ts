import { projectRoot } from './project'
import { destination } from './route'

const standalone =
	matchMedia('(display-mode: standalone)').matches ||
	(navigator as Navigator & { standalone?: boolean }).standalone === true

const root = projectRoot()
root.search = location.search
root.hash = location.hash
location.replace(destination(root, standalone))
