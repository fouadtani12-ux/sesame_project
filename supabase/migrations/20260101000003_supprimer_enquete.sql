-- Suppression sécurisée d'une enquête (propriétaire ou administrateur).
-- Les tables reponses et sync_operations sont supprimées en cascade.
create or replace function public.supprimer_enquete(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  courant public.enquetes%rowtype;
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid) then
    raise exception 'ACCES_REFUSE';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));

  select * into courant from public.enquetes where id = p_id;
  if not found then
    return;
  end if;

  if courant.enqueteur_id <> uid and not public.est_admin() then
    raise exception 'ACCES_REFUSE';
  end if;

  delete from public.enquetes where id = p_id;
end;
$$;

revoke all on function public.supprimer_enquete(uuid) from public, anon;
grant execute on function public.supprimer_enquete(uuid) to authenticated;

notify pgrst, 'reload schema';
