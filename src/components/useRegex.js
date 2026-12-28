import { useEffect, useRef, useState } from 'react'
import { regexError } from '../utils/filters'

const STOP_AFTER_MS = 1000
const NOTHING = { found: [], error: '', isBusy: false }

/**
 * Searches items ([{ texts }]) with a regex, or does nothing without a pattern.
 * Returns { found: [{ item, hits }], error, isBusy }. While it is busy, `found` is still about what was typed before.
 */
export default function useRegex(pattern, items) {
  const [result, setResult] = useState(NOTHING)
  const worker = useRef(null)

  function stop() {
    worker.current?.terminate()
    worker.current = null
  }
  useEffect(() => stop, [])

  useEffect(() => {
    if (!pattern) return
    const done = (found, error = '') => setResult({ pattern, items, found, error })
    const wrong = regexError(pattern)
    if (wrong) return done([], `This regex does not work yet: ${wrong}`)

    let isRunning = true
    const fail = (error) => { isRunning = false; clearTimeout(timer); stop(); done([], error) }
    const timer = setTimeout(() => fail('This regex takes too long. Try a simpler one.'), STOP_AFTER_MS)
    worker.current ??= new Worker(new URL('../utils/regexWorker.js', import.meta.url), { type: 'module' })
    worker.current.onmessage = ({ data }) => {
      isRunning = false
      clearTimeout(timer)
      done(data.map(({ index, hits }) => ({ item: items[index], hits })))
    }
    worker.current.onerror = () => fail('The regex search did not start. Close the search and try again.')
    worker.current.postMessage({ pattern, texts: items.map((item) => item.texts) })
    return () => {
      clearTimeout(timer)
      if (isRunning) stop() // it may never end
    }
  }, [pattern, items])

  if (!pattern) return NOTHING
  return { ...result, isBusy: result.pattern !== pattern || result.items !== items }
}
