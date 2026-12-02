# ATLAS 2.0 OCR Architecture

## Processing flow

```text
User selects image/PDF
        |
        +--> file extension/MIME/size checks
        |
        +--> PDF.js page render or local image decode
        |
        +--> passport orientation comparison (0°, 90°, 270°) where passport mode is selected
        |
        +--> lightweight image brightness/contrast + dimensions warning
        |
        +--> grayscale/contrast preparation
        |
        +--> Tesseract.js OCR using selected language model(s)
        |
        +--> profile-specific paths (Malaysian passport visual-field candidates + TD3 MRZ / MyKad field candidates / JPN.AA-style birth certificate)
        |
        +--> Universal engine
                 |-- keyword-evidence category suggestion
                 |-- Latin/Tamil/Chinese script detection
                 |-- explicit Label: Value candidate extraction
                 |-- unknown/ambiguous fallback
        |
        +--> editable OCR output + candidate field review + exports
```

## Main modules

- `index.html`: semantic application layout and language/profile controls.
- `styles.css`: responsive visual system and themes.
- `app.js`: file validation, previews, PDF rendering, OCR lifecycle, profile routing, review UI, history and exports.
- `document-engine.js`: deterministic ICAO TD3 parser/check-digit validation and JPN.AA-style birth-certificate field mapping.
- `universal-engine.js`: heuristic category classification, Unicode script detection, conservative labelled-line extraction and image brightness/contrast warnings.
- `tests/`: deterministic unit tests.

## Classification and extraction limitations

Universal classification uses explicit keyword evidence. Ties and no-signal cases return `Unknown / requires review`. This is not machine-learning document understanding and does not identify issuing authorities or prove authenticity.

Generic field extraction only recognises OCR lines in `Label: Value` or `Label：Value` form. Malaysian passport/MyKad paths add conservative label/next-line and format-based candidates, but do not yet perform robust spatial field detection, document-image segmentation, or arbitrary label/value association. Complex tables, handwritten fields and multi-column layouts remain unsupported. Each candidate is marked for human review.

## Language support

The UI offers Tesseract language identifiers `eng`, `msa`, `tam`, `chi_sim`, `chi_tra` and selected combinations. Adding a selector option does not prove that a model downloaded, loaded or recognised a representative document correctly. Live tests with real traineddata and representative multilingual samples remain required.

## Privacy and dependencies

Document bytes are decoded and OCR is performed in the browser; there is no application backend or document upload endpoint. The app still downloads JavaScript libraries, PDF worker code, fonts and language traineddata from third-party CDNs. Therefore it is not fully offline and CDN requests expose ordinary network metadata. Self-hosting and offline behaviour have not been implemented or verified.

## Accuracy semantics

- OCR confidence is the engine's own confidence metric, not a probability of correctness.
- Category scores are heuristic signal counts, not calibrated probabilities.
- Candidate fields are unverified.
- MRZ checksum success means internal data consistency only.
- Manual confirmation means a person compared the value with the displayed source; it is not government registry verification.
