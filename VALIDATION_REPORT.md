# Validation Report — ATLAS 2.1.1 Image-Region OCR Correction

## Material change to the scanning path

This build adds a second OCR stage that reads cropped image regions independently after the full-page OCR pass. The Malaysian passport profile crops the passport number, name, nationality, identity number, date/place of birth, sex, height, issue date, expiry date and issuing office. The MyKad profile crops the identity number, name, address, citizenship and gender. It uses Tesseract page-segmentation modes selected for each region. This is image-region OCR, not only regex parsing of the original full-page OCR text.

Passport mode retains the orientation comparison (0°, 90°, 270°) before the field crops are made. Crop values remain unconfirmed and must be checked by a person. Empty values are shown as NOT DETECTED.

## Tests executed

- `node --check app.js` — passed.
- `node --check document-engine.js` — passed.
- `node --check universal-engine.js` — passed.
- `npm test` — 8 passed, 0 failed.
- ZIP integrity — passed.

## Local OCR crop experiments

Using the user-supplied sample images with local Tesseract CLI (English model), I tested the same approximate crop regions and segmentation modes used by this build:

- MyKad: separate crops produced OCR candidates for the identity number, name, multi-line address, citizenship and gender. Some character errors remain possible.
- Passport: after rotating the supplied page to landscape, separate crops produced candidates for passport number, name, nationality, identity number, date of birth, place of birth, sex, height, issue date, expiry date and issuing office. Some small labels are noisy; field value crops are used to reduce label/value mixing.

These CLI experiments are a useful crop-layout check, not a browser end-to-end test or a statistically meaningful accuracy benchmark.

## Not verified

- Browser end-to-end upload and OCR using the app's CDN-loaded Tesseract.js runtime.
- Accuracy across different MyKad generations, passport layouts, scan qualities, camera angles and lighting.
- Real-world field-level precision/recall, CER/WER, handwriting, or all government document types.
- Government database verification or document authenticity.

Never commit original identity documents or personal test scans to a public repository. MRZ check digits validate internal consistency only; they do not prove authenticity.
