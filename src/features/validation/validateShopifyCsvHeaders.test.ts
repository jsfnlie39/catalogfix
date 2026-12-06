import { describe, expect, it } from 'vitest'
import { validateShopifyCsvHeaders } from './validateShopifyCsvHeaders'

describe('validateShopifyCsvHeaders', () => {
  it('requires only Title when creating products', () => {
    expect(validateShopifyCsvHeaders(['SKU', 'Price'], 'create')).toEqual([
      {
        code: 'missing-required-header',
        header: 'Title',
        severity: 'error',
      },
    ])
    expect(validateShopifyCsvHeaders(['Title'], 'create')).toEqual([])
  })

  it('requires URL handle and Title when updating products', () => {
    expect(validateShopifyCsvHeaders([], 'update').map(({ header }) => header))
      .toEqual(['URL handle', 'Title'])
    expect(
      validateShopifyCsvHeaders(['URL handle', 'Title'], 'update'),
    ).toEqual([])
  })

  it('accepts the legacy Handle heading for product updates', () => {
    expect(validateShopifyCsvHeaders(['Handle', 'Title'], 'update')).toEqual([])
  })

  it('rejects a CSV that contains both legacy and current barcode columns', () => {
    expect(
      validateShopifyCsvHeaders(
        ['Title', 'Barcode', 'Barcodes'],
        'create',
      ),
    ).toContainEqual({
      code: 'conflicting-headers',
      header: 'Barcode / Barcodes',
      severity: 'error',
    })
  })

  it('accepts either barcode column when it appears by itself', () => {
    expect(
      validateShopifyCsvHeaders(['Title', 'Barcode'], 'create'),
    ).toEqual([])
    expect(
      validateShopifyCsvHeaders(['Title', 'Barcodes'], 'create'),
    ).toEqual([])
  })

  it('warns about variant data updates without both option columns', () => {
    const issues = validateShopifyCsvHeaders(
      ['URL handle', 'Title', 'SKU', 'Option1 name'],
      'update',
    )

    expect(issues).toContainEqual({
      code: 'variant-data-dependency',
      header: 'Option1 name / Option1 value',
      severity: 'warning',
    })
  })

  it('does not warn when both variant option columns are present', () => {
    const issues = validateShopifyCsvHeaders(
      ['URL handle', 'Title', 'SKU', 'Option1 name', 'Option1 value'],
      'update',
    )

    expect(issues).not.toContainEqual(
      expect.objectContaining({ code: 'variant-data-dependency' }),
    )
    expect(issues).toContainEqual({
      code: 'variant-id-impact',
      header: 'Option1 value / Option2 value / Option3 value',
      severity: 'warning',
    })
  })

  it('requires URL handle for new products with non-default option values', () => {
    expect(
      validateShopifyCsvHeaders(
        ['Title', 'Option1 name', 'Option1 value'],
        'create',
        [['T-shirt', 'Size', 'Small']],
      ),
    ).toContainEqual({
      code: 'missing-variant-handle',
      header: 'URL handle',
      severity: 'error',
    })
  })

  it('does not require a variant handle for a default single variant', () => {
    expect(
      validateShopifyCsvHeaders(
        ['Title', 'Option1 name', 'Option1 value'],
        'create',
        [['T-shirt', 'Title', 'Default Title']],
      ),
    ).toEqual([])
  })

  it("rejects option columns beyond Shopify's documented three-option maximum", () => {
    expect(
      validateShopifyCsvHeaders(
        ['Title', 'Option1 name', 'Option3 value', 'Option4 name'],
        'create',
      ),
    ).toContainEqual({
      code: 'too-many-product-options',
      header: 'Option4+',
      severity: 'error',
    })
  })
})
