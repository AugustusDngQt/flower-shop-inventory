create table if not exists public.operating_expenses (
  id uuid primary key default gen_random_uuid(),
  idempotency_key uuid not null unique,
  expense_date date not null default current_date,
  category text not null check (category in ('rent', 'wages', 'delivery', 'utilities', 'fees', 'other')),
  amount numeric(16, 2) not null check (amount > 0),
  description text not null check (nullif(trim(description), '') is not null),
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid references auth.users (id) on delete restrict,
  void_reason text,
  constraint operating_expenses_void_fields_together check (
    (voided_at is null and voided_by is null and void_reason is null)
    or (voided_at is not null and voided_by is not null and nullif(trim(void_reason), '') is not null)
  )
);

create index if not exists operating_expenses_date_idx
  on public.operating_expenses (expense_date desc)
  where voided_at is null;
create index if not exists operating_expenses_actor_date_idx
  on public.operating_expenses (created_by, expense_date desc);

comment on table public.operating_expenses is
  'Optional owner-entered operating costs used for estimated net profit';

create or replace function public.create_operating_expense(
  p_idempotency_key uuid,
  p_expense_date date,
  p_category text,
  p_amount numeric,
  p_description text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_expense_id uuid;
begin
  if public.current_app_role() is distinct from 'OWNER' then
    raise exception 'Owner role required' using errcode = '42501';
  end if;
  if p_category not in ('rent', 'wages', 'delivery', 'utilities', 'fees', 'other')
    or p_amount <= 0 or nullif(trim(p_description), '') is null then
    raise exception 'Valid category, positive amount, and description are required' using errcode = '22023';
  end if;
  if p_idempotency_key is null then
    raise exception 'Expense idempotency key is required' using errcode = '22023';
  end if;
  insert into public.operating_expenses (idempotency_key, expense_date, category, amount, description, created_by)
  values (p_idempotency_key, coalesce(p_expense_date, current_date), p_category, p_amount, trim(p_description), auth.uid())
  on conflict (idempotency_key) do nothing
  returning id into v_expense_id;
  if v_expense_id is null then
    select id into v_expense_id from public.operating_expenses where idempotency_key = p_idempotency_key;
    if v_expense_id is null then
      raise exception 'Could not resolve repeated expense submission' using errcode = '40001';
    end if;
  end if;
  return v_expense_id;
end;
$$;

create or replace function public.void_operating_expense(p_expense_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if public.current_app_role() is distinct from 'OWNER' then
    raise exception 'Owner role required' using errcode = '42501';
  end if;
  if nullif(trim(p_reason), '') is null then
    raise exception 'Void reason is required' using errcode = '22023';
  end if;
  update public.operating_expenses
  set voided_at = now(), voided_by = auth.uid(), void_reason = trim(p_reason)
  where id = p_expense_id and voided_at is null;
  if not found then
    raise exception 'Active expense not found' using errcode = 'P0002';
  end if;
end;
$$;

alter table public.operating_expenses enable row level security;
create policy staff_read_operating_expenses on public.operating_expenses
  for select to authenticated using (public.is_active_staff());
revoke all on public.operating_expenses from anon, authenticated;
grant select on public.operating_expenses to authenticated;
revoke all on function public.create_operating_expense(uuid, date, text, numeric, text) from public, anon;
revoke all on function public.void_operating_expense(uuid, text) from public, anon;
grant execute on function public.create_operating_expense(uuid, date, text, numeric, text) to authenticated;
grant execute on function public.void_operating_expense(uuid, text) to authenticated;
