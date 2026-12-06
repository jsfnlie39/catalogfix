export type ShopifyCsvRowIssue =
  | {
      code: 'missing-title'
      row: number
      severity: 'error'
    }
  | {
      code: 'invalid-price'
      row: number
      column: string
      value: string
      severity: 'error'
    }
  | {
      code: 'invalid-status'
      row: number
      value: string
      severity: 'error'
    }
  | {
      code: 'missing-status'
      row: number
      severity: 'error'
    }
  | {
      code: 'missing-variant-handle'
      row: number
      severity: 'error'
    }
  | {
      code: 'invalid-boolean'
      row: number
      column: string
      value: string
      severity: 'error'
    }
  | {
      code: 'invalid-weight-value'
      row: number
      value: string
      severity: 'error'
    }
  | {
      code: 'invalid-choice'
      row: number
      column: string
      value: string
      allowedValues: string[]
      severity: 'error'
    }
  | {
      code: 'value-too-long'
      row: number
      column: string
      length: number
      limit: number
      severity: 'error'
    }
  | {
      code: 'too-many-tags'
      row: number
      count: number
      severity: 'error'
    }
  | {
      code: 'too-many-barcodes'
      row: number
      count: number
      severity: 'error'
    }
  | {
      code: 'incomplete-packed-dimensions'
      row: number
      severity: 'error'
    }
  | {
      code: 'handle-contains-space'
      row: number
      value: string
      severity: 'error'
    }
  | {
      code: 'invalid-handle-character'
      row: number
      value: string
      severity: 'error'
    }
  | {
      code: 'invalid-option-linked-to'
      row: number
      column: string
      value: string
      severity: 'error'
    }
  | {
      code: 'unsupported-image-suffix'
      row: number
      column: string
      value: string
      severity: 'error'
    }
  | {
      code: 'duplicate-sku'
      row: number
      firstRow: number
      value: string
      severity: 'recommendation'
    }

const BOOLEAN_COLUMNS = [
  'Published on online store',
  'Charge tax',
  'Requires shipping',
  'Gift card',
]
const PACKED_DIMENSION_COLUMNS = [
  'Packed product length',
  'Packed product width',
  'Packed product height',
  'Packed product dimension unit',
]
const LIMITED_TEXT_COLUMNS = [
  { name: 'Image alt text', limit: 512 },
  { name: 'SEO title', limit: 70 },
  { name: 'SEO description', limit: 320 },
  { name: 'Collection', limit: 255 },
]
const IMAGE_URL_COLUMNS = ['Product image URL', 'Variant image URL']
const OPTION_LINKED_TO_COLUMNS = [
  'Option1 LinkedTo',
  'Option2 LinkedTo',
  'Option3 LinkedTo',
]
const VALID_STATUSES = new Set(['active', 'draft', 'archived'])
const VALID_BOOLEAN_VALUES = new Set(['true', 'false'])
const VALID_WEIGHT_UNITS = ['g', 'kg', 'lb', 'oz']
const VALID_DIMENSION_UNITS = ['cm', 'in']
const VALID_CONTINUE_SELLING_VALUES = ['deny', 'continue']
const PRICE_PATTERN = /^-?\d+(?:\.\d+)?$/
const PRICE_HEADER_PATTERN =
  /^(?:price(?: \/ .+)?|compare(?:-at| at) price(?: \/ .+)?|cost per item)$/
const INTEGER_PATTERN = /^\d+$/

function countUnescapedSeparators(value: string, separator: string) {
  let count = value.trim() ? 1 : 0

  for (let index = 0; index < value.length; index += 1) {
    if (value[index] === '\\') {
      index += 1
    } else if (value[index] === separator) {
      count += 1
    }
  }

  return count
}

