import {
  choices,
  items,
  visible,
  filled,
  array,
  schema,
  normalize,
  type Answers,
  type Answer,
} from "./schema";
import type { Survey } from "./model";
const masked = new Set([
  "numero_fiche",
  "date_enquete",
  "enqueteur",
  "commune",
  "douar",
  "Q1",
]);
const kinds = {
  text: "Texte",
  number: "Nombre",
  computed: "Nombre calculé",
  date: "Date ISO",
  one: "Choix unique",
  many: "Binaire",
  main: "Difficulté principale",
};
type Column = {
  key: string;
  code: string;
  label: string;
  type: string;
  unit: string;
  options: string;
  read: (a: Answers) => Answer;
};
export function columns(anonymous = true): Column[] {
  return items.flatMap(({ question: q, field: f }) => {
    const multi = f.type === "many",
      modes = choices(f, {}, true);
    const privateField = anonymous && (masked.has(f.key) || f.type === "text");
    return (multi ? modes : [""]).map((o, i) => ({
      key: f.key + (multi ? "_" + String(i + 1).padStart(2, "0") : ""),
      code: q.code,
      label: [q.title, f.row, f.label !== f.row ? f.label : "", o]
        .filter(Boolean)
        .join(" · "),
      type: kinds[f.type],
      unit: f.unit || "",
      options: privateField
        ? "Masqué en mode anonymisé"
        : multi
          ? "0 = Non | 1 = Oui"
          : modes.map((m, i) => i + 1 + " = " + m).join(" | "),
      read(a: Answers) {
        if (!visible(f.key, a)) return "NA";
        const v = a[f.key];
        if (v === null) return "NULL";
        if (!filled(v)) return "NR";
        if (privateField) return "MASQUE";
        if (multi) return Number(array(v).includes(o));
        if (modes.length) {
          const pos = modes.indexOf(String(v));
          return pos === -1 ? "NR" : pos + 1;
        }
        return v;
      },
    }));
  });
}
export function table(rows: Survey[], anonymous = true) {
  const vars = columns(anonymous);
  const header = [
    "ligne",
    "campagne",
    "version",
    "statut",
    "synchronisation",
    ...vars.map((c) => c.key),
  ];
  const data = rows.map((r, i) => {
    const a = normalize(r.answers);
    return [
      i + 1,
      schema.campaign,
      schema.version,
      r.status,
      r.conflict ? "Conflit" : r.dirty ? "Locale" : "Synchronisée",
      ...vars.map((c) => c.read(a)),
    ] as (string | number)[];
  });
  return { vars, header, data };
}
export function csv(rows: Survey[], anonymous = true) {
  const { header, data } = table(rows, anonymous);
  function cell(v: string | number) {
    if (typeof v === "number") return String(v).replace(".", ",");
    const safe = /^[\s\u0000-\u001f]*[=+@-]/.test(v) ? "'" + v : v;
    return '"' + safe.replaceAll('"', '""') + '"';
  }
  return (
    "\uFEFF" +
    [header, ...data].map((row) => row.map(cell).join(";")).join("\r\n")
  );
}
export async function workbook(rows: Survey[], anonymous = true) {
  const ExcelJS = await import("exceljs");
  const book = new ExcelJS.default.Workbook();
  const { vars, header, data } = table(rows, anonymous);
  function sheet(
    name: string,
    labels: string[],
    values: (string | number)[][],
    widths: number[],
  ) {
    const ws = book.addWorksheet(name, {
      views: [
        { state: "frozen", ySplit: 1, xSplit: name === "Données" ? 1 : 0 },
      ],
    });
    ws.addRow(labels);
    ws.addRows(values);
    ws.columns.forEach((c, i) => {
      c.width = widths[i] ?? Math.min(52, Math.max(labels[i].length + 5, 16));
      c.alignment = { vertical: "middle", wrapText: true };
    });
    const h = ws.getRow(1);
    h.height = 30;
    h.eachCell((c) => {
      c.font = { bold: true, color: { argb: "FFFFFFFF" } };
      c.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF146448" },
      };
    });
    if (name !== "Métadonnées")
      ws.autoFilter = { from: "A1", to: { row: 1, column: labels.length } };
  }
  sheet("Données", header, data, []);
  sheet(
    "Dictionnaire",
    ["Variable", "Code", "Libellé", "Type", "Unité", "Modalités"],
    [
      ...[
        "N° de ligne du fichier",
        "Campagne",
        "Version du questionnaire",
        "Statut de la fiche",
        "État de la synchronisation",
      ].map((l, i) => [header[i], "", l, i < 2 ? "Entier" : "Texte", "", ""]),
      ...vars.map((c) => [c.key, c.code, c.label, c.type, c.unit, c.options]),
    ],
    [36, 15, 74, 24, 14, 85],
  );
  sheet(
    "Métadonnées",
    ["Propriété", "Valeur"],
    [
      ["Questionnaire", schema.title],
      ["Version", schema.version],
      ["Campagne", schema.campaign],
      ["Date d’export (UTC)", new Date().toISOString()],
      ["Nombre d’enquêtes", rows.length],
      ["Export anonymisé", anonymous ? "Oui" : "Non"],
      ["NR", "Réponse manquante"],
      ["NA", "Non applicable"],
      ["NULL", "Valeur nulle explicite"],
      ["MASQUE", "Identifiants, date, lieux et textes libres retirés"],
      [
        "0",
        "Valeur numérique zéro ou modalité non cochée si le groupe a été renseigné",
      ],
    ],
    [32, 96],
  );
  return book;
}
export function download(blob: Blob, name: string) {
  const href = URL.createObjectURL(blob),
    anchor = document.createElement("a");
  anchor.href = href;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(href), 60000);
}
export async function exportFile(
  rows: Survey[],
  format: "xlsx" | "csv" | "json",
  anonymous: boolean,
) {
  const name =
    "sesame-2026-" + new Date().toISOString().slice(0, 10) + "." + format;
  if (format === "json")
    return download(
      new Blob([JSON.stringify({ version: schema.version, rows }, null, 2)], {
        type: "application/json",
      }),
      name,
    );
  if (format === "csv")
    return download(
      new Blob([csv(rows, anonymous)], { type: "text/csv;charset=utf-8" }),
      name,
    );
  const book = await workbook(rows, anonymous);
  download(
    new Blob([await book.xlsx.writeBuffer()], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    name,
  );
}
