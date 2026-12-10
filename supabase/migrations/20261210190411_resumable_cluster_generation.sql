-- Service-only atomic lease. Durable plan/checkpoints stay in the existing progress JSON.
create or replace function public.claim_cluster_generation(p_cluster_id uuid, p_token uuid)
returns jsonb language plpgsql security invoker set search_path=public as $$
declare c public.content_clusters; lease_until timestamptz;
begin
  select * into c from public.content_clusters where id=p_cluster_id for update;
  if not found then raise exception 'Cluster not found'; end if;
  lease_until := (c.progress #>> '{_worker,lease_until}')::timestamptz;
  if lease_until is not null and lease_until > now() then return null; end if;
  update public.content_clusters set progress=coalesce(progress,'{}'::jsonb) ||
    jsonb_build_object('_worker',jsonb_build_object('token',p_token,'lease_until',now()+interval '180 seconds'))
    where id=p_cluster_id returning * into c;
  return to_jsonb(c);
end $$;
revoke all on function public.claim_cluster_generation(uuid,uuid) from public,anon,authenticated;
grant execute on function public.claim_cluster_generation(uuid,uuid) to service_role;
