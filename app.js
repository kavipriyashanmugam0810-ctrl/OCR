(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const MAX_FILE_BYTES = 15 * 1024 * 1024;
  const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);
  let selectedFile = null;
  let previewUrl = null;
  let latestResult = null;
  let history = [];
  let worker = null;
  let busy = false;

  // Theme preference: persisted locally, with a light theme as the default.
  const themeToggle = $("theme-toggle");
  function applyTheme(theme) {
    const dark = theme === "dark";
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    if (themeToggle) {
      themeToggle.setAttribute("aria-label", dark ? "Switch to light theme" : "Switch to dark theme");
      themeToggle.title = dark ? "Switch to light theme" : "Switch to dark theme";
      themeToggle.querySelector(".theme-icon").textContent = dark ? "☀" : "☾";
      themeToggle.querySelector(".theme-label").textContent = dark ? "Light mode" : "Dark mode";
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.content = dark ? "#0c1220" : "#f3f6fb";
  }
  let savedTheme = "light";
  try { savedTheme = localStorage.getItem("intelligence-ocr-theme") || "light"; } catch {}
  applyTheme(savedTheme);
  if (themeToggle) themeToggle.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    applyTheme(next);
    try { localStorage.setItem("intelligence-ocr-theme", next); } catch {}
  });

  const views = ["workspace", "scanner", "history"];
  function showView(name) {
    views.forEach(v => $("view-" + v).classList.toggle("active", v === name));
    document.querySelectorAll(".nav-item").forEach(b => b.classList.toggle("active", b.dataset.view === name));
    $("crumb-current").textContent = name === "workspace" ? "Overview" : name === "scanner" ? "Document scanner" : "Scan history";
    if (name === "scanner") $("profile-select").focus({ preventScroll: true });
  }
  document.querySelectorAll(".nav-item").forEach(b => b.addEventListener("click", () => showView(b.dataset.view)));
  $("back-overview").addEventListener("click", () => showView("workspace"));
  $("browse-btn").addEventListener("click", () => $("file-input").click());
  $("mini-browse").addEventListener("click", () => $("file-input").click());

  function toast(message) {
    const el = $("toast"); el.textContent = message; el.classList.add("show");
    clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.remove("show"), 2600);
  }
  function formatBytes(bytes) { return bytes < 1024*1024 ? `${(bytes/1024).toFixed(0)} KB` : `${(bytes/1024/1024).toFixed(1)} MB`; }
  function safeName(name) { return name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").slice(0, 120); }
  function resetResult() {
    latestResult = null; $("result-content").hidden = true; $("result-empty").hidden = false;
    if ($("structured-review")) $("structured-review").hidden = true;
    if ($("passport-mrz-review")) $("passport-mrz-review").hidden = true;
    $("progress-wrap").hidden = true; $("result-status").textContent = "Waiting";
    $("result-status").className = "result-status"; setPipeline(0);
  }
  function setPipeline(step) {
    const items = [...$("pipeline-list").children];
    items.forEach((li, i) => { li.classList.toggle("done", i < step); li.classList.toggle("current", i === step); li.querySelector("span").textContent = i < step ? "✓" : String(i+1); });
  }
  function acceptFile(file) {
    if (!file) return;
    const typeOk = ALLOWED.has(file.type) || /\.(jpe?g|png|webp|pdf)$/i.test(file.name);
    if (!typeOk) { toast("Unsupported file. Choose JPG, PNG, WEBP or PDF."); return; }
    if (file.size > MAX_FILE_BYTES) { toast("File is larger than 15 MB. Please choose a smaller file."); return; }
    if (file.size === 0) { toast("This file is empty."); return; }
    selectedFile = file;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(file);
    $("selected-name").textContent = safeName(file.name);
    $("selected-meta").textContent = `${formatBytes(file.size)} · ${file.type || "Document"}`;
    $("preview-filename").textContent = safeName(file.name);
    $("preview-subtitle").textContent = `${formatBytes(file.size)} · Ready to scan`;
    $("preview-pages").textContent = "";
    const stage = $("preview-stage"); stage.replaceChildren();
    if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
      const msg = document.createElement("div"); msg.className = "preview-empty";
      msg.innerHTML = '<div class="empty-file">PDF</div><strong>PDF selected</strong><span>Pages will be rendered when scanning starts.</span>';
      stage.append(msg);
    } else {
      const img = document.createElement("img"); img.alt = "Selected document preview"; img.src = previewUrl;
      img.onerror = () => { stage.textContent = "Preview unavailable for this image."; };
      stage.append(img);
    }
    $("process-btn").disabled = false; resetResult(); showView("scanner");
  }
  $("file-input").addEventListener("change", e => { acceptFile(e.target.files[0]); e.target.value = ""; });
  ["drop-zone","mini-drop"].forEach(id => {
    const el = $(id);
    ["dragenter","dragover"].forEach(evt => el.addEventListener(evt, e => { e.preventDefault(); el.classList.add("dragover"); }));
    ["dragleave","drop"].forEach(evt => el.addEventListener(evt, e => { e.preventDefault(); el.classList.remove("dragover"); }));
    el.addEventListener("drop", e => acceptFile(e.dataTransfer.files[0]));
  });

  async function loadImage(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = () => reject(new Error("The image could not be opened. It may be damaged.")); img.src = url; });
      if (!img.naturalWidth || !img.naturalHeight) throw new Error("The image has no readable dimensions.");
      return { source: img, width: img.naturalWidth, height: img.naturalHeight, cleanup: () => URL.revokeObjectURL(url) };
    } catch (e) { URL.revokeObjectURL(url); throw e; }
  }
  async function pdfPages(file) {
    if (!window.pdfjsLib) throw new Error("PDF support library did not load. Check your internet connection and refresh the page.");
    pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    const bytes = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: bytes }).promise;
    if (pdf.numPages > 20) throw new Error("This demo supports up to 20 PDF pages per scan.");
    const pages = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const baseViewport = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(4.17, 3200 / baseViewport.width) });
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
      await page.render({ canvasContext: ctx, viewport }).promise;
      pages.push({ source: canvas, width: canvas.width, height: canvas.height, pageNumber: i });
    }
    $("preview-pages").textContent = `${pdf.numPages} page${pdf.numPages === 1 ? "" : "s"}`;
    if (pages[0]) { const preview = document.createElement("canvas"); preview.width = pages[0].width; preview.height = pages[0].height; preview.getContext("2d").drawImage(pages[0].source,0,0); $("preview-stage").replaceChildren(preview); }
    return pages;
  }
  function prepareCanvas(source, width, height) {
    // Upscale small scans and apply gentle grayscale contrast enhancement.
    // This is intentionally conservative: avoid hard thresholding that can
    // erase fine MRZ strokes, security-print details or faint form text.
    const longest = Math.max(width, height);
    const scale = Math.min(3, 2400 / longest);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);

    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const pixels = image.data;
    const contrast = 1.18;
    for (let i = 0; i < pixels.length; i += 4) {
      const gray = 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
      const enhanced = Math.max(0, Math.min(255, (gray - 128) * contrast + 128));
      pixels[i] = pixels[i + 1] = pixels[i + 2] = enhanced;
    }
    ctx.putImageData(image, 0, 0);
    return canvas;
  }
  function renderPassportMRZ(parsed, needsReview=false) {
    const section=$("passport-mrz-review");
    if (!section) return;
    section.hidden=!parsed;
    if (!parsed) return;
    $("mrz-validation-status").textContent=parsed.valid
      ? (needsReview ? "Checks passed · manual review" : "All check digits passed")
      : "Validation failed — review";
    $("mrz-validation-status").className=parsed.valid && !needsReview?"validation-pass":"validation-fail";
    $("mrz-lines").textContent=(parsed.lines||[]).join("\n");
    const checks=$("mrz-checks"); checks.replaceChildren();
    Object.entries(parsed.checks||{}).forEach(([name,ok])=>{
      const item=document.createElement("span");
      item.className="mrz-check "+(ok?"pass":"fail");
      item.textContent=(ok?"✓ ":"⚠ ")+name.replace(/([A-Z])/g," $1");
      checks.append(item);
    });
    const fields=$("mrz-fields"); fields.replaceChildren();
    Object.entries(parsed.fields||{}).forEach(([key,value])=>{
      if (!value) return;
      const item=document.createElement("div");
      const label=document.createElement("small"); label.textContent=key.replace(/([A-Z])/g," $1");
      const val=document.createElement("strong"); val.textContent=value;
      item.append(label,val); fields.append(item);
    });
  }
  function renderStructuredFields(result) {
    const section = $("structured-review");
    const target = $("structured-fields");
    if (!section || !target) return;
    target.replaceChildren();
    if (!result || !result.fields || !result.fields.length) {
      section.hidden = true;
      return;
    }
    section.hidden = false;
    const title=$("structured-review-title"), description=$("structured-review-description");
    if(title) title.textContent=result.method==="dedicated image-region OCR"
      ? `${result.profile} · Image-region field review` : "Structured field review";
    if(description) description.textContent=result.method==="dedicated image-region OCR"
      ? "ATLAS scanned separate image crops for each field. Compare every candidate with the original; missing fields remain NOT DETECTED."
      : "Compare each extracted value with the original document preview. Confirm fields individually.";
    result.fields.forEach((field, index) => {
      const row = document.createElement("div");
      row.className = "structured-field";
      const label = document.createElement("label");
      label.textContent = field.label;
      const input = document.createElement("input");
      input.type = "text";
      input.value = field.value || "";
      input.dataset.fieldIndex = String(index);
      input.addEventListener("input", () => { field.value = input.value; field.confirmed = false; updateFieldReviewStatus(result); });
      const status = document.createElement("small");
      status.className = "field-validation " + (field.status === "format_plausible" ? "plausible" : "review");
      status.textContent = field.reason;
      const confirmLabel = document.createElement("label");
      confirmLabel.className = "field-confirm";
      const check = document.createElement("input");
      check.type = "checkbox";
      check.checked = !!field.confirmed;
      check.addEventListener("change", () => { field.confirmed = check.checked; updateFieldReviewStatus(result); });
      confirmLabel.append(check, document.createTextNode(" I checked this against the original"));
      row.append(label,input,status,confirmLabel);
      target.append(row);
    });
    updateFieldReviewStatus(result);
  }
  function updateFieldReviewStatus(result) {
    const total = result.fields.length;
    const confirmed = result.fields.filter(f => f.confirmed).length;
    $("field-review-status").textContent = `${confirmed}/${total} verified by reviewer`;
  }
  function detectHighResolution(source, width, height) {
    const longest = Math.max(width,height);
    return { width, height, recommended: width >= 1800 && height >= 1200,
      message: width >= 1800 && height >= 1200
        ? "Image dimensions are suitable for detailed OCR; true DPI depends on the scanner metadata."
        : `Low-resolution image (${width} × ${height}). For important identity fields, rescan at 300 DPI or upload a larger original.` };
  }
  function makeMrzCrop(source, width, height) {
    // ICAO TD3 passport MRZ is normally in the lower portion of the data page.
    // Crop the bottom band, upscale it, and keep the full-width character row.
    const cropY = Math.floor(height * 0.80);
    const cropHeight = Math.max(1, height - cropY);
    const canvas = document.createElement("canvas");
    const scale = Math.min(5, 3600 / width);
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(cropHeight * scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, cropY, width, cropHeight, 0, 0, canvas.width, canvas.height);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const px = data.data;
    for (let i = 0; i < px.length; i += 4) {
      const gray = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      const enhanced = Math.max(0, Math.min(255, (gray - 128) * 1.32 + 128));
      px[i] = px[i + 1] = px[i + 2] = enhanced;
    }
    ctx.putImageData(data, 0, 0);
    return canvas;
  }
  function formatMrzLines(raw) {
    const lines = raw.split(/\r?\n/)
      .map(x => x.toUpperCase().replace(/[^A-Z0-9<]/g, ""))
      .filter(x => x.length >= 25);

    return lines.slice(0, 2).map((rawLine, index) => {
      let normalized = rawLine;
      let inferredFillers = false;
      let paddedFillers = false;

      // TD3 line 1: after the surname/given-name separator, a run of 3+
      // filler symbols marks the trailing filler zone. OCR sometimes reads
      // the repeated '<' glyph as L/K in this trailing zone. Convert only
      // that trailing zone, never letters inside the actual name.
      if (index === 0 && normalized.startsWith("P<")) {
        const fillerStart = normalized.search(/<{3,}/);
        if (fillerStart >= 0) {
          const prefix = normalized.slice(0, fillerStart);
          const tail = normalized.slice(fillerStart);
          const correctedTail = tail.replace(/[A-Z0-9]/g, "<");
          inferredFillers = correctedTail !== tail;
          normalized = prefix + correctedTail;
          // TD3 line 1 is exactly 44 characters. If OCR has stopped early
          // inside the already-detected trailing filler zone, pad only that
          // trailing zone with '<'. Mark it as inferred so it is reviewed.
          if (normalized.length < 44) {
            normalized = normalized.padEnd(44, "<");
            paddedFillers = true;
          }
        }
      }

      const originalLength = normalized.length;
      const clipped = normalized.length > 44;
      if (clipped) normalized = normalized.slice(0, 44);

      return {
        text: normalized,
        rawText: rawLine,
        length: normalized.length,
        originalLength,
        expectedTd3Length: normalized.length === 44,
        clippedExtraCharacters: clipped,
        inferredFillers,
        paddedFillers,
        possibleFillerConfusion: /L{3,}/.test(normalized)
      };
    });
  }
  function wordCount(text) { return (text.trim().match(/\S+/g) || []).length; }
  function classify(text, selected) {
    if (selected !== "auto") return selected;
    const t = text.toLowerCase();
    // Transparent weighted keyword scoring: ties fall back to General rather than guessing.
    const signals = [
      ["Passport / identity", [/passport/g, /nationality/g, /machine readable/g, /mrz/g, /p<mys/g, /date of expiry/g]],
      ["Identity document", [/mykad/g, /identity card/g, /kad pengenalan/g, /no\.? kp/g, /ic no/g, /warganegara/g]],
      ["Invoice / receipt", [/invoice/g, /subtotal/g, /tax invoice/g, /amount due/g, /total due/g, /receipt/g, /unit price/g]],
      ["Certificate / licence", [/certificate/g, /certified/g, /licence/g, /license/g, /valid until/g, /registration no/g]],
      ["Form / application", [/application/g, /please complete/g, /form no/g, /checkbox/g, /tick one/g, /signature/g]],
      ["Malaysian birth certificate", [/birth certificate/g, /sijil kelahiran/g, /jpn\.aa/g, /date and time of birth/g]]
    ];
    const ranked = signals.map(([name, patterns]) => ({ name, score: patterns.reduce((n, re) => n + (t.match(re) || []).length, 0) }))
      .sort((a,b) => b.score-a.score);
    return ranked[0].score > 0 && ranked[0].score > (ranked[1]?.score || 0) ? ranked[0].name : "General document";
  }
  function profileEvidence(text, profile) {
    const t = text.toLowerCase();
    const map = {
      "Passport / identity": ["passport", "nationality", "mrz", "date of expiry"],
      "Identity document": ["mykad", "identity card", "kad pengenalan", "no. kp"],
      "Invoice / receipt": ["invoice", "subtotal", "amount due", "total"],
      "Certificate / licence": ["certificate", "licence", "license", "valid until"],
      "Form / application": ["application", "please complete", "signature", "checkbox"],
      "Malaysian birth certificate": ["birth certificate", "sijil kelahiran", "jpn.aa"]
    };
    const terms = map[profile] || [];
    const matched = terms.filter(term => t.includes(term));
    return { matched_signals: matched, signal_count: matched.length, method: "keyword evidence heuristic", note: "Document type is a suggestion based on visible text, not an authoritative classification." };
  }
  function confidenceLabel(n) {
    if (n >= 90) return "High";
    if (n >= 80) return "Acceptable";
    return "Low — review required";
  }
  function extractKeyValues(text) {
    const lines = text.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const fields = [];
    for (const line of lines) {
      const match = line.match(/^([^:：]{2,45})\s*[:：]\s*(.{1,120})$/);
      if (match) fields.push({ label: match[1].trim(), value: match[2].trim() });
    }
    return fields;
  }
  function download(name, content, mime) {
    const blob = new Blob([content], {type:mime});
    const url = URL.createObjectURL(blob); const a = document.createElement("a");
    a.href=url; a.download=name; document.body.append(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function makeExport() {
    const text = $("ocr-output").value;
    return {
      application: "Intelligence OCR",
      project: "Appendix 1",
      source_file: safeName(selectedFile?.name || "unknown"),
      document_profile: latestResult?.profile || "General document",
      profile_evidence: latestResult?.profileEvidence || null,
      language: $("language-select").value,
      extracted_text: text,
      detected_fields: extractKeyValues(text),
      structured_document_fields: latestResult?.birthResult?.fields || [],
      identity_document_fields: latestResult?.identityResult?.fields || [],
      universal_candidate_fields: latestResult?.universal?.fields || [],
      universal_document_analysis: latestResult?.universal || null,
      image_quality_assessment: latestResult?.quality || null,
      passport_mrz: latestResult?.mrzParsed || null,
      metrics: { word_count: wordCount(text), average_ocr_confidence: latestResult?.confidence ?? null, confidence_label: latestResult ? confidenceLabel(latestResult.confidence) : "Unavailable" },
      review_recommended: latestResult ? (
        !!latestResult.reviewRequired ||
        latestResult.confidence < 80 ||
        !!(latestResult.mrzParsed && !latestResult.mrzParsed.valid) ||
        !!(latestResult.birthResult && latestResult.birthResult.fields.some(f => !f.confirmed)) ||
        !!(latestResult.universal && latestResult.universal.fields.length)
      ) : true,
      reviewer_confirmed_fields: latestResult?.birthResult?.fields?.filter(f => f.confirmed).map(f => f.key) || [],
      note: "OCR output may contain recognition errors. Verify important information against the original document."
    };
  }

  function rotatePage(source, width, height, degrees) {
    if (!degrees) return { source, width, height, rotation: 0 };
    const canvas = document.createElement("canvas");
    const swap = Math.abs(degrees) === 90;
    canvas.width = swap ? height : width;
    canvas.height = swap ? width : height;
    const ctx = canvas.getContext("2d");
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(degrees * Math.PI / 180);
    ctx.drawImage(source, -width / 2, -height / 2, width, height);
    return { source: canvas, width: canvas.width, height: canvas.height, rotation: degrees };
  }
  function passportEvidenceScore(text, profile = "passport") {
    const t = String(text || "").toLowerCase();
    const terms = profile === "mykad"
      ? ["mykad","kad pengenalan","identity card","nama","name","warganegara","perempuan","lelaki","alamat"]
      : ["passport","malaysia","name","nationality","date of birth","place of birth","sex","height","date of expiry","issuing office","p<mys"];
    return terms.reduce((n,term) => n + (t.includes(term) ? 3 : 0), 0)
      + (/\b[A-Z]\d{7,9}\b/i.test(text) ? 2 : 0)
      + (/\b\d{2}\s+[A-Z]{3}\s+\d{4}\b/i.test(text) ? 2 : 0);
  }

  function identityRegionCanvas(source, width, height, box, scale = 3) {
    const [x1,y1,x2,y2] = box;
    const sx = Math.max(0, Math.floor(width*x1)), sy = Math.max(0, Math.floor(height*y1));
    const sw = Math.min(width-sx, Math.ceil(width*(x2-x1))), sh = Math.min(height-sy, Math.ceil(height*(y2-y1)));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(sw*scale)); canvas.height = Math.max(1, Math.round(sh*scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle="#fff"; ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.imageSmoothingEnabled=true; ctx.imageSmoothingQuality="high";
    ctx.drawImage(source,sx,sy,sw,sh,0,0,canvas.width,canvas.height);
    const image=ctx.getImageData(0,0,canvas.width,canvas.height), px=image.data;
    for(let i=0;i<px.length;i+=4){
      const gray=.299*px[i]+.587*px[i+1]+.114*px[i+2];
      const v=Math.max(0,Math.min(255,(gray-128)*1.45+128));
      px[i]=px[i+1]=px[i+2]=v;
    }
    ctx.putImageData(image,0,0);
    return canvas;
  }
  function valueFromRegion(text, kind) {
    const raw=String(text||"").replace(/\r/g,"").trim();
    const lines=raw.split("\n").map(x=>x.trim()).filter(Boolean);
    if(kind==="mykad_id" || kind==="passport_identity") {
      const m=raw.replace(/[Oo]/g,"0").match(/\d{6}\s*[- ]?\s*\d{2}\s*[- ]?\s*\d{4}/);
      return m ? m[0].replace(/\s/g,"").replace(/^(\d{6})(\d{2})(\d{4})$/,"$1-$2-$3") : "";
    }
    if(kind==="passport_number") {
      const m=raw.toUpperCase().match(/\b[A-Z]\s?\d{7,9}\b/);
      return m ? m[0].replace(/\s/g,"") : "";
    }
    if(kind==="date") {
      const m=raw.toUpperCase().match(/\b\d{1,2}\s+[A-Z]{3}\s+\d{4}\b/);
      return m ? m[0] : "";
    }
    if(kind==="height") {
      const m=raw.match(/\b\d{2,3}\s*cm\b/i); return m ? m[0].replace(/\s+/g," ") : "";
    }
    if(kind==="sex") {
      const m=raw.match(/\bP\s*[-–]?\s*([MF])\b/i) || raw.match(/\b(FEMALE|MALE|PEREMPUAN|LELAKI)\b/i);
      return m ? (m[1].length===1 ? `P-${m[1].toUpperCase()}` : m[1].toUpperCase()) : "";
    }
    if(kind==="gender") {
      const m=raw.match(/\b(PEREMPUAN|LELAKI|FEMALE|MALE)\b/i); return m ? m[1].toUpperCase() : "";
    }
    if(kind==="citizenship") {
      const m=raw.match(/\b(WARGANEGARA|BUKAN WARGANEGARA)\b/i); return m ? m[1].toUpperCase() : "";
    }
    if(kind==="name") {
      const candidates=lines.map(x=>x.toUpperCase().replace(/[^A-Z /'-]/g," ").replace(/\s+/g," ").trim())
        .filter(x=>x.split(/\s+/).length>=2 && !/KAD PENGENALAN|IDENTITY CARD|NAMA|NAME|MALAYSIA/.test(x));
      return candidates.sort((a,b)=>b.length-a.length)[0] || "";
    }
    if(kind==="address") {
      return lines.map(x=>x.replace(/[^A-Z0-9 ,./-]/gi," ").replace(/\s+/g," ").trim())
        .filter(x=>x.length>=4 && !/^[=~|]+$/.test(x)).join(", ");
    }
    if(kind==="place" || kind==="nationality" || kind==="office") {
      const words=lines.map(x=>x.replace(/[^A-Z ,'-]/gi," ").replace(/\s+/g," ").trim())
        .filter(x=>x.length>=3 && !/^(TEMPAT LAHIR|PLACE OF BIRTH|WARGANEGARA|NATIONALITY|PEJABAT PENGELUAR|ISSUING OFFICE)$/i.test(x));
      if(kind==="nationality") return words.find(x=>/MALAYSIA|MYS/i.test(x)) || "";
      if(kind==="place") return words.find(x=>/SELANGOR|PULAU PINANG|JOHOR|PERAK|KEDAH|KELANTAN|TERENGGANU|PAHANG|SABAH|SARAWAK|MELAKA|NEGERI SEMBILAN|KUALA LUMPUR|PUTRAJAYA/i.test(x)) || words[0] || "";
      return words.sort((a,b)=>b.length-a.length)[0] || "";
    }
    return "";
  }
  async function recognizeIdentityRegions(worker, page, profile, setProgress) {
    const passport = ["passport","my-passport"].includes(profile);
    const specs = passport ? [
      ["Passport number",[.70,.105,.96,.245],"passport_number",7],
      ["Full name",[.285,.205,.64,.325],"name",6],
      ["Nationality",[.285,.285,.56,.425],"nationality",6],
      ["Identity number",[.585,.285,.84,.425],"passport_identity",6],
      ["Date of birth",[.285,.375,.56,.505],"date",6],
      ["Place of birth",[.585,.375,.86,.505],"place",6],
      ["Sex",[.285,.455,.52,.585],"sex",6],
      ["Height",[.585,.455,.83,.585],"height",6],
      ["Date of issue",[.285,.535,.57,.665],"date",6],
      ["Date of expiry",[.585,.535,.87,.665],"date",6],
      ["Issuing office",[.285,.615,.62,.745],"office",6]
    ] : [
      ["Identity number",[.035,.225,.39,.305],"mykad_id",6],
      ["Full name",[.025,.625,.54,.735],"name",6],
      ["Address",[.02,.765,.59,.995],"address",4],
      ["Citizenship",[.69,.84,.98,.91],"citizenship",6],
      ["Gender",[.69,.90,.985,.99],"gender",6]
    ];
    const fields=[];
    for(let i=0;i<specs.length;i++){
      const [label,box,kind,psm]=specs[i];
      setProgress(`Reading ${passport?"passport":"MyKad"} field ${i+1} of ${specs.length}: ${label}…`, 95 + (i/specs.length)*4);
      const crop=identityRegionCanvas(page.source,page.width,page.height,box,passport?4:3);
      await worker.setParameters({ tessedit_pageseg_mode:String(psm), tessedit_char_whitelist:"", preserve_interword_spaces:"1" });
      const result=await worker.recognize(crop);
      const value=valueFromRegion(result.data.text,kind);
      fields.push({key:label.toLowerCase().replace(/[^a-z0-9]+/g,"_"),label,value,page:1,
        status:value?"needs_review":"not_detected",reviewStatus:value?"REVIEW REQUIRED":"NOT DETECTED",
        reason:value?`Read from a dedicated ${label.toLowerCase()} image region. Verify every character against the original.`:"The dedicated field region did not produce a reliable candidate. Try a sharper, straight-on scan.",
        confirmed:false,source:"dedicated image-region OCR",ocrConfidence:Number(result.data.confidence||0)});
    }
    await worker.setParameters({ tessedit_pageseg_mode:"3", tessedit_char_whitelist:"" });
    return {profile:passport?"Malaysian passport":"Malaysian MyKad",fields,method:"dedicated image-region OCR",note:"Region OCR candidates are unverified and require human review."};
  }

  function profileReviewFields(text, selectedProfile, mrzParsed, regionResult) {
    if (regionResult?.fields?.length) {
      const fields=regionResult.fields;
      if (selectedProfile==="passport" || selectedProfile==="my-passport") {
        const mrz=mrzParsed?.fields||{};
        for (const [label,value] of [["Full name",mrz.fullName],["Passport number",mrz.passportNumber],["Date of birth",mrz.dateOfBirth],["Nationality",mrz.nationality],["Sex",mrz.sex],["Date of expiry",mrz.dateOfExpiry]]) {
          const f=fields.find(x=>x.label===label);
          if(f && !f.value && value){ f.value=String(value); f.status="needs_review"; f.reviewStatus="REVIEW REQUIRED"; f.reason="Candidate supplied by passport MRZ parsing; verify against the visual field."; f.source="MRZ candidate"; }
        }
      }
      return regionResult;
    }
    if (!window.ATLASUniversalEngine?.extractMalaysiaProfile) return null;
    const isPassport = selectedProfile === "passport" || selectedProfile === "my-passport" ||
      /passport|p<mys/i.test(text);
    const isMyKad = selectedProfile === "mykad" ||
      (selectedProfile === "identity" && /mykad|kad pengenalan|identity card/i.test(text));
    if (!isPassport && !isMyKad) return null;
    const parsed = isPassport && mrzParsed?.fields ? {
      fields: {
        passportNumber: mrzParsed.fields.passportNumber,
        fullName: mrzParsed.fields.fullName,
        nationality: mrzParsed.fields.nationality,
        dateOfBirth: mrzParsed.fields.dateOfBirth,
        sex: mrzParsed.fields.sex,
        dateOfExpiry: mrzParsed.fields.dateOfExpiry
      }
    } : null;
    return window.ATLASUniversalEngine.extractMalaysiaProfile(text, isPassport ? "passport" : "mykad", parsed);
  }

  async function runOCR() {
    if (!selectedFile || busy) return;
    busy = true; $("process-btn").disabled = true; $("result-empty").hidden = true; $("result-content").hidden = true; $("progress-wrap").hidden = false;
    $("result-status").textContent = "Processing"; $("result-status").className = "result-status";
    const setProgress = (label, pct) => { $("progress-label").textContent = label; $("progress-percent").textContent = `${Math.round(pct)}%`; $("progress-fill").style.width = `${Math.max(0,Math.min(100,pct))}%`; };
    try {
      setPipeline(0); setProgress("Preparing document…", 3);
      let pages;
      if (selectedFile.type === "application/pdf" || /\.pdf$/i.test(selectedFile.name)) pages = await pdfPages(selectedFile);
      else { const img = await loadImage(selectedFile); pages = [img]; }
      if (!pages.length) throw new Error("No readable pages were found.");
      const firstPage = pages[0];
      const quality = window.ATLASUniversalEngine
        ? window.ATLASUniversalEngine.assessImage(firstPage.source, firstPage.width, firstPage.height)
        : { warnings: [] };
      const resolution = detectHighResolution(firstPage.source, firstPage.width, firstPage.height);
      if ($("resolution-note")) $("resolution-note").textContent = resolution.message + " The browser cannot infer true DPI from pixel dimensions alone.";
      setPipeline(1); setProgress("Loading OCR engine…", 8);
      if (!window.Tesseract) throw new Error("OCR engine did not load. Check your internet connection and refresh the page.");
      if (worker) { try { await worker.terminate(); } catch {} worker = null; }
      const lang = $("language-select").value;
      const selectedProfile = $("profile-select").value;
      worker = await Tesseract.createWorker(lang, 1, { logger: m => {
        if (m.status === "loading tesseract core") setProgress("Loading recognition engine…", 10);
        else if (m.status === "loading language traineddata") setProgress("Downloading language data…", 16);
        else if (m.status === "initializing api") setProgress("Preparing recognition…", 22);
        else if (m.status === "recognizing text") {
          const pagePct = (m.progress || 0) * 65;
          setProgress(`Recognising page ${Math.min(pages.length, Math.floor((pagePct/65)*pages.length)+1)} of ${pages.length}…`, 25 + pagePct);
        }
      }});
      // For passport pages, compare upright/quarter-turn orientations using visible passport vocabulary.
      // This is a heuristic orientation selection, not a document authenticity check.
      if (["passport","my-passport"].includes(selectedProfile) || /passport|p<mys/i.test(selectedFile.name)) {
        setProgress("Checking passport page orientation…", 22);
        const first = pages[0];
        let best = { page: first, score: -1, rotation: 0 };
        for (const angle of [0, 90, -90]) {
          const candidate = rotatePage(first.source, first.width, first.height, angle);
          await worker.setParameters({ tessedit_pageseg_mode: "6", tessedit_char_whitelist: "" });
          const attempt = await worker.recognize(candidate.source);
          const score = passportEvidenceScore(attempt.data.text || "", selectedProfile) + Number(attempt.data.confidence || 0) / 30;
          if (score > best.score) best = { page: candidate, score, rotation: angle };
        }
        pages[0] = { ...first, source: best.page.source, width: best.page.width, height: best.page.height, rotation: best.rotation };
        if (best.rotation) setProgress(`Corrected page orientation (${best.rotation > 0 ? "clockwise" : "counter-clockwise"} 90°)…`, 24);
      }
      // Automatic page segmentation plus a sparse-text comparison for identity layouts.
      await worker.setParameters({ tessedit_pageseg_mode: "3", tessedit_char_whitelist: "" });
      const pageResults = []; let confTotal = 0; let confCount = 0;
      for (let i=0;i<pages.length;i++) {
        const page = pages[i]; const canvas = prepareCanvas(page.source,page.width,page.height);
        const result = await worker.recognize(canvas);
        let bestResult = result;
        const isIdentityLayout = ["passport","my-passport","mykad","identity"].includes(selectedProfile);
        if (isIdentityLayout) {
          await worker.setParameters({ tessedit_pageseg_mode: "11", tessedit_char_whitelist: "" });
          const sparse = await worker.recognize(canvas);
          const scoreA = passportEvidenceScore(result.data.text || "", selectedProfile) + (result.data.text || "").length / 500;
          const scoreB = passportEvidenceScore(sparse.data.text || "", selectedProfile) + (sparse.data.text || "").length / 500;
          if (scoreB > scoreA) bestResult = sparse;
          await worker.setParameters({ tessedit_pageseg_mode: "3", tessedit_char_whitelist: "" });
        }
        const text = bestResult.data.text || "";
        pageResults.push({ page: i+1, text, confidence: Number(bestResult.data.confidence || 0), alternateText: bestResult === result ? "" : (result.data.text || "") });
        confTotal += Number(result.data.confidence || 0); confCount++;
        setProgress(`Recognised page ${i+1} of ${pages.length}`, 25 + ((i+1)/pages.length)*65);
        if (page.cleanup) page.cleanup();
      }
      let mrzResult = null;
      const likelyPassport = ["passport","my-passport"].includes(selectedProfile) ||
        /passport|p<|mrz|nationality/i.test(pageResults.map(p => p.text).join("\n"));
      if (likelyPassport && pages[0]) {
        try {
          setProgress("Running passport MRZ-focused recognition…", 91);
          const first = pages[0];
          const mrzCanvas = makeMrzCrop(first.source, first.width, first.height);
          let mrzWorker = null;
          try {
            // Specialist OCR-B/MRZ traineddata is distributed with web-mrz-reader.
            // Tesseract.js loads it on demand; the general OCR worker remains the fallback.
            mrzWorker = await Tesseract.createWorker("mrz", 1, {
              langPath: "https://cdn.jsdelivr.net/npm/web-mrz-reader@2.0.3/public/model",
              gzip: true,
              logger: m => {
                if (m.status === "loading language traineddata") setProgress("Loading specialist passport OCR-B model…", 92);
              }
            });
          } catch (modelError) {
            console.warn("Specialist MRZ model unavailable; using general OCR fallback.", modelError);
            mrzWorker = worker;
          }
          const mrzAttempts = [];
          for (const psm of ["6", "11"]) {
            await mrzWorker.setParameters({
              tessedit_pageseg_mode: psm,
              tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<"
            });
            const attempt = await mrzWorker.recognize(mrzCanvas);
            const parsed = formatMrzLines(attempt.data.text || "");
            const structureScore =
              (parsed.some(line => line.text.startsWith("P<")) ? 100 : 0) +
              parsed.reduce((score, line) => score + Math.max(0, 44 - Math.abs(44 - line.length)), 0) +
              (parsed.length === 2 ? 20 : 0);
            mrzAttempts.push({ lines: parsed, confidence: Number(attempt.data.confidence || 0), structureScore, psm });
          }
          mrzAttempts.sort((a, b) => b.structureScore - a.structureScore || b.confidence - a.confidence);
          const bestMrz = mrzAttempts[0];
          const mrzLines = bestMrz ? bestMrz.lines : [];
          mrzResult = {
            text: mrzLines.map(x => x.text).join("\n"),
            confidence: bestMrz?.confidence || 0,
            lines: mrzLines,
            method: `OCR-B MRZ model / fallback · PSM ${bestMrz?.psm || "?"}`
          };
          if (mrzWorker && mrzWorker !== worker) { try { await mrzWorker.terminate(); } catch {} }
          await worker.setParameters({ tessedit_pageseg_mode: "3", tessedit_char_whitelist: "" });
        } catch (mrzError) {
          console.warn("MRZ-focused recognition unavailable:", mrzError);
        }
      }
      setPipeline(2); setProgress("Preparing review result…", 94);
      const combined = pageResults.map(p => `--- Page ${p.page} ---\n${p.text.trim()}`).join("\n\n").trim();
      const confidence = confCount ? confTotal/confCount : 0;
      const profile = classify(combined,$("profile-select").value);
      const universal = window.ATLASUniversalEngine ? window.ATLASUniversalEngine.analyse(combined) : null;
      const mrzParsed = mrzResult && window.IntelligenceDocumentEngine
        ? window.IntelligenceDocumentEngine.parseTD3(mrzResult.text) : null;
      const mrzNeedsReview = !!(likelyPassport && (
        !mrzParsed || !mrzParsed.valid ||
        (mrzResult && mrzResult.lines.some(line => line.inferredFillers || line.paddedFillers || line.clippedExtraCharacters))
      ));
      const mrzNotice = likelyPassport
        ? `\n\nMRZ VALIDATION: ${mrzParsed?.valid ? "All ICAO TD3 check digits passed." : "NOT VERIFIED — " + (mrzParsed?.errors || ["MRZ unavailable"]).join(" ")}`
        : "";
      const finalText = mrzResult && mrzResult.text
        ? `${combined}\n\n--- Specialist passport MRZ OCR (${mrzResult.method}) ---\n${mrzResult.text}${mrzNotice}`
        : combined + mrzNotice;
      const birthResult = /birth certificate|sijil kelahiran|jpn\.aa\d+/i.test(combined) && window.IntelligenceDocumentEngine
        ? window.IntelligenceDocumentEngine.extractBirthCertificate(combined) : null;
      const identityProfile = ["passport","my-passport","mykad"].includes(selectedProfile)
        ? selectedProfile : (selectedProfile==="identity" && /mykad|kad pengenalan|identity card/i.test(combined) ? "mykad" : null);
      const regionResult = identityProfile ? await recognizeIdentityRegions(worker,pages[0],identityProfile,setProgress) : null;
      const identityResult = profileReviewFields(combined, selectedProfile, mrzParsed, regionResult);
      latestResult = { text: finalText, confidence, profile, profileEvidence: profileEvidence(combined, profile), pages: pageResults, mrz: mrzResult, mrzParsed, birthResult, identityResult, universal, quality,
        reviewRequired: confidence < 80 || mrzNeedsReview || !!(birthResult && birthResult.fields.length) || !!(identityResult && identityResult.fields.length) || !!(universal && universal.fields.length) || !!(quality.warnings && quality.warnings.length) };
      $("ocr-output").value = finalText;
      const reviewFields = identityResult || birthResult || (universal && universal.fields.length ? { fields: universal.fields } : null);
      renderStructuredFields(reviewFields);
      renderPassportMRZ(mrzParsed, mrzNeedsReview);
      $("result-words").textContent = wordCount(finalText).toLocaleString();
      $("result-confidence").textContent = `${Math.round(confidence)}% · ${confidenceLabel(confidence)}`;
      $("result-profile").textContent = universal
        ? (universal.category === "Unknown / requires review" ? "Unknown / requires review" : `${profile} · ${universal.category}`)
        : profile;
      if (quality.warnings && quality.warnings.length) {
        $("review-alert").hidden = false;
        $("review-alert").textContent = "Image quality warning: " + quality.warnings.join(" ");
      }
      $("review-alert").hidden = !latestResult.reviewRequired;
      $("result-content").hidden = false; $("progress-wrap").hidden = true;
      const needsReview = latestResult.reviewRequired || !combined;
      $("result-status").textContent = needsReview ? "Review required" : "Checks passed";
      $("result-status").className = "result-status " + (needsReview ? "warning" : "complete");
      setProgress("Complete",100); setPipeline(3);
      history.unshift({name:safeName(selectedFile.name),words:wordCount(combined),confidence,profile});
      renderHistory(); updateStats();
      if (!combined) toast("No text was detected. Try a clearer image or another language.");
      else toast("OCR scan completed. Please review the extracted text.");
    } catch (err) {
      console.error("OCR processing error:",err);
      $("progress-wrap").hidden = true; $("result-empty").hidden = false;
      $("result-empty").querySelector("strong").textContent = "We couldn't process this document";
      $("result-empty").querySelector("small").textContent = err.message || "An unexpected error occurred.";
      $("result-status").textContent = "Failed"; $("result-status").className = "result-status warning";
      toast(err.message || "OCR failed. Please try again.");
    } finally {
      if (worker) { try { await worker.terminate(); } catch {} worker = null; }
      busy = false; $("process-btn").disabled = !selectedFile;
    }
  }
  $("process-btn").addEventListener("click",runOCR);
  $("ocr-output").addEventListener("input", () => { if (latestResult) latestResult.edited = true; });
  $("copy-text").addEventListener("click", async () => { try { await navigator.clipboard.writeText($("ocr-output").value); toast("Extracted text copied."); } catch { toast("Clipboard access is unavailable in this browser."); } });
  $("copy-json").addEventListener("click", async () => { try { await navigator.clipboard.writeText(JSON.stringify(makeExport(),null,2)); toast("JSON copied."); } catch { toast("Clipboard access is unavailable in this browser."); } });
  $("download-json").addEventListener("click", () => download("intelligence-ocr-result.json",JSON.stringify(makeExport(),null,2),"application/json"));
  $("download-md").addEventListener("click", () => {
    const data = makeExport();
    const md = `# Intelligence OCR report\n\n- **Source:** ${data.source_file}\n- **Profile:** ${data.document_profile}\n- **OCR confidence:** ${data.metrics.average_ocr_confidence == null ? "Unavailable" : Math.round(data.metrics.average_ocr_confidence)+"%"}\n- **Words:** ${data.metrics.word_count}\n- **Review recommended:** ${data.review_recommended ? "Yes" : "No"}\n\n## Extracted text\n\n\`\`\`text\n${data.extracted_text}\n\`\`\`\n\n> OCR output may contain errors. Verify against the original document.\n`;
    download("intelligence-ocr-report.md",md,"text/markdown;charset=utf-8");
  });
  $("download-html").addEventListener("click", () => {
    const data = makeExport();
    const esc = value => String(value ?? "").replace(/[&<>\"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
    const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Intelligence OCR report</title><style>body{font:15px/1.6 system-ui;max-width:900px;margin:48px auto;padding:0 22px;color:#17221d}header{border-bottom:3px solid #b8df62;padding-bottom:18px}small{color:#64736a}pre{white-space:pre-wrap;background:#f1f4ec;padding:20px;border-radius:12px} .flag{color:#8a5b16;font-weight:700}</style><header><small>ATLAS · APPENDIX 1</small><h1>Document intelligence report</h1><p>${esc(data.source_file)}</p></header><p><b>Detected profile:</b> ${esc(data.document_profile)}</p><p><b>OCR confidence:</b> ${data.metrics.average_ocr_confidence == null ? "Unavailable" : Math.round(data.metrics.average_ocr_confidence)+"%"}</p><p><b>Words:</b> ${data.metrics.word_count}</p><p class="flag">${data.review_recommended ? "Manual review recommended" : "No automatic review flag"}</p><h2>Extracted text</h2><pre>${esc(data.extracted_text)}</pre><small>OCR output may contain recognition errors. Verify important information against the original document.</small></html>`;
    download("intelligence-ocr-report.html",html,"text/html;charset=utf-8");
  });
  $("download-csv").addEventListener("click", () => {
    const rows = [["page","text"],...(latestResult?.pages || [{page:1,text:$("ocr-output").value}]).map(p=>[p.page,p.text])];
    const csv = rows.map(row=>row.map(v=>`"${String(v??"").replace(/"/g,'""')}"`).join(",")).join("\r\n");
    download("intelligence-ocr-result.csv",csv,"text/csv;charset=utf-8");
  });
  function renderHistory() {
    const target=$("history-list"); target.replaceChildren();
    if (!history.length) { const e=document.createElement("div");e.className="history-empty";e.textContent="No scans yet. Your completed scans will appear here.";target.append(e);return; }
    history.forEach(item=>{const row=document.createElement("div");row.className="history-row";
      const name=document.createElement("strong");name.textContent=item.name;
      const words=document.createElement("span");words.textContent=item.words.toLocaleString();
      const conf=document.createElement("span");conf.textContent=`${Math.round(item.confidence)}%`;
      const status=document.createElement("span");status.className="history-status";status.textContent=item.confidence<65?"Review":"Completed";
      row.append(name,words,conf,status);target.append(row);});
  }
  function updateStats() {
    $("stat-total").textContent=history.length.toLocaleString();
    $("stat-words").textContent=history.reduce((n,x)=>n+x.words,0).toLocaleString();
    $("stat-review").textContent=history.filter(x=>x.confidence<80).length.toLocaleString();
  }
  $("clear-history").addEventListener("click",()=>{history=[];renderHistory();updateStats();toast("Session history cleared.");});
  renderHistory(); updateStats();
  window.addEventListener("beforeunload",()=>{if(previewUrl)URL.revokeObjectURL(previewUrl);if(worker)worker.terminate();});
})();
