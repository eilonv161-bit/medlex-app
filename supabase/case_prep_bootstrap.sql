create extension if not exists pgcrypto;

create table if not exists public.case_profiles (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid,
  claimant_name text not null default '',
  authority text not null default 'idf' check (authority in ('idf', 'btl')),
  hearing_date date,
  injury_date date,
  service_type text not null default '',
  injury_description text not null default '',
  unit_name text not null default '',
  discharge_date date,
  claim_status text not null default 'not_started'
    check (claim_status in ('idf', 'btl', 'both', 'not_started')),
  existing_disability_percent numeric(5,2),
  has_family_support boolean,
  has_representation boolean,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.case_onboarding_states (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid,
  case_profile_id uuid references public.case_profiles(id) on delete cascade,
  completed boolean not null default false,
  current_step smallint not null default 1 check (current_step between 1 and 9),
  persona_stage text not null default '',
  id_number text not null default '',
  birth_date date,
  age_years smallint check (age_years between 0 and 120),
  children_count smallint check (children_count between 0 and 30),
  marital_status text not null default '',
  city text not null default '',
  employment_status text not null default '',
  process_stage text not null default '',
  injury_types text[] not null default '{}',
  functional_difficulties text[] not null default '{}',
  daily_difficulty_level smallint check (daily_difficulty_level between 1 and 10),
  primary_goal text not null default '',
  help_needs text[] not null default '{}',
  injury_areas text[] not null default '{}',
  custom_injury_area text not null default '',
  has_existing_disability_percent boolean,
  existing_disability_percent numeric(5,2),
  committee_planned_date date,
  military_unit text not null default '',
  discharge_date date,
  support_type text not null default '',
  claim_track text not null default 'not_started'
    check (claim_track in ('idf', 'btl', 'both', 'not_started')),
  uploaded_document_ids uuid[] not null default '{}',
  skipped_upload_step boolean not null default false,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_user_id)
);

