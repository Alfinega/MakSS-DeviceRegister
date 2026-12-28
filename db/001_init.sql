-- Makindye SS Device Register: first schema. Runs on PostgreSQL 10 and later, because the live database is version 10.

-- PostgreSQL 13 and later, and the live server, have this function already.
do $$ begin
  if to_regprocedure('gen_random_uuid()') is null then
    execute 'create function gen_random_uuid() returns uuid language sql volatile as ''select overlay(overlay(md5(random()::text || clock_timestamp()::text || random()::text) placing ''''4'''' from 13) placing substr(''''89ab'''', 1 + floor(random()*4)::int, 1) from 17)::uuid''';
  end if;
end $$;

create table term (
  id uuid primary key default gen_random_uuid(),
  year int not null check (year between 2020 and 2100),
  number int not null check (number between 1 and 3),
  starts_on date not null,
  ends_on date not null check (ends_on > starts_on),
  is_current boolean not null default false,
  unique (year, number)
);
create unique index one_current_term on term (is_current) where is_current;

create table learner (
  id uuid primary key default gen_random_uuid(),
  admission_no text unique,
  full_name text not null,
  class_level text not null check (class_level in ('S1','S2','S3','S4','S5','S6')),
  stream text,
  residence text not null check (residence in ('day','boarding')),
  guardian_name text,
  guardian_phone text,
  status text not null default 'active' check (status in ('active','left','erased')),
  left_on date,
  biodata_ref text unique,          -- the learner's id in the biodata system, once the two are joined
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status = 'erased' or admission_no is not null),
  check (status <> 'erased' or (admission_no is null and guardian_name is null and guardian_phone is null and biodata_ref is null))
);

create table device_type (
  code text primary key check (code ~ '^[a-z_]+$'),
  label text not null,
  kind text not null check (kind in ('learner','equipment')),
  tag_letters text not null unique check (tag_letters ~ '^[A-Z]{1,3}$'),
  active boolean not null default true,
  sort int not null default 100
);
insert into device_type (code,label,kind,tag_letters,sort) values
  ('tablet','Tablet','learner','T',10),
  ('laptop','Laptop','learner','L',20),
  ('smartwatch','Smartwatch','learner','W',30),
  ('computer','Desktop computer','equipment','PC',110),
  ('staff_laptop','Staff laptop','equipment','SL',120),
  ('projector','Projector or screen','equipment','PJ',130),
  ('camera','Security camera','equipment','CM',140),
  ('recorder','Camera recorder','equipment','CR',150),
  ('printer','Printer','equipment','PR',160),
  ('network','Router, switch or extender','equipment','NW',170),
  ('other','Other equipment','equipment','OT',190);

-- Which device types a class may bring, decided by the school each term. A row means allowed.
create table class_permission (
  term_id uuid not null references term(id) on delete cascade,
  type_code text not null references device_type(code),
  class_level text not null check (class_level in ('S1','S2','S3','S4','S5','S6')),
  primary key (term_id, type_code, class_level)
);

create table tag_counter (letters text primary key, last_number int not null);

create table device (
  id uuid primary key default gen_random_uuid(),
  tag text unique,
  type_code text not null references device_type(code),
  kind text not null check (kind in ('learner','equipment')),
  owner text not null check (owner in ('learner','family','school')),
  learner_id uuid references learner(id),
  make text not null,
  model text not null,
  serial text,
  serial_key text,                  -- the serial number without spaces and dashes, kept by the trigger below
  identifying_mark text,
  mac_address text,
  takes_sim boolean not null default false,
  sim_removed boolean not null default false,
  student_signed_on date,
  parent_signed_on date,
  status text not null default 'pending' check (status in ('pending','approved','rejected','suspended','removed')),
  status_reason text,
  condition text not null default 'working' check (condition in ('working','faulty','under_repair','unusable')),
  custody text not null default 'home' check (custody in ('home','storage','in_use','held','missing','on_site')),
  location text,
  responsible text,
  storage_slot text,
  exception_text text,              -- the Principal decides exceptions. Never the medical reason.
  exception_by text,
  confirmed_term_id uuid references term(id),
  replaces_id uuid references device(id),
  applied_by text not null,
  applied_at timestamptz not null default now(),
  decided_by text,
  decided_at timestamptz,
  updated_at timestamptz not null default now(),
  check (kind <> 'learner' or learner_id is not null),
  check (kind <> 'learner' or serial is not null or identifying_mark is not null),
  check (kind <> 'equipment' or (owner = 'school' and learner_id is null)),
  check (status not in ('approved','suspended') or tag is not null),
  check (not (kind = 'learner' and status = 'approved' and takes_sim and not sim_removed)),
  check (not (kind = 'learner' and status = 'approved') or (student_signed_on is not null and parent_signed_on is not null))
);
create function keep_serial_key() returns trigger language plpgsql as $$
begin
  new.serial_key := nullif(upper(regexp_replace(coalesce(new.serial,''), '[^A-Za-z0-9]', '', 'g')), '');
  return new;
