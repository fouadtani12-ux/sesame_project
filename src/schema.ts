export type Answer = string | number | string[] | null | undefined;
export type Answers = Record<string, Answer>;
export type Field = {
  key: string;
  label: string;
  type: "text" | "number" | "one" | "many" | "main" | "computed" | "date";
  unit?: string;
  options?: string[];
  row?: string;
  when?: [string, string];
  sources?: string[];
  integer?: boolean;
};
export type Question = {
  code: string;
  title: string;
  fields: Field[];
  when?: [string, string];
};
export type Section = {
  name: string;
  short: string;
  group: string;
  questions: Question[];
};
const sections: Section[] = [];
const section = (group: string, name: string, short = name) =>
  sections.push({ name, short, group, questions: [] });
function q(
  code: string,
  title: string,
  fields: Field[],
  when?: [string, string],
) {
  sections.at(-1)!.questions.push({ code, title, fields, when });
}
const txt = (key: string, label: string): Field => ({
  key,
  label,
  type: "text",
});
const num = (
  key: string,
  label: string,
  unit = "",
  integer = false,
): Field => ({ key, label, unit, integer, type: "number" });
const yes = "Oui|Non";
const one = (key: string, label: string, options = yes): Field => ({
  key,
  label,
  type: "one",
  options: options.split("|"),
});
const many = (key: string, label: string, options: string): Field => ({
  ...one(key, label, options),
  type: "many",
});
const iff = (key: string, value: string, ...fields: Field[]): Field[] =>
  fields.map((f) => ({ ...f, when: [key, value] }));
const row = (row: string, ...fields: Field[]): Field[] =>
  fields.map((f) => ({ ...f, row }));
const cost = (code: string) => num(code + "_cout", "Coût", "MAD");
const days = (code: string) => num(code + "_jours", "Main-d’œuvre", "jours");
const simple = (code: string, title: string, options = yes) =>
  q(code, title, [one(code, "", options)]);
const other = "Autre, préciser";
const multi = (
  code: string,
  title: string,
  options: string,
  extra: Field[] = [],
) =>
  q(code, title, [
    many(code, "", options + "|" + other),
    ...extra,
    ...iff(code, other, txt(code + "_autre", "Autre, préciser")),
  ]);
const difficulties = (
  code: string,
  title: string,
  options: string,
  extra: Field[] = [],
) => multi(code, title, options + "|Aucune difficulté", extra);
function main(code: string, ...sources: string[]) {
  q(
    code,
    "Parmi les difficultés citées, laquelle vous a posé le plus de problèmes ?",
    [{ key: code, label: "", type: "main", sources }],
  );
}
const ranks = (code: string, prefix: string, theme: string) =>
  q(
    code,
    "Quelles sont les trois principales difficultés de " +
      theme +
      " que vous avez rencontrées ?",
    ["Première", "Deuxième", "Troisième"].flatMap((n, i) =>
      row(
        n + " contrainte",
        ...[
          "Contrainte rencontrée",
          "Principale conséquence",
          "Solution adoptée",
        ].map((l, j) =>
          txt(
            prefix +
              "_" +
              (i + 1) +
              "_" +
              ["contrainte", "consequence", "solution"][j],
            l,
          ),
        ),
      ),
    ),
  );
section("Identification", "Identification");
q("FICHE", "Informations de la fiche", [
  txt("numero_fiche", "N° de fiche"),
  { key: "date_enquete", label: "Date", type: "date" },
  txt("enqueteur", "Enquêteur"),
  txt("commune", "Commune"),
  txt("douar", "Douar"),
]);
simple("FILTRE", "Avez-vous cultivé du sésame lors de la campagne 2026 ?");
section(
  "1. Exploitant et exploitation",
  "Exploitant et exploitation",
  "Exploitation",
);
q("Q1", "Nom et prénom", [txt("Q1", "")]);
q(
  "Q2",
  "Superficies de l’exploitation",
  ["Superficie totale exploitée", "Superficie en sésame (2026)"].flatMap(
    (r, i) => {
      const k = i ? "Q2_sesame" : "Q2_totale";
      return row(
        r,
        num(k, "Superficie", "ha"),
        num(k + "_irrigue", "Irrigué", "%"),
        num(k + "_bour", "Bour", "%"),
      );
    },
  ),
);
const cultures =
  "Blé / orge|Betterave|Luzerne ou fourrage|Maraîchage|Sésame (deux années de suite)|Jachère|Autre";
