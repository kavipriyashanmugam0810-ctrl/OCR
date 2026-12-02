# Security and Privacy Notes

- Uploaded documents are processed in the user's browser; the app has no document upload endpoint.
- Object URLs are revoked when a new file is selected or the page is closed.
- File size is limited to 15 MB, and supported MIME types/extensions are checked.
- PDF input is rendered locally using PDF.js.
- OCR output is inserted into a textarea, not interpreted as HTML.
- The specialist MRZ traineddata is fetched from a third-party CDN only when passport processing is requested; the app does not upload the document image to that service.
- Filenames are sanitised before being displayed or exported.
- No API secrets, server credentials or document storage are included.
- Scan history exists only in JavaScript memory and is cleared on refresh or tab close.

## Deployment considerations

The app loads third-party JavaScript and language data from CDNs. Review and pin dependencies, self-host assets where practical, configure CSP and other security headers at the hosting layer, and assess the privacy implications of CDN requests before using sensitive documents.

This learning prototype has not undergone a formal penetration test, dependency audit or privacy/legal review. Do not use it as a production identity-verification system.
