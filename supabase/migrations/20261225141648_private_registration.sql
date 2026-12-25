-- Single-account installation. Apply after provisioning the owner.
-- Deny all subsequent account inserts, even through the public Auth API.
create schema if not exists pantry_private;
revoke all on schema pantry_private from public, anon, authenticated;
create function pantry_private.reject_registration()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  raise exception 'Registration is closed' using errcode = '42501';
end;
$$;
revoke all on function pantry_private.reject_registration() from public, anon, authenticated;
create trigger pantrykeep_registration_closed
  before insert on auth.users
  for each row execute function pantry_private.reject_registration();
revoke all on public.price_history from anon;