create table if not exists public.case_documents (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid,
  case_profile_id uuid references public.case_profiles(id) on delete cascade,
  title text not null,
  category text not null default '',
  specialty text not null default '',
  document_date date,
  source text not null default '',
  summary_text text not null default '',
  findings text not null default '',
  processing_status text not null default 'manual',
  file_path text,
  file_name text,
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.case_body_journal_entries (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid,
  case_profile_id uuid references public.case_profiles(id) on delete cascade,
  body_part text not null,
  symptom_type text not null,
  severity smallint not null default 0 check (severity >= 0 and severity <= 10),
  body_side text not null default '',
  body_view text not null default '',
  timing text not null default '',
  frequency text[] not null default '{}',
  pain_qualities text[] not null default '{}',
  neuro_symptoms text[] not null default '{}',
  functional_limits text[] not null default '{}',
  vascular_symptoms text[] not null default '{}',
  trigger text not null default '',
  relief_factors text not null default '',
  duration text not null default '',
  trend text not null default ''
    check (trend in ('', 'improved', 'worse', 'unchanged')),
  note text not null default '',
  affects_function text not null default '',
  attachments jsonb not null default '[]'::jsonb,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.case_tasks (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid,
  case_profile_id uuid references public.case_profiles(id) on delete cascade,
  title text not null,
  description text not null default '',
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done')),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  task_type text not null default 'other',
  origin text not null default 'manual',
  related_body_part text not null default '',
  source_category text not null default '',
  regulation_hint text not null default '',
  due_date date,
  linked_event_id uuid,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.case_calendar_events (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid,
  case_profile_id uuid references public.case_profiles(id) on delete cascade,
  title text not null,
  event_type text not null default 'other'
    check (event_type in ('doctor_visit', 'test', 'committee', 'treatment', 'consultation', 'other')),
  event_date date not null,
  event_time time,
  location text not null default '',
  doctor_name text not null default '',
  specialty text not null default '',
  related_body_part text not null default '',
  notes text not null default '',
  reminder text not null default 'none' check (reminder in ('none', '1h', '3h', '1d')),
  status text not null default 'planned' check (status in ('planned', 'completed', 'canceled')),
  follow_up_needed boolean,
  follow_up_summary text not null default '',
  result_date_estimate date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.case_alerts (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid,
  case_profile_id uuid references public.case_profiles(id) on delete cascade,
  title text not null,
  message text not null default '',
  severity text not null default 'info' check (severity in ('critical', 'important', 'info')),
  action_label text not null default '',
  action_path text not null default '',
  source text not null default 'manual',
  status text not null default 'open' check (status in ('open', 'dismissed', 'resolved')),
  due_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.case_committee_preparations (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid,
  case_profile_id uuid references public.case_profiles(id) on delete cascade,
  key_points text[] not null default '{}',
  last_committee_feedback jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_user_id, case_profile_id)
);

create table if not exists public.case_committee_checklist_items (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid,
  case_profile_id uuid references public.case_profiles(id) on delete cascade,
  checklist_key text not null,
  title text not null,
  category text not null default '',
  is_checked boolean not null default false,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_user_id, case_profile_id, checklist_key)
);

create table if not exists public.case_committee_practice_sessions (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid,
  case_profile_id uuid references public.case_profiles(id) on delete cascade,
  question text not null,
  answer_text text not null default '',
  feedback jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.case_rights_calculations (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid,
  case_profile_id uuid references public.case_profiles(id) on delete cascade,
  disability_percent numeric(5,2) not null check (disability_percent >= 0 and disability_percent <= 100),
  eligible_rights jsonb not null default '[]'::jsonb,
  missing_rights jsonb not null default '[]'::jsonb,
  favorites text[] not null default '{}',
  calculated_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_case_documents_profile_id on public.case_documents(case_profile_id);
create index if not exists idx_case_body_journal_profile_id on public.case_body_journal_entries(case_profile_id);
create index if not exists idx_case_tasks_profile_id on public.case_tasks(case_profile_id);
create index if not exists idx_case_tasks_due_date on public.case_tasks(due_date);
create index if not exists idx_case_calendar_events_profile_id on public.case_calendar_events(case_profile_id);
create index if not exists idx_case_calendar_events_date on public.case_calendar_events(event_date);
create index if not exists idx_case_alerts_profile_id on public.case_alerts(case_profile_id);
create index if not exists idx_case_alerts_status on public.case_alerts(status);
create index if not exists idx_case_committee_checklist_profile_id
  on public.case_committee_checklist_items(case_profile_id);
create index if not exists idx_case_committee_practice_profile_id
  on public.case_committee_practice_sessions(case_profile_id);
create index if not exists idx_case_rights_calculations_profile_id
  on public.case_rights_calculations(case_profile_id);

alter table public.case_profiles enable row level security;
alter table public.case_onboarding_states enable row level security;
alter table public.case_documents enable row level security;
alter table public.case_body_journal_entries enable row level security;
alter table public.case_tasks enable row level security;
alter table public.case_calendar_events enable row level security;
alter table public.case_alerts enable row level security;
alter table public.case_committee_preparations enable row level security;
alter table public.case_committee_checklist_items enable row level security;
alter table public.case_committee_practice_sessions enable row level security;
alter table public.case_rights_calculations enable row level security;

drop policy if exists "users manage own case_profiles" on public.case_profiles;
create policy "users manage own case_profiles"
on public.case_profiles
for all
using (auth.uid() = owner_user_id)
with check (auth.uid() = owner_user_id);

drop policy if exists "users manage own case_onboarding_states" on public.case_onboarding_states;
create policy "users manage own case_onboarding_states"
on public.case_onboarding_states
for all
using (auth.uid() = owner_user_id)
with check (auth.uid() = owner_user_id);

drop policy if exists "users manage own case_documents" on public.case_documents;
create policy "users manage own case_documents"
on public.case_documents
for all
using (auth.uid() = owner_user_id)
with check (auth.uid() = owner_user_id);

drop policy if exists "users manage own case_body_journal_entries" on public.case_body_journal_entries;
create policy "users manage own case_body_journal_entries"
on public.case_body_journal_entries
for all
using (auth.uid() = owner_user_id)
with check (auth.uid() = owner_user_id);

drop policy if exists "users manage own case_tasks" on public.case_tasks;
create policy "users manage own case_tasks"
on public.case_tasks
for all
using (auth.uid() = owner_user_id)
with check (auth.uid() = owner_user_id);

drop policy if exists "users manage own case_calendar_events" on public.case_calendar_events;
create policy "users manage own case_calendar_events"
on public.case_calendar_events
for all
using (auth.uid() = owner_user_id)
with check (auth.uid() = owner_user_id);

drop policy if exists "users manage own case_alerts" on public.case_alerts;
create policy "users manage own case_alerts"
on public.case_alerts
for all
using (auth.uid() = owner_user_id)
with check (auth.uid() = owner_user_id);

drop policy if exists "users manage own case_committee_preparations" on public.case_committee_preparations;
create policy "users manage own case_committee_preparations"
on public.case_committee_preparations
for all
using (auth.uid() = owner_user_id)
with check (auth.uid() = owner_user_id);

drop policy if exists "users manage own case_committee_checklist_items" on public.case_committee_checklist_items;
create policy "users manage own case_committee_checklist_items"
on public.case_committee_checklist_items
for all
using (auth.uid() = owner_user_id)
with check (auth.uid() = owner_user_id);

drop policy if exists "users manage own case_committee_practice_sessions" on public.case_committee_practice_sessions;
create policy "users manage own case_committee_practice_sessions"
on public.case_committee_practice_sessions
for all
using (auth.uid() = owner_user_id)
with check (auth.uid() = owner_user_id);

drop policy if exists "users manage own case_rights_calculations" on public.case_rights_calculations;
create policy "users manage own case_rights_calculations"
on public.case_rights_calculations
for all
using (auth.uid() = owner_user_id)
with check (auth.uid() = owner_user_id);

-- =============================
-- Phase 2 extension (idempotent)
-- =============================

create extension if not exists pg_trgm;

create or replace function public.case_prep_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

alter table public.case_onboarding_states
  add column if not exists phone_number text not null default '',
  add column if not exists recovery_stage text not null default '',
  add column if not exists hospitalized_now boolean,
  add column if not exists between_surgeries boolean,
  add column if not exists day_rehabilitation boolean,
  add column if not exists family_status_free_text text not null default '',
  add column if not exists children_ages text[] not null default '{}',
  add column if not exists monthly_income numeric(12,2),
  add column if not exists support_hours_per_day smallint,
  add column if not exists skipped_steps text[] not null default '{}',
  add column if not exists onboarding_version smallint not null default 2,
  add column if not exists raw_payload jsonb not null default '{}'::jsonb;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'case_onboarding_recovery_stage_chk'
  ) then
    alter table public.case_onboarding_states
      add constraint case_onboarding_recovery_stage_chk
      check (
        recovery_stage in (
          '',
          'hospitalized',
          'between_surgeries',
          'day_rehabilitation',
          'home_rehabilitation',
          'not_applicable'
        )
      );
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'case_onboarding_support_hours_per_day_chk'
  ) then
    alter table public.case_onboarding_states
      add constraint case_onboarding_support_hours_per_day_chk
      check (
        support_hours_per_day is null
        or support_hours_per_day in (0, 2, 4, 8, 24)
      );
  end if;
end $$;

create table if not exists public.case_analysis_runs (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid,
  case_profile_id uuid references public.case_profiles(id) on delete cascade,
  trigger_source text not null default 'manual'
    check (trigger_source in ('manual', 'upload', 'scheduled', 'api')),
  generated_task_count integer not null default 0 check (generated_task_count >= 0),
  relevant_categories text[] not null default '{}',
  coverage_before numeric(5,2) check (coverage_before is null or (coverage_before >= 0 and coverage_before <= 100)),
  coverage_after numeric(5,2) check (coverage_after is null or (coverage_after >= 0 and coverage_after <= 100)),
  gaps jsonb not null default '[]'::jsonb,
  recommendations jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.case_document_ai_results (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid,
  case_profile_id uuid references public.case_profiles(id) on delete cascade,
  document_id uuid not null references public.case_documents(id) on delete cascade,
  engine text not null default 'rule_based',
  model_version text not null default '',
  confidence numeric(5,4) check (confidence is null or (confidence >= 0 and confidence <= 1)),
  inferred_type text not null default '',
  inferred_folder text not null default '',
  extracted_entities jsonb not null default '{}'::jsonb,
  regulation_matches jsonb not null default '[]'::jsonb,
  missing_evidence jsonb not null default '[]'::jsonb,
  recommendations jsonb not null default '[]'::jsonb,
  raw_text_excerpt text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (document_id)
);

create table if not exists public.case_regulation_matches (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid,
  case_profile_id uuid references public.case_profiles(id) on delete cascade,
  document_id uuid references public.case_documents(id) on delete cascade,
  body_entry_id uuid references public.case_body_journal_entries(id) on delete set null,
  authority text not null default 'idf' check (authority in ('idf', 'btl', 'both')),
  regulation_code text not null,
  regulation_title text not null default '',
  match_score numeric(5,2) check (match_score is null or (match_score >= 0 and match_score <= 100)),
  evidence_summary text not null default '',
  is_gap boolean not null default false,
  source_title text not null default '',
  source_url text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.case_simulation_sessions (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid,
  case_profile_id uuid references public.case_profiles(id) on delete cascade,
  mode text not null default 'chat' check (mode in ('voice', 'chat')),
  persona text not null default 'committee_doctor',
  status text not null default 'active'
    check (status in ('active', 'completed', 'abandoned', 'expired')),
  turns_count integer not null default 0 check (turns_count >= 0),
  score numeric(5,2) check (score is null or (score >= 0 and score <= 100)),
  strengths text[] not null default '{}',
  weaknesses text[] not null default '{}',
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.case_simulation_messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.case_simulation_sessions(id) on delete cascade,
  owner_user_id uuid,
  case_profile_id uuid references public.case_profiles(id) on delete cascade,
  turn_number integer not null check (turn_number >= 1),
  role text not null check (role in ('system', 'assistant', 'user')),
  mode text not null default 'chat' check (mode in ('voice', 'chat')),
  content text not null default '',
  feedback_level text not null default 'neutral'
    check (feedback_level in ('weak', 'partial', 'strong', 'neutral')),
  reference_items jsonb not null default '[]'::jsonb,
  audio_meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.case_timeline_events (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid,
  case_profile_id uuid references public.case_profiles(id) on delete cascade,
  event_kind text not null default 'other'
    check (
      event_kind in (
        'injury',
        'hospitalization',
        'surgery',
        'test',
        'committee',
        'appeal',
        'task',
        'document',
        'status_change',
        'other'
      )
    ),
  title text not null,
  event_date date not null,
  event_time time,
  status text not null default 'planned' check (status in ('planned', 'completed', 'canceled')),
  source text not null default 'manual',
  related_document_id uuid references public.case_documents(id) on delete set null,
  related_task_id uuid references public.case_tasks(id) on delete set null,
  related_calendar_event_id uuid references public.case_calendar_events(id) on delete set null,
  notes text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.case_process_checkpoints (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid,
  case_profile_id uuid references public.case_profiles(id) on delete cascade,
  checkpoint_key text not null,
  status text not null default 'pending'
    check (status in ('pending', 'in_progress', 'done', 'blocked', 'skipped')),
  completion_percent smallint not null default 0
    check (completion_percent >= 0 and completion_percent <= 100),
  missing_items jsonb not null default '[]'::jsonb,
  next_action text not null default '',
  due_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_user_id, case_profile_id, checkpoint_key)
);

create table if not exists public.case_body_parts_catalog (
  id text primary key,
  region_key text not null,
  label_he text not null,
  side text not null default 'na' check (side in ('right', 'left', 'midline', 'bilateral', 'na')),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.case_official_sources (
  id text primary key,
  authority text not null check (authority in ('idf', 'btl', 'cross_system', 'accessibility', 'ux')),
  title text not null,
  url text not null,
  source_type text not null default 'official'
    check (source_type in ('official', 'government', 'ngo_public', 'research', 'standard')),
  topic text not null default '',
  verified_at date,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'case_tasks_linked_event_fk'
  ) then
    alter table public.case_tasks
      add constraint case_tasks_linked_event_fk
      foreign key (linked_event_id)
      references public.case_calendar_events(id)
      on delete set null;
  end if;
end $$;

create index if not exists idx_case_profiles_owner_user_id on public.case_profiles(owner_user_id);
create index if not exists idx_case_onboarding_owner_user_id on public.case_onboarding_states(owner_user_id);
create index if not exists idx_case_documents_owner_user_id on public.case_documents(owner_user_id);
create index if not exists idx_case_body_journal_owner_user_id on public.case_body_journal_entries(owner_user_id);
create index if not exists idx_case_tasks_owner_user_id on public.case_tasks(owner_user_id);
create index if not exists idx_case_calendar_events_owner_user_id on public.case_calendar_events(owner_user_id);
create index if not exists idx_case_alerts_owner_user_id on public.case_alerts(owner_user_id);

create index if not exists idx_case_documents_title_trgm
  on public.case_documents using gin (title gin_trgm_ops);
create index if not exists idx_case_documents_summary_trgm
  on public.case_documents using gin (summary_text gin_trgm_ops);

create index if not exists idx_case_analysis_runs_profile_id on public.case_analysis_runs(case_profile_id);
create index if not exists idx_case_analysis_runs_owner_user_id on public.case_analysis_runs(owner_user_id);
create index if not exists idx_case_document_ai_results_profile_id on public.case_document_ai_results(case_profile_id);
create index if not exists idx_case_document_ai_results_owner_user_id on public.case_document_ai_results(owner_user_id);
create index if not exists idx_case_regulation_matches_profile_id on public.case_regulation_matches(case_profile_id);
create index if not exists idx_case_regulation_matches_document_id on public.case_regulation_matches(document_id);
create index if not exists idx_case_regulation_matches_owner_user_id on public.case_regulation_matches(owner_user_id);
create index if not exists idx_case_sim_sessions_profile_id on public.case_simulation_sessions(case_profile_id);
create index if not exists idx_case_sim_sessions_owner_user_id on public.case_simulation_sessions(owner_user_id);
create index if not exists idx_case_sim_messages_session_id on public.case_simulation_messages(session_id, created_at);
create index if not exists idx_case_sim_messages_owner_user_id on public.case_simulation_messages(owner_user_id);
create index if not exists idx_case_timeline_profile_id on public.case_timeline_events(case_profile_id);
create index if not exists idx_case_timeline_event_date on public.case_timeline_events(event_date);
create index if not exists idx_case_timeline_owner_user_id on public.case_timeline_events(owner_user_id);
create index if not exists idx_case_process_checkpoints_profile_id on public.case_process_checkpoints(case_profile_id);
create index if not exists idx_case_process_checkpoints_owner_user_id on public.case_process_checkpoints(owner_user_id);

alter table public.case_analysis_runs enable row level security;
alter table public.case_document_ai_results enable row level security;
alter table public.case_regulation_matches enable row level security;
alter table public.case_simulation_sessions enable row level security;
alter table public.case_simulation_messages enable row level security;
alter table public.case_timeline_events enable row level security;
alter table public.case_process_checkpoints enable row level security;
alter table public.case_body_parts_catalog enable row level security;
alter table public.case_official_sources enable row level security;

drop policy if exists "users manage own case_analysis_runs" on public.case_analysis_runs;
create policy "users manage own case_analysis_runs"
on public.case_analysis_runs
for all
using (auth.uid() = owner_user_id)
with check (auth.uid() = owner_user_id);

drop policy if exists "users manage own case_document_ai_results" on public.case_document_ai_results;
create policy "users manage own case_document_ai_results"
on public.case_document_ai_results
for all
using (auth.uid() = owner_user_id)
with check (auth.uid() = owner_user_id);

drop policy if exists "users manage own case_regulation_matches" on public.case_regulation_matches;
create policy "users manage own case_regulation_matches"
on public.case_regulation_matches
for all
using (auth.uid() = owner_user_id)
with check (auth.uid() = owner_user_id);

drop policy if exists "users manage own case_simulation_sessions" on public.case_simulation_sessions;
create policy "users manage own case_simulation_sessions"
on public.case_simulation_sessions
for all
using (auth.uid() = owner_user_id)
with check (auth.uid() = owner_user_id);

drop policy if exists "users manage own case_simulation_messages" on public.case_simulation_messages;
create policy "users manage own case_simulation_messages"
on public.case_simulation_messages
for all
using (auth.uid() = owner_user_id)
with check (auth.uid() = owner_user_id);

drop policy if exists "users manage own case_timeline_events" on public.case_timeline_events;
create policy "users manage own case_timeline_events"
on public.case_timeline_events
for all
using (auth.uid() = owner_user_id)
with check (auth.uid() = owner_user_id);

drop policy if exists "users manage own case_process_checkpoints" on public.case_process_checkpoints;
create policy "users manage own case_process_checkpoints"
on public.case_process_checkpoints
for all
using (auth.uid() = owner_user_id)
with check (auth.uid() = owner_user_id);

drop policy if exists "read case_body_parts_catalog" on public.case_body_parts_catalog;
create policy "read case_body_parts_catalog"
on public.case_body_parts_catalog
for select
using (true);

drop policy if exists "read case_official_sources" on public.case_official_sources;
create policy "read case_official_sources"
on public.case_official_sources
for select
using (true);

insert into public.case_body_parts_catalog (id, region_key, label_he, side, sort_order) values
  ('scalp', 'head_neck', 'קרקפת', 'midline', 10),
  ('forehead', 'head_neck', 'מצח', 'midline', 20),
  ('temple_right', 'head_neck', 'רקה ימין', 'right', 30),
  ('temple_left', 'head_neck', 'רקה שמאל', 'left', 40),
  ('eye_right', 'head_neck', 'עין ימין', 'right', 50),
  ('eye_left', 'head_neck', 'עין שמאל', 'left', 60),
  ('ear_right', 'head_neck', 'אוזן ימין', 'right', 70),
  ('ear_left', 'head_neck', 'אוזן שמאל', 'left', 80),
  ('jaw', 'head_neck', 'לסת', 'midline', 90),
  ('neck_front', 'head_neck', 'צוואר קדמי', 'midline', 100),
  ('neck_back', 'head_neck', 'צוואר אחורי', 'midline', 110),
  ('shoulder_right', 'upper_limb', 'כתף ימין', 'right', 200),
  ('shoulder_left', 'upper_limb', 'כתף שמאל', 'left', 210),
  ('upper_arm_right', 'upper_limb', 'זרוע עליונה ימין', 'right', 220),
  ('upper_arm_left', 'upper_limb', 'זרוע עליונה שמאל', 'left', 230),
  ('elbow_right', 'upper_limb', 'מרפק ימין', 'right', 240),
  ('elbow_left', 'upper_limb', 'מרפק שמאל', 'left', 250),
  ('forearm_right', 'upper_limb', 'אמה ימין', 'right', 260),
  ('forearm_left', 'upper_limb', 'אמה שמאל', 'left', 270),
  ('wrist_right', 'upper_limb', 'שורש כף יד ימין', 'right', 280),
  ('wrist_left', 'upper_limb', 'שורש כף יד שמאל', 'left', 290),
  ('hand_right', 'upper_limb', 'כף יד ימין', 'right', 300),
  ('hand_left', 'upper_limb', 'כף יד שמאל', 'left', 310),
  ('thumb_right', 'upper_limb', 'אגודל ימין', 'right', 320),
  ('thumb_left', 'upper_limb', 'אגודל שמאל', 'left', 330),
  ('fingers_right', 'upper_limb', 'אצבעות יד ימין', 'right', 340),
  ('fingers_left', 'upper_limb', 'אצבעות יד שמאל', 'left', 350),
  ('chest_front', 'torso_back', 'חזה קדמי', 'midline', 400),
  ('ribs_right', 'torso_back', 'צלעות ימין', 'right', 410),
  ('ribs_left', 'torso_back', 'צלעות שמאל', 'left', 420),
  ('upper_back', 'torso_back', 'גב עליון', 'midline', 430),
  ('middle_back', 'torso_back', 'גב אמצעי', 'midline', 440),
  ('lower_back', 'torso_back', 'גב תחתון', 'midline', 450),
  ('cervical_spine', 'torso_back', 'עמוד שדרה צווארי', 'midline', 460),
  ('thoracic_spine', 'torso_back', 'עמוד שדרה גבי', 'midline', 470),
  ('lumbar_spine', 'torso_back', 'עמוד שדרה מותני', 'midline', 480),
  ('upper_abdomen', 'abdomen_pelvis', 'בטן עליונה', 'midline', 500),
  ('lower_abdomen', 'abdomen_pelvis', 'בטן תחתונה', 'midline', 510),
  ('pelvis_right', 'abdomen_pelvis', 'אגן ימין', 'right', 520),
  ('pelvis_left', 'abdomen_pelvis', 'אגן שמאל', 'left', 530),
  ('thigh_right', 'lower_limb', 'ירך ימין', 'right', 600),
  ('thigh_left', 'lower_limb', 'ירך שמאל', 'left', 610),
  ('knee_right', 'lower_limb', 'ברך ימין', 'right', 620),
  ('knee_left', 'lower_limb', 'ברך שמאל', 'left', 630),
  ('shin_right', 'lower_limb', 'שוק ימין', 'right', 640),
  ('shin_left', 'lower_limb', 'שוק שמאל', 'left', 650),
  ('ankle_right', 'lower_limb', 'קרסול ימין', 'right', 660),
  ('ankle_left', 'lower_limb', 'קרסול שמאל', 'left', 670),
  ('foot_right', 'lower_limb', 'כף רגל ימין', 'right', 680),
  ('foot_left', 'lower_limb', 'כף רגל שמאל', 'left', 690),
  ('toes_right', 'lower_limb', 'אצבעות רגל ימין', 'right', 700),
  ('toes_left', 'lower_limb', 'אצבעות רגל שמאל', 'left', 710)
on conflict (id) do nothing;

insert into public.case_official_sources (id, authority, title, url, source_type, topic, verified_at) values
  (
    'mod_rehab_portal',
    'idf',
    'Agaf Hashikum - IDF Disabled Veterans Portal',
    'https://shikum.mod.gov.il/',
    'official',
    'Recognition process and rights realization',
    current_date
  ),
  (
    'btl_disability_home',
    'btl',
    'Bituach Leumi - General Disability',
    'https://www.btl.gov.il/benefits/Disability/Pages/default.aspx',
    'government',
    'Eligibility conditions and claim flow',
    current_date
  ),
  (
    'btl_medical_committee',
    'btl',
    'Bituach Leumi - Medical Committee',
    'https://www.btl.gov.il/benefits/Disability/Pages/%d7%91%d7%93%d7%99%d7%a7%d7%94%20%d7%a2%d7%9c%20%d7%99%d7%93%d7%99%20%d7%95%d7%a2%d7%93%d7%94%20%d7%a8%d7%a4%d7%95%d7%90%d7%99%d7%aa.aspx',
    'government',
    'Medical committee process',
    current_date
  ),
  (
    'kol_zchut',
    'cross_system',
    'Kol Zchut',
    'https://www.kolzchut.org.il/he/%D7%9B%D7%9C_%D7%96%D7%9B%D7%95%D7%AA',
    'ngo_public',
    'Practical rights guidance',
    current_date
  ),
  (
    'wcag_2_2',
    'accessibility',
    'W3C WCAG 2.2',
    'https://www.w3.org/TR/WCAG22/',
    'standard',
    'Accessibility standard',
    current_date
  ),
  (
    'nng_ux_articles',
    'ux',
    'Nielsen Norman Group - UX Articles',
    'https://www.nngroup.com/articles/',
    'research',
    'UX evidence-based patterns',
    current_date
  )
on conflict (id) do update set
  title = excluded.title,
  url = excluded.url,
  source_type = excluded.source_type,
  topic = excluded.topic,
  verified_at = excluded.verified_at,
  is_active = true;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'case_profiles',
    'case_onboarding_states',
    'case_documents',
    'case_body_journal_entries',
    'case_tasks',
    'case_calendar_events',
    'case_alerts',
    'case_committee_preparations',
    'case_committee_checklist_items',
    'case_rights_calculations',
    'case_document_ai_results',
    'case_simulation_sessions',
    'case_timeline_events',
    'case_process_checkpoints'
  ]
  loop
    execute format('drop trigger if exists trg_%I_set_updated_at on public.%I', tbl, tbl);
    execute format(
      'create trigger trg_%I_set_updated_at before update on public.%I for each row execute function public.case_prep_set_updated_at()',
      tbl,
      tbl
    );
  end loop;
end $$;
