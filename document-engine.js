(() => {
  "use strict";
  const weights = [7, 3, 1];
  function charValue(ch) {
    if (ch === "<") return 0;
    if (/^[0-9]$/.test(ch)) return Number(ch);
    if (/^[A-Z]$/.test(ch)) return ch.charCodeAt(0) - 55;
    return -1;
  }
  function checkDigit(data) {
    let sum = 0;
    for (let i = 0; i < data.length; i++) {
      const value = charValue(data[i]);
      if (value < 0) return null;
      sum += value * weights[i % 3];
    }
    return String(sum % 10);
  }
  function check(data, digit) {
    return /^\d$/.test(digit || "") && checkDigit(data) === digit;
  }
  function dateFromYYMMDD(value, kind) {
    if (!/^\d{6}$/.test(value)) return null;
    const yy = Number(value.slice(0, 2));
    const mm = Number(value.slice(2, 4));
    const dd = Number(value.slice(4, 6));
    if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
    const now = new Date().getFullYear();
    let year = Math.floor(now / 100) * 100 + yy;
    if (kind === "birth" && year > now) year -= 100;
    if (kind === "expiry" && year < now - 20) year += 100;
    const date = new Date(Date.UTC(year, mm - 1, dd));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== mm - 1 || date.getUTCDate() !== dd) return null;
    return `${year.toString().padStart(4,"0")}-${value.slice(2,4)}-${value.slice(4,6)}`;
  }
  function parseTD3(input) {
    const lines = String(input || "").toUpperCase().split(/\r?\n/)
      .map(x => x.replace(/[^A-Z0-9<]/g, ""))
      .filter(Boolean);
    if (lines.length < 2) return { format: "TD3", valid: false, errors: ["Two MRZ lines are required."], checks: {} };
    const l1 = lines[0].slice(0,44).padEnd(44,"<");
    const l2 = lines[1].slice(0,44).padEnd(44,"<");
    const shapeOk = lines[0].length === 44 && lines[1].length === 44;
    const docNo = l2.slice(0,9), docCheck = l2[9];
    const dob = l2.slice(13,19), dobCheck = l2[19];
    const expiry = l2.slice(21,27), expiryCheck = l2[27];
    const optional = l2.slice(28,42), optionalCheck = l2[42];
    const compositeData = l2.slice(0,10) + l2.slice(13,20) + l2.slice(21,43);
    const checks = {
      documentNumber: check(docNo, docCheck),
      dateOfBirth: check(dob, dobCheck),
      expiryDate: check(expiry, expiryCheck),
      optionalData: check(optional, optionalCheck),
      composite: check(compositeData, l2[43])
    };
    const names = l1.slice(5).split("<<");
    const surname = (names[0] || "").replace(/</g," ").trim();
    const givenNames = (names[1] || "").replace(/</g," ").trim();
    const errors = [];
    if (!shapeOk) errors.push("Each TD3 line must contain exactly 44 characters.");
    for (const [key, ok] of Object.entries(checks)) if (!ok) errors.push(`${key} check digit failed.`);
    if (!l1.startsWith("P<")) errors.push("TD3 passport document code must begin with P<.");
    const birthIso = dateFromYYMMDD(dob,"birth");
    const expiryIso = dateFromYYMMDD(expiry,"expiry");
    if (!birthIso) errors.push("Date of birth is not a valid calendar date.");
    if (!expiryIso) errors.push("Expiry date is not a valid calendar date.");
    const valid = shapeOk && Object.values(checks).every(Boolean) && l1.startsWith("P<") && !!birthIso && !!expiryIso;
    return {
      format:"TD3", valid, lines:[l1,l2], checks, errors,
      fields:{
        issuingCountry:l1.slice(2,5).replace(/</g,""),
        surname, givenNames, fullName:[givenNames,surname].filter(Boolean).join(" "),
        passportNumber:docNo.replace(/</g,""), nationality:l2.slice(10,13),
        dateOfBirth:birthIso, sex:l2[20] === "<" ? "unspecified" : l2[20],
        dateOfExpiry:expiryIso, personalNumber:optional.replace(/<+$/,"")
      },
      note: valid ? "All TD3 check digits passed. This validates MRZ data integrity, not passport authenticity." :
        "MRZ not verified. Do not use extracted identity fields until the MRZ is corrected and all required checks pass."
    };
  }

  const birthFieldDefinitions = [
    ["registrationArea","Registration area","registration area|kawasan pendaftaran",null],
    ["registrationCentre","Registration centre","registration centre|pusat pendaftaran",null],
    ["registerNumber","Register number","register no\\.?|no\\.? daftar",null],
    ["childFullName","Child full name","full name|nama penuh", "child"],
    ["childDateOfBirth","Child date of birth","date and time of birth|tarikh dan waktu kelahiran|date of birth", "child"],
    ["childPlaceOfBirth","Child place of birth","place of birth|tempat kelahiran", "child"],
    ["childGender","Child gender","gender|sex|jantina", "child"],
    ["childCitizenship","Child citizenship status","status of citizenship|taraf kewarganegaraan", "child"],
    ["childRace","Child race","race|keturunan", "child"],
    ["childReligion","Child religion","religion|agama", "child"],
    ["fatherName","Father name","name|nama", "father"],
    ["fatherIdentityNumber","Father identity card number","identity card no\\.?|identity card number|no\\.? kad pengenalan|no\\.? ked pengenalan", "father"],
    ["fatherAge","Father age","age|umur", "father"],
    ["fatherOtherDocument","Father other document","types and no\\.? of other document|jenis dan no\\.? dokumen lain", "father"],
    ["fatherResidenceStatus","Father residence status","status of residence|taraf pemastautin", "father"],
    ["fatherRace","Father race","race|keturunan", "father"],
    ["fatherReligion","Father religion","religion|agama", "father"],
    ["motherName","Mother name","name|nama", "mother"],
    ["motherIdentityNumber","Mother identity card number","identity card no\\.?|identity card number|no\\.? kad pengenalan|no\\.? ked pengenalan", "mother"],
    ["motherAge","Mother age","age|umur", "mother"],
    ["motherOtherDocument","Mother other document","types and no\\.? of other document|jenis dan no\\.? dokumen lain", "mother"],
    ["motherResidenceStatus","Mother residence status","status of residence|taraf pemastautin", "mother"],
    ["motherRace","Mother race","race|keturunan", "mother"],
    ["motherReligion","Mother religion","religion|agama", "mother"],
    ["residenceAddress","Residence address","residence address|alamat tempat tinggal",null],
    ["registrationDate","Registration date","date of registration|tarikh pendaftaran",null]
  ];
  function cleanValue(s) {
    return String(s || "").replace(/^[\s:|–—-]+|[\s|]+$/g,"").replace(/\s{2,}/g," ").trim();
  }
  function extractBirthCertificate(text) {
    const lines = String(text || "").split(/\r?\n/).map(cleanValue).filter(Boolean);
    const found = new Map();
    let section = null;
    const sectionOf = line => {
      const t=line.toLowerCase();
      if (/kanak-kanak|\bchild\b/.test(t)) return "child";
      if (/\bbapa\b|\bfather\b/.test(t)) return "father";
      if (/\bibu\b|\bmother\b/.test(t)) return "mother";
      return null;
    };
    for (let i=0;i<lines.length;i++) {
      const line=lines[i], lower=line.toLowerCase();
      const detectedSection=sectionOf(lower);
      if (detectedSection) section=detectedSection;
      for (const [key,label,aliasPattern,requiredSection] of birthFieldDefinitions) {
        if (found.has(key) || (requiredSection && requiredSection !== section)) continue;
        const aliases=aliasPattern.split("|");
        let matched=null, matchIndex=-1;
        for (const alias of aliases) {
          const re=new RegExp(alias,"i");
          const m=re.exec(line);
          if (m) { matched=m[0]; matchIndex=m.index; break; }
        }
        if (!matched) continue;
        // Avoid treating a section heading as a value and require label-like context.
        const before=line.slice(0,matchIndex).trim();
        if (requiredSection && /^(bapa|father|ibu|mother|kanak-kanak|child)$/i.test(line.trim())) continue;
        let value=cleanValue(line.slice(matchIndex+matched.length));
        value=value.replace(/^[\s:：./-]+/,"");
        if (!value && lines[i+1]) {
          const nextSection=sectionOf(lines[i+1].toLowerCase());
          const nextLooksLabel=birthFieldDefinitions.some(([, , aliases2, sec]) =>
            (!sec || sec===section) && aliases2.split("|").some(a=>new RegExp(a,"i").test(lines[i+1]))
          );
          if (!nextSection && !nextLooksLabel) value=lines[i+1];
        }
        if (!value) continue;
        let status="needs_review";
        let reason="Compare this value with the original certificate.";
        if (/Date|registrationDate/i.test(key)) {
          status=/\d{1,2}\s+[A-Za-z]{3,}\s+\d{4}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}/.test(value)?"format_plausible":"needs_review";
          reason="Date pattern check only; verify exact date and time against source.";
        } else if (/Age$/.test(key)) {
          status=/^\d{1,3}$/.test(value)?"format_plausible":"needs_review";
          reason="Numeric age format check only.";
        } else if (/IdentityNumber$/.test(key)) {
          status=/^[0-9 -]{8,20}$/.test(value)?"format_plausible":"needs_review";
          reason="Format check only; no identity number lookup or verification is performed.";
        }
        found.set(key,{key,label,value,status,reason,sourceLine:line,confirmed:false});
      }
    }
    return {
      documentType:"Malaysian birth certificate (JPN.AA-style field profile)",
      fields:Array.from(found.values()),
      note:"Label- and section-based extraction. Each value must be checked against the original certificate; this is not an official JPN verification."
    };
  }
  window.IntelligenceDocumentEngine = { parseTD3, checkDigit, extractBirthCertificate };
})();