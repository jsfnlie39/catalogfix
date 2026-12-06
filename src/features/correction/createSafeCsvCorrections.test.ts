import { describe, expect, it } from 'vitest'
import {
  applySafeCsvCorrections,
  createSafeCsvCorrections,
} from './createSafeCsvCorrections'

describe('createSafeCsvCorrections', () => {
  it('trims headers and documented scalar fields, but preserves product text', () => {
    const headers = [' URL handle ', 'Price', 'Description']
    const rows = [[' product-1 ', ' 9.99 ', ' Keep this text ']]

    expect(createSafeCsvCorrections(headers, rows)).toEqual([
      {
        row: 1,
        rowIndex: null,
        column: 'URL handle',
        columnIndex: 0,
        before: ' URL handle ',
        after: 'URL handle',
      },
      {
        row: 2,
        rowIndex: 0,
        column: 'URL handle',
        columnIndex: 0,
        before: ' product-1 ',
        after: 'product-1',
      },
      {
        row: 2,
        rowIndex: 0,
        column: 'Price',
        columnIndex: 1,
        before: ' 9.99 ',
        after: '9.99',
      },
    ])
  })

  it('avoids suggestions when trimmed headers would be ambiguous', () => {
    expect(
      createSafeCsvCorrections(
        ['Price', ' Price '],
        [[' 9.99 ', ' 10.00 ']],
      ),
    ).toEqual([])
  })

  it('does not turn whitespace-only values into empty cells', () => {
    expect(
      createSafeCsvCorrections(['Inventory quantity'], [['   ']]),
    ).toEqual([])
  })
})

describe('applySafeCsvCorrections', () => {
  it('applies the previewed changes immutably', () => {
    const headers = [' Price ']
    const rows = [[' 9.99 ']]
    const corrections = createSafeCsvCorrections(headers, rows)

    expect(applySafeCsvCorrections(headers, rows, corrections)).toEqual({
      headers: ['Price'],
      rows: [['9.99']],
    })
    expect(headers).toEqual([' Price '])
    expect(rows).toEqual([[' 9.99 ']])
  })

  it('rejects a correction if its source value changed after preview', () => {
    const corrections = createSafeCsvCorrections(['Price'], [[' 9.99 ']])

    expect(() =>
      applySafeCsvCorrections(['Price'], [['10.00']], corrections),
    ).toThrow('Correction target changed after the preview.')
  })
})
