import { describe, expect, it } from 'vitest'
import { validateShopifyCsvRows } from './validateShopifyCsvRows'

describe('validateShopifyCsvRows', () => {
  it('accepts documented values and blank optional cells', () => {
    expect(
      validateShopifyCsvRows(
        ['Price', 'Charge tax', 'URL handle'],
        [
          ['9.99', 'true', 'blue-shirt'],
          ['', '', ''],
        ],
      ),
    ).toEqual([])
  })

  it('reports invalid prices, statuses, booleans, and handles with row numbers', () => {
    expect(
      validateShopifyCsvRows(
        ['Price', 'Status', 'Charge tax', 'URL handle'],
        [['$9.99', 'available', 'yes', 'blue shirt']],
      ),
    ).toEqual([
      {
        code: 'invalid-price',
        row: 2,
        column: 'Price',
        value: '$9.99',
        severity: 'error',
      },
      { code: 'invalid-status', row: 2, value: 'available', severity: 'error' },
      {
        code: 'handle-contains-space',
        row: 2,
        value: 'blue shirt',
        severity: 'error',
      },
      {
        code: 'invalid-boolean',
        row: 2,
        column: 'Charge tax',
        value: 'yes',
        severity: 'error',
      },
    ])
  })

  it('validates regular and market-specific price columns and included booleans', () => {
    expect(
      validateShopifyCsvRows(
        [
          'Price',
          'Compare-at price',
          'Cost per item',
          'Price / South America',
          'Included / South America',
        ],
        [['$9.99', 'free', 'CAD 1', '1,25', 'yes']],
      ),
    ).toEqual([
      {
        code: 'invalid-price',
        row: 2,
        column: 'Price',
        value: '$9.99',
        severity: 'error',
      },
      {
        code: 'invalid-price',
        row: 2,
        column: 'Compare-at price',
        value: 'free',
        severity: 'error',
      },
      {
        code: 'invalid-price',
        row: 2,
        column: 'Cost per item',
        value: 'CAD 1',
        severity: 'error',
      },
      {
        code: 'invalid-price',
        row: 2,
        column: 'Price / South America',
        value: '1,25',
        severity: 'error',
      },
      {
        code: 'invalid-boolean',
        row: 2,
        column: 'Included / South America',
        value: 'yes',
        severity: 'error',
      },
    ])
  })

  it('requires Status on each product row but accepts blank variant continuations', () => {
    expect(
      validateShopifyCsvRows(
        ['URL handle', 'Status'],
        [
          ['shirt', 'active'],
          ['shirt', ''],
          ['hat', ''],
        ],
      ),
    ).toEqual([
      { code: 'missing-status', row: 4, severity: 'error' },
    ])
  })

  it('requires a title on each product row but accepts blank variant continuations', () => {
    expect(
      validateShopifyCsvRows(
        ['URL handle', 'Title'],
        [
          ['shirt', 'T-shirt'],
          ['shirt', ''],
          ['hat', ''],
        ],
      ),
    ).toEqual([
      { code: 'missing-title', row: 4, severity: 'error' },
    ])
  })

  it('requires a handle on rows containing non-default variant values', () => {
    expect(
      validateShopifyCsvRows(
        ['URL handle', 'Option1 value'],
        [
          ['shirt', 'Small'],
          ['', 'Large'],
          ['', 'Default Title'],
        ],
      ),
    ).toEqual([
      { code: 'missing-variant-handle', row: 3, severity: 'error' },
    ])
  })

  it('validates handle characters, option metafield links, and image filename suffixes', () => {
    expect(
      validateShopifyCsvRows(
        [
          'URL handle',
          'Option1 Linked To',
          'Product image URL',
          'Variant image URL',
        ],
        [[
          'shirt_1',
          'shopify.color-pattern',
          'https://cdn.example/shirt_small.jpg?width=100',
          'https://cdn.example/shirt_smallest.jpg',
        ]],
      ),
    ).toEqual([
      {
        code: 'invalid-handle-character',
        row: 2,
        value: 'shirt_1',
        severity: 'error',
      },
      {
        code: 'invalid-option-linked-to',
        row: 2,
        column: 'Option1 Linked To',
        value: 'shopify.color-pattern',
        severity: 'error',
      },
      {
        code: 'unsupported-image-suffix',
        row: 2,
        column: 'Product image URL',
        value: 'https://cdn.example/shirt_small.jpg?width=100',
        severity: 'error',
      },
    ])
  })

  it('requires packed dimensions as a complete set unless shipping is disabled', () => {
    expect(
      validateShopifyCsvRows(
        [
          'Requires shipping',
          'Packed product length',
          'Packed product width',
          'Packed product height',
          'Packed product dimension unit',
        ],
        [
          ['true', '30', '20', '3', 'cm'],
          ['true', '30', '', '', ''],
          ['false', '30', '', '', ''],
          ['true', '', '', '', ''],
        ],
      ),
    ).toEqual([
      {
        code: 'incomplete-packed-dimensions',
        row: 3,
        severity: 'error',
      },
    ])
  })

  it('validates documented weight and choice values', () => {
    expect(
      validateShopifyCsvRows(
        [
          'Weight value (grams)',
          'Weight unit for display',
          'Packed product length',
          'Packed product width',
          'Packed product height',
          'Packed product dimension unit',
          'Requires shipping',
          'Continue selling when out of stock',
        ],
        [['1.5', 'stone', '1', '2', '3', 'ft', 'true', 'always']],
      ),
    ).toEqual([
      {
        code: 'invalid-weight-value',
        row: 2,
        value: '1.5',
        severity: 'error',
      },
      {
        code: 'invalid-choice',
        row: 2,
        column: 'Weight unit for display',
        value: 'stone',
        allowedValues: ['g', 'kg', 'lb', 'oz'],
        severity: 'error',
      },
      {
        code: 'invalid-choice',
        row: 2,
        column: 'Packed product dimension unit',
        value: 'ft',
        allowedValues: ['cm', 'in'],
        severity: 'error',
      },
      {
        code: 'invalid-choice',
        row: 2,
        column: 'Continue selling when out of stock',
        value: 'always',
        allowedValues: ['deny', 'continue'],
        severity: 'error',
      },
    ])
  })

  it('enforces documented length and count limits without rejecting values at the limit', () => {
    const validRow = [
      'a'.repeat(512),
      'a'.repeat(70),
      'a'.repeat(320),
      'a'.repeat(255),
      new Array(250).fill('tag').join(','),
      new Array(20).fill('code').join(';'),
    ]
    expect(
      validateShopifyCsvRows(
        [
          'Image alt text',
          'SEO title',
          'SEO description',
          'Collection',
          'Tags',
          'Barcodes',
        ],
        [validRow],
      ),
    ).toEqual([])

    const issues = validateShopifyCsvRows(
      [
        'Image alt text',
        'SEO title',
        'SEO description',
        'Collection',
        'Tags',
        'Barcodes',
      ],
      [[
        'a'.repeat(513),
        'a'.repeat(71),
        'a'.repeat(321),
        'a'.repeat(256),
        new Array(251).fill('tag').join(','),
        new Array(21).fill('code').join(';'),
      ]],
    )

    expect(issues).toContainEqual({
      code: 'value-too-long',
      row: 2,
      column: 'Image alt text',
      length: 513,
      limit: 512,
      severity: 'error',
    })
    expect(issues).toContainEqual({
      code: 'value-too-long',
      row: 2,
      column: 'SEO title',
      length: 71,
      limit: 70,
      severity: 'error',
    })
    expect(issues).toContainEqual({
      code: 'value-too-long',
      row: 2,
      column: 'SEO description',
      length: 321,
      limit: 320,
      severity: 'error',
    })
    expect(issues).toContainEqual({
      code: 'value-too-long',
      row: 2,
      column: 'Collection',
      length: 256,
      limit: 255,
      severity: 'error',
    })
    expect(issues).toContainEqual({
      code: 'too-many-tags',
      row: 2,
      count: 251,
      severity: 'error',
    })
    expect(issues).toContainEqual({
      code: 'too-many-barcodes',
      row: 2,
      count: 21,
      severity: 'error',
    })
  })

  it('does not count escaped semicolons as barcode separators', () => {
    expect(
      validateShopifyCsvRows(
        ['Barcodes'],
        [['one\\;part;two']],
      ),
    ).toEqual([])
  })

  it('flags repeated non-empty SKUs as CatalogFix recommendations', () => {
    expect(
      validateShopifyCsvRows(
        ['SKU'],
        [['SKU-1'], [''], ['SKU-1']],
      ),
    ).toEqual([
      {
        code: 'duplicate-sku',
        row: 4,
        firstRow: 2,
        value: 'SKU-1',
        severity: 'recommendation',
      },
    ])
  })
})
