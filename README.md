# SESAME ENQUÊTE

Application en français pour la campagne 2026 de la filière sésame du Tadla. Elle reprend les six pages du questionnaire agriculteurs. Le dossier ne contient ni compte préconfiguré, ni réponse, ni clé.

## Première installation

Prérequis pour compiler le projet — Node.js 24, npm et un projet Supabase. Le navigateur communique directement avec Supabase. L’hébergement web ne sert que des fichiers statiques.

1. Dans un **projet Supabase vierge** (PostgreSQL 15 ou ultérieur), ouvrir SQL Editor. Exécuter les trois fichiers de `supabase/migrations` dans l’ordre numérique. Le premier crée les tables, les règles RLS et la fonction d’enregistrement. Le deuxième charge le questionnaire. Le troisième ajoute le nom de l’enquêteur à la fiche et la vue `enquetes_completes`. Avec la CLI, on peut à la place lier le projet vierge et exécuter `supabase db push`. Vérifier la cible avant de lancer la commande.
2. Dans Supabase Auth, activer l’authentification par e-mail et mot de passe. Désactiver l’inscription publique pour le terrain. Créer les utilisateurs dans Authentication → Users avec une adresse confirmée et un mot de passe unique transmis par un canal sûr. Le déclencheur attribue toujours le rôle enquêteur. Définir le nom affiché avant la collecte. Ne jamais partager les comptes.
3. Copier `.env.example` vers `.env.local`. Dans le tableau de bord Supabase, récupérer l’URL du projet et la clé **publishable** (ou la clé publique historique **anon**). Ne jamais exposer une clé secrète ou de service dans une variable Vite.

```dotenv
VITE_SUPABASE_URL=https://VOTRE-PROJET.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=VOTRE_CLE_PUBLIQUE
VITE_LOCAL_SIGNUP=false
```

4. Depuis le dossier qui contient `package.json`, lancer les commandes suivantes.

```sh
npm ci
npm test
npm run build
npm run preview
```

