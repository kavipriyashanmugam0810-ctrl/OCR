# Update the existing ATLAS GitHub repository

This package is an upgrade for the existing repository:

https://github.com/kisshyen/Intelligence-OCR

Do **not** create a second repository unless you intentionally want a separate test project.

## Option A — GitHub Desktop (recommended for beginners)

1. Install and open GitHub Desktop: https://desktop.github.com/
2. Sign in to the GitHub account that has write access to `kisshyen/Intelligence-OCR`.
3. Choose **File → Clone repository** and select `kisshyen/Intelligence-OCR`.
4. Keep a backup copy of the cloned folder before replacing files.
5. Extract `ATLAS-2.0-Universal-OCR.zip`.
6. Copy the contents inside the extracted `ATLAS-2.0` folder into the cloned repository folder, replacing files when prompted. Keep the `.git` folder untouched.
7. In GitHub Desktop, review the changed-file list. Confirm that no personal documents, API keys, `.env` files or private test samples are included.
8. Enter a commit summary such as `Upgrade ATLAS to universal OCR foundation`.
9. Select **Commit to main** (or commit to a separate branch first if you want review).
10. Select **Push origin**.

## Option B — Git command line

```bash
git clone https://github.com/kisshyen/Intelligence-OCR.git
cd Intelligence-OCR
# Back up this folder, then copy the extracted ATLAS-2.0 contents here.
git status
git add .
git commit -m "Upgrade ATLAS to universal OCR foundation"
git push origin main
```

If Git reports that the remote branch has new commits, fetch/pull and resolve the changes rather than force-pushing.

## Publish / update GitHub Pages

1. Open the existing repository on GitHub.
2. Go to **Settings → Pages**.
3. Keep the repository's existing publishing source if it is already working.
4. If Pages is not configured, choose **Deploy from a branch**, branch `main`, folder `/ (root)`, then save.
5. Wait for the deployment to complete and open the published URL.

## Verify after publishing

- Refresh the site with a hard reload.
- Test a synthetic, non-sensitive image or PDF.
- Test English OCR first, then each additional language separately.
- Verify candidate fields are shown as unconfirmed until manually checked.
- Test JSON, CSV, Markdown and HTML exports.
- Check browser developer tools for failed OCR model or PDF worker requests.

Never test with real identity documents or confidential company files on a public repository.
