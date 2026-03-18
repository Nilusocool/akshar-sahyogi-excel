

## Plan: PDF Upload Support with Page-by-Page OCR Extraction

### What We're Building
Allow users to upload PDF files (up to 200 pages), extract text page-by-page using OCR, show real-time progress ("Extracting page 3 of 160..."), display all extracted text in a scrollable/viewable area, and export the result as a multi-page PDF with page-by-page layout.

### Architecture

```text
User uploads PDF
       │
       ▼
[pdfjs-dist] renders each page to canvas (client-side)
       │
       ▼
For each page (sequentially):
  canvas → base64 image → edge function (OCR) → extracted text
  Progress UI: "Extracting page 3 of 160..."
       │
       ▼
All page texts stored in array: [{page: 1, text: "..."}, ...]
       │
       ▼
Display in scrollable textarea (with page separators)
  + Copy all button
       │
       ▼
PDF export: one page per extracted page (page-by-page layout)
```

### Changes Required

#### 1. Add `pdfjs-dist` dependency
- Install `pdfjs-dist` for client-side PDF rendering to canvas images
- Configure the worker for Vite

#### 2. Update `src/components/MarathiOCR.tsx` — Major Changes

**New state variables:**
- `pdfPageTexts: {page: number, text: string}[]` — stores per-page extracted text
- `totalPages: number` — total PDF pages
- `currentProcessingPage: number` — progress tracking
- `isPdfMode: boolean` — whether uploaded file is PDF vs image

**Update `handleFileUpload`:**
- Accept both `image/*` and `application/pdf`
- If PDF: use pdfjs-dist to get page count, store file, set `isPdfMode`
- If image: existing flow

**New `performPdfOCR` function:**
- Loop through each page (1 to totalPages)
- Render page to canvas via pdfjs-dist at 2x scale for quality
- Convert canvas to base64
- Call existing `marathi-ocr` edge function with `action: 'ocr'`
- Update `currentProcessingPage` state for progress UI
- Concatenate results into `pdfPageTexts` array
- On completion, join all page texts with page separators into `extractedText`

**Progress UI:**
- Show "Extracting page X of Y..." with a progress bar during processing
- Show page count after completion

**Extracted text display:**
- For large text (>50K chars), show a read-only scrollable div instead of textarea to avoid performance issues
- Include page separators like `--- Page 1 ---`
- Copy button works on full text

**Manual input area:**
- Use a `ScrollArea` with max-height so large text is viewable without crashing the browser

**Update `exportToPdf`:**
- If PDF mode with page texts: create one PDF page per extracted page
- Each page gets a header "Page X" and the extracted text for that page
- Use the same html2canvas approach but render page-by-page to avoid memory issues

#### 3. Update upload UI
- Change file accept to `image/*,.pdf,application/pdf`
- Update description text to "Select a PNG, JPG, or PDF file"
- Show page count for PDFs after upload

### Performance Considerations
- Process pages sequentially (not parallel) to avoid rate limiting the edge function
- For the textarea/display: switch to a read-only `<div>` with `overflow-y: scroll` and `max-height` for text over ~30K characters to prevent browser lag
- PDF export generates pages one at a time to manage memory
- Add a "Stop" button to cancel mid-extraction if needed

### No Backend Changes Needed
The existing `marathi-ocr` edge function already handles OCR on base64 images — we just call it once per page.

