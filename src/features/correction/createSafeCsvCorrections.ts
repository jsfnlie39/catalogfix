export type SafeCsvCorrection = {
  row: number
  rowIndex: number | null
  column: string
  columnIndex: number
  before: string
  after: string
}

const SAFE_VALUE_HEADERS = new Set([
  'url handle',
  'handle',
  'status',
  'price',
  'published on online store',
  'charge tax',
  'requires shipping',
  'gift card',
  'weight value (grams)',
  'inventory quantity',
  'image position',
  'packed product length',
  'packed product width',
  'packed product height',
  'packed product dimension unit',
])

export function createSafeCsvCorrections(
  headers: string[],
  rows: string[][],
): SafeCsvCorrection[] {
  const normalizedHeaders = headers.map((header) =>
    header.trim().toLocaleLowerCase(),
  )
  const nonEmptyHeaders = normalizedHeaders.filter(Boolean)
  if (new Set(nonEmptyHeaders).size !== nonEmptyHeaders.length) return []

  const corrections: SafeCsvCorrection[] = []

  headers.forEach((header, columnIndex) => {
    const trimmedHeader = header.trim()
    if (trimmedHeader && trimmedHeader !== header) {
      corrections.push({
        row: 1,
        rowIndex: null,
        column: trimmedHeader,
        columnIndex,
        before: header,
        after: trimmedHeader,
      })
    }
  })

  const safeColumnIndexes = normalizedHeaders.flatMap((header, index) =>
    SAFE_VALUE_HEADERS.has(header) ? [index] : [],
  )

  rows.forEach((row, rowIndex) => {
    safeColumnIndexes.forEach((columnIndex) => {
      const before = row[columnIndex] ?? ''
      const after = before.trim()
      if (before !== after && after !== '') {
        corrections.push({
          row: rowIndex + 2,
          rowIndex,
          column:
            headers[columnIndex].trim() || `Column ${columnIndex + 1}`,
          columnIndex,
          before,
          after,
        })
      }
    })
  })

  return corrections
}

export function applySafeCsvCorrections(
  headers: string[],
  rows: string[][],
  corrections: SafeCsvCorrection[],
): { headers: string[]; rows: string[][] } {
  const updatedHeaders = [...headers]
  const updatedRows = rows.map((row) => [...row])

  corrections.forEach((correction) => {
    const target =
      correction.rowIndex === null
        ? updatedHeaders
        : updatedRows[correction.rowIndex]

    if (
      !target ||
      !Number.isInteger(correction.columnIndex) ||
      correction.columnIndex < 0 ||
      correction.columnIndex >= target.length
    ) {
      throw new RangeError('Correction target is out of bounds.')
    }

    if (target[correction.columnIndex] !== correction.before) {
      throw new Error('Correction target changed after the preview.')
    }

    target[correction.columnIndex] = correction.after
  })

  return { headers: updatedHeaders, rows: updatedRows }
}
