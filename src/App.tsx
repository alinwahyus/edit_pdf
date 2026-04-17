import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { useEffect, useMemo, useRef, useState } from 'react'
import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist'
import type { PDFDocumentProxy } from 'pdfjs-dist/types/src/display/api'
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import './App.css'

GlobalWorkerOptions.workerSrc = workerSrc

function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const previewContainerRef = useRef<HTMLDivElement | null>(null)

  const [file, setFile] = useState<File | null>(null)
  const [fileBytes, setFileBytes] = useState<ArrayBuffer | null>(null)
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null)
  const [numPages, setNumPages] = useState<number>(0)
  const [pageNumber, setPageNumber] = useState<number>(1)
  const [isRendering, setIsRendering] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const [labelText, setLabelText] = useState('LAMPIRAN 1')
  const [fontSize, setFontSize] = useState(18)
  const [margin, setMargin] = useState(24)
  const [opacity, setOpacity] = useState(0.95)
  const [applyToAllPages, setApplyToAllPages] = useState(true)

  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null)
  const [generatedUrl, setGeneratedUrl] = useState<string | null>(null)

  useEffect(() => {
    return () => {
      if (uploadedUrl) URL.revokeObjectURL(uploadedUrl)
      if (generatedUrl) URL.revokeObjectURL(generatedUrl)
    }
  }, [generatedUrl, uploadedUrl])

  const canRender = useMemo(
    () => Boolean(pdfDoc && fileBytes && numPages > 0),
    [pdfDoc, fileBytes, numPages],
  )

  async function loadPdfFromFile(nextFile: File) {
    setErrorMessage(null)
    setUploadedUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev)
      return URL.createObjectURL(nextFile)
    })
    setGeneratedUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev)
      return null
    })

    setFile(nextFile)
    const bytes = await nextFile.arrayBuffer()
    setFileBytes(bytes)

    const bytesForPdfJs = bytes.slice(0)
    const loadingTask = getDocument({ data: bytesForPdfJs })
    const loadedPdf = await loadingTask.promise
    setPdfDoc(loadedPdf)
    setNumPages(loadedPdf.numPages)
    setPageNumber(1)
  }

  useEffect(() => {
    if (!canRender) return

    const doc = pdfDoc
    if (!doc) return

    let cancelled = false

    async function render(currentDoc: PDFDocumentProxy) {
      const canvas = canvasRef.current
      const container = previewContainerRef.current
      if (!canvas || !container) return

      setIsRendering(true)
      setErrorMessage(null)

      try {
        const page = await currentDoc.getPage(pageNumber)
        const unscaledViewport = page.getViewport({ scale: 1 })

        const containerWidth = Math.max(320, container.clientWidth)
        const scale = containerWidth / unscaledViewport.width

        const dpr = window.devicePixelRatio || 1
        const viewport = page.getViewport({ scale: scale * dpr })

        canvas.width = Math.floor(viewport.width)
        canvas.height = Math.floor(viewport.height)
        canvas.style.width = `${Math.floor(viewport.width / dpr)}px`
        canvas.style.height = `${Math.floor(viewport.height / dpr)}px`

        const context = canvas.getContext('2d')
        if (!context) throw new Error('Canvas context tidak tersedia')

        await page.render({ canvasContext: context, viewport, canvas }).promise
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Gagal render PDF'
          setErrorMessage(msg)
        }
      } finally {
        if (!cancelled) setIsRendering(false)
      }
    }

    void render(doc)

    return () => {
      cancelled = true
    }
  }, [canRender, pdfDoc, pageNumber])

  async function generateLabeledPdf() {
    if (!fileBytes) return

    setErrorMessage(null)
    setGeneratedUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev)
      return null
    })

    try {
      const pdf = await PDFDocument.load(fileBytes)
      const helveticaBold = await pdf.embedFont(StandardFonts.HelveticaBold)

      const pages = pdf.getPages()
      const targetPages = applyToAllPages ? pages : [pages[Math.max(0, pageNumber - 1)]]

      for (const page of targetPages) {
        const { width, height } = page.getSize()
        const safeFontSize = Math.max(6, Math.min(96, fontSize))
        const safeMargin = Math.max(0, Math.min(200, margin))
        const safeOpacity = Math.max(0, Math.min(1, opacity))

        const textWidth = helveticaBold.widthOfTextAtSize(labelText, safeFontSize)
        const x = Math.max(0, width - safeMargin - textWidth)
        const y = Math.max(0, height - safeMargin - safeFontSize)

        page.drawText(labelText, {
          x,
          y,
          size: safeFontSize,
          font: helveticaBold,
          color: rgb(0, 0, 0),
          opacity: safeOpacity,
        })
      }

      const outBytes = await pdf.save()
      const outBytesCopy = new Uint8Array(outBytes)
      const blob = new Blob([outBytesCopy], { type: 'application/pdf' })
      const url = URL.createObjectURL(blob)
      setGeneratedUrl(url)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal membuat PDF berlabel'
      setErrorMessage(msg)
    }
  }

  return (
    <div className="app">
      <header className="appHeader">
        <h1>Label Lampiran (PDF)</h1>
        <p>Upload PDF, preview, lalu tambahkan label seperti "LAMPIRAN 1" di pojok kanan atas.</p>
      </header>

      <main className="appGrid">
        <section className="panel">
          <h2>Input</h2>

          <div className="field">
            <label htmlFor="pdfFile">File PDF</label>
            <input
              id="pdfFile"
              type="file"
              accept="application/pdf"
              onChange={(e) => {
                const next = e.currentTarget.files?.[0]
                if (!next) return
                void loadPdfFromFile(next)
              }}
            />
          </div>

          <div className="field">
            <label htmlFor="labelText">Teks label</label>
            <input
              id="labelText"
              type="text"
              value={labelText}
              onChange={(e) => setLabelText(e.currentTarget.value)}
            />
          </div>

          <div className="fieldRow">
            <div className="field">
              <label htmlFor="fontSize">Ukuran</label>
              <input
                id="fontSize"
                type="number"
                min={6}
                max={96}
                value={fontSize}
                onChange={(e) => setFontSize(Number(e.currentTarget.value))}
              />
            </div>
            <div className="field">
              <label htmlFor="margin">Margin</label>
              <input
                id="margin"
                type="number"
                min={0}
                max={200}
                value={margin}
                onChange={(e) => setMargin(Number(e.currentTarget.value))}
              />
            </div>
            <div className="field">
              <label htmlFor="opacity">Opacity</label>
              <input
                id="opacity"
                type="number"
                step={0.05}
                min={0}
                max={1}
                value={opacity}
                onChange={(e) => setOpacity(Number(e.currentTarget.value))}
              />
            </div>
          </div>

          <div className="fieldCheckbox">
            <input
              id="applyAll"
              type="checkbox"
              checked={applyToAllPages}
              onChange={(e) => setApplyToAllPages(e.currentTarget.checked)}
            />
            <label htmlFor="applyAll">Terapkan ke semua halaman</label>
          </div>

          <div className="actions">
            {uploadedUrl ? (
              <a className="secondary" href={uploadedUrl} download={file?.name ?? 'document.pdf'}>
                Download Asli
              </a>
            ) : null}
            <button
              type="button"
              className="primary"
              disabled={!fileBytes || labelText.trim().length === 0}
              onClick={() => void generateLabeledPdf()}
            >
              Buat PDF Berlabel
            </button>
            {generatedUrl ? (
              <a
                className="secondary"
                href={generatedUrl}
                download={
                  file?.name?.toLowerCase().endsWith('.pdf')
                    ? file.name.replace(/\.pdf$/i, '-labeled.pdf')
                    : 'labeled.pdf'
                }
              >
                Download Berlabel
              </a>
            ) : null}
          </div>

          {errorMessage ? <div className="error">{errorMessage}</div> : null}
        </section>

        <section className="panel previewPanel">
          <div className="previewHeader">
            <h2>Preview</h2>
            <div className="pager">
              <button
                type="button"
                disabled={!canRender || pageNumber <= 1 || isRendering}
                onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
              >
                Prev
              </button>
              <span>
                Halaman {canRender ? pageNumber : 0} / {canRender ? numPages : 0}
              </span>
              <button
                type="button"
                disabled={!canRender || pageNumber >= numPages || isRendering}
                onClick={() => setPageNumber((p) => Math.min(numPages, p + 1))}
              >
                Next
              </button>
            </div>
          </div>

          <div className="previewOuter" ref={previewContainerRef}>
            {canRender ? (
              <div className="previewCanvasWrap">
                <canvas ref={canvasRef} />
                <div
                  className="previewLabel"
                  style={{
                    top: `${margin}px`,
                    right: `${margin}px`,
                    fontSize: `${fontSize}px`,
                    opacity,
                  }}
                >
                  {labelText}
                </div>
              </div>
            ) : (
              <div className="emptyState">Upload file PDF untuk mulai preview.</div>
            )}
            {isRendering ? <div className="rendering">Rendering…</div> : null}
          </div>
        </section>
      </main>
    </div>
  )
}

export default App
