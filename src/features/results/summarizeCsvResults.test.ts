import { describe, expect, it } from 'vitest'
import { summarizeCsvResults } from './summarizeCsvResults'

describe('summarizeCsvResults', () => {
  it('counts unique affected rows and groups each kind of issue', () => {
    expect(
      summarizeCsvResults(
        3,
        [{ row: 1 }, { row: undefined }],
        [
          { code: 'blank-header', row: 1, column: 2 },
          {
            code: 'column-count',
            row: 2,
            actualColumns: 1,
            expectedColumns: 2,
          },
        ],
        [
          {
            code: 'missing-required-header',
            header: 'Title',
            severity: 'error',
          },
          {
            code: 'variant-data-dependency',
            header: 'Option1 name / Option1 value',
            severity: 'warning',
          },
        ],
        [
          {
            code: 'invalid-price',
            row: 2,
            column: 'Price',
            value: '$1',
            severity: 'error',
          },
          {
            code: 'duplicate-sku',
            row: 3,
            firstRow: 2,
            value: 'SKU-1',
            severity: 'recommendation',
          },
        ],
      ),
    ).toEqual({
      totalRows: 3,
      affectedRows: 2,
      rowsWithoutIssues: 1,
      errorCount: 4,
      warningCount: 1,
      recommendationCount: 3,
    })
  })

  it('does not count header-only issues as affected data rows', () => {
    expect(
      summarizeCsvResults(
        2,
        [],
        [{ code: 'duplicate-header', row: 1, column: 2, firstColumn: 1 }],
        [
          {
            code: 'missing-required-header',
            header: 'Title',
            severity: 'error',
          },
        ],
        [],
      ),
    ).toEqual({
      totalRows: 2,
      affectedRows: 0,
      rowsWithoutIssues: 2,
      errorCount: 1,
      warningCount: 0,
      recommendationCount: 1,
    })
  })
})