end $$;
create trigger device_serial_key before insert or update on device for each row execute procedure keep_serial_key();
create unique index one_live_serial on device (serial_key) where serial_key is not null and status in ('pending','approved','suspended');
create index device_learner on device (learner_id);
create index device_list on device (kind, status, type_code);

create table place (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  zone text not null default 'undecided' check (zone in ('undecided','upper','lower','off_site')),
  rule text not null check (rule in ('permitted','needs_approval','never')),
  active boolean not null default true
);
insert into place (name, zone, rule) values
  ('DIT room','undecided','permitted'),
  ('Computer laboratory','undecided','permitted'),
  ('Library','undecided','permitted'),
  ('Quadrangle','undecided','permitted'),
  ('Classroom','undecided','needs_approval'),
  ('Dining hall','undecided','needs_approval'),
  ('Sports field','undecided','needs_approval'),
  ('School trip or event','off_site','needs_approval'),
  ('Dormitory','undecided','never'),
  ('Toilet or changing room','undecided','never');

-- Use outside the permitted places, asked for by staff and approved by the Digital Manager or the Principal.
create table use_request (
  id uuid primary key default gen_random_uuid(),
  number int generated always as identity unique,
  requested_by text not null,
  purpose text not null,
  place_id uuid not null references place(id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  group_name text not null,
  supervisor text not null,
  status text not null default 'pending' check (status in ('pending','approved','declined','cancelled')),
  decided_by text,
  decided_at timestamptz,
  decision_reason text,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create table use_request_device (
  request_id uuid not null references use_request(id) on delete cascade,
  device_id uuid not null references device(id),
  primary key (request_id, device_id)
);

-- Devices handed in and collected, matched to the register.
create table movement (
  id bigint generated always as identity primary key,
  device_id uuid not null references device(id),
  direction text not null check (direction in ('in','out')),
  reason text not null check (reason in ('hand_in','permitted_place','approved_use','going_home')),
  place_id uuid references place(id),
  request_id uuid references use_request(id),
  staff_id text not null,
  at timestamptz not null default now(),
  note text,
  check ((direction = 'in') = (reason = 'hand_in')),
  check (reason <> 'approved_use' or request_id is not null),
  check (reason <> 'permitted_place' or place_id is not null)
);
create index movement_device on movement (device_id, at desc);
create index movement_at on movement (at desc);

create table incident_type (
  code text primary key check (code ~ '^[a-z_]+$'),
  label text not null,
  default_level int check (default_level between 1 and 4),
  min_level int check (min_level between 1 and 4),   -- Cyber crime is always level 3 or 4
  applies_to text not null check (applies_to in ('learner','equipment','both')),
  sort int not null default 100,
  check (min_level is null or default_level >= min_level)
);
insert into incident_type (code,label,default_level,min_level,applies_to,sort) values
  ('minor_misuse','Minor misuse in a permitted place',1,null,'learner',10),
  ('outside_place','Used outside the permitted places',2,null,'learner',20),
  ('not_handed_in','Not handed in to storage',2,null,'learner',25),
  ('unregistered','Unregistered device',2,null,'learner',30),
  ('peripheral','Prohibited accessory',2,null,'learner',35),
  ('photo_or_recording','Unapproved photo or recording',2,null,'learner',40),
  ('dormitory','Used in a dormitory',3,null,'learner',50),
  ('mobile_phone','Mobile phone',3,null,'learner',55),
  ('sim_or_router','SIM card, router or hotspot',3,null,'learner',60),
  ('exam_room','Device in an exam room',3,null,'learner',65),
  ('bullying_or_content','Cyberbullying or prohibited content',3,null,'learner',70),
  ('cyber_crime','Suspected cyber crime',4,3,'learner',80),
  ('lost','Lost',null,null,'both',110),
  ('stolen','Stolen',null,null,'both',120),
  ('damaged','Damaged',null,null,'both',130),
  ('fault','Fault or breakdown',null,null,'both',140);

create table incident (
  id uuid primary key default gen_random_uuid(),
  number int generated always as identity unique,
  type_code text not null references incident_type(code),
  level int check (level between 1 and 4),
  device_id uuid references device(id),
  learner_id uuid references learner(id),
  place text,
  occurred_at timestamptz not null,
  description text not null,
  status text not null default 'open' check (status in ('open','closed')),
  outcome text,
  reported_by text not null,
  created_at timestamptz not null default now(),
  closed_by text,
  closed_at timestamptz,
  check (device_id is not null or learner_id is not null),
  check (status <> 'closed' or (outcome is not null and closed_by is not null))
);
create index incident_status on incident (status, level desc);

create table incident_note (
  id bigint generated always as identity primary key,
  incident_id uuid not null references incident(id),
  kind text not null check (kind in ('note','level_change','review_request','review_decision','closed','reopened')),
  body text not null,
  old_level int,
  new_level int,
  by_id text not null,
  at timestamptz not null default now()
);

-- Items the school is holding, and how they went back.
create table held_item (
  id uuid primary key default gen_random_uuid(),
  number int generated always as identity unique,
  item_kind text not null check (item_kind in ('registered_device','unregistered_device','mobile_phone','sim_or_router','accessory','other')),
  device_id uuid references device(id),
  learner_id uuid not null references learner(id),
  incident_id uuid references incident(id),
  description text not null,
  reason text not null,
  level int not null check (level between 1 and 4),
  kept_at text,
  held_by text not null,
  held_at timestamptz not null default now(),
  released_by text,                 -- level 3 and 4: the investigation allows the return
  released_at timestamptz,
  returned_at timestamptz,
  returned_to text,
  returned_relation text check (returned_relation in ('learner','parent')),
  returned_by text,
  check ((item_kind = 'registered_device') = (device_id is not null)),
  check (returned_at is null or (returned_to is not null and returned_relation is not null and returned_by is not null)),
  check (returned_at is null or level < 3 or (released_at is not null and returned_relation = 'parent')),
  check (returned_at is null or item_kind not in ('mobile_phone') or returned_relation = 'parent')
);
create unique index one_open_hold on held_item (device_id) where returned_at is null and device_id is not null;

create table setting (
  key text primary key,
  value jsonb not null,
  decided_by text not null,         -- the person at the school who decided, as typed
  decided_on date not null,
  updated_by text not null,
  updated_at timestamptz not null default now()
);

create table login_attempt (
  id bigint generated always as identity primary key,
  who text not null,                -- a one-way hash of the email or network address
  at timestamptz not null default now()
);
create index login_attempt_who on login_attempt (who, at desc);

create table audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id text,
  actor_role text,
  action text not null,
  entity text not null,
  entity_id text,
  detail text,                      -- never personal values
  fields text[]
);
create index audit_at on audit_log (at desc);
create index audit_entity on audit_log (entity, entity_id);

create function refuse_change() returns trigger language plpgsql as $$
begin
  raise exception '% is append-only', tg_table_name using errcode = 'restrict_violation';
end $$;
create trigger audit_append_only before update or delete on audit_log for each row execute procedure refuse_change();
create trigger audit_no_truncate before truncate on audit_log for each statement execute procedure refuse_change();
create trigger movement_append_only before update or delete on movement for each row execute procedure refuse_change();
create trigger movement_no_truncate before truncate on movement for each statement execute procedure refuse_change();
create trigger note_append_only before delete on incident_note for each row execute procedure refuse_change();