q("Q3", "Quelle rotation pratiquez-vous sur la parcelle de sésame ?", [
  one("Q3_avant", "Culture avant le sésame", cultures),
  ...iff("Q3_avant", "Autre", txt("Q3_avant_autre", "Autre, préciser")),
  one("Q3_apres", "Culture après le sésame", cultures),
  ...iff("Q3_apres", "Autre", txt("Q3_apres_autre", "Autre, préciser")),
]);
const prod = "2. Production · Itinéraire technique et contraintes";
section(prod, "2.1 Préparation du sol et semis", "Sol et semis");
q("Q4", "Comment avez-vous préparé le sol et semé le sésame ?", [
  ...row(
    "Préparation du sol",
    num("Q4_passages", "Nombre de passages", "", true),
    many("Q4_materiel", "Matériel", "Matériel propre|Location / prestation"),
    cost("Q4_sol"),
  ),
  ...row(
    "Semence",
    one("Q4_variete", "Variété", "Population locale (beldi)|Autre variété"),
    ...iff("Q4_variete", "Autre variété", txt("Q4_autre", "Autre variété")),
    many(
      "Q4_origine",
      "Origine",
      "Autoproduite|Souk|Voisin|Fournisseur / coopérative",
    ),
    cost("Q4_semence"),
  ),
  ...row("Dose de semis", num("Q4_dose", "Dose de semis", "kg/ha")),
  ...row(
    "Mode de semis",
    one("Q4_mode", "Mode de semis", "À la volée|En lignes, à la main|Semoir"),
    ...iff("Q4_mode", "Semoir", one("Q4_semoir", "Semoir", "Propre|Loué")),
    cost("Q4_semis"),
  ),
  ...row(
    "Main-d’œuvre",
    num("Q4_jours", "Jours de travail", "jours"),
    many("Q4_main", "Main-d’œuvre", "Familiale|Salariée"),
    cost("Q4_main"),
  ),
]);
difficulties(
  "Q5a",
  "Quelles difficultés avez-vous rencontrées pour la préparation du sol et le semis du sésame durant la dernière campagne agricole ?",
  "Difficulté à trouver une semence de bonne qualité|Coût élevé de la semence|Semence mélangée ou impure|Mauvaise levée|Semis tardif (parcelle libérée tard, attente de l’eau)|Difficulté à trouver ou à payer le matériel (tracteur, semoir)|Manque de main-d’œuvre au semis",
);
main("Q5b", "Q5a");
multi(
  "Q5c",
  "Quelles sont les principales limites de la variété de sésame que vous cultivez ?",
  "Faible potentiel de rendement|Sensibilité au manque d’eau|Sensibilité aux fortes températures|Sensibilité aux maladies et ravageurs|Maturation irrégulière|Ouverture des capsules et chute des graines|Difficulté de mécanisation de la récolte|Qualité des graines peu appréciée par les acheteurs|Aucune limite particulière|Ne sait pas",
);
section(prod, "2.2 Irrigation", "Irrigation");
q("Q6", "Comment avez-vous irrigué le sésame ?", [
  ...row(
    "Source d’eau",
    one(
      "Q6_source",
      "Source d’eau",
      "Réseau ORMVAT|Puits / forage|Les deux|Bour",
    ),
    ...iff("Q6_source", "irrigue", cost("Q6_source")),
  ),
  ...iff(
    "Q6_source",
    "irrigue",
    ...row(
      "Mode d’irrigation",
      many(
        "Q6_mode",
        "Mode d’irrigation",
        "Gravitaire|Goutte-à-goutte|Aspersion",
      ),
      cost("Q6_mode"),
    ),
    ...row(
      "Nombre d’irrigations",
      num("Q6_nombre", "Nombre d’irrigations", "", true),
      cost("Q6_irrigations"),
    ),
    ...row(
      "Eau et énergie",
      many(
        "Q6_energie",
        "Eau et énergie",
        "Redevance|Gasoil|Électricité|Butane",
      ),
      cost("Q6_energie"),
    ),
    ...row("Main-d’œuvre", days("Q6"), cost("Q6_main")),
  ),
]);
difficulties(
  "Q7a",
  "Quelles difficultés avez-vous rencontrées pour irriguer votre culture de sésame durant la dernière campagne agricole ?",
  "Insuffisance des quantités d’eau disponibles|Espacement excessif des tours d’eau|Retard dans la distribution de l’eau|Restrictions d’eau liées à la sécheresse|Baisse du niveau de la nappe ou du débit du puits|Coût élevé de l’eau d’irrigation|Coût élevé de l’énergie de pompage|Pannes ou mauvais état des équipements d’irrigation|Problèmes de qualité de l’eau|Concurrence avec les autres cultures de l’exploitation pour l’utilisation de l’eau",
);
main("Q7b", "Q7a");
q("Q8", "Si le sésame a manqué d’eau, à quel stade ?", [
  many(
    "Q8",
    "",
    "Pas de manque d’eau|Levée|Floraison|Remplissage des capsules",
  ),
]);
for (const question of sections.at(-1)!.questions.slice(1))
  question.when = ["Q6_source", "irrigue"];
