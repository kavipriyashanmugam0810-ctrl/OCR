# Changelog

## 2.1.1 — Real image-region OCR correction

- Replaced the Malaysian identity review's text-only candidate path with dedicated image crops for each visible field.
- Passport fields are OCR'd independently after the page-orientation comparison.
- MyKad identity number, name, address, citizenship and gender are OCR'd from separate card regions.
- Added per-field NOT DETECTED state when a crop does not yield a usable candidate.
- Review panel now identifies the image-region OCR method.

## 2.1.0 — Malaysian identity-document review improvements

- Added explicit Malaysian MyKad and Malaysian passport profile choices.
- Added heuristic passport page orientation comparison at 0°, 90° and 270°.
- Added alternate sparse-text OCR pass for identity-document layouts.
- Added review fields for passport name, number, identity number, date/place of birth, nationality, sex, height, issue/expiry dates and issuing office.
- Added MyKad identity number, name, address, citizenship and gender candidates.
- Missing fields are explicitly shown as NOT DETECTED; candidates remain unconfirmed.
- Added synthetic unit tests for passport and MyKad field extraction.

## 2.0.0 — Universal recognition foundation

- Added universal document analysis with keyword evidence and unknown/review fallback.
- Added Latin, Tamil and Chinese script detection.
- Added conservative labelled-line field candidates with human-review status.
- Added image dimension, brightness and contrast warnings.
- Added Tamil, Simplified Chinese and Traditional Chinese OCR language choices.
- Integrated universal analysis and quality signals into scan exports.
- Expanded deterministic unit tests and documentation.

This release is a foundation, not complete support for every listed document type. See `VALIDATION_REPORT.md` for tested functionality and outstanding work.
