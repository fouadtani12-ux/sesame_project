import Dexie, { type EntityTable } from "dexie";
import { createClient } from "@supabase/supabase-js";
import type { Profile, Snapshot, Survey } from "./model";
import { schema } from "./schema";
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const viaProxy = url === "/supabase-local";
export const localServer =
  viaProxy || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(url);
export const authKey = "sesame-auth-" + url;
export const api =
  url && key
    ? createClient(viaProxy ? location.origin + url : url, key, {
        auth: { storageKey: authKey },
      })
    : null;
const database = new Dexie("sesame-" + (url || "local")) as Dexie & {
  surveys: EntityTable<Survey, "id">;
  profiles: EntityTable<Profile, "id">;
};
database.version(1).stores({ surveys: "id,owner,updated", profiles: "id" });
export const { surveys, profiles } = database;
export const device =
  localStorage.getItem("sesame-device") || crypto.randomUUID();
localStorage.setItem("sesame-device", device);

export function save(row: Survey, expected: string) {
  return database.transaction("rw", surveys, async () => {
    const old = await surveys.get(row.id);
    if (
      !old ||
      old.operation !== expected ||
      old.owner !== row.owner ||
      old.conflict
    )
      throw new Error("CONCURRENT");
    await surveys.put({
      ...row,
      dirty: true,
      revision: old.revision,
      pending: old.pending,
      error: undefined,
    });
  });
}
export async function resolve(local: Survey, choice: "local" | "server") {
  await database.transaction("rw", surveys, async () => {
    const latest = await surveys.get(local.id);
    if (
      !latest?.conflict ||
      latest.conflict.revision !== local.conflict?.revision ||
      latest.operation !== local.operation
    )
      throw new Error("CONCURRENT");
    const other = latest.conflict;
    if (choice === "server") await surveys.put({ ...other, dirty: false });
    else
      await surveys.put({
        ...local,
        conflict: undefined,
        pending: undefined,
        revision: other.revision,
        dirty: true,
        error: undefined,
        operation: crypto.randomUUID(),
        updated: new Date().toISOString(),
      });
  });
}
// Une réponse JSON par fiche, sans pagination indépendante des champs de la grille.
async function fetchPage(offset: number, id?: string): Promise<Survey[]> {
  let query = api!
    .from("enquetes_completes")
    .select("id,enqueteur_id,revision,updated_at,statut,etape,donnees")
    .eq("questionnaire_version_id", schema.id)
    .order("id")
    .range(offset, offset + 99);
  if (id) query = query.eq("id", id);
  const { data, error } = await query;
  if (error) {
    // Anciennes installations en attente de la troisième migration.
    if (error.code === "PGRST205" || error.code === "42P01")
      return fetchLegacyPage(offset, id);
    throw error;
  }
  return data.map((r) => {
    if (!r.donnees || typeof r.donnees !== "object" || Array.isArray(r.donnees))
      throw new Error("FICHE_INCOMPLETE");
    return {
      id: r.id,
      owner: r.enqueteur_id,
      revision: r.revision,
      operation: crypto.randomUUID(),
      updated: r.updated_at,
      dirty: false,
      status: r.statut,
      step: r.etape,
      answers: r.donnees,
    };
  });
}
async function fetchLegacyPage(offset: number, id?: string) {
  let q = api!
    .from("enquetes")
    .select("*, profiles(nom), reponses(question_code,valeur)")
    .eq("questionnaire_version_id", schema.id)
    .order("id")
    .range(offset, offset + 99);
  if (id) q = q.eq("id", id);
  const { data, error } = await q;
  if (error) throw error;
  return data.map((r): Survey => ({
    id: r.id,
    owner: r.enqueteur_id,
    revision: r.revision,
    operation: crypto.randomUUID(),
    updated: r.updated_at,
    dirty: false,
    status: r.statut,
    step: r.etape,
    answers: {
      ...Object.fromEntries(
        r.reponses.map((v: { question_code: string; valeur: unknown }) => [
          v.question_code,
          v.valeur,
        ]),
      ),
      numero_fiche: r.numero_fiche,
      date_enquete: r.date_enquete ?? undefined,
      enqueteur: r.nom_enqueteur ?? r.profiles.nom,
      commune: r.commune ?? undefined,
      douar: r.douar ?? undefined,
    },
  }));
}
async function push(id: string, owner: string) {
  const pending = await database.transaction("rw", surveys, async () => {
    const s = await surveys.get(id);
    if (!s?.dirty || s.conflict || s.owner !== owner) return;
    if (s.pending) return s.pending;
    const { dirty, error, pending, conflict, ...snapshot } = s;
    await surveys.update(id, { pending: snapshot });
    return snapshot;
  });
  if (!pending) return;
  const p = pending;
  const { data, error } = await api!.rpc("enregistrer", {
    p_id: p.id,
    p_version: schema.id,
    p_revision: p.revision,
    p_operation: p.operation,
    p_device: device,
    p_statut: p.status,
    p_etape: p.step,
    p_donnees: { ...p.answers, enqueteur_id: p.owner },
  });
  if (error) {
    if (error.message.includes("CONFLIT_REVISION")) {
      const [remote] = await fetchPage(0, id);
      if (!remote) throw error;
      await ack(p, { conflict: remote });
      return;
    }
    if (
      error.code === "23505" ||
      error.code === "P0001" ||
      error.code === "23514"
    ) {
      let msg = "Enregistrement refusé. Vérifiez la fiche et sa version.";
      if (error.code === "23505")
        msg = "Numéro de fiche déjà utilisé. Modifiez-le.";
      else if (error.message.includes("FILTRE_INVALIDE"))
        msg =
          "Réponse FILTRE refusée par Supabase. Exécutez la mise à jour SQL enregistrer (20260101000004_filtre_continuer.sql).";
      else if (error.message.includes("QUANTITES_INVALIDES"))
        msg =
          "Quantités Q14/Q18 ou parts Q19 invalides. Vérifiez les totaux avant de synchroniser.";
      else if (error.message.includes("VERSION_INACTIVE"))
        msg =
          "Version du questionnaire absente ou inactive dans Supabase (questionnaire_versions).";
      else if (error.message.includes("ACCES_REFUSE"))
        msg =
          "Accès refusé par Supabase (profil manquant ou propriétaire différent).";
      else if (error.message)
        msg = "Enregistrement refusé : " + error.message;
      await ack(p, { error: msg });
      return;
    }
    // État inconnu : conserver le même identifiant et la même charge utile pour le prochain essai.
    if (error.code === "PGRST202") {
      throw new Error(
        "Fonction SQL « enregistrer » introuvable dans Supabase. Exécutez le script SQL complet.",
      );
    }
    throw new Error(error.message || "Erreur serveur pendant l’envoi.");
  }
  await ack(p, { revision: data });
}
function ack(sent: Snapshot, changes: Partial<Survey>) {
  return database.transaction("rw", surveys, async () => {
    const s = await surveys.get(sent.id);
    if (s?.pending?.operation !== sent.operation) return;
    if (changes.error && s.operation !== sent.operation)
      changes.error = undefined;
    await surveys.update(s.id, {
      pending: undefined,
      error: undefined,
      dirty: !changes.revision || s.operation !== sent.operation,
      ...changes,
    });
  });
}
async function syncOnce(
  profile: Profile,
  pull: boolean,
  retryErrors: boolean,
) {
  const list = await surveys.where("owner").equals(profile.id).toArray();
  let firstError: unknown;
  for (const s of list) {
    if (!s.dirty || s.conflict || (!retryErrors && s.error)) continue;
    try {
      await push(s.id, profile.id);
    } catch (e) {
      if (!firstError) firstError = e;
    }
  }
  if (firstError) throw firstError;
  if (!pull) return;
  const team: Survey[] = [];
  for (let offset = 0; ; offset += 100) {
    const page = await fetchPage(offset);
    await database.transaction("rw", surveys, async () => {
      for (const r of page) {
        if (r.owner !== profile.id) {
          if (profile.role === "administrateur") team.push(r);
          continue;
        }
        const saved = await surveys.get(r.id);
        if (!saved || (!saved.dirty && r.revision > saved.revision))
          await surveys.put(r);
      }
    });
    if (page.length < 100) break;
  }
  return team;
}
let running: Promise<void> = Promise.resolve();
export function sync(profile: Profile, pull = true, retryErrors = false) {
  const result = running.then(async () => {
    if (!api)
      throw new Error(
        "Configuration Supabase manquante (VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY).",
      );
    if (!navigator.onLine) return;
    const { data } = await api.auth.getSession();
    if (data.session?.user.id !== profile.id)
      throw new Error("Session expirée. Reconnectez-vous.");
    return syncOnce(profile, pull, retryErrors);
  });
  running = result.then(
    () => {},
    () => {},
  );
  return result;
}
export async function removeSurvey(row: Survey) {
  if (row.revision > 0) {
    if (!api || !navigator.onLine) {
      throw new Error(
        "Connexion requise pour supprimer une enquête déjà synchronisée.",
      );
    }
    const { error } = await api.rpc("supprimer_enquete", { p_id: row.id });
    if (error) {
      throw new Error("Suppression refusée par le serveur.");
    }
  }
  await surveys.delete(row.id);
}

