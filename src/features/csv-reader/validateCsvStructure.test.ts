import { describe, expect, it } from 'vitest'
import { validateCsvStructure } from './validateCsvStructure'

describe('validateCsvStructure', () => {
  it('returns no issues for a consistent CSV structure', () => {
    expect(
      validateCsvStructure(['Handle', 'Title'], [['item-1', 'Item']]),
    ).toEqual([])
  })

  it('reports blank and duplicate headers with their column locations', () => {
    const issues = validateCsvStructure(
      ['Handle', '', ' handle '],
      [['item-1', '', 'duplicate']],
    )

    expect(issues).toEqual([
      {
        code: 'blank-header',
        row: 1,
        column: 2,
      },
      {
        code: 'duplicate-header',
        row: 1,
        column: 3,
        firstColumn: 1,
      },
    ])
  })

  it('reports rows that have too few or too many columns', () => {
    const issues = validateCsvStructure(
      ['Handle', 'Title'],
      [['item-1'], ['item-2', 'Item', 'extra']],
    )

    expect(issues.map(({ code, row }) => ({ code, row }))).toEqual([
      { code: 'column-count', row: 2 },
      { code: 'column-count', row: 3 },
    ])
  })
})
