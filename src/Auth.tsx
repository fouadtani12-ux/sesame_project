import { useState, useEffect, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowRight,
  CalendarDays,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  UserRound,
  ShieldCheck,
} from "lucide-react";
import { api, profiles, localServer, authKey } from "./data";
import type { Profile } from "./model";
import { Button, Logo } from "./ui";
const credentials = z.object({
  email: z.string().trim().email("Adresse e-mail invalide."),
  password: z.string().min(1, "Mot de passe requis."),
  nom: z.string().optional(),
});
export function Auth({ children }: { children: (p: Profile) => ReactNode }) {
  const [profile, setProfile] = useState<Profile>();
  const [loading, setLoading] = useState(!!api);
  const [err, setErr] = useState("");
  const [show, setShow] = useState(false);
  const [signup, setSignup] = useState(false);
  const allow = localServer && import.meta.env.VITE_LOCAL_SIGNUP === "true";
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof credentials>>({
    resolver: zodResolver(credentials),
  });
  useEffect(() => {
    if (!api) return;
    let generation = 0;
    async function identify(id?: string) {
      const token = ++generation;
      if (!id) {
        setProfile(undefined);
        setLoading(false);
        return;
      }
      try {
        let p = await profiles.get(id);
        if (p && token === generation) {
          setProfile(p);
          setLoading(false);
        }
        if (navigator.onLine) {
          const { data, error } = await api!
            .from("profiles")
            .select("id,nom,role")
            .eq("id", id)
            .single();
          if (error && !p) throw error;
          if (data) {
            p = data as Profile;
            await profiles.put(p);
          }
        }
        if (!p) throw new Error();
        if (token === generation) {
          setProfile(p);
          setErr("");
        }
      } catch {
        if (token === generation)
          setErr(
            "Profil inaccessible. Reconnectez-vous en ligne ou vérifiez la configuration Supabase.",
          );
      } finally {
        if (token === generation) setLoading(false);
      }
    }
    const { data } = api.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        generation++;
        setProfile(undefined);
        setLoading(false);
      } else if (
        event === "INITIAL_SESSION" &&
        !session &&
        !navigator.onLine &&
        localStorage.getItem(authKey)
      )
        return;
      else if (
        event === "INITIAL_SESSION" ||
        event === "SIGNED_IN" ||
        event === "TOKEN_REFRESHED"
      )
        void identify(session?.user.id);
    });
    // Le profil déjà authentifié reste disponible hors connexion, même pendant le renouvellement du jeton.
    if (!navigator.onLine) {
      const cached = JSON.parse(localStorage.getItem(authKey) || "null");
      void identify(cached?.user?.id);
    }
    return () => {
      generation++;
      data.subscription.unsubscribe();
    };
  }, []);
  if (profile) return children(profile);
  if (loading)
    return (
      <div className="flex justify-center py-20">
        <Logo />
      </div>
    );
  return (
    <main className="auth-screen">
      <section className="cover">
        <Logo />
        <div className="cover-copy">
          <span className="campaign">
            <CalendarDays size={16} /> Campagne 2026
          </span>
          <h1>
            Filière sésame
            <br />
            du Tadla
          </h1>
          <p>Questionnaire agriculteurs</p>
        </div>
      </section>
      <section className="auth-panel">
        <div className="auth-box">
          <h2>{signup ? "Créer un compte" : "Connexion"}</h2>
          <p>
            {signup
              ? "Créez votre compte enquêteur local."
              : "Accédez à votre espace d’enquête."}
          </p>
          <form
            noValidate
            onSubmit={handleSubmit(async ({ email, password, nom }) => {
              if (!api) return;
              setErr("");
              if (signup && (!nom?.trim() || password.length < 8)) {
                setErr(
                  "Indiquez votre nom et un mot de passe de 8 caractères minimum.",
                );
                return;
              }
              try {
                const { data, error } =
                  signup && allow
                    ? await api.auth.signUp({
                        email,
                        password,
                        options: { data: { nom: nom?.trim() } },
                      })
                    : await api.auth.signInWithPassword({ email, password });
                if (error || !data.session)
                  setErr(
                    !navigator.onLine
                      ? "Une connexion Internet est nécessaire."
                      : signup
                        ? "Création impossible. Vérifiez votre adresse ou connectez-vous."
                        : "Connexion impossible. Vérifiez vos identifiants et votre réseau.",
                  );
              } catch {
                setErr("Serveur inaccessible. Vérifiez votre connexion.");
              }
            })}
          >
            {signup && (
              <label>
                Nom et prénom
                <div className="input-icon">
                  <UserRound />
                  <input
                    autoComplete="name"
                    {...register("nom")}
                    placeholder="Votre nom"
                  />
                </div>
              </label>
            )}
            <label>
              Adresse e-mail
              <div className="input-icon">
                <Mail />
                <input
                  type="email"
                  autoComplete="email"
                  placeholder="nom@exemple.com"
                  {...register("email")}
                />
              </div>
            </label>
            <label>
              Mot de passe
              <div className="input-icon">
                <LockKeyhole />
                <input
                  type={show ? "text" : "password"}
                  placeholder="••••••••"
                  autoComplete={signup ? "new-password" : "current-password"}
                  {...register("password")}
                />
                <button
                  type="button"
                  onClick={() => setShow(!show)}
                  aria-label={
                    show
                      ? "Masquer le mot de passe"
                      : "Afficher le mot de passe"
                  }
                >
                  {show ? <EyeOff /> : <Eye />}
                </button>
              </div>
            </label>
            {!api ? (
              <p className="alert">
                Connexion Supabase à configurer dans le fichier .env avant
                utilisation.
              </p>
            ) : (
              (err || Object.keys(errors).length > 0) && (
                <p className="alert" role="alert">
                  {errors.email?.message || errors.password?.message || err}
                </p>
              )
            )}
            <Button size="lg" disabled={!api || isSubmitting}>
              {isSubmitting
                ? "Veuillez patienter…"
                : signup
                  ? "Créer mon compte"
                  : "Se connecter"}
              <ArrowRight />
            </Button>
          </form>
          {allow && (
            <p className="switch">
              {signup ? "Déjà inscrit ?" : "Première connexion ?"}{" "}
              <button
                onClick={() => {
                  setSignup(!signup);
                  setErr("");
                }}
              >
                {signup ? "Se connecter" : "Créer un compte"}
              </button>
            </p>
          )}
          <div className="secure">
            <ShieldCheck size={17} />
            Accès sécurisé{localServer ? " · Environnement local" : ""}
          </div>
        </div>
      </section>
    </main>
  );
}
