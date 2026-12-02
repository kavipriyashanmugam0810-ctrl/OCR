# ATLAS 2.0 Deployment

## Existing GitHub Pages site

The target is the existing repository `kisshyen/Intelligence-OCR`, not a newly created repository.

1. Back up or clone the existing repository.
2. Replace its tracked project files with the contents of this package's `ATLAS-2.0` folder. Preserve the `.git` directory.
3. Review changes and ensure no secrets or personal documents are present.
4. Commit and push to the branch currently used by GitHub Pages (normally `main`).
5. In **Settings → Pages**, retain the existing source configuration. If none exists, select **Deploy from a branch**, `main`, `/ (root)`.
6. Wait for deployment and test the published URL.

See `GITHUB_SETUP.md` for beginner-friendly GitHub Desktop and command-line instructions.

## Local preview

Run the following from the extracted project folder:

```bash
python -m http.server 8000
```

Open `http://localhost:8000`.

## Hosting and privacy notes

This static application has no backend endpoint for document uploads. It currently loads Tesseract.js, PDF.js, the PDF worker, fonts and OCR language data from third-party CDNs. The document is processed in the browser, but the application is not fully offline and normal network metadata is visible to CDN providers.

For a controlled deployment, review and pin dependency assets, self-host the OCR/PDF libraries and language data, test worker paths on GitHub Pages, and configure suitable security headers where the host supports them. Self-hosting/offline operation is not part of this verified release.