5. Ouvrir l’adresse localhost annoncée et se connecter. Pour développer, utiliser `npm run dev`. Le service worker fonctionne sur la version compilée, en HTTPS ou sur localhost.
6. En production, publier **uniquement le contenu de dist/** à la racine d’un domaine HTTPS. Configurer la réécriture des routes applicatives vers `/index.html`. Servir `sw.js`, `registerSW.js`, le manifeste et `index.html` avec revalidation du cache. Ajouter le domaine aux URL autorisées de Supabase Auth. Recompiler après tout changement des variables Vite. Ne pas utiliser le serveur de prévisualisation pour la collecte en production.

Exemple de gestion des profils, réservé à un administrateur du projet dans SQL Editor. Remplacer les valeurs entre chevrons et vérifier le compte correspondant.

```sql
select id, nom, role from public.profiles;
update public.profiles set nom = '<Nom de l’enquêteur>' where id = '<UUID>'::uuid;
update public.profiles set role = 'administrateur' where id = '<UUID>'::uuid;
-- Pour révoquer ces droits
update public.profiles set role = 'enqueteur' where id = '<UUID>'::uuid;
```

L’administrateur lit toutes les fiches du projet. Il modifie ses propres fiches seulement. Chaque agent consulte et modifie les siennes. Une instance correspond à une équipe. Les autres agents ne voient pas les fiches de leurs collègues. Les données des collègues accessibles à l’administrateur restent en mémoire pendant la session. Les changements de rôle prennent effet en base et une reconnexion met à jour l’interface.

## Stockage et consultation des enquêtes

**Si vous avez déjà installé les deux premières migrations ou le script initial SESAME-Supabase.sql**, exécutez seulement [la mise à jour des fiches](supabase/migrations/20260101000002_enquetes_completes.sql) dans SQL Editor. Elle conserve les réponses existantes. Pour les anciennes fiches, le nom repris est celui du profil au moment de la migration. Pour les nouvelles, il est fixé à la première synchronisation.

Dans Supabase, ouvrez **Table Editor → enquetes_completes**. Chaque ligne regroupe la version actuelle d’une enquête et ses métadonnées. La colonne JSON **donnees** contient l’identification et les valeurs enregistrées, y compris les montants, textes, tableaux par champ et listes de choix multiples. Un zéro, une valeur JSON nulle et une clé absente restent distincts. La vue applique les droits de lecture de l’utilisateur connecté aux tables sources. Le SQL Editor utilisé par un propriétaire du projet dispose de droits étendus.

Les réponses sont stockées dans `reponses`, reliées à `enquetes.id` par `enquete_id`. La fonction `enregistrer` écrit la fiche, ses réponses et la révision dans une seule transaction. Une correction remplace la valeur courante. La table `sync_operations` identifie les opérations et ne contient pas de copie historique des réponses. L’anonymisation intervient lors de l’export. Ne publiez pas le contenu de la base sur GitHub.

Pour vérifier les enregistrements sans afficher de noms ni les réponses, exécutez cette requête dans SQL Editor.

```sql
select id, statut, revision, updated_at,
       (select count(*) from jsonb_object_keys(donnees)) as champs_stockes
from public.enquetes_completes
order by updated_at desc
limit 20;
```

Chaque fiche contient uniquement les champs saisis et les valeurs calculées. Les 205 champs possibles ne s’appliquent pas tous à un même entretien. Si le filtre est négatif, le statut « Non éligible » ne conserve que l’identification et le filtre. Une saisie hors ligne devient visible dans Supabase après synchronisation.

## Essai local et tests

Utiliser une base de test isolée. Ne jamais lancer le scénario automatisé sur la base terrain.

- `npm test` vérifie la numérotation, la correspondance entre le schéma et la migration, les filtres, le rendement, les parts, les exports et les autorisations SQL. Les tests SQL exécutent les migrations dans PostgreSQL embarqué avec un schéma Auth minimal et des identités de test.
- Pour une instance locale standard, installer Docker et la CLI Supabase compatible avec `supabase/config.jsonc` (CLI 3.7). Exécuter `supabase start` à la racine du projet. Les migrations sont appliquées à l’initialisation. Renseigner dans `.env.local` l’URL locale `http://127.0.0.1:54321`, la clé publique affichée par `supabase status` et `VITE_LOCAL_SIGNUP=true`. L’inscription n’apparaît que sur une configuration locale. L’option spéciale `/supabase-local` est réservée à l’aperçu privé dont Auth et PostgREST sont servis séparément sur les ports locaux 55321 et 55322.
- Lancer `npx playwright install chromium`, `npm run build`, puis `npm run e2e`. Si Chromium est déjà installé, définir au besoin `CHROMIUM_PATH=/usr/bin/chromium` avant la dernière commande. Libérer le port 4173. Le scénario crée une identité de test et des fiches dans la base locale jetable. Il vérifie la connexion, la création, le rechargement hors ligne, la reprise, les contrôles, la synchronisation, les statistiques, le téléchargement Excel, un conflit entre deux sessions et le filtre de non-éligibilité.
- Avant une mise en service, refaire un essai sur les téléphones visés et sur un projet de préproduction distinct. Contrôler les sauvegardes et la restauration PostgreSQL. Ne supprimer aucun stockage local tant que les fiches en attente ne sont pas synchronisées et vérifiées.

## Mode d’emploi terrain

1. En ligne, ouvrir le site sur un appareil personnel protégé, se connecter, attendre le chargement initial et installer la PWA depuis le navigateur. Vérifier une réouverture en mode avion avant de partir. Éviter la navigation privée. La première connexion nécessite le réseau.
2. Appuyer sur **Nouvelle enquête**. Le numéro et la date locale sont proposés et modifiables. Le nom vient du profil. Renseigner commune et douar. Répondre au filtre 2026. **Non** arrête le questionnaire et **Terminer** enregistre le statut **Non éligible**.
3. Utiliser **Suivant**, **Précédent** ou le sélecteur de rubrique. La barre indique la position dans les douze étapes. La saisie est sauvegardée au fil des modifications. **Mes enquêtes** retrouve les fiches par numéro, date, commune, douar ou enquêteur. Les filtres portent sur le statut et la commune.
4. **Enregistré localement** signifie que la copie serveur n’est pas encore confirmée. **Synchronisé** signifie que la dernière opération locale a été acquittée. Garder l’application ouverte au retour du réseau. Ouvrir l’indicateur réseau pour forcer un nouvel essai. Une session expirée peut nécessiter une reconnexion au même compte. Les brouillons de ce compte restent dans IndexedDB sur ce navigateur.
5. En cas de conflit, comparer les réponses affichées et choisir la version à conserver. L’application déclenche un téléchargement JSON des deux versions avant d’appliquer le choix. Vérifier que le navigateur accepte le téléchargement. Une modification simultanée dans deux onglets est bloquée par le contrôle de version locale. Exporter la saisie en attente si un avertissement apparaît. Pour une fiche portant un numéro déjà utilisé, ouvrir la fiche et corriger le numéro.
6. Le bouton **Modifier** d’une fiche finalisée la remet en brouillon à la première modification. La terminer de nouveau pour la réintégrer aux résultats. Les statistiques de répartition et de contraintes utilisent les seules fiches terminées disponibles, y compris celles encore locales. Vérifier la synchronisation de tous les enquêteurs avant consolidation.
7. Le menu du compte donne accès à la sauvegarde JSON intégrale. Elle contient des informations personnelles et les éventuelles opérations en attente. C’est une copie de secours pour récupération technique. Aucune réimportation automatique n’est prévue.

## Choix de saisie à valider avec le responsable de l’enquête

- Le document passe de **Q16 à Q18** et réunit **Q26·Q27** dans une même grille. La numérotation du PDF est conservée. Le préfixe technique des colonnes de cette grille est `Q26_Q27`.
- Les grilles sont présentées en groupes successifs adaptés au téléphone. Les trois lignes des Q16, Q26·Q27 et Q33 sont distinctes. La sélection **Bour** à Q6 masque le reste de l’irrigation jusqu’à 2.3. Q10c regroupe les choix de Q10a et Q10b en indiquant la source. Les choix d’absence de difficulté sont exclusifs.
- Q14 calcule le rendement en kg/ha à trois décimales. L’identification, le filtre et, pour une fiche éligible, la production, la surface et les quatre quantités de Q18 sont requis. Saisir 0 pour une quantité nulle. Le total de Q18 doit égaler Q14. Une valeur vendue positive active Q19 à Q22 et Q24. Les parts doivent totaliser 100 % à 0,001 point près. Chaque acheteur avec une part positive requiert un prix et un mode de paiement. Q23 et les contraintes de vente restent accessibles en l’absence de vente.
- Une difficulté principale est demandée si des difficultés sont cochées. Les précisions conditionnelles essentielles sont contrôlées. Les autres réponses peuvent rester manquantes pour éviter de forcer une réponse inventée. Le bilan final permet de retrouver les rubriques incomplètes. Les réponses devenues inapplicables restent disponibles dans le brouillon et sont éliminées à la validation.
- Les questions sans consigne explicite de choix unique peuvent autoriser plusieurs réponses quand les pratiques peuvent coexister. Pour Q36, les organismes sont proposés selon le PDF pour le conseil et le crédit. Les quatre autres lignes permettent la saisie libre de l’organisme.

## Exports et protection des personnes

**Exporter Excel** traite toutes les fiches accessibles de la version courante, tous statuts confondus, indépendamment du filtre visuel. Le classeur contient Données, Dictionnaire et Métadonnées. Les choix multiples produisent une colonne binaire par modalité. Un groupe non renseigné est distinct d’une option non cochée dans un groupe renseigné. Les codes de choix suivent l’ordre du PDF.

| Code | Signification |
| --- | --- |
| NR | Réponse manquante |
| NA | Non applicable |
| NULL | Valeur nulle explicite |
| MASQUE | Donnée retirée de l’export anonymisé |
| 0 | Nombre zéro ou modalité non cochée |

Le CSV utilise UTF-8 avec BOM, le point-virgule comme séparateur, des guillemets doubles et la virgule décimale. Dans SPSS, choisir ces paramètres et recoder les indicateurs de données absentes avant les calculs. Pour le dictionnaire, générer le classeur de la même version.

En mode anonymisé, la date d’entretien, le numéro, les noms, les lieux et les textes libres sont masqués. Ne pas diffuser des sous-groupes assez rares pour permettre une réidentification. Les exports complets et les sauvegardes JSON nécessitent un stockage chiffré. La déconnexion ferme la session mais conserve la base locale pour protéger les saisies en attente. IndexedDB n’est pas chiffré par l’application. Activer le chiffrement et le verrouillage de l’appareil. Ne pas le partager. Définir la durée de conservation, les habilitations, les sauvegardes et la procédure d’effacement avant toute collecte nominative.

## Maintenance

- Le schéma de référence est dans `src/schema.ts`. La version 2026.1 compte 205 champs et 339 variables de questionnaire après expansion. Les cinq colonnes de suivi sont ajoutées à l’export. `npm run schema` régénère le fichier d’initialisation de cette version. Une fois la version publiée, conserver ses modalités et migrations. Pour une évolution, créer un nouvel UUID, une nouvelle version et une migration supplémentaire, adapter la lecture et les tests, puis prévoir la coexistence avec les brouillons anciens.
- La fonction PostgreSQL `enregistrer` lie les écritures à l’utilisateur authentifié. Elle contrôle les révisions sous verrou, les doublons d’opération, la version, le statut et les principaux totaux. Le client applique les validations détaillées. Les tables sont protégées par RLS et les mutations directes sont refusées. La gestion des rôles reste réservée à SQL Editor. Aucune clé privilégiée, Edge Function ou API Node supplémentaire n’est nécessaire dans l’application.
- Pour une synchronisation, chaque tentative garde son identifiant et son contenu jusqu’à confirmation. Les modifications suivantes restent en attente. Les numéros de fiche non vides sont uniques par enquêteur et campagne. Les profils sont créés depuis Auth. Pour des utilisateurs déjà présents lors de l’installation, contrôler leurs noms avant leur première connexion.
