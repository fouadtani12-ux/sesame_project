import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { columns, table, csv, workbook } from "../src/export";
import {
  items,
  normalize,
  visible,
  choices,
  fieldMap,
  schema,
  type Answers,
} from "../src/schema";
import { newSurvey, validate } from "../src/model";
import ExcelJS from "exceljs";
const base = {
  FILTRE: "Oui",
  numero_fiche: "1",
  date_enquete: "2026-05-07",
  enqueteur: "Nom privé",
  commune: "Lieu privé",
  douar: "Douar privé",
};
const row = newSurvey({
  id: crypto.randomUUID(),
  nom: "Test",
  role: "enqueteur",
});
test("Numérotation, colonnes uniques, migration identique au schéma", () => {
  const codes = schema.sections.flatMap((s) => s.questions.map((q) => q.code));
  assert.ok(codes.includes("Q26·Q27") && !codes.includes("Q17"));
  assert.equal(fieldMap.size, items.length);
  const names = columns().map((c) => c.key);
  assert.equal(names.length, new Set(names).size);
  assert.ok(names.every((k) => /^[a-z]\w{0,63}$/i.test(k)));
  assert.ok(
    readFileSync(
      "supabase/migrations/20260101000001_questionnaire.sql",
      "utf8",
    ).includes(JSON.stringify(schema).replaceAll("'", "''")),
  );
});
test("Filtre, bour, transformation et choix des difficultés", () => {
  const a: Answers = {
    ...base,
    Q6_source: "Bour",
    Q7a: ["Autre, préciser"],
    Q29: "Non",
    Q29_produits: ["Autre"],
    Q29_autre: "texte",
    Q10a: ["Aucune difficulté"],
    Q10b: ["Coût élevé du désherbage"],
  };
  assert.equal(visible("Q7a", a), false);
  assert.equal(visible("Q8", a), false);
  assert.equal(visible("Q29_autre", a), false);
  assert.deepEqual(choices(fieldMap.get("Q10c")!.field, a), [
    "Q10b · Coût élevé du désherbage",
  ]);
  assert.equal(normalize({ ...a, Q10c: "autre" }).Q10c, undefined);
  assert.equal(normalize({ ...a, FILTRE: "Non" }, true).Q6_source, undefined);
  assert.deepEqual(validate({ ...a, FILTRE: "Non" }), {});
});
test("Rendement, bilan et parts vendues", () => {
  const a = {
    ...base,
    Q14_surface: 2,
    Q14_production: 500,
    Q18_vendue: 400,
    Q18_stock: 100,
    Q18_semence: 0,
    Q18_famille: 0,
    Q19_champ_part: 100,
    Q19_champ_prix: 25,
    Q19_champ_paiement: "Comptant",
  };
  assert.equal(normalize(a).Q14_rendement, 250);
  assert.deepEqual(validate(a), {});
  assert.ok(validate({ ...a, Q18_vendue: 401 }).Q18_stock);
  assert.ok(validate({ ...a, Q19_champ_part: 90 }).Q19_champ_part);
  assert.ok(
    validate({ ...a, Q2_totale_irrigue: 30, Q2_totale_bour: 80 })
      .Q2_totale_bour,
  );
});
test("XLSX relu, anonymisation, manquants et CSV sans formule", async () => {
  row.answers = {
    ...base,
    Q1: "=TEST()",
    Q5a: ["Mauvaise levée"],
    Q14_production: 0,
    Q14_surface: null,
    Q6_source: "Bour",
  };
  const { header, data } = table([row]);
  const val = (k: string) => data[0][header.indexOf(k)];
  assert.equal(val("Q1"), "MASQUE");
  assert.equal(val("Q5a_04"), 1);
  assert.equal(val("Q5a_01"), 0);
  assert.equal(val("Q7a_01"), "NA");
  assert.equal(val("Q9_fumier"), "NR");
  assert.equal(val("Q14_production"), 0);
  assert.equal(val("Q14_surface"), "NULL");
  assert.ok(!csv([row]).includes("privé"));
  assert.ok(csv([row], false).includes("'=TEST()"));
  const wb = await workbook([row]);
  const verified = new ExcelJS.Workbook();
  await verified.xlsx.load(await wb.xlsx.writeBuffer());
  assert.deepEqual(
    verified.worksheets.map((s) => s.name),
    ["Données", "Dictionnaire", "Métadonnées"],
  );
  assert.equal(
    verified.worksheets[0].getCell(2, header.indexOf("Q14_production") + 1)
      .value,
    0,
  );
});
