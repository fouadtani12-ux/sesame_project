import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { schema, items, choices, type Answers } from "../src/schema";

test("PostgreSQL · RLS, séparation des rôles, idempotence et révisions", async () => {
  const db = new PGlite();
  const a = crypto.randomUUID(),
    b = crypto.randomUUID(),
    id = crypto.randomUUID(),
    op = crypto.randomUUID(),
    device = crypto.randomUUID();
  try {
    await db.exec(`create role anon;create role authenticated;create schema auth;
 create table auth.users(id uuid primary key, email text,raw_user_meta_data jsonb);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 grant usage on schema auth to authenticated;`);
    for (const path of [
      "20260101000000_sesame",
      "20260101000001_questionnaire",
    ]) {
      await db.exec(
        readFileSync("supabase/migrations/" + path + ".sql", "utf8"),
      );
    }
    await db.exec(
      `insert into auth.users values ('${a}','a@example.com','{"role":"administrateur"}'),('${b}','b@example.com','{}')`,
    );
    async function login(uid: string) {
      await db.exec(
        `reset role; set role authenticated;set request.jwt.claim.sub='${uid}';`,
      );
    }
    const write = (rev: number, operation: string, fiche = id) =>
      db.query<{ revision: number }>(
        "select public.enregistrer($1,$2,$3,$4,$5,$6,$7,$8) as revision",
        [
          fiche,
          schema.id,
          rev,
          operation,
          device,
          "Non éligible",
          0,
          JSON.stringify({
            numero_fiche: "ABC",
            date_enquete: "2026-02-13",
            commune: "A",
            douar: "B",
            FILTRE: "Non",
          }),
        ],
      );
    await login(a);
    assert.equal(
      (await db.query<{ role: string }>("select role from profiles")).rows[0]
        .role,
      "enqueteur",
    );
    assert.equal((await write(0, op)).rows[0].revision, 1);
    assert.equal((await write(0, op)).rows[0].revision, 1);
    await assert.rejects(write(0, crypto.randomUUID()), /CONFLIT_REVISION/);
    await assert.rejects(
      write(0, crypto.randomUUID(), crypto.randomUUID()),
      /fiche_unique/,
    );
    await assert.rejects(
      db.exec("update profiles set role='administrateur'"),
      /permission denied/,
    );
    await assert.rejects(db.exec("delete from enquetes"), /permission denied/);
    // Migration sur une base contenant déjà une fiche.
    const upgrade = readFileSync(
      "supabase/migrations/20260101000002_enquetes_completes.sql",
      "utf8",
    );
    await db.exec("reset role");
    await db.exec(upgrade);
    await login(a);
    const read = async (key: string) =>
      (
        await db.query<{ donnees: Answers }>(
          "select donnees from public.enquetes_completes where id=$1",
          [key],
        )
      ).rows[0]?.donnees;
    assert.deepEqual(await read(id), {
      numero_fiche: "ABC",
      date_enquete: "2026-02-13",
      commune: "A",
      douar: "B",
      enqueteur: "a",
      FILTRE: "Non",
    });

    // Exercer tous les champs de stockage avant application des filtres de fin.
    const fullId = crypto.randomUUID();
    const answers: Answers = {};
    for (const { field: f } of items) {
      const modes = choices(f, {}, true);
      answers[f.key] =
        f.type === "many"
          ? modes.slice(0, 2)
          : f.type === "one" || f.type === "main"
            ? modes[0]
            : f.type === "number" || f.type === "computed"
              ? 0
              : "Texte d’essai " + f.key;
    }
    Object.assign(answers, {
      numero_fiche: "DEF",
      date_enquete: "2026-06-01",
      enqueteur: "a",
      FILTRE: "Oui",
      Q14_surface: 1.5,
      Q14_production: 180,
      Q14_rendement: 120,
      Q18_vendue: 180,
      Q19_champ_part: 100,
      Q19_champ_prix: 18.5,
      Q33_3_solution: null,
    });
    assert.equal(Object.keys(answers).length, 205);
    const store = async (revision: number, data: Answers, statut: string) =>
      db.query("select public.enregistrer($1,$2,$3,$4,$5,$6,$7,$8)", [
        fullId,
        schema.id,
        revision,
        crypto.randomUUID(),
        device,
        statut,
        0,
        JSON.stringify({ ...data, enqueteur: "Autre nom ignoré" }),
      ]);
    await store(0, answers, "Brouillon");
    assert.deepEqual(await read(fullId), answers);
    await db.exec(
      `reset role; update public.profiles set nom='Nom modifié' where id='${a}'`,
    );
    await db.exec(upgrade);
    await login(a);
    assert.deepEqual(await read(fullId), answers);
    const corrected = { ...answers, Q1: "Nom corrigé" };
    await store(1, corrected, "Terminée");
    assert.deepEqual(await read(fullId), corrected);
    assert.equal((await read(id))?.FILTRE, "Non");
    await assert.rejects(
      store(2, { ...corrected, Q18_stock: 1 }, "Terminée"),
      /QUANTITES_INVALIDES/,
    );
    assert.deepEqual(await read(fullId), corrected);
    await login(b);
    assert.equal(await read(fullId), undefined);
    for (const table of ["enquetes", "reponses", "sync_operations"])
      assert.equal((await db.query("select * from " + table)).rows.length, 0);
    await assert.rejects(write(1, crypto.randomUUID()), /ACCES_REFUSE/);
    await db.exec(
      `reset role;update profiles set role='administrateur' where id='${b}'`,
    );
    await login(b);
    assert.deepEqual(await read(fullId), corrected);
    for (const [table, n] of [
      ["enquetes", 2],
      ["reponses", 201],
      ["sync_operations", 3],
      ["enquetes_completes", 2],
    ])
      assert.equal((await db.query("select * from " + table)).rows.length, n);
    await assert.rejects(write(1, crypto.randomUUID()), /ACCES_REFUSE/);
    await db.exec("reset role;set role anon");
    await assert.rejects(read(fullId), /permission denied/);
    await assert.rejects(
      db.exec("select * from enquetes"),
      /permission denied/,
    );
    await assert.rejects(write(1, crypto.randomUUID()), /permission denied/);
  } finally {
    await db.close();
  }
});
