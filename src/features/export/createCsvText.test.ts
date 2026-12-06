import Papa from 'papaparse'
import { describe, expect, it } from 'vitest'
import { countFormulaCells, createCsvText } from './createCsvText'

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

  it('preserves formula-leading values by default and escapes them only when requested', () => {
    const headers = ['Title', 'Description', 'Notes']
    const rows = [
      ['=HYPERLINK("https://example.invalid","Open")', '+1+1', 'plain'],
      ['-1+2', '@SUM(A1:A2)', '\t=1+1'],
      ['\n=1+1', '＝1+1', '－1+1'],
    ]

    expect(countFormulaCells(headers, rows)).toBe(8)
    expect(
      Papa.parse<string[]>(createCsvText(headers, rows).slice(1), {
        delimiter: ',',
        skipEmptyLines: false,
      }).data,
    ).toEqual([headers, ...rows])

    const escaped = createCsvText(headers, rows, { escapeFormulae: true })
    expect(
      Papa.parse<string[]>(escaped.slice(1), {
        delimiter: ',',
        skipEmptyLines: false,
      }).data,
    ).toEqual([
      headers,
      [
        `'=HYPERLINK("https://example.invalid","Open")`,
        "'+1+1",
        'plain',
      ],
      ["'-1+2", "'@SUM(A1:A2)", "'\t=1+1"],
      ["'\n=1+1", "'＝1+1", "'－1+1"],
    ])
  })
})
