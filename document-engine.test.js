const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const context = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "document-engine.js"), "utf8"), context);
const engine = context.window.IntelligenceDocumentEngine;

test("ICAO TD3 specimen passes all check digits", () => {
  const result = engine.parseTD3(
    "P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<\n" +
    "L898902C36UTO7408122F1204159ZE184226B<<<<<10"
  );
  assert.equal(result.format, "TD3");
  assert.equal(result.valid, true);
  assert.equal(result.checks.documentNumber, true);
  assert.equal(result.checks.dateOfBirth, true);
  assert.equal(result.checks.expiryDate, true);
  assert.equal(result.checks.composite, true);
  assert.equal(result.fields.surname, "ERIKSSON");
  assert.equal(result.fields.givenNames, "ANNA MARIA");
});

test("corrupted TD3 check digit is rejected", () => {
  const result = engine.parseTD3(
    "P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<\n" +
    "L898902C37UTO7408122F1204159ZE184226B<<<<<10"
  );
  assert.equal(result.valid, false);
  assert.ok(result.errors.some(x => x.includes("documentNumber")));
});

test("JPN birth certificate fields are grouped by child/father/mother", () => {
  const result = engine.extractBirthCertificate([
    "SIJIL KELAHIRAN / BIRTH CERTIFICATE",
    "Kawasan Pendaftaran SELANGOR DAN WILAYAH PERSEKUTUAN",
    "Pusat Pendaftaran JPN NEGERI SELANGOR",
    "KANAK-KANAK / CHILD",
    "Nama Penuh TEST CHILD",
    "Tarikh dan Waktu Kelahiran 25 OKTOBER 1998 11:30 PM",
    "Tempat Kelahiran SELAYANG BARU",
    "Jantina LELAKI",
    "BAPA / FATHER",
    "Nama TEST FATHER",
    "No. Kad Pengenalan 123456789012",
    "Umur 36 TAHUN",
    "IBU / MOTHER",
    "Nama TEST MOTHER",
    "Umur 34 TAHUN",
    "Alamat Tempat Tinggal TEST ADDRESS"
  ].join("\n"));
  const values = Object.fromEntries(result.fields.map(x => [x.key, x.value]));
  assert.equal(values.childFullName, "TEST CHILD");
  assert.equal(values.fatherName, "TEST FATHER");
  assert.equal(values.motherName, "TEST MOTHER");
  assert.equal(values.childPlaceOfBirth, "SELAYANG BARU");
  assert.equal(values.fatherIdentityNumber, "123456789012");
  assert.equal(values.residenceAddress, "TEST ADDRESS");
});
