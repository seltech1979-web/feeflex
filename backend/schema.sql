-- FeeFlix veritabanı şeması (Supabase / PostgreSQL)

create table if not exists users (
    pi_uid text primary key,
    username text not null,
    created_at timestamptz not null default now()
);

create table if not exists movies (
    id text primary key,
    title text not null,
    genre text,
    description text,
    poster_url text,
    trailer_url text,
    video_url text,
    creator_pi_uid text,
    status text not null default 'published',
    created_at timestamptz not null default now()
);

create table if not exists subscriptions (
    id bigserial primary key,
    pi_uid text not null,
    starts_at timestamptz not null default now(),
    ends_at timestamptz not null,
    amount numeric(18, 7) not null default 1,
    payment_id text,
    created_at timestamptz not null default now()
);

create index if not exists subscriptions_pi_uid_ends_idx
    on subscriptions (pi_uid, ends_at desc);

create table if not exists views (
    id bigserial primary key,
    movie_id text references movies (id) on delete cascade,
    pi_uid text,
    created_at timestamptz not null default now()
);

create index if not exists views_movie_idx on views (movie_id);

-- Başlangıç filmleri
insert into movies (id, title, genre, description, status)
values
    ('son-yolculuk', 'Son Yolculuk', 'Bilim Kurgu',
     'Dünya''nın son günlerinde, insanlığın son umudunu taşıyan bir mürettebatın hikâyesi.',
     'published'),
    ('kayip-sehir', 'Kayıp Şehir', 'Macera',
     'Kayıp bir uygarlığın izini süren genç bir kâşifin tehlikeli yolculuğu.',
     'published'),
    ('son-bir-umut', 'Son Bir Umut', 'Drama',
     'Her şeyini kaybetmiş bir ailenin yeniden ayağa kalkma mücadelesi.',
     'published')
on conflict (id) do nothing;
