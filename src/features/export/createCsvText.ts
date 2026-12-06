import Papa from 'papaparse'

const FORMULA_START_PATTERN = /^[=+\-@\t\r\n＝＋－＠]/u

export function countFormulaCells(headers: string[], rows: string[][]) {
  return [headers, ...rows].reduce(
    (count, row) =>
      count + row.filter((value) => FORMULA_START_PATTERN.test(value)).length,
    0,
  )
}

export function createCsvText(
  headers: string[],
  rows: string[][],
  options: { escapeFormulae?: boolean } = {},
): string {
  const csv = Papa.unparse([headers, ...rows], {
    delimiter: ',',
    newline: '\r\n',
    escapeFormulae: options.escapeFormulae
      ? FORMULA_START_PATTERN
      : false,
  })

  return `\uFEFF${csv}`
}
