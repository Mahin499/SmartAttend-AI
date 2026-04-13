-- INSFORGE / Supabase SQL Schema for Smart AI Attendance System
-- Copy this into your INSFORGE SQL editor and run it.

-- Enable UUID extension
create extension if not exists "uuid-ossp";

-- 1. Institutes Table
create table public.institutes (
  id uuid default uuid_generate_v4() primary key,
  institute_name text not null,
  principal_id uuid references auth.users(id), -- Will be linked after principal registers
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 2. Users Profile Table (Extending auth.users)
create table public.users (
  id uuid references auth.users(id) primary key,
  name text not null,
  role text not null check (role in ('principal', 'faculty')),
  institute_id uuid references public.institutes(id),
  profile_photo text,
  is_approved boolean default false,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 3. Classes Table
create table public.classes (
  id uuid default uuid_generate_v4() primary key,
  class_name text not null,
  department text not null,
  semester text not null,
  faculty_id uuid references public.users(id),
  institute_id uuid references public.institutes(id) not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 4. Students Table
create table public.students (
  id uuid default uuid_generate_v4() primary key,
  name text not null,
  register_number text not null,
  class_id uuid references public.classes(id) not null,
  institute_id uuid references public.institutes(id) not null,
  photo_url text, -- Public URL of the student photo in storage
  face_encoding jsonb, -- Stores the 512D ArcFace embedding array from Python
  encoding_status text not null default 'pending' check (encoding_status in ('pending', 'done', 'failed')),
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  unique (register_number, institute_id)
);

-- 4b. Recognition Failure Logs
create table public.recognition_logs (
  id uuid default uuid_generate_v4() primary key,
  class_id uuid references public.classes(id),
  session_date date not null default timezone('utc'::text, now())::date,
  detected_faces int not null default 0,
  matched_faces int not null default 0,
  unmatched_faces int not null default 0,
  avg_confidence float,
  low_light boolean default false,
  blur_detected boolean default false,
  details jsonb,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 5. Attendance Table
create table public.attendance (
  id uuid default uuid_generate_v4() primary key,
  student_id uuid references public.students(id) not null,
  class_id uuid references public.classes(id) not null,
  faculty_id uuid references public.users(id),
  date date not null default timezone('utc'::text, now())::date,
  period_number text not null default 'LIVE_SESSION',
  marked_time timestamp with time zone default timezone('utc'::text, now()) not null,
  status text not null check (status in ('Present', 'Absent')),
  confidence_score float,
  validation_source text check (validation_source in ('Auto-Match', 'Gemini AI')),
  attention_status text check (attention_status in ('Attentive', 'Distracted', 'Drowsy', 'Sleeping')),
  sleep_confidence_score float,
  unique (student_id, date, period_number)
);

-- Add foreign key constraint to Institutes -> Users for principal_id
alter table public.institutes
add constraint fk_principal
foreign key (principal_id) references auth.users (id)
on delete set null;

-- Enable Row Level Security (RLS)
alter table public.institutes enable row level security;
alter table public.users enable row level security;
alter table public.classes enable row level security;
alter table public.students enable row level security;
alter table public.attendance enable row level security;
alter table public.recognition_logs enable row level security;

-- Setup Storage Bucket for Profile Photos & Student Photos
insert into storage.buckets (id, name, public) values ('photos', 'photos', true);

-- RLS POLICIES

-- Institutes: Principals can edit their own institute
create policy "Principals control their institute"
  on public.institutes for all
  using (auth.uid() = principal_id);

create policy "Faculty can view their institute"
  on public.institutes for select
  using (
    id = (select institute_id from public.users where id = auth.uid())
  );

-- Users: Users can read their own profile and profiles in their institute
create policy "Users can view users in same institute"
  on public.users for select
  using (
    institute_id = (select institute_id from public.users where id = auth.uid())
  );

create policy "Users can update own profile"
  on public.users for update
  using (auth.uid() = id);

-- Classes: Principals full access, Faculty read-only assigned
create policy "Principals manage all classes"
  on public.classes for all
  using (
    institute_id = (select institute_id from public.users where id = auth.uid() and role = 'principal')
  );

create policy "Faculty view assigned classes"
  on public.classes for select
  using (faculty_id = auth.uid());

-- Students: Principals full access, Faculty read-only assigned class
create policy "Principals manage all students in institute"
  on public.students for all
  using (
    institute_id = (select institute_id from public.users where id = auth.uid() and role = 'principal')
  );

create policy "Faculty manage students in assigned classes"
  on public.students for all
  using (
    class_id in (select id from public.classes where faculty_id = auth.uid())
  );

-- Attendance: Principals read-all, Faculty read-write assigned classes
create policy "Principals read all attendance"
  on public.attendance for select
  using (
    class_id in (select id from public.classes where institute_id = (select institute_id from public.users where id = auth.uid() and role = 'principal'))
  );

create policy "Faculty manage assigned class attendance"
  on public.attendance for all
  using (faculty_id = auth.uid());

-- Auto-create user profile trigger
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.users (id, name, role)
  values (new.id, new.raw_user_meta_data->>'name', new.raw_user_meta_data->>'role');
  return new;
end;
$$ language plpgsql security definer;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();