export function validateShopifyCsvRows(
  headers: string[],
  rows: string[][],
): ShopifyCsvRowIssue[] {
  const normalizedHeaders = headers.map((header) =>
    header.trim().toLocaleLowerCase(),
  )
  const findColumn = (...names: string[]) =>
    normalizedHeaders.findIndex((header) => names.includes(header))
  const titleColumn = findColumn('title')
  const priceColumns = normalizedHeaders.flatMap((header, index) =>
    PRICE_HEADER_PATTERN.test(header)
      ? [{ index, name: headers[index].trim() }]
      : [],
  )
  const statusColumn = findColumn('status')
  const handleColumn = findColumn('url handle', 'handle')
  const optionValueColumns = [
    'option1 value',
    'option2 value',
    'option3 value',
  ].flatMap((name) => {
    const index = findColumn(name)
    return index < 0 ? [] : [index]
  })
  const skuColumn = findColumn('sku')
  const weightColumn = findColumn('weight value (grams)')
  const weightUnitColumn = findColumn('weight unit for display')
  const continueSellingColumn = findColumn(
    'continue selling when out of stock',
  )
  const requiresShippingColumn = findColumn('requires shipping')
  const packedDimensionUnitColumn = findColumn(
    'packed product dimension unit',
  )
  const tagsColumn = findColumn('tags')
  const barcodeColumn = findColumn('barcodes', 'barcode')
  const limitedTextColumns = LIMITED_TEXT_COLUMNS.flatMap(
    ({ name, limit }) => {
      const index = findColumn(name.toLocaleLowerCase())
      return index < 0 ? [] : [{ index, name, limit }]
    },
  )
  const imageUrlColumns = IMAGE_URL_COLUMNS.flatMap((name) => {
    const index = findColumn(name.toLocaleLowerCase())
    return index < 0 ? [] : [{ index, name }]
  })
  const optionLinkedToColumns = OPTION_LINKED_TO_COLUMNS.flatMap((name) => {
    const variants = [
      name.toLocaleLowerCase(),
      name.toLocaleLowerCase().replace('linkedto', 'linked to'),
    ]
    const index = normalizedHeaders.findIndex((header) =>
      variants.includes(header),
    )
    return index < 0
      ? []
      : [{ index, name: name.replace('LinkedTo', 'Linked To') }]
  })
  const packedDimensionColumns = PACKED_DIMENSION_COLUMNS.map((name) =>
    findColumn(name.toLocaleLowerCase()),
  )
  const booleanColumns = normalizedHeaders.flatMap((header, index) => {
    const name = BOOLEAN_COLUMNS.find(
      (column) => column.toLocaleLowerCase() === header,
    )
    if (name) return [{ index, name }]
    return header.startsWith('included / ')
      ? [{ index, name: headers[index].trim() }]
      : []
  })
  const firstSkuRows = new Map<string, number>()
  const seenHandles = new Set<string>()
  const issues: ShopifyCsvRowIssue[] = []

  rows.forEach((row, rowIndex) => {
    const rowNumber = rowIndex + 2
    const handle =
      handleColumn < 0 ? '' : (row[handleColumn] ?? '').trim()
    const normalizedHandle = handle.toLocaleLowerCase()
    const isFirstProductRow =
      !normalizedHandle || !seenHandles.has(normalizedHandle)
    if (normalizedHandle) seenHandles.add(normalizedHandle)

    const hasVariantValue = optionValueColumns.some((index) => {
      const value = (row[index] ?? '').trim().toLocaleLowerCase()
      return value !== '' && value !== 'default title'
    })
    if (handleColumn >= 0 && !normalizedHandle && hasVariantValue) {
      issues.push({
        code: 'missing-variant-handle',
        row: rowNumber,
        severity: 'error',
      })
    }

    const title = titleColumn < 0 ? '' : (row[titleColumn] ?? '').trim()
    if (titleColumn >= 0 && isFirstProductRow && !title) {
      issues.push({
        code: 'missing-title',
        row: rowNumber,
        severity: 'error',
      })
    }

    limitedTextColumns.forEach(({ index, name, limit }) => {
      const value = row[index] ?? ''
      const length = Array.from(value).length
      if (length > limit) {
        issues.push({
          code: 'value-too-long',
          row: rowNumber,
          column: name,
          length,
          limit,
          severity: 'error',
        })
      }
    })

    priceColumns.forEach(({ index, name }) => {
      const price = (row[index] ?? '').trim()
      if (price && !PRICE_PATTERN.test(price)) {
        issues.push({
          code: 'invalid-price',
          row: rowNumber,
          column: name,
          value: price,
          severity: 'error',
        })
      }
    })

    if (statusColumn >= 0) {
      const statusValue = row[statusColumn] ?? ''
      const status = statusValue.trim().toLocaleLowerCase()
      if (!status && isFirstProductRow) {
        issues.push({
          code: 'missing-status',
          row: rowNumber,
          severity: 'error',
        })
      } else if (status && !VALID_STATUSES.has(status)) {
        issues.push({
          code: 'invalid-status',
          row: rowNumber,
          value: statusValue,
          severity: 'error',
        })
      }
    }

    const rawHandle = handleColumn < 0 ? '' : (row[handleColumn] ?? '')
    if (rawHandle.includes(' ')) {
      issues.push({
        code: 'handle-contains-space',
        row: rowNumber,
        value: rawHandle,
        severity: 'error',
      })
    } else if (
      rawHandle &&
      Array.from(rawHandle).some(
        (character) => !/^[\p{L}\p{N}-]$/u.test(character),
      )
    ) {
      issues.push({
        code: 'invalid-handle-character',
        row: rowNumber,
        value: rawHandle,
        severity: 'error',
      })
    }

    optionLinkedToColumns.forEach(({ index, name }) => {
      const value = (row[index] ?? '').trim()
      if (
        value &&
        !value.toLocaleLowerCase().startsWith('product.metafields.shopify.')
      ) {
        issues.push({
          code: 'invalid-option-linked-to',
          row: rowNumber,
          column: name,
          value,
          severity: 'error',
        })
      }
    })

    imageUrlColumns.forEach(({ index, name }) => {
      const value = row[index] ?? ''
      const imageName =
        value.trim().split(/[?#]/, 1)[0].split('/').pop() ?? ''
      if (/(?:_thumb|_small|_medium)(?:\.[^.]+)?$/i.test(imageName)) {
        issues.push({
          code: 'unsupported-image-suffix',
          row: rowNumber,
          column: name,
          value,
          severity: 'error',
        })
      }
    })

    const requiresShipping =
      requiresShippingColumn < 0
        ? ''
        : (row[requiresShippingColumn] ?? '').trim().toLocaleLowerCase()
    const packedDimensionValues = packedDimensionColumns.map((index) =>
      index < 0 ? '' : (row[index] ?? '').trim(),
    )
    if (
      requiresShipping !== 'false' &&
      packedDimensionValues.some(Boolean) &&
      !packedDimensionValues.every(Boolean)
    ) {
      issues.push({
        code: 'incomplete-packed-dimensions',
        row: rowNumber,
        severity: 'error',
      })
    }

    const weight = weightColumn < 0 ? '' : (row[weightColumn] ?? '').trim()
    if (weight && !INTEGER_PATTERN.test(weight)) {
      issues.push({
        code: 'invalid-weight-value',
        row: rowNumber,
        value: weight,
        severity: 'error',
      })
    }

    const weightUnit =
      weightUnitColumn < 0
        ? ''
        : (row[weightUnitColumn] ?? '').trim().toLocaleLowerCase()
    if (weightUnit && !VALID_WEIGHT_UNITS.includes(weightUnit)) {
      issues.push({
        code: 'invalid-choice',
        row: rowNumber,
        column: 'Weight unit for display',
        value: row[weightUnitColumn],
        allowedValues: VALID_WEIGHT_UNITS,
        severity: 'error',
      })
    }

    const packedDimensionUnit =
      packedDimensionUnitColumn < 0
        ? ''
        : (row[packedDimensionUnitColumn] ?? '').trim().toLocaleLowerCase()
    if (
      requiresShipping !== 'false' &&
      packedDimensionUnit &&
      !VALID_DIMENSION_UNITS.includes(packedDimensionUnit)
    ) {
      issues.push({
        code: 'invalid-choice',
        row: rowNumber,
        column: 'Packed product dimension unit',
        value: row[packedDimensionUnitColumn],
        allowedValues: VALID_DIMENSION_UNITS,
        severity: 'error',
      })
    }

    const continueSelling =
      continueSellingColumn < 0
        ? ''
        : (row[continueSellingColumn] ?? '').trim().toLocaleLowerCase()
    if (
      continueSelling &&
      !VALID_CONTINUE_SELLING_VALUES.includes(continueSelling)
    ) {
      issues.push({
        code: 'invalid-choice',
        row: rowNumber,
        column: 'Continue selling when out of stock',
        value: row[continueSellingColumn],
        allowedValues: VALID_CONTINUE_SELLING_VALUES,
        severity: 'error',
      })
    }

    if (tagsColumn >= 0) {
      const tags = (row[tagsColumn] ?? '')
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean)
      if (tags.length > 250) {
        issues.push({
          code: 'too-many-tags',
          row: rowNumber,
          count: tags.length,
          severity: 'error',
        })
      }
    }

    if (barcodeColumn >= 0) {
      const barcodeCount = countUnescapedSeparators(
        row[barcodeColumn] ?? '',
        ';',
      )
      if (barcodeCount > 20) {
        issues.push({
          code: 'too-many-barcodes',
          row: rowNumber,
          count: barcodeCount,
          severity: 'error',
        })
      }
    }

    booleanColumns.forEach(({ index, name }) => {
      const value = (row[index] ?? '').trim()
      if (
        value &&
        !VALID_BOOLEAN_VALUES.has(value.toLocaleLowerCase())
      ) {
        issues.push({
          code: 'invalid-boolean',
          row: rowNumber,
          column: name,
          value,
          severity: 'error',
        })
      }
    })

    if (skuColumn >= 0) {
      const sku = (row[skuColumn] ?? '').trim()
      if (sku) {
        const firstRow = firstSkuRows.get(sku)
        if (firstRow === undefined) {
          firstSkuRows.set(sku, rowNumber)
        } else {
          issues.push({
            code: 'duplicate-sku',
            row: rowNumber,
            firstRow,
            value: sku,
            severity: 'recommendation',
          })
        }
      }
    }
  })

  return issues
}
