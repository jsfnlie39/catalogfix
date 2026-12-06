import { useEffect, useMemo, useRef, useState } from 'react'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import Papa from 'papaparse'
import { applyCsvRowEdit } from './features/editor/applyCsvRowEdit'
import {
  applySafeCsvCorrections,
  createSafeCsvCorrections,
} from './features/correction/createSafeCsvCorrections'
import {
  validateCsvStructure,
  type CsvStructureIssue,
} from './features/csv-reader/validateCsvStructure'
import {
  validateShopifyCsvHeaders,
  type ShopifyCsvHeaderIssue,
  type ShopifyCsvImportMode,
} from './features/validation/validateShopifyCsvHeaders'
import {
  validateShopifyCsvRows,
  type ShopifyCsvRowIssue,
} from './features/validation/validateShopifyCsvRows'
import { createCsvText } from './features/export/createCsvText'
import { summarizeCsvResults } from './features/results/summarizeCsvResults'

type FileError = {
  key:
    | 'fileError.invalidExtension'
    | 'fileError.empty'
    | 'fileError.read'
    | 'fileError.export'
  message?: string
}

type CsvEdit = {
  rowIndex: number
  values: string[]
}

type CsvPreview = {
  fileName: string
  fileSize: string
  headers: string[]
  rows: string[][]
  rowCount: number
  errors: Papa.ParseError[]
  structureIssues: CsvStructureIssue[]
}

