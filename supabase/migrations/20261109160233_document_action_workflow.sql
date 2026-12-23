-- Additive document-to-action workflow. Apply after 0014 in staging first.
alter table public.messages add column if not exists turn_index integer;
-- Legacy client IDs encode the original array position. Otherwise preserve a
-- deterministic historical order; equal timestamps alone cannot recover intent.
with ordered as (
  select id, row_number() over (partition by conversation_id order by
    case when client_message_id ~ ':[0-9]+:(user|ai|assistant)$'
      then substring(client_message_id from ':([0-9]+):(user|ai|assistant)$')::integer end nulls last,
    created_at, id) - 1 as position
  from public.messages
)
update public.messages m set turn_index = ordered.position from ordered
where m.id = ordered.id and m.turn_index is null;
alter table public.messages alter column turn_index set not null;
alter table public.messages add constraint messages_turn_index_nonnegative check (turn_index >= 0);
create index if not exists messages_turn_order_idx on public.messages(conversation_id, turn_index, created_at);

-- Old clients omit the new column during the backend-first rollout. Populate
-- it before NOT NULL validation so the additive migration stays compatible.
create or replace function public.assign_message_turn_index()
returns trigger language plpgsql security invoker set search_path = public as $$
begin
  if new.turn_index is null then
    if new.client_message_id ~ ':[0-9]+:(user|ai|assistant)$' then
      new.turn_index := substring(new.client_message_id from ':([0-9]+):(user|ai|assistant)$')::integer;
    else
      select coalesce(max(turn_index) + 1, 0) into new.turn_index from public.messages where conversation_id = new.conversation_id;
    end if;
  end if;
  return new;
end;
$$;
create trigger messages_assign_turn_index before insert on public.messages for each row execute function public.assign_message_turn_index();

alter table public.tasks add column if not exists source_message_id uuid;
alter table public.tasks add column if not exists source_action_id text;
alter table public.tasks add column if not exists evidence_refs jsonb not null default '[]'::jsonb;
alter table public.tasks add constraint tasks_source_action_length check (source_action_id is null or char_length(source_action_id) between 1 and 120);
alter table public.tasks add constraint tasks_evidence_array check (jsonb_typeof(evidence_refs) = 'array');
alter table public.tasks add constraint tasks_source_message_owner_fk foreign key (source_message_id, owner_id)
  references public.messages(id, owner_id) on delete set null (source_message_id);
alter table public.tasks add constraint tasks_suggestion_once unique(owner_id, source_message_id, source_action_id);
-- Existing owner policies apply to the added columns. No new public read access.
