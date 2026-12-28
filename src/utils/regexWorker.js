/* Runs a regex apart from the page, so that a slow one can be stopped. See useRegex.js. */
import { searchRegex } from './filters.js'

self.onmessage = ({ data }) => self.postMessage(searchRegex(data.pattern, data.texts))
