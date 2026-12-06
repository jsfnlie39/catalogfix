import type { CsvStructureIssue } from '../csv-reader/validateCsvStructure'
import type { ShopifyCsvHeaderIssue } from '../validation/validateShopifyCsvHeaders'
import type { ShopifyCsvRowIssue } from '../validation/validateShopifyCsvRows'

export type CsvResultsSummary = {
  totalRows: number
  affectedRows: number
  rowsWithoutIssues: number
  errorCount: number
  warningCount: number
  recommendationCount: number
}

export function summarizeCsvResults(
  totalRows: number,
  parseErrors: { row?: number }[],
  structureIssues: CsvStructureIssue[],
  headerIssues: ShopifyCsvHeaderIssue[],
  rowIssues: ShopifyCsvRowIssue[],
): CsvResultsSummary {
  const affectedRowNumbers = new Set<number>()

  structureIssues.forEach((issue) => {
    if (issue.row > 1) affectedRowNumbers.add(issue.row)
  })

  rowIssues.forEach((issue) => {
    if (issue.row > 1) affectedRowNumbers.add(issue.row)
  })

  parseErrors.forEach((issue) => {
    if (issue.row !== undefined && issue.row > 0) {
      affectedRowNumbers.add(issue.row + 1)
    }
  })

  const headerErrors = headerIssues.filter(
    (issue) => issue.severity === 'error',
  ).length
  const rowErrors = rowIssues.filter(
    (issue) => issue.severity === 'error',
  ).length
  const warningCount = headerIssues.filter(
    (issue) => issue.severity === 'warning',
  ).length
  const recommendationCount =
    structureIssues.length +
    rowIssues.filter((issue) => issue.severity === 'recommendation').length

  return {
    totalRows,
    affectedRows: affectedRowNumbers.size,
    rowsWithoutIssues: Math.max(0, totalRows - affectedRowNumbers.size),
    errorCount: parseErrors.length + headerErrors + rowErrors,
    warningCount,
    recommendationCount,
  }
}
