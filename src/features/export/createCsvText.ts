import Papa from 'papaparse'

export function createCsvText(headers: string[], rows: string[][]): string {
  const csv = Papa.unparse([headers, ...rows], {
    delimiter: ',',
    newline: '\r\n',
  })

  return `\uFEFF${csv}`
}
