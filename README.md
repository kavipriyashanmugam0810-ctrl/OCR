# Intelligence OCR — ATLAS 2.0

A browser-side document OCR workspace with evidence-based document category suggestions, multilingual OCR language choices, image-quality warnings, structured candidate extraction and human review. This remains a prototype, not a certified identity-verification system.

## What it does

- Accepts JPG, JPEG, PNG, WEBP and PDF files (15 MB maximum).
- Runs OCR in the browser using Tesseract.js, with conservative image upscaling and grayscale contrast enhancement before recognition.
- Passport scans attempt a specialist OCR-B/MRZ-trained Tesseract model and validate TD3 ICAO check digits locally.
- Malaysian JPN.AA-style birth-certificate profile extracts labelled child, father, mother and registration fields into an editable source-review checklist.
- Renders PDF pages in the browser using PDF.js.
- Offers English, Bahasa Melayu, Tamil, Simplified Chinese and Traditional Chinese Tesseract language choices, plus selected English mixed-language combinations. Model availability and recognition quality must be tested in the target browser/network.
- Offers Malaysian passport and MyKad review profiles, JPN.AA-style birth-certificate extraction, plus universal heuristic classification and an explicit unknown/review fallback.
- Shows editable extracted text, word count and the OCR engine's average confidence.
- Extracts explicit `Label: Value` lines as review-required candidate fields; exports JSON, CSV, Markdown and HTML, and supports copying text/JSON.
- Keeps scan history in memory for the current page session only.

## ATLAS 2.0 additions

- `universal-engine.js` performs evidence-based keyword classification, writing-system detection (Latin, Tamil and Chinese), conservative labelled-line extraction, Malaysian passport/MyKad field candidates and a lightweight image brightness/contrast assessment.
- Passport mode compares 0°, 90° and 270° page orientations using OCR keyword evidence, then compares automatic and sparse-text segmentation passes. This is a heuristic; inspect the preview and confirm fields manually.
- Unknown or ambiguous documents are labelled `Unknown / requires review`; the universal OCR path still attempts general OCR.
- Candidate fields are not verified facts. They are editable and require human comparison with the source document.
- Image quality assessment is a warning aid only. It does not reliably detect blur, perspective distortion, glare or cropping.
- The language selector includes Tamil and Chinese traineddata options. These choices request Tesseract language models at runtime; they have not been verified end-to-end in every browser in this build.

## Important accuracy and privacy notes

This is a practical OCR prototype, not a certified identity-verification or production document-AI system. OCR confidence is the OCR engine's recognition confidence, **not a guarantee of correctness or a measured real-world accuracy percentage**. Always verify critical names, identity numbers, dates, financial values and other important fields against the original document.

The application processes files in the browser and does not send document content to an application backend. It loads Tesseract.js, PDF.js, fonts and language data from third-party CDNs. Internet access is required for those resources. The CDN providers may receive normal network metadata, but the document itself is processed locally by the browser libraries.

## Run locally

No build step or package installation is required.

1. Extract the ZIP.
2. Open a terminal in the project folder.
3. Start a local static server:

   ```bash
   python -m http.server 8000
   ```

4. Open `http://localhost:8000` in your browser.
5. Choose a sample image or PDF and click **Start OCR scan**.

You can also open `index.html` directly, but a local server is recommended for browser compatibility.

## Project structure

```text
Intelligence-OCR-Appendix-1/
├── index.html
├── styles.css
├── app.js
├── document-engine.js
├── tests/
│   └── document-engine.test.js
├── THIRD_PARTY_NOTICES.md
├── README.md
├── DEPLOYMENT.md
├── OCR_ARCHITECTURE.md
├── SECURITY.md
├── VALIDATION_REPORT.md
├── CHANGELOG.md
└── .gitignore
```

## Supported document profiles

The profile selector includes auto detect, identity document, passport, invoice/receipt, certificate/licence, form/application and general document. Profile selection guides the workflow. The passport profile activates TD3 MRZ recognition and validation; the JPN.AA-style birth-certificate profile activates label/section-based field extraction. Neither performs official identity verification.

## How to use

1. Open **Document scanner** or use the overview upload area.
2. Select a supported image or PDF.
3. Choose a profile, or leave **Auto detect** selected.
4. Choose the OCR language.
5. Click **Start OCR scan** and wait for recognition.
6. Compare the extracted text with the preview.
7. Edit mistakes in the text area if needed.
8. Copy the text/JSON or download JSON/CSV.

## Known limitations

- Printed-text OCR is the main use case; handwriting, low-resolution images, glare, complex tables and unusual layouts may be misread.
- Multi-page PDFs are processed page-by-page, up to 20 pages.
- Both profile classification and universal category detection are keyword-based heuristics. They should be treated as suggestions, not verified classifiers.
- Key-value extraction in JSON is a basic `Label: Value` line parser.
- The specialist MRZ OCR model is loaded from a third-party CDN on demand; if unavailable, the app falls back to general OCR. TD3 parsing/check digits are implemented locally. Invalid or incomplete MRZ data is marked for review; valid check digits do not authenticate a passport.
- JPN birth-certificate extraction is label/section-based for the uploaded JPN.AA-style layout. It is not an official JPN verification and every extracted field must be checked against the original image.
- No specialist Malaysian NRIC, MyPR, CIDB, SSM, invoice arithmetic or identity validation engine is included.
- No persistent database, user accounts, audit trail, server API or batch queue is included.
- Language support depends on traineddata availability from the OCR CDN. Tamil and Chinese options have been added to the selector but still require live browser testing with their actual traineddata.
- The application requires an internet connection to load its external OCR/PDF libraries and language files.

## Testing

See `VALIDATION_REPORT.md` for the checks performed and limitations. This repository is a static browser app. Run `npm test` for deterministic parser, field-mapping, universal classification, script detection and candidate extraction tests.

## GitHub publishing

Follow `GITHUB_SETUP.md` to create the repository, upload the project files and publish the static site with GitHub Pages.

## Specialist recognition and source review

Passport processing uses the `mrz` traineddata distributed by `web-mrz-reader` (ISC package) through jsDelivr, with Tesseract.js as the runtime. The model is fetched only when a passport scan is attempted. The app then applies local ICAO TD3 field check-digit and composite check-digit validation. If the specialist model cannot load, general OCR is used as a fallback and the result remains review-required unless validation succeeds.

The birth-certificate profile recognises the JPN.AA-style certificate labels shown in the sample and groups values by child/father/mother sections. The extracted fields are editable and each has a manual confirmation checkbox. Confirmation means a human has compared the field to the source image; it is not an external registry check.

For best image quality, upload the original scan, keep the full document in frame, avoid glare and blur, and use approximately 300 DPI when scanning. Pixel dimensions are shown as a rough quality hint; they do not prove the scan DPI.

## Developer tests

Run the deterministic parser and field-mapping tests with:

```bash
npm test
```

The tests use a public ICAO specimen and synthetic birth-certificate text. Do not commit real passport or birth-certificate images, OCR output or personal data.


### ATLAS 1.2 update
The interface uses a mineral-paper and carbon palette with signal-lime accents. Automatic profile selection uses transparent weighted text signals and exports its matched evidence. Results can be exported as JSON, CSV, Markdown or a standalone HTML report. Profile detection is heuristic; it is not a document authenticity check.
