-- Autoriser la finalisation et la synchronisation d'une enquête même si FILTRE = 'Non'.
create or replace function public.enregistrer(
  p_id uuid,
  p_version uuid,
  p_revision integer,
  p_operation uuid,
  p_device uuid,
  p_statut text,
  p_etape integer,
  p_donnees jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  courant public.enquetes%rowtype;
  precedent public.sync_operations%rowtype;
  nouveau integer;
  contenu jsonb;
  total numeric;
  parts numeric;
begin
  if uid is null or (p_donnees ? 'enqueteur_id' and p_donnees->>'enqueteur_id' is distinct from uid::text) or not exists(select 1 from public.profiles where id=uid) then
    raise exception 'ACCES_REFUSE';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_id::text,0));
  select * into courant from public.enquetes where id=p_id;
  if courant.id is not null and (courant.enqueteur_id<>uid or courant.questionnaire_version_id<>p_version) then
    raise exception 'ACCES_REFUSE';
  end if;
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
    if coalesce(p_donnees->>'FILTRE','') not in ('Oui','Non') then raise exception 'FILTRE_INVALIDE'; end if;
    select sum(nullif(value,'')::numeric) into total from jsonb_each_text(p_donnees) where key like 'Q18\_%';
    select sum(nullif(value,'')::numeric) into parts from jsonb_each_text(p_donnees) where key like 'Q19\_%\_part';
    if (p_donnees->>'FILTRE') = 'Oui' then
      if total is null or not (p_donnees ?& array['Q14_production','Q14_surface','Q18_vendue','Q18_semence','Q18_famille','Q18_stock'])
         or coalesce(nullif(p_donnees->>'Q14_surface','')::numeric,0)<=0
         or coalesce(nullif(p_donnees->>'Q14_production','')::numeric,-1)<0
         or exists(select 1 from jsonb_each_text(p_donnees) where (key like 'Q18\_%' or key like 'Q19\_%\_part') and coalesce(nullif(value,'')::numeric,-1)<0)
         or abs(total-nullif(p_donnees->>'Q14_production','')::numeric)>0.00001
         or (coalesce(nullif(p_donnees->>'Q18_vendue','')::numeric,0)>0 and abs(coalesce(parts,0)-100)>0.001) then
        raise exception 'QUANTITES_INVALIDES';
      end if;
    else
      if exists(select 1 from jsonb_each_text(p_donnees) where (key like 'Q18\_%' or key like 'Q19\_%\_part') and coalesce(nullif(value,'')::numeric,0)<0)
         or (nullif(p_donnees->>'Q14_production','') is not null and (p_donnees ?& array['Q18_vendue','Q18_semence','Q18_famille','Q18_stock']) and abs(coalesce(total,0)-nullif(p_donnees->>'Q14_production','')::numeric)>0.00001)
         or (coalesce(nullif(p_donnees->>'Q18_vendue','')::numeric,0)>0 and abs(coalesce(parts,0)-100)>0.001) then
        raise exception 'QUANTITES_INVALIDES';
      end if;
    end if;
  end if;
  nouveau:=p_revision+1;
  insert into public.enquetes as e(id,enqueteur_id,questionnaire_version_id,numero_fiche,date_enquete,commune,douar,statut,etape,revision)
  values(p_id,uid,p_version,coalesce(p_donnees->>'numero_fiche',''),nullif(p_donnees->>'date_enquete','')::date,p_donnees->>'commune',p_donnees->>'douar',p_statut,p_etape,nouveau)
  on conflict(id) do update set
    numero_fiche=excluded.numero_fiche,
    date_enquete=excluded.date_enquete,
    commune=excluded.commune,
    douar=excluded.douar,
    statut=excluded.statut,
    etape=excluded.etape,
    revision=excluded.revision,
    updated_at=now();
  contenu:=p_donnees-array['enqueteur_id','numero_fiche','date_enquete','enqueteur','commune','douar'];
  if p_statut='Non éligible' then contenu:=jsonb_build_object('FILTRE','Non'); end if;
  delete from public.reponses where enquete_id=p_id and not(contenu ? question_code);
  insert into public.reponses as r(enquete_id,question_code,valeur)
  select p_id,key,value from jsonb_each(contenu)
  on conflict(enquete_id,question_code) do update set valeur=excluded.valeur,updated_at=now() where r.valeur is distinct from excluded.valeur;
  insert into public.sync_operations(enquete_id,operation_id,device_id,revision)
  values(p_id,p_operation,p_device,nouveau);
  return nouveau;
end;
$$;

revoke all on function public.enregistrer(uuid,uuid,integer,uuid,uuid,text,integer,jsonb) from public,anon;
grant execute on function public.enregistrer(uuid,uuid,integer,uuid,uuid,text,integer,jsonb) to authenticated;

notify pgrst, 'reload schema';
