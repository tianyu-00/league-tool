/**
 * Interface size. The renderer scales its root font size by this factor; everything is sized in
 * rem, so text, spacing and icons grow together. Main sizes the native title bar buttons to match.
 */
export const UI_SCALES = Object.freeze([
  { value: 0.9, label: 'Small (90%)' },
  { value: 1, label: 'Normal (100%)' },
  { value: 1.15, label: 'Large (115%)' },
  { value: 1.3, label: 'Larger (130%)' },
])

export const UI_SCALE_VALUES = Object.freeze(UI_SCALES.map((s) => s.value))
export const DEFAULT_UI_SCALE = 1.15

/**
 * Height in px of the native window-buttons area for a scale. The TitleBar component is 2.25rem
 * (36px at 100%) including its 1px bottom border; the native area stops 1px short so it does not
 * paint over that border.
 *
 * @param {number} scale
 */
export function titleBarHeight(scale) {
  return Math.round(36 * scale) - 1
}