section(prod, "2.3 Fertilisation, désherbage et traitements", "Entretien");
q(
  "Q9",
  "Quelles opérations d’entretien avez-vous réalisées ?",
  [
    "Fumier",
    "Engrais minéral",
    "Désherbage manuel / binage",
    "Désherbage chimique",
    "Traitement insectes / maladies",
  ].flatMap((r, i) => {
    const k =
      "Q9_" + ["fumier", "engrais", "manuel", "chimique", "traitement"][i];
    return row(
      r,
      one(k, "Faite ?"),
      ...iff(
        k,
        "Oui",
        txt(k + "_produit", "Produit"),
        num(k + "_quantite", "Quantité"),
        txt(k + "_unite", "Unité de quantité"),
        days(k),
        cost(k),
      ),
    );
  }),
);
difficulties(
  "Q10a",
  "Quelles difficultés avez-vous rencontrées pour l’entretien de la culture (engrais, produits, traitements) durant la dernière campagne agricole ?",
  "Coût élevé des engrais et des produits|Difficulté à trouver les engrais et les produits au bon moment|Manque de conseils sur les produits et les doses pour le sésame|Insectes ou maladies|Manque de pulvérisateur ou de matériel adapté",
  iff(
    "Q10a",
    "Insectes ou maladies",
    txt("Q10a_maladies", "Insectes ou maladies, préciser"),
  ),
);
difficulties(
  "Q10b",
  "Quelles difficultés avez-vous rencontrées pour désherber le sésame ?",
  "Forte infestation de la parcelle|Coût élevé du désherbage|Manque de main-d’œuvre|Difficulté à intervenir au bon moment|Manque de matériel adapté|Manque de solutions de désherbage efficaces|Efficacité insuffisante des interventions réalisées",
);
main("Q10c", "Q10a", "Q10b");
section(prod, "2.4 Récolte et post-récolte", "Récolte");
q(
  "Q11",
  "Comment avez-vous récolté et préparé le sésame avant la vente ?",
  [
    ["coupe", "Coupe", "Manuelle|Mécanique"],
    ["sechage", "Séchage en meules", "Au champ|Sur une aire"],
    ["battage", "Battage", "Manuel|Mécanique"],
    ["nettoyage", "Nettoyage et tri", "Manuel|Machine"],
    ["stockage", "Stockage", "Pas de stockage|Maison|Magasin"],
    ["transport", "Transport", "Propre|Location|Assuré par l’acheteur"],
  ].flatMap(([key, r, o]) => {
    const k = "Q11_" + key;
    const more = [days(k), cost(k)];
    return row(
      r,
      one(k, "Mode", o),
      ...(key === "stockage" ? iff(k, "stocke", ...more) : more),
    );
  }),
);
difficulties(
  "Q12a",
  "Quelles difficultés avez-vous rencontrées à la récolte et après la récolte du sésame durant la dernière campagne agricole ?",
  "Difficulté à trouver de la main-d’œuvre pour la récolte|Coût élevé de la main-d’œuvre|Manque de machine pour la coupe ou le battage|Pertes de graines dues à l’ouverture des capsules|Pluie ou vent gênant le séchage|Manque d’aire de séchage ou de battage|Difficulté à nettoyer le grain des impuretés|Pertes au stockage (humidité, rongeurs, vols)",
);
main("Q12b", "Q12a");
simple(
  "Q13",
  "Quelle part de la production estimez-vous avoir perdue entre le champ et le stockage ?",
  "Moins de 5 %|5 à 10 %|10 à 20 %|Plus de 20 %|Ne sait pas",
);
section(prod, "2.5 Rendement", "Rendement");
q("Q14", "Quelle quantité avez-vous récoltée en 2026 ?", [
  num("Q14_production", "Production", "kg"),
  num("Q14_surface", "Surface récoltée", "ha"),
  { ...num("Q14_rendement", "Rendement", "kg/ha"), type: "computed" },
]);
q("Q15", "Par rapport à une année normale, ce rendement est", [
  one("Q15", "", "Meilleur|Comparable|Plus faible"),
  ...iff(
    "Q15",
    "Plus faible",
    one(
      "Q15_cause",
      "Si plus faible, cause principale",
      "Manque d’eau|Chaleur|Insectes ou maladies|Mauvaise levée|Pertes à la récolte",
    ),
  ),
]);
section(prod, "2.6 Effets des contraintes de production", "Contraintes");
ranks("Q16", "Q16", "production");
section(
  "3. Commercialisation",
  "Destination de la production et vente",
  "Vente",
);
export const amounts = [
  "Q18_vendue",
  "Q18_semence",
  "Q18_famille",
  "Q18_stock",
];
q(
  "Q18",
  "Qu’est devenue votre production de 2026 ?",
  amounts.map((k, i) =>
    num(
      k,
      [
        "Vendue",
        "Gardée comme semence",
        "Consommée par la famille",
        "Encore en stock",
      ][i],
      "kg",
    ),
  ),
);
export const buyers = [
  "champ",
  "souk",
  "grossiste",
  "cooperative",
  "transformateur",
  "direct",
].map((k) => "Q19_" + k);
q(
  "Q19",
  "À qui avez-vous vendu et à quelles conditions ?",
  buyers.flatMap((k, i) =>
    row(
      [
        "Intermédiaire au champ",
        "Souk hebdomadaire",
        "Grossiste / collecteur",
        "Coopérative",
        "Transformateur (huilerie, pâtisserie…)",
        "Consommateur direct",
      ][i],
      num(k + "_part", "Part vendue", "%"),
      num(k + "_prix", "Prix moyen", "MAD/kg"),
      one(
        k + "_paiement",
        "Paiement",
        "Comptant|Paiement différé|Avance reçue avant la récolte",
      ),
    ),
  ),
);
q("Q20", "Pourquoi avez-vous vendu surtout à cet acheteur ?", [
  many(
    "Q20",
    "",
    "Meilleur prix|Paiement immédiat|Avance reçue avant la récolte|Achat au champ (pas de transport)|Relation de confiance|Pas d’autre acheteur",
  ),
]);
q("Q21", "Comment le prix a-t-il été fixé, et le jugez-vous satisfaisant ?", [
  one(
    "Q21_prix",
    "Fixation du prix",
    "Imposé par l’acheteur|Négocié|Aligné sur le souk|Convenu à l’avance",
  ),
  one("Q21_satisfait", "Satisfait du prix", "Oui|Moyennement|Non"),
]);
q(
  "Q22",
  "Quand avez-vous vendu l’essentiel de votre sésame, et pourquoi à ce moment ?",
  [
    one(
      "Q22_moment",
      "Moment de la vente",
      "Dès la récolte|Dans les 3 mois|Plus de 3 mois après",
    ),
    many(
      "Q22_raison",
      "Raison",
      "Besoin d’argent|Rembourser une avance|Pas de lieu de stockage|Attendre un meilleur prix",
    ),
  ],
);
for (const question of sections.at(-1)!.questions.slice(1))
  question.when = ["Q18_vendue", "vendu"];
