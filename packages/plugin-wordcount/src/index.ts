import en from './locales/en.json'
import type { BytemdPlugin } from 'bytemd'

function throttle<T extends (...args: any[]) => any>(func: T, wait: number): T {
  let timeout: ReturnType<typeof setTimeout> | null = null
  let lastArgs: Parameters<T> | null = null

  const throttled = function (this: any, ...args: Parameters<T>) {
    if (timeout === null) {
      func.apply(this, args)
      timeout = setTimeout(() => {
        timeout = null
        if (lastArgs) {
          const savedArgs = lastArgs
          lastArgs = null
          throttled.apply(this, savedArgs)
        }
      }, wait)
    } else {
      lastArgs = args
    }
  } as T

  return throttled
}

type Locale = {
  chineseChars: string
  englishWords: string
  punctuations: string
  totalChars: string
  readingTime: string
  minutes: string
  seconds: string
}

export interface BytemdPluginWordcountOptions {
  locale?: Partial<Locale>
  chineseReadingSpeed?: number
  englishReadingSpeed?: number
}

export interface WordCountResult {
  chineseChars: number
  englishWords: number
  punctuations: number
  totalChars: number
}

const chineseCharRegex = /[\u4e00-\u9fa5]/g
const englishWordRegex = /[a-zA-Z]+/g
const punctuationRegex =
  /[!"#$%&'()*+,-./:;<=>?@[\]^_`{|}~！？。，；：""''（）【】《》、…—·]/g

export function countWords(text: string): WordCountResult {
  const chineseChars = (text.match(chineseCharRegex) || []).length
  const englishWords = (text.match(englishWordRegex) || []).length
  const punctuations = (text.match(punctuationRegex) || []).length
  const totalChars = text.length

  return {
    chineseChars,
    englishWords,
    punctuations,
    totalChars,
  }
}

export function calculateReadingTime(
  chineseChars: number,
  englishWords: number,
  chineseSpeed: number = 300,
  englishSpeed: number = 200
): { minutes: number; seconds: number } {
  const chineseTime = chineseChars / chineseSpeed
  const englishTime = englishWords / englishSpeed
  const totalMinutes = chineseTime + englishTime

  const minutes = Math.floor(totalMinutes)
  const seconds = Math.round((totalMinutes - minutes) * 60)

  return { minutes, seconds }
}

function formatReadingTime(
  minutes: number,
  seconds: number,
  locale: Locale
): string {
  if (minutes > 0) {
    return `${minutes} ${locale.minutes} ${
      seconds > 0 ? seconds + ' ' + locale.seconds : ''
    }`.trim()
  }
  return `${seconds} ${locale.seconds}`
}

export default function wordcount({
  locale: _locale,
  chineseReadingSpeed = 300,
  englishReadingSpeed = 200,
}: BytemdPluginWordcountOptions = {}): BytemdPlugin {
  const locale = { ...en, ..._locale } as Locale

  return {
    editorEffect({ editor, root }) {
      let originalContent: string | null = null
      let mutationObserver: MutationObserver | null = null

      const updateStatus = throttle(() => {
        const statusLeft = root.querySelector('.bytemd-status-left')
        if (!statusLeft) return

        if (originalContent === null) {
          originalContent = statusLeft.innerHTML
        }

        const value = editor.getValue()
        const counts = countWords(value)
        const readingTime = calculateReadingTime(
          counts.chineseChars,
          counts.englishWords,
          chineseReadingSpeed,
          englishReadingSpeed
        )
        const readingTimeStr = formatReadingTime(
          readingTime.minutes,
          readingTime.seconds,
          locale
        )

        statusLeft.innerHTML = `
          <span>
            ${locale.chineseChars}: <strong>${counts.chineseChars}</strong>
          </span>
          <span>
            ${locale.englishWords}: <strong>${counts.englishWords}</strong>
          </span>
          <span>
            ${locale.punctuations}: <strong>${counts.punctuations}</strong>
          </span>
          <span>
            ${locale.totalChars}: <strong>${counts.totalChars}</strong>
          </span>
          <span>
            ${locale.readingTime}: <strong>${readingTimeStr}</strong>
          </span>
        `
      }, 100)

      const tryInit = () => {
        const statusLeft = root.querySelector('.bytemd-status-left')
        if (statusLeft) {
          if (mutationObserver) {
            mutationObserver.disconnect()
            mutationObserver = null
          }
          updateStatus()
          return true
        }
        return false
      }

      if (!tryInit()) {
        mutationObserver = new MutationObserver(() => {
          tryInit()
        })

        mutationObserver.observe(root, {
          childList: true,
          subtree: true,
        })
      }

      editor.on('change', updateStatus)

      return () => {
        editor.off('change', updateStatus)
        mutationObserver?.disconnect()

        const statusLeft = root.querySelector('.bytemd-status-left')
        if (statusLeft && originalContent !== null) {
          statusLeft.innerHTML = originalContent
        }
      }
    },
  }
}
