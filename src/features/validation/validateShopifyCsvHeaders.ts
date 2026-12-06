export type ShopifyCsvImportMode = 'create' | 'update'

export type ShopifyCsvHeaderIssue =
  | {
      code: 'missing-required-header'
      header: string
      severity: 'error'
    }
  | {
      code: 'conflicting-headers'
      header: string
      severity: 'error'
    }
  | {
      code: 'variant-data-dependency'
      header: string
      severity: 'warning'
    }
  | {
      code: 'missing-variant-handle'
      header: string
      severity: 'error'
    }
  | {
      code: 'variant-id-impact'
      header: string
      severity: 'warning'
    }
  | {
      code: 'too-many-product-options'
      header: string
      severity: 'error'
    }

const REQUIRED_HEADERS: Record<ShopifyCsvImportMode, string[]> = {
  create: ['Title'],
  update: ['URL handle', 'Title'],
}

const HEADER_ALIASES: Record<string, string[]> = {
  'url handle': ['handle'],
}

export function validateShopifyCsvHeaders(
  headers: string[],
  mode: ShopifyCsvImportMode,
  rows: string[][] = [],
): ShopifyCsvHeaderIssue[] {
  const presentHeaders = new Set(
    headers.map((header) => header.trim().toLocaleLowerCase()),
  )
  const hasOptionBeyondLimit = headers.some((header) => {
    const match = header
      .trim()
      .toLocaleLowerCase()
      .match(/^option(\d+)\s+(?:name|value|linked\s*to|linkedto)$/)
    return match !== null && Number(match[1]) > 3
  })

  const issues = REQUIRED_HEADERS[mode]
    .filter((header) => {
      const normalizedHeader = header.toLocaleLowerCase()
      const aliases = HEADER_ALIASES[normalizedHeader] ?? []
      return ![normalizedHeader, ...aliases].some((candidate) =>
        presentHeaders.has(candidate),
      )
    })
    .map((header): ShopifyCsvHeaderIssue => ({
      code: 'missing-required-header',
      header,
      severity: 'error',
    }))

  if (hasOptionBeyondLimit) {
    issues.push({
      code: 'too-many-product-options',
      header: 'Option4+',
      severity: 'error',
    })
  }

  if (
    presentHeaders.has('barcode') &&
    presentHeaders.has('barcodes')
  ) {
    issues.push({
      code: 'conflicting-headers',
      header: 'Barcode / Barcodes',
      severity: 'error',
    })
  }

  const optionValueColumnIndexes = [
    'option1 value',
    'option2 value',
    'option3 value',
  ].flatMap((name) => {
    const index = headers.findIndex(
      (header) => header.trim().toLocaleLowerCase() === name,
    )
    return index < 0 ? [] : [index]
  })
  const hasVariantValues = optionValueColumnIndexes.some((columnIndex) =>
    rows.some((row) => {
      const value = (row[columnIndex] ?? '').trim().toLocaleLowerCase()
      return value !== '' && value !== 'default title'
    }),
  )
  const hasHandleHeader = ['url handle', 'handle'].some((header) =>
    presentHeaders.has(header),
  )

  if (mode === 'create' && hasVariantValues && !hasHandleHeader) {
    issues.push({
      code: 'missing-variant-handle',
      header: 'URL handle',
      severity: 'error',
    })
  }

  if (mode === 'update' && optionValueColumnIndexes.length > 0) {
    issues.push({
      code: 'variant-id-impact',
      header: 'Option1 value / Option2 value / Option3 value',
      severity: 'warning',
    })
  }

  const updatesVariantData =
    mode === 'update' &&
    (presentHeaders.has('sku') ||
      presentHeaders.has('weight value (grams)'))
  const includesOption1Name = presentHeaders.has('option1 name')
  const includesOption1Value = presentHeaders.has('option1 value')

  if (
    updatesVariantData &&
    (!includesOption1Name || !includesOption1Value)
  ) {
    issues.push({
      code: 'variant-data-dependency',
      header: 'Option1 name / Option1 value',
      severity: 'warning',
    })
  }

  return issues
}
