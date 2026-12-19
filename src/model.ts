import { z } from "zod";
import {
  amounts,
  buyers,
  choices,
  filled,
  items,
  visible,
  normalize,
  type Answers,
} from "./schema";

export type Status = "Brouillon" | "Non éligible" | "Terminée";
export interface Profile {
  id: string;
  nom: string;
  role: "administrateur" | "enqueteur";
}
export interface Snapshot {
  id: string;
  owner: string;
  revision: number;
  operation: string;
  status: Status;
  answers: Answers;
  step: number;
  updated: string;
}
export interface Survey extends Snapshot {
  dirty: boolean;
  pending?: Snapshot;
  conflict?: Snapshot;
  error?: string;
}
export function newSurvey(p: Profile): Survey {
  const now = new Date();
  const today = new Date(+now - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
  const id = crypto.randomUUID();
  return {
    id,
    owner: p.id,
    revision: 0,
    operation: crypto.randomUUID(),
    status: "Brouillon",
    answers: {
      numero_fiche: "26-" + id.slice(0, 8).toUpperCase(),
      enqueteur: p.nom,
      date_enquete: today,
    },
    step: 0,
    updated: now.toISOString(),
    dirty: true,
  };
}
export const total = (a: Answers, keys: string[]) =>
  Number(keys.reduce((s, k) => s + Number(a[k] || 0), 0).toFixed(6));
export const parts = buyers.map((k) => k + "_part");
export const questionnaire = z
  .record(
    z.string(),
    z.union([
      z.string(),
      z.number(),
      z.array(z.string()),
      z.null(),
      z.undefined(),
    ]),
  )
  .superRefine((raw, ctx) => {
    const a = normalize(raw);
    const issue = (key: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [key], message });
    for (const { field: f, step } of items) {
      const v = a[f.key];
      if (!visible(f.key, a)) continue;
      if (!filled(v)) {
        if (
          !step ||
          f.sources ||
          (a.FILTRE === "Oui" &&
            (f.key === "Q14_production" ||
              f.key === "Q14_surface" ||
              amounts.includes(f.key))) ||
          f.key.endsWith("_autre") ||
          [
            "Q15_cause",
            "Q29_produits",
            "Q29_usage",
            "Q30_gain",
            "Q24_qualite",
            "Q10a_maladies",
          ].includes(f.key)
        )
          issue(f.key, "Réponse requise.");
        continue;
      }
      if (
        f.type === "number" &&
        (typeof v !== "number" ||
          v < 0 ||
          (f.unit === "%" && v > 100) ||
          (f.integer && !Number.isInteger(v)))
      )
        issue(
          f.key,
          f.unit === "%"
            ? "Saisissez un pourcentage entre 0 et 100."
            : f.integer
              ? "Indiquez un nombre entier positif ou nul."
              : "Indiquez un nombre positif ou nul.",
        );
      if (f.sources && !choices(f, a).includes(String(v)))
        issue(f.key, "Choisissez une difficulté déjà cochée.");
    }
    if (!filled(a.FILTRE)) return;
    for (const k of ["Q2_totale", "Q2_sesame"]) {
      const keys = [k + "_irrigue", k + "_bour"];
      if (
        keys.every((x) => filled(a[x])) &&
        Math.abs(total(a, keys) - 100) > 0.001
      )
        issue(
          keys[1],
          "La somme des parts irriguée et bour doit être de 100 %.",
        );
    }
    if (Number(a.Q2_sesame) > Number(a.Q2_totale))
      issue(
        "Q2_sesame",
        "La superficie en sésame dépasse la superficie totale.",
      );
    if (a.FILTRE === "Oui" && a.Q14_surface === 0)
      issue("Q14_surface", "La surface doit être supérieure à zéro.");
    if (
      filled(a.Q14_production) &&
      amounts.every((k) => filled(a[k])) &&
      Math.abs(total(a, amounts) - Number(a.Q14_production)) > 0.00001
    )
      issue(
        "Q18_stock",
        "Le total de Q18 doit correspondre à la production de Q14 (" +
          a.Q14_production +
          " kg).",
      );
    if (Number(a.Q18_vendue) > 0) {
      if (Math.abs(total(a, parts) - 100) > 0.001)
        issue(parts[0], "Les parts vendues doivent totaliser 100 %.");
      for (const k of buyers) {
        const selected = Number(a[k + "_part"]) > 0;
        for (const sub of ["_prix", "_paiement"]) {
          if (selected && !filled(a[k + sub]))
            issue(k + sub, "À renseigner pour cet acheteur.");
          if (!selected && filled(a[k + sub]))
            issue(k + "_part", "Renseignez la part vendue à cet acheteur.");
        }
      }
    }
  });
export function validate(a: Answers) {
  const r = questionnaire.safeParse(a);
  return Object.fromEntries(
    r.success ? [] : r.error.issues.map((i) => [String(i.path[0]), i.message]),
  ) as Record<string, string>;
}
