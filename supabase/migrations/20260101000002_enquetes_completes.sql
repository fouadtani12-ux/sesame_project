-- À appliquer après les deux migrations initiales. PostgreSQL 15 ou plus récent.
-- Le nom est issu du profil en base. Les noms déjà mémorisés restent inchangés.
alter table public.enquetes add column if not exists nom_enqueteur text;

update public.enquetes e
set nom_enqueteur = p.nom
from public.profiles p
where e.enqueteur_id = p.id and e.nom_enqueteur is null;

alter table public.enquetes alter column nom_enqueteur set not null;

create or replace function public.figer_nom_enqueteur()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  select p.nom into strict new.nom_enqueteur
    from public.profiles p where p.id = new.enqueteur_id;
  return new;
end
$$;
revoke all on function public.figer_nom_enqueteur() from public, anon, authenticated;

create or replace trigger nom_a_la_creation
before insert on public.enquetes
for each row execute function public.figer_nom_enqueteur();

-- Une fiche par ligne. La lecture passe par les mêmes RLS que les tables sources.
-- La clé d'un champ absent est omise. Le zéro et le null JSON restent distincts.
create or replace view public.enquetes_completes with (security_invoker = true) as
select e.id, e.numero_fiche, e.date_enquete, e.enqueteur_id, e.nom_enqueteur,
       e.commune, e.douar, e.campagne, e.statut, e.etape, e.revision,
       e.questionnaire_version_id, v.version as version_questionnaire,
       e.created_at, e.updated_at,
       coalesce((
         select jsonb_object_agg(r.question_code, r.valeur)
         from public.reponses r where r.enquete_id = e.id
       ), '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object(
         'numero_fiche', e.numero_fiche, 'date_enquete', e.date_enquete,
         'enqueteur', e.nom_enqueteur, 'commune', e.commune, 'douar', e.douar
       )) as donnees
from public.enquetes e
join public.questionnaire_versions v on v.id = e.questionnaire_version_id;

revoke all on public.enquetes_completes from public, anon, authenticated;
grant select on public.enquetes_completes to authenticated;
comment on view public.enquetes_completes is
  'État courant des enquêtes synchronisées. La colonne donnees contient toutes les réponses et les champs d’identification.';
notify pgrst, 'reload schema';