q("Q23", "Comment connaissez-vous les prix du sésame ?", [
  many(
    "Q23",
    "",
    "Voisins|Intermédiaires|Souk|Téléphone / WhatsApp|Coopérative|Aucune source fiable",
  ),
]);
q(
  "Q24",
  "L’acheteur baisse-t-il le prix selon la qualité ?",
  [
    one("Q24", "", "Non|Oui"),
    ...iff(
      "Q24",
      "Oui",
      many(
        "Q24_qualite",
        "Oui, pour",
        "Impuretés|Humidité|Couleur|Graines vides",
      ),
      num(
        "Q24_ecart",
        "Écart de prix entre un sésame propre et un sésame tout-venant",
        "MAD/kg",
      ),
    ),
  ],
  ["Q18_vendue", "vendu"],
);
section("3. Commercialisation", "Contraintes de commercialisation", "Marché");
difficulties(
  "Q25a",
  "Quelles difficultés avez-vous rencontrées pour vendre votre sésame durant la dernière campagne agricole ?",
  "Prix de vente ne couvrant pas les dépenses|Fortes variations du prix d’une année à l’autre|Obligation de passer par les intermédiaires|Avance reçue obligeant à vendre tôt ou moins cher|Concurrence du sésame importé (baisse du prix)|Manque d’information sur les prix|Baisse du prix à cause de la qualité|Absence d’organisation pour vendre en groupe|Vente sans contrat ni acheteur sûr|Retard de paiement|Coût élevé du transport vers le marché",
);
main("Q25b", "Q25a");
multi(
  "Q25c",
  "Qu’est-ce qui vous empêche de vendre à d’autres acheteurs ?",
  "Manque de contacts commerciaux|Manque d’information sur les débouchés|Faible quantité disponible|Éloignement des marchés|Coût élevé du transport|Exigences de qualité difficiles à satisfaire|Engagement financier envers un intermédiaire|Risque de non-paiement|Absence d’organisation collective|Aucun obstacle particulier",
);
ranks("Q26·Q27", "Q26_Q27", "commercialisation");
section("4. Valorisation", "Valorisation");
simple(
  "Q28",
  "Sous quelle forme vendez-vous principalement votre sésame ?",
  "Brut (tout-venant)|Nettoyé à la main|Trié à la machine|Conditionné|Transformé",
);
q("Q29", "Transformez-vous une partie de votre sésame ?", [
  one("Q29", "", "Non|Oui"),
  ...iff(
    "Q29",
    "Oui",
    many(
      "Q29_produits",
      "Produits",
      "Amlou|Huile|Tahini|Sellou, pâtisserie|Autre",
    ),
    many("Q29_usage", "Si oui, pour", "La famille|La vente"),
  ),
  ...iff("Q29_produits", "Autre", txt("Q29_autre", "Autre")),
]);
q("Q30", "Le nettoyage ou le tri vous permet-il de vendre plus cher ?", [
  one("Q30", "", "Oui|Non|Jamais essayé"),
  ...iff("Q30", "Oui", num("Q30_gain", "Gain en plus", "MAD/kg")),
]);
simple(
  "Q31",
  "Existe-t-il près de chez vous une unité de tri ou de transformation du sésame ?",
  "Oui, et j’y ai accès|Oui, mais difficile d’accès|Non|Ne sait pas",
);
difficulties(
  "Q32a",
  "Quelles difficultés avez-vous rencontrées pour mieux valoriser votre sésame durant la dernière campagne agricole ?",
  "Absence d’unité de tri ou de transformation à proximité|Coût trop élevé du matériel de tri ou de transformation|Manque de savoir-faire pour transformer|Grain trop impur ou mélangé pour être valorisé|Difficulté à vendre les produits transformés|Concurrence des produits industriels|Difficulté d’obtention de l’agrément ONSSA|Absence d’organisation collective|Manque de financement",
);
main("Q32b", "Q32a");
ranks("Q33", "Q33", "valorisation");
q(
  "Q34",
  "Seriez-vous prêt à rejoindre une démarche collective de valorisation (coopérative, label…) ?",
  [
    one("Q34", "", "Oui|Non|Peut-être"),
    one("Q34_label", "Avez-vous déjà entendu parler des labels ou de l’IGP ?"),
  ],
);
section(
  "5. Conseil agricole et accompagnement public",
  "Conseil agricole et accompagnement public",
  "Conseil",
);
q("Q35", "Êtes-vous membre d’une organisation professionnelle ?", [
  many("Q35", "", "Coopérative|Association|GIE|Aucune"),
]);
q(
  "Q36",
  "De quels appuis avez-vous bénéficié au cours des trois dernières années ?",
  [
    ["conseil", "Conseil technique sur le sésame", "ONCA|ORMVAT|Privé"],
    ["formation", "Formation, journée de démonstration"],
    ["subvention", "Subvention FDA (équipement, irrigation)"],
    ["credit", "Crédit agricole", "CAM|Tamwil El Fellah|Autre"],
    ["assurance", "Assurance agricole"],
    ["semence", "Semence améliorée ou subventionnée"],
  ].flatMap(([key, r, list]) => {
    const k = "Q36_" + key;
    return row(
      r,
      one(k, "Bénéficié"),
      ...iff(
        k,
        "Oui",
        list
          ? many(k + "_organisme", "Organisme", list)
          : txt(k + "_organisme", "Organisme"),
      ),
      ...(key === "credit"
        ? iff(k + "_organisme", "Autre", txt(k + "_autre", "Autre organisme"))
        : []),
    );
  }),
);
for (const [code, title, options] of [
  [
    "Q37a",
    "Quelles contraintes rencontrez-vous pour accéder au conseil agricole ?",
    "Aucune|Conseiller rarement présent|Conseil peu adapté au sésame|Autre",
  ],
  [
    "Q37b",
    "Quelles contraintes rencontrez-vous pour bénéficier des incitations publiques ?",
    "Aides mal connues|Procédures longues et compliquées|Titre foncier ou documents exigés|Crédit difficile à obtenir|Sésame absent des programmes publics|Aucune|Autre",
  ],
])
  q(code, title, [
    many(code, "", options),
    ...iff(code, "Autre", txt(code + "_autre", "Autre")),
  ]);
