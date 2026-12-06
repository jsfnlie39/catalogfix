import { describe, expect, it } from 'vitest'
import { applyCsvRowEdit } from './applyCsvRowEdit'

describe('applyCsvRowEdit', () => {
  it('updates only the selected row without mutating the source rows', () => {
    const rows = [
      ['shirt', 'Shirt'],
      ['hat', 'Hat'],
    ]

    const updatedRows = applyCsvRowEdit(rows, 1, ['hat', 'Wide-brim hat'])

    expect(updatedRows).toEqual([
      ['shirt', 'Shirt'],
      ['hat', 'Wide-brim hat'],
    ])
    expect(rows[1]).toEqual(['hat', 'Hat'])
  })

  it('rejects row edits that could change the CSV column layout', () => {
    expect(() => applyCsvRowEdit([['a', 'b']], 0, ['a'])).toThrow(
      'The edited row must preserve its column count.',
    )
  })
})
