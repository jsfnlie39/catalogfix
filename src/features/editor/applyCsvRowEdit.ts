export function applyCsvRowEdit(
  rows: string[][],
  rowIndex: number,
  updatedRow: string[],
): string[][] {
  if (!Number.isInteger(rowIndex) || rowIndex < 0 || rowIndex >= rows.length) {
    throw new RangeError(`Row index ${rowIndex} is out of bounds.`)
  }

  if (updatedRow.length !== rows[rowIndex].length) {
    throw new RangeError('The edited row must preserve its column count.')
  }

  return rows.map((row, index) =>
    index === rowIndex ? [...updatedRow] : row,
  )
}
