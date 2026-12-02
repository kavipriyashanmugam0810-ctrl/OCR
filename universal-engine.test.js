const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const context = { window: {}, document: {} };
vm.runInNewContext(fs.readFileSync(require("node:path").join(__dirname, "..", "universal-engine.js"), "utf8"), context);
const engine = context.window.ATLASUniversalEngine;

test("recognises category only when there is unambiguous keyword evidence", () => {
  assert.equal(engine.classify("BANK STATEMENT\nAccount balance").category, "Financial / banking");
  assert.equal(engine.classify("random text with no known label").category, "Unknown / requires review");
});

test("detects Tamil, Chinese and Latin writing systems independently", () => {
  assert.deepEqual(Array.from(engine.detectScripts("வணக்கம்")), ["Tamil"]);
  assert.deepEqual(Array.from(engine.detectScripts("你好")), ["Chinese"]);
  assert.deepEqual(Array.from(engine.detectScripts("Hello வணக்கம் 你好")), ["Tamil", "Chinese", "Latin"]);
});

test("extracts only explicit label-value lines and marks them for review", () => {
  const fields = engine.extractFields("Name: Kavi\nDate of Birth: 03/08/2006\nUnlabelled content");
  assert.equal(fields.length, 2);
  assert.equal(fields[0].value, "Kavi");
  assert.equal(fields[0].reviewStatus, "NOT REVIEWED");
  assert.equal(fields[0].confirmed, false);
});


test("Malaysian passport profile exposes field candidates and explicit missing fields", () => {
  const result = engine.extractMalaysiaProfile(
    "Passport / Passport No.\nA12345678\nName / Name\nSAMPLE PERSON\nNationality\nMYS\nDate of Birth\n01 JAN 2000\nPlace of Birth\nSELANGOR\nSex\nF\nHeight\n160 cm",
    "passport"
  );
  assert.equal(result.profile, "Malaysian passport");
  assert.equal(result.fields.find(x => x.label === "Passport number").value, "A12345678");
  assert.equal(result.fields.find(x => x.label === "Sex").value, "F");
  assert.equal(result.fields.find(x => x.label === "Date of expiry").reviewStatus, "NOT DETECTED");
  assert.ok(result.fields.every(x => x.confirmed === false));
});

test("Malaysian MyKad profile detects a sample identity number and gender", () => {
  const result = engine.extractMalaysiaProfile(
    "KAD PENGENALAN MALAYSIA IDENTITY CARD\n123456-10-1234\nSAMPLE PERSON\nNO 10 JALAN TEST\n40300 SHAH ALAM\nSELANGOR\nWARGANEGARA\nPEREMPUAN",
    "mykad"
  );
  assert.equal(result.fields.find(x => x.label === "Identity number").value, "123456-10-1234");
  assert.equal(result.fields.find(x => x.label === "Gender").value, "PEREMPUAN");
  assert.equal(result.fields.find(x => x.label === "Address").value.includes("SHAH ALAM"), true);
});