const ROWS_PER_PAGE = 25
const SAFE_CORRECTION_PREVIEW_LIMIT = 100
const SHOPIFY_CSV_DOCS = 'https://help.shopify.com'
const PARSE_ERROR_KEYS: Record<Papa.ParseError['code'], string> = {
  MissingQuotes: 'missingQuotes',
  UndetectableDelimiter: 'undetectableDelimiter',
  TooFewFields: 'tooFewFields',
  TooManyFields: 'tooManyFields',
  InvalidQuotes: 'invalidQuotes',
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function getStructureIssueMessage(
  issue: CsvStructureIssue,
  t: TFunction,
) {
  switch (issue.code) {
    case 'blank-header':
      return t('validation.blankHeader', { column: issue.column })
    case 'duplicate-header':
      return t('validation.duplicateHeader', {
        column: issue.column,
        firstColumn: issue.firstColumn,
      })
    case 'column-count':
      return t('validation.columnCount', {
        row: issue.row,
        actualColumns: issue.actualColumns,
        expectedColumns: issue.expectedColumns,
      })
  }
}

function getShopifyIssueMessage(
  issue: ShopifyCsvHeaderIssue,
  mode: ShopifyCsvImportMode,
  t: TFunction,
) {
  switch (issue.code) {
    case 'missing-required-header':
      return t('validation.missingHeader', {
        header: issue.header,
        mode: t(`importMode.${mode}Short`),
      })
    case 'conflicting-headers':
      return t('validation.barcodeConflict')
    case 'variant-data-dependency':
      return t('validation.variantDataDependency')
    case 'missing-variant-handle':
      return t('validation.missingVariantHandle')
    case 'variant-id-impact':
      return t('validation.variantIdImpact')
    case 'too-many-product-options':
      return t('validation.tooManyProductOptions')
  }
}

function getShopifyRowIssueMessage(
  issue: ShopifyCsvRowIssue,
  t: TFunction,
) {
  switch (issue.code) {
    case 'missing-title':
      return t('validation.missingTitle', { row: issue.row })
    case 'missing-status':
      return t('validation.missingStatus', { row: issue.row })
    case 'missing-variant-handle':
      return t('validation.missingVariantHandleRow', { row: issue.row })
    case 'invalid-price':
      return t('validation.invalidPrice', {
        row: issue.row,
        column: issue.column,
        value: issue.value,
      })
    case 'invalid-status':
      return t('validation.invalidStatus', {
        row: issue.row,
        value: issue.value,
      })
    case 'incomplete-packed-dimensions':
      return t('validation.incompletePackedDimensions', { row: issue.row })
    case 'invalid-boolean':
      return t('validation.invalidBoolean', {
        row: issue.row,
        column: issue.column,
        value: issue.value,
      })
    case 'invalid-weight-value':
      return t('validation.invalidWeightValue', {
        row: issue.row,
        value: issue.value,
      })
    case 'invalid-choice':
      return t('validation.invalidChoice', {
        row: issue.row,
        column: issue.column,
        value: issue.value,
        allowedValues: issue.allowedValues.join(', '),
      })
    case 'value-too-long':
      return t('validation.valueTooLong', {
        row: issue.row,
        column: issue.column,
        length: issue.length,
        limit: issue.limit,
      })
    case 'too-many-tags':
      return t('validation.tooManyTags', {
        row: issue.row,
        count: issue.count,
      })
    case 'too-many-barcodes':
      return t('validation.tooManyBarcodes', {
        row: issue.row,
        count: issue.count,
      })
    case 'handle-contains-space':
      return t('validation.handleContainsSpace', {
        row: issue.row,
        value: issue.value,
      })
    case 'invalid-handle-character':
      return t('validation.invalidHandleCharacter', {
        row: issue.row,
        value: issue.value,
      })
    case 'invalid-option-linked-to':
      return t('validation.invalidOptionLinkedTo', {
        row: issue.row,
        column: issue.column,
        value: issue.value,
      })
    case 'unsupported-image-suffix':
      return t('validation.unsupportedImageSuffix', {
        row: issue.row,
        column: issue.column,
        value: issue.value,
      })
    case 'duplicate-sku':
      return t('structure.duplicateSku', {
        row: issue.row,
        firstRow: issue.firstRow,
        value: issue.value,
      })
  }
}

function getParseErrorMessage(error: Papa.ParseError, t: TFunction) {
  return t(`parseErrors.${PARSE_ERROR_KEYS[error.code]}`)
}

function App() {
  const { t, i18n } = useTranslation()
  const [darkMode, setDarkMode] = useState(() => {
    return localStorage.getItem('catalogfix-theme') === 'dark'
  })
  const [preview, setPreview] = useState<CsvPreview | null>(null)
  const [fileError, setFileError] = useState<FileError | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [importMode, setImportMode] = useState<ShopifyCsvImportMode>('create')
  const [pageIndex, setPageIndex] = useState(0)
  const [csvEdit, setCsvEdit] = useState<CsvEdit | null>(null)
  const [isEditPreviewVisible, setIsEditPreviewVisible] = useState(false)
  const [isCorrectionPreviewVisible, setIsCorrectionPreviewVisible] =
    useState(false)
  const [showAllSafeCorrections, setShowAllSafeCorrections] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const language = i18n.resolvedLanguage === 'en' ? 'en' : 'es'
  const safeCsvCorrections = useMemo(
    () =>
      preview && preview.errors.length === 0
        ? createSafeCsvCorrections(preview.headers, preview.rows)
        : [],
    [preview],
  )
  const shopifyHeaderIssues = useMemo(
    () =>
      preview
        ? validateShopifyCsvHeaders(
            preview.headers,
            importMode,
            preview.rows,
          )
        : [],
    [preview, importMode],
  )
  const shopifyHeaderErrors = shopifyHeaderIssues.filter(
    (issue) => issue.severity === 'error',
  )
  const shopifyHeaderWarnings = shopifyHeaderIssues.filter(
    (issue) => issue.severity === 'warning',
  )
  const { shopifyRowErrors, skuRecommendations } = useMemo(() => {
    const issues = preview
      ? validateShopifyCsvRows(preview.headers, preview.rows)
      : []

    return {
      shopifyRowErrors: issues.filter((issue) => issue.severity === 'error'),
      skuRecommendations: issues.filter(
        (issue) => issue.severity === 'recommendation',
      ),
    }
  }, [preview])
  const hiddenRecommendations =
    Math.max(0, (preview?.structureIssues.length ?? 0) - 50) +
    Math.max(0, skuRecommendations.length - 50)
  const hiddenShopifyRowErrors = Math.max(0, shopifyRowErrors.length - 50)
  const pageCount = preview
    ? Math.max(1, Math.ceil(preview.rowCount / ROWS_PER_PAGE))
    : 0
  const pageStart = pageIndex * ROWS_PER_PAGE
  const pageRows = preview
    ? preview.rows.slice(pageStart, pageStart + ROWS_PER_PAGE)
    : []
  const originalEditRow =
    preview && csvEdit ? preview.rows[csvEdit.rowIndex] ?? null : null
  const draftChanges =
    csvEdit && originalEditRow
      ? csvEdit.values.flatMap((value, index) => {
          const originalValue = originalEditRow[index] ?? ''
          return value === originalValue
            ? []
            : [{ index, originalValue, value }]
        })
      : []
  const hasDraftChanges = draftChanges.length > 0
  const resultsSummary = useMemo(
    () =>
      preview
        ? summarizeCsvResults(
            preview.rowCount,
            preview.errors,
            preview.structureIssues,
            shopifyHeaderIssues,
            [...shopifyRowErrors, ...skuRecommendations],
          )
        : null,
    [
      preview,
      shopifyHeaderIssues,
      shopifyRowErrors,
      skuRecommendations,
    ],
  )

  useEffect(() => {
    localStorage.setItem('catalogfix-theme', darkMode ? 'dark' : 'light')
  }, [darkMode])

  useEffect(() => {
    localStorage.setItem('catalogfix-language', language)
    document.documentElement.lang = language
  }, [language])

  function parseFile(file: File) {
    setPageIndex(0)
    setCsvEdit(null)
    setIsEditPreviewVisible(false)
    setIsCorrectionPreviewVisible(false)
    setShowAllSafeCorrections(false)
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setPreview(null)
      setFileError({ key: 'fileError.invalidExtension' })
      return
    }

    setPreview(null)
    setFileError(null)

    Papa.parse<string[]>(file, {
      delimiter: ',',
      skipEmptyLines: 'greedy',
      complete: (result) => {
        const [headers = [], ...rows] = result.data
        if (headers.length === 0) {
          setFileError({ key: 'fileError.empty' })
          return
        }

        setPreview({
          fileName: file.name,
          fileSize: formatFileSize(file.size),
          headers,
          rows,
          rowCount: rows.length,
          errors: result.errors,
          structureIssues: validateCsvStructure(headers, rows),
        })
      },
      error: (error) => {
        setFileError({ key: 'fileError.read', message: error.message })
      },
    })
  }

  function handleDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setIsDragging(false)
    const [file] = Array.from(event.dataTransfer.files)
    if (file) parseFile(file)
  }

  function downloadCsv() {
    if (!preview || preview.errors.length > 0) return

    let downloadUrl: string | null = null
    const link = document.createElement('a')

    try {
      const csv = createCsvText(preview.headers, preview.rows)
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
      downloadUrl = URL.createObjectURL(blob)
      link.href = downloadUrl
      link.download = 'catalogfix-export.csv'
      document.body.appendChild(link)
      link.click()
      setFileError(null)
    } catch (error) {
      setFileError({
        key: 'fileError.export',
        message: error instanceof Error ? error.message : String(error),
      })
    } finally {
      link.remove()
      if (downloadUrl) {
        const url = downloadUrl
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      }
    }
  }

  function startRowEdit(rowIndex: number) {
    if (!preview || preview.errors.length > 0) return

    setIsCorrectionPreviewVisible(false)
    setShowAllSafeCorrections(false)
    setCsvEdit({
      rowIndex,
      values: [...preview.rows[rowIndex]],
    })
    setIsEditPreviewVisible(false)
  }

  function cancelRowEdit() {
    setCsvEdit(null)
    setIsEditPreviewVisible(false)
  }

  function confirmRowEdit() {
    if (!preview || !csvEdit || !hasDraftChanges) return

    const rows = applyCsvRowEdit(
      preview.rows,
      csvEdit.rowIndex,
      csvEdit.values,
    )
    setPreview({
      ...preview,
      rows,
      structureIssues: validateCsvStructure(preview.headers, rows),
    })
    cancelRowEdit()
  }

  function confirmSafeCsvCorrections() {
    if (
      !preview ||
      preview.errors.length > 0 ||
      safeCsvCorrections.length === 0
    ) {
      return
    }

    const updated = applySafeCsvCorrections(
      preview.headers,
      preview.rows,
      safeCsvCorrections,
    )
    setPreview({
      ...preview,
      headers: updated.headers,
      rows: updated.rows,
      structureIssues: validateCsvStructure(updated.headers, updated.rows),
    })
    setIsCorrectionPreviewVisible(false)
    setShowAllSafeCorrections(false)
  }

  return (
    <main
      className={`min-h-screen transition-colors duration-300 ${
        darkMode ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-900'
      }`}
    >
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <h1 className="text-2xl font-bold">
          Catalog<span className="text-emerald-500">Fix</span>
        </h1>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => i18n.changeLanguage(language === 'es' ? 'en' : 'es')}
            aria-label={t('language.switchLabel')}
            className={`rounded-xl border px-3 py-2 text-sm font-semibold transition ${
              darkMode
                ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                : 'border-slate-200 bg-white hover:bg-slate-100'
            }`}
          >
            {t('language.button')}
          </button>
          <button
            type="button"
            onClick={() => setDarkMode(!darkMode)}
            className={`rounded-xl border px-4 py-2 transition ${
              darkMode
                ? 'border-slate-700 bg-slate-900 hover:bg-slate-800'
                : 'border-slate-200 bg-white hover:bg-slate-100'
            }`}
          >
            {darkMode ? t('theme.light') : t('theme.dark')}
          </button>
        </div>
      </header>

      <section className="mx-auto max-w-3xl px-6 pb-16 pt-16 text-center">
        <h2 className="text-4xl font-bold tracking-tight md:text-5xl">
          {t('hero.title')}
        </h2>

        <p className={`mt-5 ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
          {t('hero.description')}
        </p>

        <fieldset
          className={`mt-8 rounded-2xl border p-5 text-left ${
            darkMode
              ? 'border-slate-700 bg-slate-900'
              : 'border-slate-200 bg-white'
          }`}
        >
          <legend className="px-2 font-semibold">{t('importMode.legend')}</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {(['create', 'update'] as const).map((mode) => (
              <label
                key={mode}
                className={`flex cursor-pointer items-center gap-3 rounded-xl border p-4 transition ${
                  importMode === mode
                    ? 'border-emerald-500 bg-emerald-500/10'
                    : darkMode
                      ? 'border-slate-700'
                      : 'border-slate-200'
                }`}
              >
                <input
                  type="radio"
                  name="import-mode"
                  value={mode}
                  checked={importMode === mode}
                  onChange={() => setImportMode(mode)}
                  className="accent-emerald-600"
                />
                <span className="text-sm font-medium">
                  {t(`importMode.${mode}`)}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div
          onDragOver={(event) => {
            event.preventDefault()
            setIsDragging(true)
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
              setIsDragging(false)
            }
          }}
          onDrop={handleDrop}
          className={`mt-12 rounded-2xl border-2 border-dashed p-8 transition sm:p-12 ${
            isDragging
              ? 'border-emerald-500 bg-emerald-500/10'
              : darkMode
                ? 'border-slate-700 bg-slate-900'
                : 'border-slate-300 bg-white'
          }`}
        >
          <div className="mb-4 text-5xl" aria-hidden="true">
            📁
          </div>

          <h3 className="text-xl font-semibold">{t('upload.title')}</h3>

          <p className={`mt-2 text-sm ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            {t('upload.instructions')}
          </p>

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            aria-label={t('upload.selectAria')}
            onChange={(event) => {
              const [file] = Array.from(event.currentTarget.files ?? [])
              if (file) parseFile(file)
              event.currentTarget.value = ''
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="mt-6 rounded-xl bg-emerald-600 px-6 py-3 font-semibold text-white transition hover:bg-emerald-500"
          >
            {t('upload.select')}
          </button>

          {fileError && (
            <p className="mt-4 text-sm text-red-500" role="alert">
              {t(fileError.key, { message: fileError.message })}
            </p>
          )}

          {preview && (
            <div className="mt-8 text-left" aria-live="polite">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">{preview.fileName}</p>
                <div className="flex flex-wrap items-center gap-3">
                  <p className={`text-sm ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    {preview.fileSize} · {t('preview.dataRows', { count: preview.rowCount })}
                  </p>
                  <button
                    type="button"
                    onClick={downloadCsv}
                    disabled={preview.errors.length > 0}
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {t('export.download')}
                  </button>
                </div>
              </div>
              {preview.errors.length > 0 && (
                <p className="mt-2 text-xs text-amber-600 dark:text-amber-300">
                  {t('export.blocked')}
                </p>
              )}

              {safeCsvCorrections.length > 0 && (
                <section
                  className={`mt-4 rounded-lg border p-4 ${
                    darkMode
                      ? 'border-slate-700 bg-slate-950/50'
                      : 'border-slate-200 bg-slate-50'
                  }`}
                  aria-label={t('corrections.title')}
                >
                  <h4 className="font-semibold">{t('corrections.title')}</h4>
                  <p className={`mt-1 text-sm ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                    {t('corrections.description')}
                  </p>
                  <p className="mt-2 text-sm">
                    {t('corrections.count', { count: safeCsvCorrections.length })}
                  </p>
                  {!isCorrectionPreviewVisible ? (
                    <button
                      type="button"
                      onClick={() => {
                        setIsCorrectionPreviewVisible(true)
                        setShowAllSafeCorrections(false)
                      }}
                      disabled={csvEdit !== null}
                      className="mt-3 rounded-lg border border-emerald-700 px-4 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-50 dark:text-emerald-300 dark:hover:bg-emerald-950"
                    >
                      {t('corrections.review')}
                    </button>
                  ) : (
                    <div className="mt-3">
                      <h5 className="font-semibold">
                        {t('corrections.previewTitle')}
                      </h5>
                      <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto text-sm">
                        {safeCsvCorrections
                          .slice(
                            0,
                            showAllSafeCorrections
                              ? safeCsvCorrections.length
                              : SAFE_CORRECTION_PREVIEW_LIMIT,
                          )
                          .map((correction, index) => (
                            <li
                              key={`${correction.row}-${correction.columnIndex}-${index}`}
                              className="break-words"
                            >
                              {t('corrections.change', {
                                row: correction.row,
                                column: correction.column,
                                before:
                                  correction.before ||
                                  t('corrections.emptyCell'),
                                after:
                                  correction.after ||
                                  t('corrections.emptyCell'),
                              })}
                            </li>
                          ))}
                      </ul>
                      {safeCsvCorrections.length > SAFE_CORRECTION_PREVIEW_LIMIT &&
                        !showAllSafeCorrections && (
                          <button
                            type="button"
                            onClick={() => setShowAllSafeCorrections(true)}
                            className="mt-2 text-sm font-semibold underline underline-offset-2"
                          >
                            {t('corrections.showAll', {
                              count: safeCsvCorrections.length,
                            })}
                          </button>
                        )}
                      <div className="mt-4 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={confirmSafeCsvCorrections}
                          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500"
                        >
                          {t('corrections.confirm', {
                            count: safeCsvCorrections.length,
                          })}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsCorrectionPreviewVisible(false)
                            setShowAllSafeCorrections(false)
                          }}
                          className={`rounded-lg border px-4 py-2 text-sm font-semibold ${
                            darkMode
                              ? 'border-slate-700 hover:bg-slate-800'
                              : 'border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          {t('corrections.cancel')}
                        </button>
                      </div>
                    </div>
                  )}
                </section>
              )}

              {resultsSummary && (
                <section
                  className={`mt-4 rounded-lg border p-4 ${
                    darkMode
                      ? 'border-slate-700 bg-slate-950/50'
                      : 'border-slate-200 bg-slate-50'
                  }`}
                  aria-label={t('summary.ariaLabel')}
                >
                  <h4 className="font-semibold">{t('summary.title')}</h4>
                  <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                    {[
                      [t('summary.totalRows'), resultsSummary.totalRows],
                      [t('summary.affectedRows'), resultsSummary.affectedRows],
                      [t('summary.unaffectedRows'), resultsSummary.rowsWithoutIssues],
                      [t('summary.errors'), resultsSummary.errorCount],
                      [t('summary.warnings'), resultsSummary.warningCount],
                      [t('summary.recommendations'), resultsSummary.recommendationCount],
                    ].map(([label, count]) => (
                      <div key={label} className="rounded-lg bg-white/70 p-3 dark:bg-slate-900">
                        <p className={`text-xs ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                          {label}
                        </p>
                        <p className="mt-1 text-xl font-semibold">{count}</p>
                      </div>
                    ))}
                  </div>
                  <p className={`mt-3 text-xs ${darkMode ? 'text-slate-500' : 'text-slate-500'}`}>
                    {t('summary.scope')}
                  </p>
                </section>
              )}

              {preview.errors.length > 0 && (
                <ul className="mt-3 space-y-1 text-sm text-red-500" role="alert">
                  {preview.errors.map((error, index) => (
                    <li key={`${error.code}-${error.row}-${index}`}>
                    {error.row === undefined
                      ? t('parse.unlocated', {
                          message: getParseErrorMessage(error, t),
                        })
                      : t('parse.located', {
                          row: error.row + 1,
                          message: getParseErrorMessage(error, t),
                        })}
                    </li>
                  ))}
                </ul>
              )}

              {(shopifyHeaderErrors.length > 0 || shopifyRowErrors.length > 0) && (
                <section
                  className="mt-4 rounded-lg bg-red-50 p-4 text-sm text-red-900 dark:bg-red-950/40 dark:text-red-200"
                  role="alert"
                  aria-label={t('shopify.errorsLabel')}
                >
                  <h4 className="font-semibold">{t('shopify.errorTitle')}</h4>
                  <ul className="mt-2 list-inside list-disc space-y-1">
                    {shopifyHeaderErrors.map((issue) => (
                      <li key={issue.header}>
                        {getShopifyIssueMessage(issue, importMode, t)}
                      </li>
                    ))}
                    {shopifyRowErrors.slice(0, 50).map((issue, index) => (
                      <li key={`${issue.code}-${issue.row}-${index}`}>
                        {getShopifyRowIssueMessage(issue, t)}
                      </li>
                    ))}
                  </ul>
                  {hiddenShopifyRowErrors > 0 && (
                    <p className="mt-2 text-xs">
                      {t('validation.moreErrors', {
                        count: hiddenShopifyRowErrors,
                      })}
                    </p>
                  )}
                  <a
                    className="mt-2 inline-block underline underline-offset-2"
                    href={`${SHOPIFY_CSV_DOCS}/${language}/manual/products/import-export/using-csv`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t('shopify.documentation')}
                  </a>
                </section>
              )}

              {shopifyHeaderWarnings.length > 0 && (
                <section
                  className="mt-4 rounded-lg bg-amber-50 p-4 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
                  aria-label={t('shopify.warningLabel')}
                  role="status"
                >
                  <h4 className="font-semibold">{t('shopify.warningTitle')}</h4>
                  <ul className="mt-2 list-inside list-disc space-y-1">
                    {shopifyHeaderWarnings.map((issue) => (
                      <li key={issue.header}>
                        {getShopifyIssueMessage(issue, importMode, t)}
                      </li>
                    ))}
                  </ul>
                  <a
                    className="mt-2 inline-block underline underline-offset-2"
                    href={`${SHOPIFY_CSV_DOCS}/${language}/manual/products/import-export/using-csv`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t('shopify.documentation')}
                  </a>
                </section>
              )}

              {preview.structureIssues.length > 0 || skuRecommendations.length > 0 ? (
                <section
                  className={`mt-4 rounded-lg p-4 text-sm ${
                    darkMode
                      ? 'bg-amber-950/40 text-amber-200'
                      : 'bg-amber-50 text-amber-900'
                  }`}
                  aria-label={t('structure.ariaLabel')}
                >
                  <h4 className="font-semibold">{t('structure.title')}</h4>
                  <p className="mt-1 text-xs">
                    {t('structure.disclaimer')}
                  </p>
                  <ul className="mt-2 list-inside list-disc space-y-1">
                    {preview.structureIssues.slice(0, 50).map((issue, index) => (
                      <li key={`${issue.code}-${issue.row}-${index}`}>
                        {getStructureIssueMessage(issue, t)}
                      </li>
                    ))}
                    {skuRecommendations.slice(0, 50).map((issue, index) => (
                      <li key={`${issue.code}-${issue.row}-${index}`}>
                        {getShopifyRowIssueMessage(issue, t)}
                      </li>
                    ))}
                  </ul>
                  {hiddenRecommendations > 0 && (
                    <p className="mt-2 text-xs">
                      {t('structure.more', {
                        count: hiddenRecommendations,
                      })}
                    </p>
                  )}
                </section>
              ) : null}

              {csvEdit && originalEditRow && (
                <section
                  className={`mt-4 rounded-lg border p-4 ${
                    darkMode
                      ? 'border-slate-700 bg-slate-950/50'
                      : 'border-slate-200 bg-white'
                  }`}
                  aria-label={t('editor.ariaLabel')}
                >
                  <h4 className="font-semibold">
                    {t('editor.title', { row: csvEdit.rowIndex + 2 })}
                  </h4>
                  <p className={`mt-1 text-sm ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    {t('editor.instructions')}
                  </p>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    {csvEdit.values.map((value, columnIndex) => (
                      <label key={columnIndex} className="grid gap-1 text-sm">
                        <span className="font-medium">
                          {preview.headers[columnIndex] ||
                            t('table.column', { number: columnIndex + 1 })}
                        </span>
                        <input
                          type="text"
                          value={value}
                          onChange={(event) => {
                            const nextValue = event.currentTarget.value
                            setCsvEdit((current) =>
                              current
                                ? {
                                    ...current,
                                    values: current.values.map(
                                      (currentValue, index) =>
                                        index === columnIndex
                                          ? nextValue
                                          : currentValue,
                                    ),
                                  }
                                : current,
                            )
                          }}
                          className={`min-w-0 rounded-lg border px-3 py-2 ${
                            darkMode
                              ? 'border-slate-700 bg-slate-900 text-white'
                              : 'border-slate-300 bg-white text-slate-900'
                          }`}
                        />
                      </label>
                    ))}
                  </div>

                  {isEditPreviewVisible && (
                    <div className={`mt-4 rounded-lg p-4 ${
                      darkMode ? 'bg-slate-900' : 'bg-slate-50'
                    }`}>
                      <h5 className="font-semibold">{t('editor.previewTitle')}</h5>
                      {draftChanges.length === 0 ? (
                        <p className="mt-2 text-sm">{t('editor.noChanges')}</p>
                      ) : (
                        <div className="mt-2 space-y-2">
                          {draftChanges.map((change) => (
                            <div
                              key={change.index}
                              className="grid gap-2 text-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,2fr)]"
                            >
                              <p className="font-medium">
                                {preview.headers[change.index] ||
                                  t('table.column', { number: change.index + 1 })}
                              </p>
                              <p className="break-words">
                                <span className="font-semibold">{t('editor.before')}: </span>
                                {change.originalValue || '—'}
                              </p>
                              <p className="break-words">
                                <span className="font-semibold">{t('editor.after')}: </span>
                                {change.value || '—'}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="mt-4 flex flex-wrap gap-2">
                    {!isEditPreviewVisible && (
                      <button
                        type="button"
                        onClick={() => setIsEditPreviewVisible(true)}
                        className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500"
                      >
                        {t('editor.preview')}
                      </button>
                    )}
                    {isEditPreviewVisible && (
                      <button
                        type="button"
                        onClick={confirmRowEdit}
                        disabled={!hasDraftChanges}
                        className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {t('editor.confirm')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={cancelRowEdit}
                      className={`rounded-lg border px-4 py-2 text-sm font-semibold ${
                        darkMode
                          ? 'border-slate-700 hover:bg-slate-800'
                          : 'border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      {t('editor.cancel')}
                    </button>
                  </div>
                </section>
              )}

              <div className="mt-4 overflow-x-auto rounded-lg border border-slate-300 dark:border-slate-700">
                <table className="min-w-full border-collapse text-sm">
                  <thead className={darkMode ? 'bg-slate-800' : 'bg-slate-100'}>
                    <tr>
                      <th scope="col" className="whitespace-nowrap px-3 py-2 text-left font-semibold">
                        #
                      </th>
                      {preview.headers.map((header, index) => (
                        <th key={`${header}-${index}`} scope="col" className="whitespace-nowrap px-3 py-2 text-left font-semibold">
                          {header || t('table.column', { number: index + 1 })}
                        </th>
                      ))}
                      <th scope="col" className="px-3 py-2 text-left font-semibold">
                        {t('editor.edit')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageRows.map((row, rowIndex) => {
                      const absoluteRowIndex = pageStart + rowIndex
                      const csvRowNumber = absoluteRowIndex + 2
                      return (
                        <tr
                          key={absoluteRowIndex}
                          className={rowIndex % 2 === 0 ? '' : darkMode ? 'bg-slate-900' : 'bg-slate-50'}
                        >
                          <td className="whitespace-nowrap px-3 py-2 text-slate-500">
                            {csvRowNumber}
                          </td>
                          {preview.headers.map((_, columnIndex) => (
                            <td key={columnIndex} className="max-w-64 truncate px-3 py-2">
                              {row[columnIndex] ?? ''}
                            </td>
                          ))}
                          <td className="px-3 py-2">
                            <button
                              type="button"
                              onClick={() => startRowEdit(absoluteRowIndex)}
                              disabled={preview.errors.length > 0}
                              aria-label={t('editor.editRow', { row: csvRowNumber })}
                              className={`rounded-lg border px-3 py-1 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                                darkMode
                                  ? 'border-slate-700 hover:bg-slate-800'
                                  : 'border-slate-300 hover:bg-slate-100'
                              }`}
                            >
                              {t('editor.edit')}
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                    {preview.rows.length === 0 && (
                      <tr>
                        <td
                          colSpan={preview.headers.length + 2}
                          className="px-3 py-4 text-center text-slate-500"
                        >
                          {t('preview.emptyRows')}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              {pageCount > 1 && (
                <nav
                  aria-label={t('editor.pagination')}
                  className="mt-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    disabled={pageIndex === 0}
                    onClick={() => {
                      cancelRowEdit()
                      setPageIndex((current) => current - 1)
                    }}
                    className="rounded-lg border px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {t('editor.previousPage')}
                  </button>
                  <p className="text-sm">
                    {t('editor.pageStatus', {
                      start: pageStart + 1,
                      end: Math.min(pageStart + ROWS_PER_PAGE, preview.rowCount),
                      total: preview.rowCount,
                    })}
                  </p>
                  <button
                    type="button"
                    disabled={pageIndex >= pageCount - 1}
                    onClick={() => {
                      cancelRowEdit()
                      setPageIndex((current) => current + 1)
                    }}
                    className="rounded-lg border px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {t('editor.nextPage')}
                  </button>
                </nav>
              )}
            </div>
          )}
        </div>

        <p className={`mt-6 text-sm ${darkMode ? 'text-slate-500' : 'text-slate-400'}`}>
          {t('upload.privacy')}
        </p>
      </section>
    </main>
  )
}

export default App
