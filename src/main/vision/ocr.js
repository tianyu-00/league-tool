import { createWorker } from 'tesseract.js'
import { normaliseName } from './match.js'

/** @typedef {import('./capture.js').Frame} Frame */
/** @typedef {import('./geometry.js').Region} Region */

/**
 * Tesseract language data for the League client's languages. Chinese names are the common case;
 * the rest follow the same path. Languages not listed are not supported.
 */
const LANGUAGES = /** @type {Record<string, string>} */ ({
  zh_CN: 'chi_sim',
  zh_TW: 'chi_tra',
  en_US: 'eng',
  en_GB: 'eng',
  en_AU: 'eng',
  ja_JP: 'jpn',
  ko_KR: 'kor',
})

/**
 * @param {string} locale  The client's locale, e.g. `zh_CN`.
 * @returns {string | null}
 */
export const ocrLanguage = (locale) => LANGUAGES[locale] ?? null

/**
 * Reads the augment names off the cards. The recogniser is limited to the characters that occur in
 * augment names, which is what makes rare characters come out right. The language data (a few MB)
 * is downloaded once, the first time it is needed, and kept in `cachePath`.
 *
 * @param {{ cachePath: string }} options
 */
export function createNameReader({ cachePath }) {
  /** @type {Promise<import('tesseract.js').Worker> | null} */
  let worker = null
  let preparedFor = ''

  return {
    /**
     * @param {string} language  Tesseract language code.
     * @param {string[]} names  Every augment name in that language.
     */
    async prepare(language, names) {
      const key = `${language}:${names.length}`
      if (worker && preparedFor === key) return
      await this.close()
      preparedFor = key
      const characters = [...new Set(names.flatMap((name) => [...normaliseName(name)]))].join('')
      worker = (async () => {
        const created = await createWorker(language, 1, { cachePath, logger: () => {} })
        await created.setParameters({
          tessedit_pageseg_mode: /** @type {any} */ ('7'), // one line of text
          tessedit_char_whitelist: characters,
        })
        return created
      })()
      // A failed start must not stay cached.
      worker.catch(() => {
        worker = null
        preparedFor = ''
      })
      await worker
    },

    /**
     * The text of each region, in order.
     *
     * @param {Frame} frame
     * @param {Region[]} regions
     * @returns {Promise<string[]>}
     */
    async read(frame, regions) {
      if (!worker) throw new Error('The name reader is not prepared')
      const ready = await worker
      const texts = []
      for (const region of regions) {
        const { data } = await ready.recognize(frame.cropPng(region))
        texts.push(data.text)
      }
      return texts
    },

    async close() {
      const current = worker
      worker = null
      preparedFor = ''
      if (current) await (await current.catch(() => null))?.terminate()
    },
  }
}

/** @typedef {ReturnType<typeof createNameReader>} NameReader */
