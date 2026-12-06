// @vitest-environment jsdom

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from './i18n'
import App from './App'

beforeEach(async () => {
  localStorage.clear()
  await i18n.changeLanguage('es')
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('App', () => {
  it('reads a CSV file locally and renders its rows', async () => {
    const user = userEvent.setup()
    render(<App />)
    const file = new File(
      ['Title,URL handle,Price\nShirt,shirt,9.99'],
      'products.csv',
      { type: 'text/csv' },
    )

    await user.upload(screen.getByLabelText('Seleccionar archivo CSV'), file)

    expect(await screen.findByText('products.csv')).toBeTruthy()
    expect(screen.getByRole('row', { name: /Shirt/ })).toBeTruthy()
    expect(
      screen.getByRole('region', { name: 'Resumen de resultados del CSV' }),
    ).toBeTruthy()
    expect(screen.getByText('Filas sin incidencias detectadas')).toBeTruthy()
  })

  it('imports a fictional Shopify update CSV and reports variant impact as a warning', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(
      screen.getByRole('radio', {
        name: /Actualizar productos existentes/,
      }),
    )
    const csv = readFileSync(
      resolve(
        process.cwd(),
        'src',
        'features',
        'csv-reader',
        '__fixtures__',
        'update-products.csv',
      ),
      'utf8',
    )
    const file = new File([csv], 'fictional-update.csv', {
      type: 'text/csv',
    })

    await user.upload(screen.getByLabelText('Seleccionar archivo CSV'), file)

    expect(await screen.findByText('fictional-update.csv')).toBeTruthy()
    expect(
      screen.getByRole('status', { name: 'Advertencias de Shopify' }),
    ).toBeTruthy()
    expect(
      screen.queryByRole('alert', { name: 'Problemas con columnas de Shopify' }),
    ).toBeNull()
    expect(screen.getByRole('row', { name: /CF-ABRIGO-AZUL/ })).toBeTruthy()
  })

  it('asks before exporting formula-leading CSV values', async () => {
    const user = userEvent.setup()
    render(<App />)
    const file = new File(
      ['Title,URL handle,Description\nTest product,test-product,=1+1'],
      'formula-check.csv',
      { type: 'text/csv' },
    )
    await user.upload(screen.getByLabelText('Seleccionar archivo CSV'), file)
    await screen.findByText('formula-check.csv')

    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click')
    const table = screen.getByRole('table')
    const originalTableText = table.textContent

    await user.click(screen.getByRole('button', { name: 'Descargar CSV' }))

    expect(
      screen.getByRole('alert', { name: 'Posibles fórmulas en el CSV' }),
    ).toBeTruthy()
    expect(
      screen.getByRole('button', { name: 'Descargar sin cambios' }),
    ).toBeTruthy()
    expect(
      screen.getByRole('button', {
        name: 'Descargar copia con fórmulas escapadas',
      }),
    ).toBeTruthy()
    expect(anchorClick).not.toHaveBeenCalled()
    expect(table.textContent).toBe(originalTableText)
  })

  it('previews safe corrections and applies them only after confirmation', async () => {
    const user = userEvent.setup()
    render(<App />)
    const file = new File(
      [
        ' URL handle ,Title,Price,Description\n product-1 ,Shirt, 9.99 , Keep this text ',
      ],
      'padded-products.csv',
      { type: 'text/csv' },
    )

    await user.upload(screen.getByLabelText('Seleccionar archivo CSV'), file)
    await screen.findByText('padded-products.csv')

    const table = screen.getByRole('table')
    const beforePreview = table.textContent
    await user.click(screen.getByRole('button', { name: 'Revisar cambios' }))

    expect(
      screen.getByText('Vista previa; nada cambia hasta confirmar'),
    ).toBeTruthy()
    expect(table.textContent).toBe(beforePreview)

    await user.click(
      screen.getByRole('button', { name: 'Confirmar 3 cambios' }),
    )

    await waitFor(() => {
      expect(table.textContent).toContain('product-1')
      expect(table.textContent).toContain('9.99')
    })
    expect(table.textContent).toContain(' Keep this text ')
    expect(table.textContent).not.toContain(' URL handle ')
  })

  it('lets users edit a row and navigate to the final page', async () => {
    const user = userEvent.setup()
    render(<App />)
    const rows = Array.from({ length: 26 }, (_, index) =>
      `product-${index + 1},Product ${index + 1}`,
    )
    const file = new File(
      [`URL handle,Title\n${rows.join('\n')}`],
      'many-products.csv',
      { type: 'text/csv' },
    )

    await user.upload(screen.getByLabelText('Seleccionar archivo CSV'), file)
    await screen.findByText('many-products.csv')
    await user.click(
      screen.getByRole('button', { name: /^Editar fila 2$/ }),
    )

    await user.clear(screen.getByLabelText('Title'))
    await user.type(screen.getByLabelText('Title'), 'Updated product')
    await user.click(screen.getByRole('button', { name: 'Vista previa de cambios' }))

    const table = screen.getByRole('table')
    expect(table.textContent).toContain('Product 1')
    await user.click(screen.getByRole('button', { name: 'Confirmar cambios' }))
    expect(table.textContent).toContain('Updated product')

    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(screen.getByRole('row', { name: /Product 26/ })).toBeTruthy()
  }, 15000)

  it('switches the interface language', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'Cambiar a inglés' }))

    expect(
      screen.getByRole('heading', {
        name: 'Your catalog, clean and ready for Shopify.',
      }),
    ).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Switch to Spanish' })).toBeTruthy()
  })
})
