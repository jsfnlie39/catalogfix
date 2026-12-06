import Papa from 'papaparse'
import { describe, expect, it } from 'vitest'
import { createCsvText } from './createCsvText'

describe('createCsvText', () => {
  it('exports UTF-8 CSV and preserves cells that require quoting', () => {
    const headers = ['Title', 'Description', 'Price']
    const rows = [
      ['Camiseta', 'Line one, line two\nLine three', '9.99'],
      ['Jacket', '"Quoted" text', ''],
    ]

    const csv = createCsvText(headers, rows)

    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv).toContain('\r\n')
    expect(
      Papa.parse<string[]>(csv.slice(1), {
        delimiter: ',',
        skipEmptyLines: false,
      }).data,
    ).toEqual([headers, ...rows])
  })
})
