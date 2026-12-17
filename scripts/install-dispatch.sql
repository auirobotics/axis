-- Run after provisioning the two named Vault secrets in the club Supabase project.
begin;
create or replace function axis_private.dispatch_mail()
returns void language plpgsql security definer set search_path = '' as $$
declare target_url text;
declare signing_key text;
declare payload text := '{"job": "dispatch"}';
declare stamped text := floor(extract(epoch from clock_timestamp()))::bigint::text;
begin
  select decrypted_secret into target_url from vault.decrypted_secrets where name = 'axis_jobs_url' limit 1;
  select decrypted_secret into signing_key from vault.decrypted_secrets where name = 'axis_job_secret' limit 1;
  if target_url is null or signing_key is null then return; end if;
  perform net.http_post(
    url := target_url,
    body := payload::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-axis-timestamp', stamped,
      'x-axis-signature', encode(extensions.hmac(stamped || '.' || payload, signing_key, 'sha256'), 'hex')
    ),
    timeout_milliseconds := 55000
  );
end;
$$;

create or replace function axis_private.dispatch_after_enqueue()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform axis_private.dispatch_mail();
  return null;
end;
$$;
revoke all on function axis_private.dispatch_mail(), axis_private.dispatch_after_enqueue()
  from public, anon, authenticated;
drop trigger if exists dispatch_mail on public.outbox;
create trigger dispatch_mail after insert on public.outbox for each statement
  execute function axis_private.dispatch_after_enqueue();
select cron.schedule('axis-retry-mail', '* * * * *', 'select axis_private.dispatch_mail()');
commit;
