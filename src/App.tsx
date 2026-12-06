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
import {
  countFormulaCells,
  createCsvText,
} from './features/export/createCsvText'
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

type AppIconName =
  | 'brand'
  | 'globe'
  | 'sun'
  | 'moon'
  | 'plus'
  | 'refresh'
  | 'upload'
  | 'file'
  | 'download'
  | 'check'
  | 'sparkle'

function AppIcon({
  name,
  className = 'h-5 w-5',
}: {
  name: AppIconName
  className?: string
}) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {name === 'brand' && (
        <>
          <path d="M5 7.5 12 4l7 3.5v9L12 20l-7-3.5z" />
          <path d="m8.5 12 2.2 2.2 4.8-4.8" />
        </>
      )}
      {name === 'globe' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
        </>
      )}
      {name === 'sun' && (
        <>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
        </>
      )}
      {name === 'moon' && <path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5 8.5 8.5 0 1 0 20.5 14.2Z" />}
      {name === 'plus' && <path d="M12 5v14m-7-7h14" />}
      {name === 'refresh' && (
        <>
          <path d="M20 7v5h-5M4 17v-5h5" />
          <path d="M5.5 9A7 7 0 0 1 18 6l2 6M4 12l2 6a7 7 0 0 0 12.5-3" />
        </>
      )}
      {name === 'upload' && (
        <>
          <path d="M12 16V4m-4 4 4-4 4 4" />
          <path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4" />
        </>
      )}
      {name === 'file' && (
        <>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <path d="M14 2v6h6M8 13h8m-8 4h8" />
        </>
      )}
      {name === 'download' && (
        <>
          <path d="M12 3v12m-5-5 5 5 5-5" />
          <path d="M5 17v3h14v-3" />
        </>
      )}
      {name === 'check' && <path d="m5 12 4 4L19 6" />}
      {name === 'sparkle' && (
        <>
          <path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />
          <path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" />
        </>
      )}
    </svg>
  )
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
  const [isFormulaExportOptionsVisible, setIsFormulaExportOptionsVisible] =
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
  const formulaCellCount = useMemo(
    () =>
      preview ? countFormulaCells(preview.headers, preview.rows) : 0,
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
    setIsFormulaExportOptionsVisible(false)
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

  function downloadCsv(escapeFormulae?: boolean) {
    if (!preview || preview.errors.length > 0) return

    if (formulaCellCount > 0 && escapeFormulae === undefined) {
      setIsFormulaExportOptionsVisible(true)
      return
    }

    let downloadUrl: string | null = null
    const link = document.createElement('a')

    try {
      const csv = createCsvText(preview.headers, preview.rows, {
        escapeFormulae: escapeFormulae === true,
      })
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
      downloadUrl = URL.createObjectURL(blob)
      link.href = downloadUrl
      link.download = 'catalogfix-export.csv'
      document.body.appendChild(link)
      link.click()
      setFileError(null)
      setIsFormulaExportOptionsVisible(false)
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
      className={`relative min-h-screen overflow-hidden transition-colors duration-300 ${
        darkMode
          ? 'bg-[#08110e] text-slate-100'
          : 'bg-[#f5f8f6] text-slate-900'
      }`}
    >
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -right-32 -top-40 h-[28rem] w-[28rem] rounded-full blur-3xl ${
          darkMode ? 'bg-emerald-500/10' : 'bg-emerald-300/25'
        }`}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -left-48 top-[38rem] h-[26rem] w-[26rem] rounded-full blur-3xl ${
          darkMode ? 'bg-teal-500/10' : 'bg-teal-200/20'
        }`}
      />

      <header className="relative z-10 mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 py-4 sm:px-6 sm:py-5 md:flex-row md:items-center">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-emerald-600 text-white shadow-lg shadow-emerald-900/15">
            <AppIcon name="brand" className="h-6 w-6" />
          </span>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
            Catalog<span className="text-emerald-600 dark:text-emerald-400">Fix</span>
          </h1>
        </div>

        <div className="flex w-full flex-wrap items-center justify-between gap-2 md:w-auto md:justify-end">
          <span
            className={`hidden items-center gap-2 rounded-full border px-3 py-2 text-xs font-medium sm:inline-flex ${
              darkMode
                ? 'border-slate-800 bg-slate-900/70 text-slate-300'
                : 'border-slate-200 bg-white/80 text-slate-600'
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            {t('upload.localBadge')}
          </span>
          <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => i18n.changeLanguage(language === 'es' ? 'en' : 'es')}
            aria-label={t('language.switchLabel')}
            className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold shadow-sm transition hover:-translate-y-0.5 ${
              darkMode
                ? 'border-slate-800 bg-slate-900 text-slate-200 hover:bg-slate-800'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <AppIcon name="globe" className="h-4 w-4" />
            {t('language.button')}
          </button>
          <button
            type="button"
            onClick={() => setDarkMode(!darkMode)}
            aria-label={darkMode ? t('theme.light') : t('theme.dark')}
            className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold shadow-sm transition hover:-translate-y-0.5 ${
              darkMode
                ? 'border-slate-800 bg-slate-900 text-slate-200 hover:bg-slate-800'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <AppIcon name={darkMode ? 'sun' : 'moon'} className="h-4 w-4" />
            <span className="hidden sm:inline">
              {darkMode ? t('theme.light') : t('theme.dark')}
            </span>
            <span className="sm:hidden">
              {darkMode ? t('theme.lightShort') : t('theme.darkShort')}
            </span>
          </button>
          </div>
        </div>
      </header>

      <section className="relative z-10 mx-auto max-w-6xl px-4 pb-12 pt-6 sm:px-6 sm:pt-10">
        <div className="motion-enter mx-auto max-w-3xl text-center">
          <span
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold tracking-wide ${
              darkMode
                ? 'border-emerald-900/80 bg-emerald-950/60 text-emerald-300'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800'
            }`}
          >
            <AppIcon name="sparkle" className="h-4 w-4" />
            {t('hero.eyebrow')}
          </span>
          <h2 className="mt-5 text-3xl font-bold leading-tight tracking-tight sm:text-5xl lg:text-6xl">
            {t('hero.title')}
          </h2>
          <p className={`mx-auto mt-4 max-w-2xl text-base leading-7 sm:text-lg ${
            darkMode ? 'text-slate-400' : 'text-slate-600'
          }`}>
            {t('hero.description')}
          </p>
        </div>

        <fieldset
          className={`mx-auto mt-8 max-w-4xl rounded-3xl border p-4 shadow-sm sm:p-5 ${
            darkMode
              ? 'border-slate-800 bg-slate-900/75'
              : 'border-slate-200 bg-white/90'
          }`}
        >
          <legend className="px-2 text-sm font-semibold">
            {t('importMode.legend')}
          </legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {(['create', 'update'] as const).map((mode) => {
              const isSelected = importMode === mode
              return (
                <label
                  key={mode}
                  className={`flex h-full cursor-pointer items-start gap-3 rounded-2xl border p-4 text-left transition duration-200 hover:-translate-y-0.5 focus-within:ring-2 focus-within:ring-emerald-500/40 sm:p-5 ${
                    isSelected
                      ? darkMode
                        ? 'border-emerald-700 bg-emerald-950/50 shadow-sm'
                        : 'border-emerald-400 bg-emerald-50/80 shadow-sm'
                      : darkMode
                        ? 'border-slate-800 bg-slate-950/40 hover:border-slate-700'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="import-mode"
                    value={mode}
                    checked={isSelected}
                    onChange={() => setImportMode(mode)}
                    className="sr-only"
                  />
                  <span
                    className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${
                      isSelected
                        ? 'bg-emerald-600 text-white'
                        : darkMode
                          ? 'bg-slate-800 text-slate-300'
                          : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <AppIcon name={mode === 'create' ? 'plus' : 'refresh'} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">
                      {t(`importMode.${mode}`)}
                    </span>
                    <span className={`mt-1 block text-xs leading-5 ${
                      darkMode ? 'text-slate-400' : 'text-slate-500'
                    }`}>
                      {t(`importMode.${mode}Description`)}
                    </span>
                  </span>
                  <span
                    className={`mt-1 grid h-5 w-5 shrink-0 place-items-center rounded-full border ${
                      isSelected
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : darkMode
                          ? 'border-slate-600'
                          : 'border-slate-300'
                    }`}
                  >
                    {isSelected && <AppIcon name="check" className="h-3.5 w-3.5" />}
                  </span>
                </label>
              )
            })}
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
          className={`mx-auto mt-6 max-w-4xl rounded-3xl border-2 border-dashed p-6 text-center shadow-sm transition-all duration-200 sm:p-10 ${
            isDragging
              ? 'scale-[1.01] border-emerald-500 bg-emerald-500/10 ring-4 ring-emerald-500/10'
              : darkMode
                ? 'border-slate-700 bg-slate-900/70 hover:border-slate-600'
                : 'border-slate-300 bg-white/90 hover:border-emerald-300'
          }`}
        >
          <div className={`mx-auto grid h-16 w-16 place-items-center rounded-2xl ${
            darkMode
              ? 'bg-emerald-950 text-emerald-300'
              : 'bg-emerald-100 text-emerald-700'
          }`}>
            <AppIcon name="upload" className="h-8 w-8" />
          </div>

          <h3 className="mt-4 text-xl font-semibold tracking-tight sm:text-2xl">
            {t('upload.title')}
          </h3>

          <p className={`mx-auto mt-2 max-w-lg text-sm leading-6 ${
            darkMode ? 'text-slate-400' : 'text-slate-500'
          }`}>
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
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-emerald-900/15 transition hover:-translate-y-0.5 hover:bg-emerald-500 active:translate-y-0"
          >
            <AppIcon name="upload" className="h-4 w-4" />
            {t('upload.select')}
          </button>
          <p className={`mt-3 text-xs ${darkMode ? 'text-slate-500' : 'text-slate-400'}`}>
            {t('upload.formatHint')}
          </p>

          {fileError && (
            <p
              className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-left text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
              role="alert"
            >
              {t(fileError.key, { message: fileError.message })}
            </p>
          )}
        </div>

        {preview && (
            <div className="mx-auto mt-8 max-w-6xl space-y-4 text-left" aria-live="polite">
              <div className={`flex flex-col gap-4 rounded-2xl border p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between ${
                darkMode
                  ? 'border-slate-800 bg-slate-950/70'
                  : 'border-slate-200 bg-white'
              }`}>
                <div className="flex min-w-0 items-center gap-3">
                  <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${
                    darkMode
                      ? 'bg-slate-800 text-emerald-300'
                      : 'bg-emerald-50 text-emerald-700'
                  }`}>
                    <AppIcon name="file" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{preview.fileName}</p>
                    <p className={`mt-1 text-xs ${
                      darkMode ? 'text-slate-400' : 'text-slate-500'
                    }`}>
                    {preview.fileSize} · {t('preview.dataRows', { count: preview.rowCount })}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => downloadCsv()}
                  disabled={preview.errors.length > 0}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                >
                  <AppIcon name="download" className="h-4 w-4" />
                  {t('export.download')}
                </button>
              </div>
              {formulaCellCount > 0 && isFormulaExportOptionsVisible && (
                <section
                  className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
                  aria-label={t('export.formulaWarningTitle')}
                  role="alert"
                >
                  <h4 className="font-semibold">
                    {t('export.formulaWarningTitle')}
                  </h4>
                  <p className="mt-1">
                    {t('export.formulaWarningDescription', {
                      count: formulaCellCount,
                    })}
                  </p>
                  <p className="mt-2 font-medium">
                    {t('export.formulaWarningPrompt')}
                  </p>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    <div className="rounded-xl border border-amber-200 bg-white/80 p-3 dark:border-amber-900 dark:bg-slate-950/70">
                      <p>{t('export.formulaRawRisk')}</p>
                      <button
                        type="button"
                        onClick={() => downloadCsv(false)}
                        className="mt-3 w-full rounded-lg border border-amber-500 px-3 py-2 font-semibold transition hover:bg-amber-100 dark:hover:bg-amber-900/50"
                      >
                        {t('export.downloadUnchanged')}
                      </button>
                    </div>
                    <div className="rounded-xl border border-amber-200 bg-white/80 p-3 dark:border-amber-900 dark:bg-slate-950/70">
                      <p>{t('export.formulaEscapingNote')}</p>
                      <button
                        type="button"
                        onClick={() => downloadCsv(true)}
                        className="mt-3 w-full rounded-lg bg-emerald-700 px-3 py-2 font-semibold text-white transition hover:bg-emerald-600"
                      >
                        {t('export.downloadEscaped')}
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsFormulaExportOptionsVisible(false)}
                    className="mt-3 rounded-lg px-3 py-2 font-semibold underline underline-offset-2"
                  >
                    {t('export.cancelFormulaExport')}
                  </button>
                </section>
              )}
              {preview.errors.length > 0 && (
                <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                  {t('export.blocked')}
                </p>
              )}

              {safeCsvCorrections.length > 0 && (
                <section
                  className={`rounded-2xl border p-4 ${
                    darkMode
                      ? 'border-emerald-900/70 bg-emerald-950/20'
                      : 'border-emerald-200 bg-emerald-50/60'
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
                      className="mt-3 rounded-xl border border-emerald-600 px-4 py-2 text-sm font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50 dark:text-emerald-300 dark:hover:bg-emerald-950/70"
                    >
                      {t('corrections.review')}
                    </button>
                  ) : (
                    <div className="mt-3">
                      <h5 className="font-semibold">
                        {t('corrections.previewTitle')}
                      </h5>
                      <ul className="mt-3 max-h-64 space-y-2 overflow-y-auto text-sm">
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
                              className={`break-words rounded-lg px-3 py-2 ${
                                darkMode ? 'bg-slate-900/70' : 'bg-white/80'
                              }`}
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
                            className="mt-2 text-sm font-semibold text-emerald-700 underline underline-offset-2 dark:text-emerald-300"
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
                          className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-500"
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
                          className={`rounded-xl border px-4 py-2 text-sm font-semibold transition ${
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
                  className={`rounded-2xl border p-4 ${
                    darkMode
                      ? 'border-slate-800 bg-slate-950/70'
                      : 'border-slate-200 bg-white/80'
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
                      <div key={label} className={`rounded-xl border p-3 ${
                        darkMode
                          ? 'border-slate-800 bg-slate-900'
                          : 'border-slate-100 bg-slate-50'
                      }`}>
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
                <ul
                  className="space-y-2 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
                  role="alert"
                >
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
                  className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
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
                  className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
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
                  className={`rounded-2xl border p-4 text-sm ${
                    darkMode
                      ? 'border-amber-900 bg-amber-950/40 text-amber-200'
                      : 'border-amber-200 bg-amber-50 text-amber-900'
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
                  className={`rounded-2xl border p-4 ${
                    darkMode
                      ? 'border-slate-800 bg-slate-950/70'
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
                          className={`min-w-0 rounded-xl border px-3 py-2.5 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 ${
                            darkMode
                              ? 'border-slate-700 bg-slate-900 text-white'
                              : 'border-slate-300 bg-white text-slate-900'
                          }`}
                        />
                      </label>
                    ))}
                  </div>

                  {isEditPreviewVisible && (
                    <div className={`mt-4 rounded-xl border p-4 ${
                      darkMode ? 'border-slate-800 bg-slate-900' : 'border-slate-100 bg-slate-50'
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
                        className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-500"
                      >
                        {t('editor.preview')}
                      </button>
                    )}
                    {isEditPreviewVisible && (
                      <button
                        type="button"
                        onClick={confirmRowEdit}
                        disabled={!hasDraftChanges}
                        className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {t('editor.confirm')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={cancelRowEdit}
                      className={`rounded-xl border px-4 py-2 text-sm font-semibold transition ${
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

              <div className={`overflow-x-auto rounded-2xl border shadow-sm ${
                darkMode ? 'border-slate-800 bg-slate-950/70' : 'border-slate-200 bg-white'
              }`}>
                <table className="min-w-full border-collapse text-sm">
                  <thead className={darkMode ? 'bg-slate-800/90 text-slate-200' : 'bg-slate-50 text-slate-700'}>
                    <tr>
                      <th scope="col" className="whitespace-nowrap border-b border-inherit px-4 py-3 text-left font-semibold">
                        #
                      </th>
                      {preview.headers.map((header, index) => (
                        <th key={`${header}-${index}`} scope="col" className="whitespace-nowrap border-b border-inherit px-4 py-3 text-left font-semibold">
                          {header || t('table.column', { number: index + 1 })}
                        </th>
                      ))}
                      <th scope="col" className="whitespace-nowrap border-b border-inherit px-4 py-3 text-left font-semibold">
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
                          className={`border-b last:border-b-0 transition-colors hover:bg-emerald-50/60 dark:hover:bg-emerald-950/20 ${
                            rowIndex % 2 === 0
                              ? ''
                              : darkMode
                                ? 'bg-slate-900/60'
                                : 'bg-slate-50/70'
                          }`}
                        >
                          <td className="whitespace-nowrap px-4 py-3 text-slate-500 dark:text-slate-400">
                            {csvRowNumber}
                          </td>
                          {preview.headers.map((_, columnIndex) => (
                            <td key={columnIndex} className="max-w-64 truncate px-4 py-3">
                              {row[columnIndex] ?? ''}
                            </td>
                          ))}
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => startRowEdit(absoluteRowIndex)}
                              disabled={preview.errors.length > 0}
                              aria-label={t('editor.editRow', { row: csvRowNumber })}
                              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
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
                          className="px-4 py-8 text-center text-slate-500"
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
                  className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white/70 p-3 dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <button
                    type="button"
                    disabled={pageIndex === 0}
                    onClick={() => {
                      cancelRowEdit()
                      setPageIndex((current) => current - 1)
                    }}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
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
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    {t('editor.nextPage')}
                  </button>
                </nav>
              )}
            </div>
          )}

        <p className={`mt-6 text-sm ${darkMode ? 'text-slate-500' : 'text-slate-400'}`}>
          {t('upload.privacy')}
        </p>
      </section>
    </main>
  )
}

export default App
