import { useEffect, useState, useCallback, type ReactNode } from "react";
import {
  NavLink,
  Routes,
  Route,
  useNavigate,
  useLocation,
  useParams,
  Link,
  useSearchParams,
  Navigate,
} from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import {
  ArrowRight,
  House,
  Files,
  ChartColumn,
  Plus,
  ChevronDown,
  ChevronRight,
  Download,
  LogOut,
  RefreshCw,
  CalendarDays,
  FileSpreadsheet,
  ClipboardList,
  CircleCheck,
  FilePenLine,
  Search,
  CloudOff,
  Wifi,
  Check,
  FileText,
  ShieldCheck,
} from "lucide-react";
import { api, surveys, sync, authKey } from "./data";
import { Button, Modal, Logo, StatusBadge, SyncState, dateFr } from "./ui";
import { newSurvey, type Survey, type Profile } from "./model";
import { Editor } from "./Editor";
import { exportFile } from "./export";
import { array, exclusive, visible } from "./schema";
const statuses = ["Terminée", "Brouillon", "Non éligible"];
const nav = [
  { url: "/", label: "Accueil", Icon: House },
  { url: "/enquetes", label: "Mes enquêtes", Icon: Files },
  { url: "/statistiques", label: "Statistiques", Icon: ChartColumn },
];
function ExportDialog({ rows, close }: { rows: Survey[]; close: () => void }) {
  const [format, setFormat] = useState<"xlsx" | "csv" | "json">("xlsx"),
    [anon, mask] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(false);
  return (
    <Modal title="Exporter les enquêtes" onClose={close}>
      <p className="mb-4">{rows.length} fiche(s) · Campagne 2026</p>
      <div className="space-y-3">
        {(
          [
            ["xlsx", "Classeur Excel (.xlsx)", FileSpreadsheet],
            ["csv", "CSV Excel et SPSS (.csv)", FileText],
            ["json", "Sauvegarde locale complète (.json)", Download],
          ] as const
        ).map(([value, label, Icon]) => (
          <label
            key={value}
            className={"export-option " + (format === value ? "selected" : "")}
          >
            <input
              checked={format === value}
              type="radio"
              name="export"
              onChange={() => setFormat(value)}
            />
            <Icon size={20} />
            {label}
          </label>
        ))}
      </div>
      {format !== "json" && (
        <label className="flex items-center gap-2 mt-5 font-semibold">
          <input
            type="checkbox"
            checked={anon}
            onChange={(e) => mask(e.target.checked)}
          />
          Anonymiser les données
        </label>
      )}
      {anon && format !== "json" ? (
        <p className="hint mt-2">
          Noms, numéros, dates, localités et textes libres masqués.
        </p>
      ) : (
        <p className="alert mt-4">
          Ce fichier contiendra des données personnelles. Conservez-le dans un
          emplacement protégé.
        </p>
      )}
      {error && (
        <p className="alert mt-3">
          Échec de l’export. Vérifiez l’espace disponible.
        </p>
      )}
      <Button
        className="w-full mt-6"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await exportFile(rows, format, anon);
            close();
          } catch {
            setBusy(false);
            setError(true);
          }
        }}
      >
        <Download />
        {busy ? "Préparation…" : "Télécharger"}
      </Button>
    </Modal>
  );
}
function Counts({ rows }: { rows: Survey[] }) {
  return (
    <div className="counts">
      {(
        [
          ["Total des enquêtes", ClipboardList, ""],
          ["Terminées", CircleCheck, "Terminée"],
          ["Brouillons", FilePenLine, "Brouillon"],
        ] as const
      ).map(([label, Icon, status]) => (
        <Link
          key={label}
          to={"/enquetes" + (status ? "?statut=" + status : "")}
        >
          <span className="tile">
            <Icon />
          </span>
          <span className="metric">
            {label}
            <strong>
              {status
                ? rows.filter((r) => r.status === status).length
                : rows.length}
            </strong>
          </span>
          <ChevronRight className="ml-auto" size={19} />
        </Link>
      ))}
    </div>
  );
}
function Rows({ rows, recent = false }: { rows: Survey[]; recent?: boolean }) {
  return (
    <div className="list panel">
      {recent && (
        <div className="recent-title">
          <h2>Enquêtes récentes</h2>
          <Link to="/enquetes">
            Tout voir <ArrowRight size={16} />
          </Link>
        </div>
      )}
      {rows.length === 0 ? (
        <div className="empty">
          <Files />
          <h3>
            {recent
              ? "Aucune enquête pour le moment"
              : "Aucune enquête trouvée"}
          </h3>
          <p>
            {recent
              ? "Vos nouvelles fiches apparaîtront ici."
              : "Vérifiez les filtres ou créez une nouvelle enquête."}
          </p>
        </div>
      ) : (
        <>
          <div className="survey-row list-header">
            {[
              "N° de fiche",
              "Date",
              "Commune",
              "Douar",
              "Enquêteur",
              "Statut",
              "",
            ].map((l) => (
              <span key={l}>{l}</span>
            ))}
          </div>
          {rows.map((row) => (
            <Link
              className="survey-row"
              to={"/enquetes/" + row.id}
              key={row.id}
            >
              <b>{row.answers.numero_fiche || "Sans numéro"}</b>
              <span>{dateFr(row.answers.date_enquete)}</span>
              <span>{row.answers.commune || "—"}</span>
              <span>{row.answers.douar || "—"}</span>
              <span>{row.answers.enqueteur}</span>
              <div>
                <StatusBadge row={row} />
                <SyncState row={row} />
              </div>
              <ChevronRight size={18} />
            </Link>
          ))}
        </>
      )}
    </div>
  );
}
function List({ rows, buttons }: { rows: Survey[]; buttons: ReactNode }) {
  const [params, setParams] = useSearchParams();
  const status = params.get("statut") || "",
    commune = params.get("commune") || "",
    query = params.get("q") || "";
  function change(k: string, v: string) {
    if (v) params.set(k, v);
    else params.delete(k);
    setParams(params, { replace: true, state: null });
  }
  const norm = (v: string) =>
    v
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase();
  const result = rows.filter(
    (r) =>
      (!status || status === r.status) &&
      (!commune || r.answers.commune === commune) &&
      norm(
        [
          r.answers.numero_fiche,
          r.answers.commune,
          r.answers.douar,
          r.answers.enqueteur,
          r.answers.date_enquete,
        ].join(" "),
      ).includes(norm(query)),
  );
  const location = useLocation();
  return (
    <>
      <div className="page-head">
        <h1>Mes enquêtes</h1>
        {buttons}
      </div>
      {location.state?.saved && (
        <div role="status" className="notice">
          <Check size={18} />
          Entretien enregistré.
        </div>
      )}
      <div className="filters">
        <div className="input-icon">
          <Search />
          <input
            type="search"
            aria-label="Recherche"
            value={query}
            onChange={(e) => change("q", e.target.value)}
            placeholder="Fiche, commune, douar, enquêteur…"
          />
        </div>
        <select
          aria-label="Statut"
          value={status}
          onChange={(e) => change("statut", e.target.value)}
        >
          <option value="">Tous les statuts</option>
          {statuses.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select
          aria-label="Commune"
          value={commune}
          onChange={(e) => change("commune", e.target.value)}
        >
          <option value="">Toutes les communes</option>
          {[
            ...new Set(
              rows.map((r) => String(r.answers.commune || "")).filter(Boolean),
            ),
          ]
            .sort()
            .map((s) => (
              <option key={s}>{s}</option>
            ))}
        </select>
      </div>
      <Rows rows={result} />
    </>
  );
}
function Bars({
  title,
  values,
  max,
}: {
  title: string;
  values: string[];
  max: number;
}) {
  const data = new Map<string, number>();
  for (const v of values) data.set(v, (data.get(v) || 0) + 1);
  return (
    <section className="panel">
      <h2>{title}</h2>
      {!values.length ? (
        <p className="hint mt-4">Aucune donnée enregistrée.</p>
      ) : (
        [...data.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([label, n]) => (
            <div key={label} className="bar">
              <div className="flex justify-between gap-3">
                <span>{label}</span>
                <b>{n}</b>
              </div>
              <progress value={n} max={max} />
            </div>
          ))
      )}
    </section>
  );
}
function Stats({ rows }: { rows: Survey[] }) {
  const done = rows.filter((r) => r.status === "Terminée");
  return (
    <>
      <h1>Statistiques</h1>
      <Counts rows={rows} />
      <p className="mb-5">
        Les répartitions portent sur les {done.length} enquêtes terminées.
        Chaque contrainte est comptée une fois par fiche.
      </p>
      <div className="stats">
        <Bars
          title="Répartition par commune"
          values={done.map((r) =>
            String(r.answers.commune || "Non renseignée").trim(),
          )}
          max={done.length}
        />
        {(
          [
            [
              "Principales contraintes",
              ["Q5a", "Q7a", "Q10a", "Q10b", "Q12a", "Q25a", "Q32a"],
            ],
            ["Accès au conseil agricole", ["Q37a"]],
            ["Incitations publiques", ["Q37b"]],
          ] as const
        ).map(([label, keys]) => (
          <Bars
            key={label}
            title={label}
            values={done.flatMap((row) => [
              ...new Set(
                keys.flatMap((k) =>
                  visible(k, row.answers)
                    ? array(row.answers[k]).filter((v) => !exclusive(v))
                    : [],
                ),
              ),
            ])}
            max={done.length}
          />
        ))}
      </div>
    </>
  );
}
function Sheet({
  rows,
  profile,
  onDeleted,
}: {
  rows: Survey[];
  profile: Profile;
  onDeleted: (id: string) => void;
}) {
  const { id } = useParams(),
    row = rows.find((r) => r.id === id);
  return row ? (
    <Editor
      key={row.id + (row.conflict ? "conflict" : "")}
      row={row}
      profile={profile}
      onDeleted={onDeleted}
    />
  ) : (
    <p>
      Fiche introuvable ou inaccessible.{" "}
      <Link to="/enquetes">Retour à la liste</Link>
    </p>
  );
}
export function App({ profile }: { profile: Profile }) {
  const navigate = useNavigate(),
    location = useLocation();
  const local = useLiveQuery(
    () => surveys.where("owner").equals(profile.id).toArray(),
    [profile.id],
  );
  const [team, setTeam] = useState<Survey[]>([]);
  const rows = [
    ...(local || []),
    ...(profile.role === "administrateur" ? team : []),
  ].sort((a, b) => Date.parse(b.updated) - Date.parse(a.updated));
  const [dialog, open] = useState(""),
    [online, connect] = useState(navigator.onLine),
    [failed, fail] = useState(false),
    [adding, add] = useState(false),
    [busy, work] = useState(false),
    [error, showError] = useState(""),
    [syncError, setSyncError] = useState("");
  const synchronize = useCallback(
    async (pull = true, retryErrors = false) => {
      if (!navigator.onLine) return;
      work(true);
      try {
        const data = await sync(profile, pull, retryErrors);
        if (data) setTeam(data);
        fail(false);
        setSyncError("");
      } catch (e) {
        fail(true);
        setSyncError(
          e instanceof Error
            ? e.message
            : "Connexion au serveur impossible. Vérifiez le réseau ou reconnectez-vous.",
        );
      } finally {
        work(false);
      }
    },
    [profile],
  );
  useEffect(() => {
    function update() {
      connect(navigator.onLine);
      void synchronize();
    }
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    window.addEventListener("focus", update);
    const timer = setInterval(update, 60000);
    update();
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
      window.removeEventListener("focus", update);
    };
  }, [synchronize]);
  useEffect(() => {
    if (!local?.some((r) => r.dirty && !r.error && !r.conflict)) return;
    const t = setTimeout(() => synchronize(false), 900);
    return () => clearTimeout(t);
  }, [local, synchronize]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);
  async function create() {
    if (adding) return;
    add(true);
    showError("");
    try {
      const row = newSurvey(profile);
      await surveys.add(row);
      void navigator.storage?.persist?.();
      navigate("/enquetes/" + row.id);
    } catch {
      showError("Impossible de créer une fiche. Vérifiez le stockage local.");
    } finally {
      add(false);
    }
  }
  const close = () => open("");
  const buttons = (
    <div className="buttons">
      <Button onClick={create} disabled={adding}>
        <Plus />
        Nouvelle enquête
      </Button>
      <Button variant="outline" onClick={() => open("export")}>
        <FileSpreadsheet />
        Exporter Excel
      </Button>
    </div>
  );
  const pending = rows.filter((r) => r.dirty);
  return (
    <>
      <header>
        <div className="shell top">
          <Link to="/">
            <Logo />
          </Link>
          <nav>
            {nav.map(({ url, label, Icon }) => (
              <NavLink to={url} key={url}>
                <Icon />
                {label}
              </NavLink>
            ))}
          </nav>
          <button className="network" onClick={() => open("sync")}>
            {online && !failed ? <Wifi /> : <CloudOff />}
            {online ? (failed ? "En attente" : "En ligne") : "Hors ligne"}
          </button>
          <button
            className="account"
            aria-label="Mon compte"
            onClick={() => open("user")}
          >
            <span>
              {profile.nom
                .trim()
                .split(/\s+/)
                .slice(0, 2)
                .map((s) => s[0])
                .join("")
                .toUpperCase()}
            </span>
            <ChevronDown size={16} />
          </button>
        </div>
      </header>
      <main className="shell workspace">
        {error && <p className="alert mb-3">{error}</p>}
        {(failed || pending.some((r) => r.conflict || r.error)) && (
          <button className="alert mb-4" onClick={() => open("sync")}>
            Synchronisation à vérifier · Voir les détails
          </button>
        )}
        {local && (
          <Routes>
            <Route
              path="/"
              element={
                <>
                  <section className="hero">
                    <div className="hero-copy">
                      <span className="campaign">
                        <CalendarDays size={16} />
                        Campagne 2026
                      </span>
                      <h1>Filière sésame du Tadla</h1>
                      <p>Questionnaire agriculteurs</p>
                      {buttons}
                    </div>
                  </section>
                  <Counts rows={rows} />
                  <Rows rows={rows.slice(0, 5)} recent />
                </>
              }
            />
            <Route
              path="/enquetes"
              element={<List rows={rows} buttons={buttons} />}
            />
            <Route
              path="/enquetes/:id"
              element={
                <Sheet
                  rows={rows}
                  profile={profile}
                  onDeleted={(id) =>
                    setTeam((prev) => prev.filter((r) => r.id !== id))
                  }
                />
              }
            />
            <Route path="/statistiques" element={<Stats rows={rows} />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        )}
      </main>
      {dialog === "export" && <ExportDialog rows={rows} close={close} />}
      {dialog === "user" && (
        <Modal title="Mon compte" onClose={close}>
          <h3>{profile.nom}</h3>
          <p className="capitalize mt-1">
            {profile.role === "enqueteur" ? "Enquêteur" : "Administrateur"}
          </p>
          <div className="hint my-4">
            <ShieldCheck size={18} className="inline mr-2" />
            Les fiches locales restent sur cet appareil après déconnexion.
            Utilisez un appareil personnel protégé.
          </div>
          <Button
            variant="outline"
            className="w-full mb-3"
            onClick={() => open("sync")}
          >
            <RefreshCw />
            Synchronisation
          </Button>
          <Button
            variant="outline"
            className="w-full mb-3"
            onClick={() => open("export")}
          >
            <Download />
            Export et sauvegarde
          </Button>
          <Button
            className="w-full"
            onClick={async () => {
              if (!navigator.onLine) {
                localStorage.removeItem(authKey);
                window.location.replace("/");
                return;
              }
              const { error } = await api!.auth.signOut({ scope: "local" });
              if (error) {
                localStorage.removeItem(authKey);
                window.location.replace("/");
                return;
              }
              navigate("/", { replace: true });
            }}
          >
            <LogOut />
            Se déconnecter
          </Button>
        </Modal>
      )}
      {dialog === "sync" && (
        <Modal title="Synchronisation" onClose={close}>
          <p>{pending.length} fiche(s) sur cet appareil en attente d’envoi.</p>
          {failed && (
            <p className="alert mt-2">
              {syncError ||
                "Connexion au serveur impossible. Vérifiez le réseau ou reconnectez-vous."}{" "}
              Les modifications locales sont conservées.
            </p>
          )}
          {pending.map((r) => (
            <Link
              to={"/enquetes/" + r.id}
              key={r.id}
              className="flex flex-col gap-1 my-3 border-b border-gray-100 pb-2"
              onClick={close}
            >
              <div className="flex flex-wrap gap-2 items-center justify-between">
                <span>{r.answers.numero_fiche || "Sans numéro"}</span>
                <SyncState row={r} />
              </div>
              {r.error && <span className="error text-xs">{r.error}</span>}
            </Link>
          ))}
          <Button
            className="mt-4 w-full"
            disabled={!online || busy}
            onClick={() => synchronize(true, true)}
          >
            <RefreshCw />
            {busy ? "Synchronisation…" : "Synchroniser maintenant"}
          </Button>
        </Modal>
      )}
    </>
  );
}