export const schema = {
  id: "c18e59cf-ae60-4b15-8107-a42c03502026",
  title: "Questionnaire agriculteurs — Filière sésame du Tadla",
  version: "2026.1",
  campaign: 2026,
  sections,
};
export const items = sections.flatMap((s, step) =>
  s.questions.flatMap((question) =>
    question.fields.map((field) => ({ step, question, field })),
  ),
);
export const fieldMap = new Map(items.map((i) => [i.field.key, i]));
export const exclusive = (s: string) =>
  /^(Aucun|Ne sait pas|Pas de manque)/.test(s);
export const filled = (v: Answer) =>
  v != null && (Array.isArray(v) ? v.length > 0 : String(v).trim() !== "");
export const array = (v: Answer) => (Array.isArray(v) ? v : []);
export function choices(f: Field, a: Answers, all = false) {
  return (
    f.sources?.flatMap((k) =>
      (all ? fieldMap.get(k)!.field.options! : array(a[k]))
        .filter((s) => !exclusive(s))
        .map((s) => (f.sources!.length > 1 ? k + " · " + s : s)),
    ) ??
    f.options ??
    []
  );
}
export function visible(key: string, a: Answers): boolean {
  const { step, question, field } = fieldMap.get(key)!;
  if (step > 0 && a.FILTRE !== "Oui") return false;
  const pass = (cond?: [string, string]): boolean => {
    if (!cond) return true;
    const [k, test] = cond,
      v = a[k];
    if (!visible(k, a)) return false;
    if (test === "irrigue") return !!v && v !== "Bour";
    if (test === "stocke") return !!v && v !== "Pas de stockage";
    if (test === "vendu") return Number(v) > 0;
    return Array.isArray(v) ? v.includes(test) : v === test;
  };
  return (
    pass(question.when) &&
    pass(field.when) &&
    (field.type !== "main" || choices(field, a).length > 0)
  );
}
export function normalize(input: Answers, clean = false) {
  const a = { ...input };
  if (typeof a.Q14_production === "number" && Number(a.Q14_surface) > 0)
    a.Q14_rendement = Number(
      (a.Q14_production / Number(a.Q14_surface)).toFixed(3),
    );
  else delete a.Q14_rendement;
  for (const { field: f } of items) {
    if (
      (clean && !visible(f.key, a)) ||
      (f.sources && !choices(f, a).includes(String(a[f.key])))
    )
      delete a[f.key];
  }
  return a;
}
