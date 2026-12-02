(() => {
  "use strict";
  const RULES = [
    { category: "Government / identity", terms: ["mykad","mykid","identity card","kad pengenalan","passport","immigration","jabatan pendaftaran","jpn"] },
    { category: "Academic / education", terms: ["transcript","academic record","university","polytechnic","diploma","degree","examination result","certificate of achievement"] },
    { category: "Financial / banking", terms: ["bank statement","account statement","transaction","debit","credit","balance","kwsp","epf","payslip","tax invoice"] },
    { category: "Medical / healthcare", terms: ["laboratory report","medical report","patient","diagnosis","prescription","hospital","reference range"] },
    { category: "Legal / official", terms: ["agreement","affidavit","court","statutory declaration","tenancy","hereby agree","legal notice"] },
    { category: "Business / employment", terms: ["invoice","purchase order","delivery order","quotation","employment offer","resume","curriculum vitae","company registration"] },
    { category: "Certificate / licence", terms: ["birth certificate","sijil kelahiran","marriage certificate","driving licence","driving license","certificate"] }
  ];
  function detectScripts(text) {
    const checks = [
      ["Tamil", /[\u0B80-\u0BFF]/],
      ["Chinese", /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/],
      ["Latin", /[A-Za-z]/]
    ];
    return checks.filter(([,re]) => re.test(text)).map(([name]) => name);
  }
  function classify(text) {
    const lower = String(text || "").toLowerCase();
    const ranked = RULES.map(rule => ({
      category: rule.category,
      evidence: rule.terms.filter(term => lower.includes(term)),
      score: rule.terms.filter(term => lower.includes(term)).length
    })).sort((a,b) => b.score - a.score);
    const winner = ranked[0];
    if (!winner || winner.score === 0 || (ranked[1] && ranked[1].score === winner.score)) {
      return { category: "Unknown / requires review", confidence: "not_estimated", evidence: [] };
    }
    return { category: winner.category, confidence: "heuristic_signal_count", evidence: winner.evidence };
  }
  function extractFields(text) {
    const lines = String(text || "").split(/\r?\n/);
    const fields = [];
    const seen = new Set();
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      const m = line.match(/^([^:：]{2,48})\s*[:：]\s*(.{1,180})$/);
      if (!m) continue;
      const label = m[1].trim();
      const value = m[2].trim();
      const key = (label + "\u0000" + value).toLowerCase();
      if (!value || seen.has(key)) continue;
      seen.add(key);
      fields.push({
        key: `line_${i+1}`, label, value, page: null, sourceLine: i+1,
        status: "needs_review", reviewStatus: "NOT REVIEWED",
        reason: "Label/value pattern detected in OCR text; compare with the original document.",
        confirmed: false
      });
    }
    return fields;
  }
  function assessImage(source, width, height) {
    const warnings = [];
    if (Math.min(width, height) < 900) warnings.push("Low pixel dimensions may limit recognition of small text.");
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 320 / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return { warnings: ["Image quality could not be assessed in this browser."], brightness: null, contrast: null };
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let sum = 0, sumSq = 0, count = 0;
    for (let i = 0; i < data.length; i += 16) {
      const gray = 0.299 * data[i] + 0.587 * data[i+1] + 0.114 * data[i+2];
      sum += gray; sumSq += gray * gray; count++;
    }
    const brightness = count ? sum / count : 0;
    const contrast = count ? Math.sqrt(Math.max(0, sumSq / count - brightness * brightness)) : 0;
    if (brightness < 65) warnings.push("Image appears dark; shadows may affect OCR.");
    if (brightness > 225) warnings.push("Image appears very bright; glare or faded text may affect OCR.");
    if (contrast < 35) warnings.push("Low image contrast may affect text recognition.");
    return { width, height, brightness: Math.round(brightness), contrast: Math.round(contrast), warnings };
  }

  function field(label, value, reason, status = "needs_review") {
    return { key: label.toLowerCase().replace(/[^a-z0-9]+/g,"_"), label, value: value || "", page: 1,
      status, reviewStatus: value ? "REVIEW REQUIRED" : "NOT DETECTED", reason,
      confirmed: false, source: value ? "OCR text pattern" : "not detected" };
  }
  function linesOf(text) { return String(text || "").split(/\r?\n/).map(x => x.replace(/\s+/g," ").trim()).filter(Boolean); }
  function findLabelValue(lines, patterns) {
    for (let i=0;i<lines.length;i++) {
      const line = lines[i];
      for (const pattern of patterns) {
        const m = line.match(pattern);
        if (m && m[1] && m[1].trim().length > 1) return m[1].trim();
        if (pattern.test(line) && lines[i+1] && !/^(name|passport|malaysia|mykad|identity|date|tarikh|tempat|jantina|tinggi|nationality)/i.test(lines[i+1])) {
          const next = lines[i+1].replace(/^[^A-Z0-9]+/i,"").trim();
          if (next.length > 0 && next.length < 100) return next;
        }
      }
    }
    return "";
  }
  function extractMalaysiaProfile(text, kind, mrz = null) {
    const lines = linesOf(text);
    const all = lines.join("\n");
    const compact = all.replace(/\s/g,"");
    const get = (label, patterns) => findLabelValue(lines, patterns);
    const result = [];
    if (kind === "passport") {
      const mrzFields = mrz && mrz.fields ? mrz.fields : {};
      const passportNo = get("Passport number", [
        /(?:passport.*(?:no\.?|number)|no\.?\s*pasport)\s*[:#-]?\s*([A-Z0-9]{6,12})/i,
        /(?:passport.*(?:no\.?|number)|no\.?\s*pasport)/i
      ]) || mrzFields.passportNumber || "";
      const name = get("Full name", [
        /(?:name\s*\/\s*name|name)\s*[:#-]?\s*([A-Z][A-Z '<-]{4,})/i
      ]) || mrzFields.fullName || "";
      const dob = get("Date of birth", [/(?:date\s*of\s*birth|tarikh\s*lahir)\s*[:#-]?\s*([0-9]{1,2}\s*[A-Z]{3}\s*[0-9]{4}|[0-9./-]{6,10})/i]) || mrzFields.dateOfBirth || "";
      const place = get("Place of birth", [/(?:place\s*of\s*birth|tempat\s*lahir)\s*[:#-]?\s*([A-Z][A-Z ,.-]{2,})/i]);
      const nationality = get("Nationality", [/(?:nationality|warganegara)\s*[:#-]?\s*([A-Z]{3,})/i]) || mrzFields.nationality || "";
      const sex = get("Sex", [/(?:sex|jantina)\s*[:#-]?\s*(M|F|P|L|MALE|FEMALE|LELAKI|PEREMPUAN)\b/i, /^(?:sex|jantina)$/i]) || mrzFields.sex || "";
      const height = get("Height", [/(?:height|tinggi)\s*[:#-]?\s*([0-9]{2,3}\s*cm)/i]);
      const expiry = get("Date of expiry", [/(?:date\s*of\s*expiry|date\s*of\s*expiry|tarikh\s*tamat)\s*[:#-]?\s*([0-9]{1,2}\s*[A-Z]{3}\s*[0-9]{4}|[0-9./-]{6,10})/i]) || mrzFields.dateOfExpiry || "";
      const issue = get("Date of issue", [/(?:date\s*of\s*issue|tarikh\s*dikeluarkan)\s*[:#-]?\s*([0-9]{1,2}\s*[A-Z]{3}\s*[0-9]{4}|[0-9./-]{6,10})/i]);
      const office = get("Issuing office", [/(?:issuing\s*office|pejabat\s*pengeluar)\s*[:#-]?\s*([A-Z][A-Z ,.-]{2,})/i]);
      const identity = get("Identity number", [/(?:identity\s*no\.?|identity\s*number|no\.?\s*pengenalan)\s*[:#-]?\s*([0-9 -]{10,16})/i]);
      const candidates = [
        ["Full name",name],["Passport number",passportNo],["Identity number",identity],["Date of birth",dob],
        ["Place of birth",place],["Nationality",nationality],["Sex",sex],["Height",height],
        ["Date of issue",issue],["Date of expiry",expiry],["Issuing office",office]
      ];
      candidates.forEach(([label,value]) => result.push(field(label,value,"Passport field candidate. Compare with the visible passport; MRZ-derived values are not authenticity verification.")));
      return { profile:"Malaysian passport", fields:result, note:"Layout-aware labels and MRZ fallback are heuristic; all values require human review." };
    }
    const idMatch = all.match(/(\d{6})\s*[- ]\s*(\d{2})\s*[- ]\s*(\d{4})/);
    const name = get("Full name", [/(?:nama|name)\s*[:#-]?\s*([A-Z][A-Z .'-]{4,})/i]) ||
      lines.find(x => /^[A-Z][A-Z ./'-]{8,}$/.test(x) && !/KAD PENGENALAN|IDENTITY CARD|MALAYSIA|MYKAD/.test(x)) || "";
    const addressStart = lines.findIndex(x => /^(?:NO\.?|LOT|JALAN|LORONG|BLOCK|BLOK|TINGKAT|SEKSYEN|TAMAN)\b/i.test(x));
    let address = addressStart >= 0 ? lines.slice(addressStart,addressStart+4).join(", ") : "";
    const gender = (all.match(/\b(PEREMPUAN|LELAKI|FEMALE|MALE)\b/i)||[])[1] || "";
    const citizen = (all.match(/\b(WARGANEGARA|BUKAN WARGANEGARA)\b/i)||[])[1] || "";
    const candidates = [
      ["Identity number",idMatch ? `${idMatch[1]}-${idMatch[2]}-${idMatch[3]}` : ""],
      ["Full name",name],["Address",address],["Citizenship",citizen],["Gender",gender]
    ];
    candidates.forEach(([label,value]) => result.push(field(label,value,"MyKad field candidate. Compare with the visible card; no identity or authenticity verification is performed.")));
    return { profile:"Malaysian MyKad", fields:result, note:"MyKad field candidates are heuristic and require human review." };
  }

  function analyse(text) {
    const source = String(text || "");
    const classification = classify(source);
    return {
      category: classification.category,
      classificationMethod: "keyword evidence heuristic",
      classificationEvidence: classification.evidence,
      classificationConfidence: classification.confidence,
      scriptsDetected: detectScripts(source),
      fields: extractFields(source),
      fallbackUsed: classification.category === "Unknown / requires review",
      note: "Classification and field candidates are heuristic. They are not proof of document type, authenticity, or correctness."
    };
  }
  window.ATLASUniversalEngine = { analyse, classify, detectScripts, extractFields, assessImage, extractMalaysiaProfile };
})();