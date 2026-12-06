import { readFileSync } from 'node:fs'
import Papa from 'papaparse'
import { describe, expect, it } from 'vitest'
import {
  applySafeCsvCorrections,
  createSafeCsvCorrections,
} from '../correction/createSafeCsvCorrections'
import { validateCsvStructure } from './validateCsvStructure'
import { validateShopifyCsvHeaders } from '../validation/validateShopifyCsvHeaders'
import { validateShopifyCsvRows } from '../validation/validateShopifyCsvRows'
import { createCsvText } from '../export/createCsvText'

const fixturesUrl = new URL('./__fixtures__/', import.meta.url)

function parseCsv(csvText: string) {
  const result = Papa.parse<string[]>(csvText, {
    delimiter: ',',
    skipEmptyLines: 'greedy',
  })
  const [headers = [], ...rows] = result.data

  return {
    headers,
    rows,
    parseErrors: result.errors,
    structureIssues: validateCsvStructure(headers, rows),
  }
}

function readFixture(fileName: string) {
  return readFileSync(new URL(fileName, fixturesUrl), 'utf8')
}

function parseFixture(fileName: string) {
  return parseCsv(readFixture(fileName))
}

describe('Shopify CSV functional audit fixtures', () => {
  it('reads a fictional create-products file with variants and UTF-8 text', () => {
    const parsed = parseFixture('create-products.csv')

    expect(parsed.parseErrors).toEqual([])
    expect(parsed.structureIssues).toEqual([])
    expect(validateShopifyCsvHeaders(parsed.headers, 'create', parsed.rows))
      .toEqual([])
    expect(validateShopifyCsvRows(parsed.headers, parsed.rows)).toEqual([])
    expect(parsed.rows).toHaveLength(3)
    expect(parsed.rows[0][2]).toBe(
      'Algodón, suave.\r\nTono azul: edición ficticia.',
    )
    expect(parsed.rows[2][0]).toBe('Lámpara ámbar')
  })

  it('reads a fictional update file with complete variant options', () => {
    const parsed = parseFixture('update-products.csv')
    const headerIssues = validateShopifyCsvHeaders(
      parsed.headers,
      'update',
      parsed.rows,
    )

    expect(parsed.parseErrors).toEqual([])
    expect(parsed.structureIssues).toEqual([])
    expect(headerIssues.filter(({ severity }) => severity === 'error'))
      .toEqual([])
    expect(headerIssues).toContainEqual({
      code: 'variant-id-impact',
      header: 'Option1 value / Option2 value / Option3 value',
      severity: 'warning',
    })
    expect(headerIssues).not.toContainEqual(
      expect.objectContaining({ code: 'variant-data-dependency' }),
    )
    expect(validateShopifyCsvRows(parsed.headers, parsed.rows)).toEqual([])
  })

  it('reports repeated SKUs as CatalogFix recommendations, not Shopify errors', () => {
    const parsed = parseFixture('duplicate-skus.csv')

    expect(parsed.parseErrors).toEqual([])
    expect(validateShopifyCsvRows(parsed.headers, parsed.rows)).toEqual([
      {
        code: 'duplicate-sku',
        row: 3,
        firstRow: 2,
        value: 'CF-DUPLICADO',
        severity: 'recommendation',
      },
    ])
  })

  it('locates invalid fictional prices by CSV row', () => {
    const parsed = parseFixture('invalid-prices.csv')

    expect(validateShopifyCsvRows(parsed.headers, parsed.rows)).toEqual([
      {
        code: 'invalid-price',
        row: 2,
        column: 'Price',
        value: '$19.99',
        severity: 'error',
      },
      {
        code: 'invalid-price',
        row: 3,
        column: 'Price',
        value: 'gratis',
        severity: 'error',
      },
    ])
  })

  it('reports duplicate, blank, and misspelled required headers', () => {
    const parsed = parseFixture('invalid-headers.csv')

    expect(parsed.parseErrors).toEqual([])
    expect(parsed.structureIssues).toEqual([
      { code: 'duplicate-header', row: 1, column: 3, firstColumn: 2 },
      { code: 'blank-header', row: 1, column: 4 },
    ])
    expect(validateShopifyCsvHeaders(parsed.headers, 'create')).toContainEqual({
      code: 'missing-required-header',
      header: 'Title',
      severity: 'error',
    })
  })

  it('preserves unrelated UTF-8 content through safe corrections and CSV export', () => {
    const parsed = parseFixture('correction-preserves-data.csv')
    const originalDescription = parsed.rows[0][3]
    const corrections = createSafeCsvCorrections(parsed.headers, parsed.rows)

    expect(parsed.parseErrors).toEqual([])
    expect(corrections.map(({ column }) => column)).toEqual([
      'URL handle',
      'URL handle',
      'Price',
    ])

    const corrected = applySafeCsvCorrections(
      parsed.headers,
      parsed.rows,
      corrections,
    )
    expect(corrected.headers[0]).toBe('URL handle')
    expect(corrected.rows[0][0]).toBe('producto-prueba')
    expect(corrected.rows[0][2]).toBe('12.50')
    expect(corrected.rows[0][3]).toBe(originalDescription)
    expect(corrected.rows[0][1]).toBe('Café de prueba – Edición ñ')

    const exported = createCsvText(corrected.headers, corrected.rows)
    expect(exported.startsWith('\uFEFF')).toBe(true)
    expect(exported).toContain('\r\n')

    const reimported = parseCsv(exported)
    expect(reimported.parseErrors).toEqual([])
    expect(reimported.structureIssues).toEqual([])
    expect(reimported.headers).toEqual(corrected.headers)
    expect(reimported.rows).toEqual(corrected.rows)
  })
})
