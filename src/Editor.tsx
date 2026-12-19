import { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ArrowLeft,
  ClipboardCheck,
  FileDown,
  Pencil,
  Trash2,
} from "lucide-react";
import {
  schema,
  items,
  filled,
  choices,
  exclusive,
  visible,
  normalize,
  array,
  amounts,
  type Field,
  type Answers,
  type Answer,
} from "./schema";
import {
  parts,
  total,
  validate,
  type Profile,
  type Survey,
  type Status,
} from "./model";
import { resolve, save, removeSurvey } from "./data";
import { exportFile } from "./export";
import { Button, SyncState, Modal, StatusBadge } from "./ui";

function FieldInput({
  f,
  title,
  a,
  set,
  error,
  locked,
}: {
  f: Field;
  title: string;
  a: Answers;
  set: (k: string, v: Answer) => void;
  error?: string;
  locked: boolean;
}) {
  const v = a[f.key],
    selected = array(v),
    options = choices(f, a),
    multi = f.type === "many",
    label = f.label || title;
  const [draft, setDraft] = useState<string>();
  const disabled = locked || f.key === "enqueteur" || f.type === "computed";
  const number = f.type === "number";
  const update = (value: Answer) => set(f.key, value);
  return (
    <div
      id={"field-" + f.key}
      className={
        "field " +
        (options.length ? "option-field " : "") +
        (error ? "invalid" : "")
      }
    >
      {f.label && (f.label !== f.row || !options.length) && (
        <label htmlFor={options.length ? undefined : f.key}>
          {f.label}
          {f.unit ? " (" + f.unit + ")" : ""}
        </label>
      )}
      {options.length ? (
        <div
          role={multi ? "group" : "radiogroup"}
          aria-label={label}
          className={
            "options " +
            (options.some((o) => o.length > 28) || options.length > 5
              ? "long"
              : "")
          }
        >
          {options.map((o) => {
            const checked = multi ? selected.includes(o) : v === o;
            return (
              <label key={o} className={checked ? "selected" : ""}>
                <input
                  disabled={disabled}
                  type={multi ? "checkbox" : "radio"}
                  name={f.key}
                  value={o}
                  checked={checked}
                  onChange={() => {
                    if (!multi) return update(o);
                    const next = checked
                      ? selected.filter((s) => s !== o)
                      : exclusive(o)
                        ? [o]
                        : [...selected.filter((s) => !exclusive(s)), o];
                    update(next.length ? next : undefined);
                  }}
                />
                <span>
                  {(["Q3_avant", "Q3_apres"].includes(f.key) ||
                    f.key.endsWith("_paiement")) &&
                    options.indexOf(o) + 1 + " · "}
                  {o}
                </span>
              </label>
            );
          })}
          {!multi && !locked && filled(v) && f.key !== "FILTRE" && (
            <button
              type="button"
              className="clear-choice"
              onClick={() => update(undefined)}
            >
              Effacer
            </button>
          )}
        </div>
      ) : (
        <input
          id={f.key}
          aria-label={label}
          disabled={disabled}
          type={f.type === "date" ? "date" : "text"}
          inputMode={number ? (f.integer ? "numeric" : "decimal") : undefined}
          value={number && draft !== undefined ? draft : String(v ?? "")}
          autoComplete="off"
          placeholder={f.type === "computed" ? "Calcul automatique" : ""}
          onChange={(e) => {
            const value = e.target.value;
            if (number) {
              setDraft(value);
              const parsed = value.trim().replace(",", ".");
              update(
                !parsed
                  ? undefined
                  : /^\d+(\.\d*)?$/.test(parsed) && Number.isFinite(+parsed)
                    ? Number(parsed)
                    : value,
              );
            } else update(value || undefined);
          }}
        />
      )}
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}
function Conflict({ row }: { row: Survey }) {
  const other = row.conflict!;
  const diff = items.filter(
    ({ field: f }) =>
      JSON.stringify(row.answers[f.key]) !==
      JSON.stringify(other.answers[f.key]),
  );
  const [message, setMessage] = useState("");
  async function choose(choice: "local" | "server") {
    if (
      !confirm(
        "Confirmer le choix de la version " +
          (choice === "local" ? "locale" : "du serveur") +
          " ? Une copie des deux versions sera téléchargée.",
      )
    )
      return;
    try {
      await exportFile([row], "json", false);
      await resolve(row, choice);
    } catch {
      setMessage("Impossible de résoudre ce conflit. Actualisez la fiche.");
    }
  }
  return (
    <div className="panel space-y-4">
      <h2>Deux versions de cette fiche</h2>
      <p>
        Une autre modification a été enregistrée. Vérifiez les différences avant
        de choisir. La copie téléchargée contient les données personnelles des
        deux versions.
      </p>
      <p>
        Appareil · {row.status} ·{" "}
        {new Date(row.updated).toLocaleString("fr-FR")}
        <br />
        Serveur · {other.status} ·{" "}
        {new Date(other.updated).toLocaleString("fr-FR")}
      </p>
      {diff.map(({ field: f, question: q }) => (
        <div key={f.key} className="border-t border-gray-200 pt-3 break-words">
          <b>
            {[q.code, f.row, f.label || q.title].filter(Boolean).join(" · ")}
          </b>
          <p>Appareil · {String(row.answers[f.key] ?? "—")}</p>
          <p>Serveur · {String(other.answers[f.key] ?? "—")}</p>
        </div>
      ))}
      <div className="flex gap-2 flex-wrap">
        <Button onClick={() => choose("local")}>Conserver ma version</Button>
        <Button variant="outline" onClick={() => choose("server")}>
          Utiliser celle du serveur
        </Button>
      </div>
      {message && <p className="alert">{message}</p>}
    </div>
  );
}
export function Editor({
  row,
  profile,
  onDeleted,
}: {
  row: Survey;
  profile: Profile;
  onDeleted?: (id: string) => void;
}) {
  const navigate = useNavigate();
  const sections = schema.sections;
  const [step, go] = useState(row.status === "Brouillon" ? row.step : 0);
  const [editing, edit] = useState(row.status === "Brouillon");
  const locked = profile.id !== row.owner || !editing;
  const [errors, mark] = useState<Record<string, string>>({});
  const [review, setReview] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [changed, setChanged] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteErr, setDeleteErr] = useState("");
  const canDelete =
    profile.id === row.owner || profile.role === "administrateur";
  useEffect(() => {
    if (!changed && !failed) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed, failed]);
  const { watch, setValue, getValues, reset } = useForm<{ data: Answers }>({
    defaultValues: { data: row.answers },
  });
  const a = normalize(watch("data"));
  const expected = useRef(row.operation),
    queue = useRef(Promise.resolve(true));
  // Ne pas réafficher l’accusé précédent entre le commit IndexedDB et la notification Dexie.
  useEffect(() => {
    if (changed && row.operation === expected.current) setChanged(false);
    if (!changed && !failed && row.operation !== expected.current) {
      expected.current = row.operation;
      reset({ data: row.answers });
      go(row.status === "Brouillon" ? row.step : 0);
      edit(row.status === "Brouillon");
      mark({});
      setReview(false);
    }
  }, [
    row.operation,
    row.answers,
    row.status,
    row.step,
    changed,
    failed,
    reset,
  ]);
  const sec = sections[step],
    negative = a.FILTRE === "Non";
  const shown = items.filter((i) => i.step === step && visible(i.field.key, a));
  const missing = items.filter(
    (i) =>
      visible(i.field.key, a) &&
      !filled(a[i.field.key]) &&
      i.field.type !== "computed" &&
      !(
        i.question.code === "Q19" &&
        !a[i.field.key.replace(/_(prix|paiement)$/, "_part")]
      ),
  );
  const count = missing.length;
  function persist(data: Answers, page = step, status: Status = "Brouillon") {
    const previous = expected.current,
      operation = crypto.randomUUID();
    expected.current = operation;
    const updated = {
      ...row,
      answers: data,
      step: page,
      status,
      operation,
      updated: new Date().toISOString(),
    };
    setChanged(true);
    queue.current = queue.current.then(async (ok) => {
      if (!ok) return false;
      try {
        await save(updated, previous);

        return true;
      } catch {
        setFailed(true);
        return false;
      }
    });
    return queue.current;
  }
  function set(k: string, v: Answer) {
    const data = normalize({ ...getValues("data"), [k]: v });
    setValue("data", data);
    if (Object.keys(errors).length) mark(validate(data));
    void persist(data);
  }
  function jump(n: number) {
    go(n);
    mark({});
    window.scrollTo(0, 0);
    if (!locked && !failed && row.status === "Brouillon") void persist(a, n);
  }
  function check(all = false) {
    const bad = validate(a);
    const first = items.find(
      (i) => (all || i.step === step) && bad[i.field.key],
    );
    if (!first) return true;
    go(first.step);
    mark(bad);
    setTimeout(
      () =>
        document
          .getElementById("field-" + first.field.key)
          ?.scrollIntoView({ block: "center" }),
      40,
    );
    return false;
  }
  async function finish() {
    if (!check(true)) return;
    setBusy(true);
    if (
      await persist(
        normalize(a, true),
        0,
        negative ? "Non éligible" : "Terminée",
      )
    )
      navigate("/enquetes", { state: { saved: true } });
    setBusy(false);
  }
  async function next() {
    if (locked)
      return step === sections.length - 1 || negative
        ? navigate("/enquetes")
        : jump(step + 1);
    if (!check()) return;
    if (negative || step === sections.length - 1) {
      if (!check(true)) return;
      if (negative && !items.some((i) => i.step > 0 && filled(a[i.field.key])))
        return finish();
      setReview(true);
    } else jump(step + 1);
  }
  if (row.conflict && !failed) return <Conflict row={row} />;
  return (
    <div className="editor">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <Button
          variant="ghost"
          size="sm"
          className="-ml-3"
          onClick={() => navigate("/enquetes")}
        >
          <ArrowLeft />
          Mes enquêtes
        </Button>
        {changed ? (
          <span className="sync">Enregistrement…</span>
        ) : (
          <SyncState row={row} />
        )}
      </div>
      {row.error && <p className="alert mb-3">{row.error}</p>}
      {failed && (
        <div className="alert mb-3">
          L’enregistrement local a échoué ou une autre fenêtre a modifié la
          fiche. Sauvegardez vos réponses avant de recharger.
          <div className="flex flex-wrap gap-2 mt-3">
            <Button
              onClick={() =>
                exportFile([{ ...row, answers: a }], "json", false)
              }
            >
              <FileDown />
              Sauvegarder mes réponses
            </Button>
            <Button variant="outline" onClick={() => location.reload()}>
              Recharger
            </Button>
          </div>
        </div>
      )}
      <div className="flex items-center justify-between flex-wrap mb-4 gap-2">
        <h1>
          {locked
            ? "Fiche " + (a.numero_fiche || "sans numéro")
            : row.status === "Brouillon"
              ? "Questionnaire agriculteurs"
              : "Modifier la fiche"}
        </h1>
        <div className="flex items-center gap-2 flex-wrap">
          {locked && profile.id === row.owner ? (
            <Button variant="outline" onClick={() => edit(true)}>
              <Pencil />
              Modifier
            </Button>
          ) : (
            <StatusBadge row={row} />
          )}
          {canDelete && (
            <Button
              variant="outline"
              disabled={busy}
              className="border-red-200 text-red-700 hover:bg-red-50"
              onClick={() => {
                setDeleteErr("");
                setConfirmDelete(true);
              }}
            >
              <Trash2 />
              Supprimer
            </Button>
          )}
        </div>
      </div>
      <div className="progress-panel">
        <div className="flex justify-between items-center gap-4">
          <select
            aria-label="Rubrique"
            value={step}
            onChange={(e) => jump(+e.target.value)}
          >
            {sections.map((s, i) => (
              <option
                key={s.name}
                value={i}
                disabled={i > 0 && a.FILTRE !== "Oui"}
              >
                {s.name}
              </option>
            ))}
          </select>
          <span>
            {step + 1} / {negative ? 1 : sections.length}
          </span>
        </div>
        <progress max={negative ? 1 : sections.length} value={step + 1} />
      </div>
      <div className="section-title">
        {sec.group !== sec.name && <p>{sec.group}</p>}
        <h2>{sec.name}</h2>
      </div>
      {sec.questions.map((q) => {
        const fields = shown
          .filter((i) => i.question.code === q.code)
          .map((i) => i.field);
        if (!fields.length) return null;
        const groups = [...new Set(fields.map((f) => f.row))];
        return (
          <article className="panel question" key={q.code}>
            <h3>
              {q.code.startsWith("Q") && <span>{q.code}</span>}
              {q.title}
            </h3>
            {fields[0].type === "many" && (
              <small>Plusieurs réponses possibles.</small>
            )}
            {q.code === "Q19" && (
              <p className="hint">
                Renseignez uniquement les acheteurs concernés. Total des parts ·{" "}
                {total(a, parts)} %
              </p>
            )}
            {q.code === "Q18" && (
              <p className="hint">
                Total réparti · {total(a, amounts)} kg sur{" "}
                {a.Q14_production ?? "—"} kg récoltés. Saisissez 0 pour les
                quantités nulles.
              </p>
            )}
            {groups.map((g) => (
              <div
                className={"field-group " + (g ? "with-row" : "")}
                key={g || q.code}
              >
                {g && <h4>{g}</h4>}
                <div className="inputs">
                  {fields
                    .filter((f) => f.row === g)
                    .map((f) => (
                      <FieldInput
                        key={f.key}
                        f={f}
                        title={q.title}
                        a={a}
                        set={set}
                        error={errors[f.key]}
                        locked={locked}
                      />
                    ))}
                </div>
              </div>
            ))}
            {q.code === "Q6" && a.Q6_source === "Bour" && (
              <p className="hint mt-3">Bour · Passage à la rubrique 2.3.</p>
            )}
            {q.code === "FILTRE" && negative && (
              <p className="hint mt-3">Fin de l’entretien · Non éligible</p>
            )}
          </article>
        );
      })}
      <div className="actions">
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => (step ? jump(step - 1) : navigate("/enquetes"))}
        >
          <ChevronLeft />
          {step ? "Précédent" : "Quitter"}
        </Button>
        <Button disabled={busy || failed} onClick={next}>
          {negative || step === sections.length - 1
            ? locked
              ? "Retour à la liste"
              : "Terminer"
            : "Suivant"}
          {negative || step === sections.length - 1 ? (
            <Check />
          ) : (
            <ChevronRight />
          )}
        </Button>
      </div>
      {review && (
        <Modal title="Terminer l’entretien ?" onClose={() => setReview(false)}>
          <p>
            {negative
              ? "La fiche sera classée « Non éligible ». Les réponses des autres rubriques seront supprimées."
              : count
                ? count +
                  " champs applicables sont vides. Ils resteront indiqués comme non renseignés."
                : "Les réponses sont prêtes à être enregistrées."}
          </p>
          {!negative && count > 0 && (
            <div className="my-4">
              {sections.map((s, i) => {
                const codes = [
                  ...new Set(
                    missing
                      .filter((m) => m.step === i)
                      .map((m) => m.question.code),
                  ),
                ];
                return codes.length ? (
                  <button
                    className="flex justify-between w-full text-left py-2 border-b border-gray-100 gap-4 text-[#116348]"
                    key={i}
                    onClick={() => {
                      setReview(false);
                      jump(i);
                    }}
                  >
                    <b>{s.short}</b>
                    <span>{codes.join(", ")}</span>
                  </button>
                ) : null;
              })}
            </div>
          )}
          <p className="mt-3">
            Seules les réponses applicables seront conservées.
          </p>
          <div className="flex flex-wrap justify-end gap-2 mt-5">
            <Button variant="outline" onClick={() => setReview(false)}>
              Vérifier
            </Button>
            <Button disabled={busy} onClick={finish}>
              <ClipboardCheck />
              Confirmer
            </Button>
          </div>
        </Modal>
      )}
      {confirmDelete && (
        <Modal
          title="Supprimer cette enquête ?"
          onClose={() => !busy && setConfirmDelete(false)}
        >
          <p>
            La fiche <b>{a.numero_fiche || "sans numéro"}</b> et toutes ses
            réponses seront définitivement supprimées
            {row.revision > 0 ? " (en local et sur Supabase)" : ""}.
          </p>
          {deleteErr && (
            <p className="error mt-3" role="alert">
              {deleteErr}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2 mt-5">
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setConfirmDelete(false)}
            >
              Annuler
            </Button>
            <Button
              disabled={busy}
              className="bg-red-600 text-white hover:bg-red-700"
              onClick={async () => {
                setBusy(true);
                setDeleteErr("");
                try {
                  await removeSurvey(row);
                  onDeleted?.(row.id);
                  setChanged(false);
                  setConfirmDelete(false);
                  navigate("/enquetes", { replace: true });
                } catch (e) {
                  setDeleteErr(
                    e instanceof Error
                      ? e.message
                      : "Impossible de supprimer cette enquête.",
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Trash2 />
              Confirmer la suppression
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
