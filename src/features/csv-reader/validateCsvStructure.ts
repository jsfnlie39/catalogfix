export type CsvStructureIssue =
  | { code: 'blank-header'; row: 1; column: number }
  | {
      code: 'duplicate-header'
      row: 1
      column: number
      firstColumn: number
    }
  | {
      code: 'column-count'
      row: number
      actualColumns: number
      expectedColumns: number
    }

export function validateCsvStructure(
  headers: string[],
  rows: string[][],
): CsvStructureIssue[] {
  const issues: CsvStructureIssue[] = []
  const firstHeaderColumns = new Map<string, number>()

  headers.forEach((header, index) => {
    const column = index + 1
    const normalizedHeader = header.trim().toLocaleLowerCase()

    if (!normalizedHeader) {
      issues.push({
        code: 'blank-header',
        row: 1,
        column,
      })
      return
    }

    const firstColumn = firstHeaderColumns.get(normalizedHeader)
    if (firstColumn !== undefined) {
      issues.push({
        code: 'duplicate-header',
        row: 1,
        column,
        firstColumn,
      })
      return
    }

    firstHeaderColumns.set(normalizedHeader, column)
  })

  rows.forEach((row, index) => {
    if (row.length !== headers.length) {
      issues.push({
        code: 'column-count',
        row: index + 2,
        actualColumns: row.length,
        expectedColumns: headers.length,
      })
    }
  })

  return issues
}
