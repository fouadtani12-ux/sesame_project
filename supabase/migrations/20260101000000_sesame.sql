-- Projet Supabase vierge. Les mutations sont limitées à la RPC transactionnelle.
create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 nom text not null check(length(btrim(nom)) between 1 and 160),
 role text not null default 'enqueteur' check(role in ('administrateur','enqueteur')),
 created_at timestamptz not null default now()
);
create table public.questionnaire_versions(
 id uuid primary key default gen_random_uuid(),
 titre text not null, version text not null unique, schema_json jsonb not null check(jsonb_typeof(schema_json)='object'),
 actif boolean not null default true, created_at timestamptz not null default now()
);
create table public.enquetes(
 id uuid primary key default gen_random_uuid(), numero_fiche text not null,
 enqueteur_id uuid not null references public.profiles(id) on delete restrict,
 questionnaire_version_id uuid not null references public.questionnaire_versions(id),
 date_enquete date, commune text, douar text, campagne smallint not null default 2026 check(campagne=2026),
 statut text not null check(statut in ('Brouillon','Terminée','Non éligible')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 revision integer not null default 1 check(revision>0), etape int not null default 0 check(etape between 0 and 11),
 check(statut='Brouillon' or (btrim(numero_fiche)<>'' and date_enquete is not null and coalesce(btrim(commune),'')<>'' and coalesce(btrim(douar),'')<>''))
);
create unique index fiche_unique on public.enquetes(enqueteur_id,campagne,lower(btrim(numero_fiche))) where btrim(numero_fiche)<>'';
create index enquetes_agent on public.enquetes(enqueteur_id,updated_at desc);
create index enquetes_version on public.enquetes(questionnaire_version_id);
create index enquetes_zone on public.enquetes(campagne,commune,statut);
create table public.reponses(
 id uuid primary key default gen_random_uuid(),enquete_id uuid not null references public.enquetes(id) on delete cascade,
 question_code text not null,valeur jsonb not null,updated_at timestamptz not null default now(),
 unique(enquete_id,question_code)
);
create table public.sync_operations(
 id uuid primary key default gen_random_uuid(),enquete_id uuid not null references public.enquetes(id) on delete cascade,
 operation_id uuid not null unique, device_id uuid not null, created_at timestamptz not null default now(),
 revision integer not null, unique(enquete_id,revision)
);
create function public.creer_profil() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.profiles(id,nom) values(new.id, left(coalesce(nullif(btrim(new.raw_user_meta_data->>'nom'),''),split_part(new.email,'@',1),'Enquêteur'),160));
 return new;
end $$;
revoke all on function public.creer_profil() from public,anon,authenticated;
create trigger profil_inscrit after insert on auth.users for each row execute function public.creer_profil();
insert into public.profiles(id,nom) select id,left(coalesce(nullif(btrim(raw_user_meta_data->>'nom'),''),split_part(email,'@',1),'Enquêteur'),160) from auth.users on conflict do nothing;

alter table public.profiles enable row level security;
alter table public.questionnaire_versions enable row level security;
alter table public.enquetes enable row level security;
alter table public.reponses enable row level security;
alter table public.sync_operations enable row level security;
revoke all on public.profiles,public.questionnaire_versions,public.enquetes,public.reponses,public.sync_operations from public,anon,authenticated;
grant select on public.profiles,public.questionnaire_versions,public.enquetes,public.reponses,public.sync_operations to authenticated;
create function public.est_admin() returns boolean stable security definer language sql set search_path='' as $$
 select exists(select 1 from public.profiles where id=auth.uid() and role='administrateur')
$$;
revoke all on function public.est_admin() from public,anon;
grant execute on function public.est_admin() to authenticated;
create policy profil_lecture on public.profiles for select to authenticated using(id=(select auth.uid()) or (select public.est_admin()));
create policy version_lecture on public.questionnaire_versions for select to authenticated using(true);
create policy fiche_lecture on public.enquetes for select to authenticated using(enqueteur_id=(select auth.uid()) or (select public.est_admin()));
create policy reponse_lecture on public.reponses for select to authenticated using(exists(select from public.enquetes where id=enquete_id));
create policy operation_lecture on public.sync_operations for select to authenticated using(exists(select from public.enquetes where id=enquete_id));

create function public.enregistrer(p_id uuid,p_version uuid,p_revision integer,p_operation uuid,p_device uuid,p_statut text,p_etape integer,p_donnees jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid(); courant public.enquetes%rowtype; precedent public.sync_operations%rowtype;
 nouveau integer; contenu jsonb; total numeric; parts numeric;
begin
 if uid is null or (p_donnees ? 'enqueteur_id' and p_donnees->>'enqueteur_id' is distinct from uid::text) or not exists(select 1 from public.profiles where id=uid) then raise exception 'ACCES_REFUSE'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_id::text,0));
 select * into courant from public.enquetes where id=p_id;
 if courant.id is not null and (courant.enqueteur_id<>uid or courant.questionnaire_version_id<>p_version) then raise exception 'ACCES_REFUSE'; end if;
 select * into precedent from public.sync_operations where operation_id=p_operation;
 if found then
  if precedent.enquete_id=p_id and precedent.device_id=p_device then return precedent.revision; end if;
  raise exception 'OPERATION_INVALIDE';
 end if;
 if p_revision is distinct from coalesce(courant.revision,0) then raise exception 'CONFLIT_REVISION'; end if;
 if not exists(select from public.questionnaire_versions where id=p_version and actif) then raise exception 'VERSION_INACTIVE'; end if;
 if jsonb_typeof(p_donnees) is distinct from 'object' or octet_length(p_donnees::text)>500000 then raise exception 'FORMAT_INVALIDE'; end if;
 if p_statut='Non éligible' and (p_donnees->>'FILTRE') is distinct from 'Non' then raise exception 'FILTRE_INVALIDE'; end if;
 if p_statut='Terminée' then
  if (p_donnees->>'FILTRE') is distinct from 'Oui' then raise exception 'FILTRE_INVALIDE'; end if;
  select sum(value::numeric) into total from jsonb_each_text(p_donnees) where key like 'Q18\_%';
  select sum(value::numeric) into parts from jsonb_each_text(p_donnees) where key like 'Q19\_%\_part';
  if total is null or not (p_donnees ?& array['Q14_production','Q14_surface','Q18_vendue','Q18_semence','Q18_famille','Q18_stock'])
     or coalesce((p_donnees->>'Q14_surface')::numeric,0)<=0
     or coalesce((p_donnees->>'Q14_production')::numeric,-1)<0
     or exists(select 1 from jsonb_each_text(p_donnees) where (key like 'Q18\_%' or key like 'Q19\_%\_part') and coalesce(value::numeric,-1)<0)
     or abs(total-(p_donnees->>'Q14_production')::numeric)>0.00001 or
     ((p_donnees->>'Q18_vendue')::numeric>0 and abs(coalesce(parts,0)-100)>0.001) then raise exception 'QUANTITES_INVALIDES'; end if;
 end if;
 nouveau:=p_revision+1;
 insert into public.enquetes as e(id,enqueteur_id,questionnaire_version_id,numero_fiche,date_enquete,commune,douar,statut,etape,revision)
 values(p_id,uid,p_version,coalesce(p_donnees->>'numero_fiche',''),nullif(p_donnees->>'date_enquete','')::date,p_donnees->>'commune',p_donnees->>'douar',p_statut,p_etape,nouveau)
 on conflict(id) do update set numero_fiche=excluded.numero_fiche,date_enquete=excluded.date_enquete,commune=excluded.commune,douar=excluded.douar,statut=excluded.statut,etape=excluded.etape,revision=excluded.revision,updated_at=now();
 contenu:=p_donnees-array['enqueteur_id','numero_fiche','date_enquete','enqueteur','commune','douar'];
 if p_statut='Non éligible' then contenu:=jsonb_build_object('FILTRE','Non'); end if;
 delete from public.reponses where enquete_id=p_id and not(contenu ? question_code);
 insert into public.reponses as r(enquete_id,question_code,valeur) select p_id,key,value from jsonb_each(contenu)
 on conflict(enquete_id,question_code) do update set valeur=excluded.valeur,updated_at=now() where r.valeur is distinct from excluded.valeur;
 insert into public.sync_operations(enquete_id,operation_id,device_id,revision) values(p_id,p_operation,p_device,nouveau);
 return nouveau;
end $$;
revoke all on function public.enregistrer(uuid,uuid,integer,uuid,uuid,text,integer,jsonb) from public,anon;
grant execute on function public.enregistrer(uuid,uuid,integer,uuid,uuid,text,integer,jsonb) to authenticated;
