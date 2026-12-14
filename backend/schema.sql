-- FeeFlix veritabanı şeması (Supabase / PostgreSQL)

create table if not exists users (
    pi_uid text primary key,
    username text not null,
    created_at timestamptz not null default now()
);

-- Kullanıcının seçtiği arayüz dili (profil sayfasından kaydedilir)
alter table users add column if not exists language text;
-- Profil avatarı (küçük data URL)
alter table users add column if not exists avatar_url text;

-- Oturum iptali: çıkışta artırılır, eski JWT'ler geçersiz olur
alter table users add column if not exists token_version integer not null default 0;
-- K4: Ödeme yapılacak Pi cüzdan adresi / kullanıcı adı
alter table users add column if not exists payout_wallet text;
-- Çevrimiçi durumu (son görülme)
alter table users add column if not exists last_seen_at timestamptz;
-- Kullanıcı ayarları (global / SQL)
alter table users add column if not exists rewatch_watched_this_month boolean not null default false;
alter table users add column if not exists hand_preference text not null default 'left';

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

-- Sonradan eklenen film alanları (mevcut veritabanları için güvenli geçiş)
alter table movies add column if not exists duration_seconds integer;
alter table movies add column if not exists release_year integer;
alter table movies add column if not exists license text;
alter table movies add column if not exists attribution text;

create table if not exists subscriptions (
    id bigserial primary key,
    pi_uid text not null,
    starts_at timestamptz not null default now(),
    ends_at timestamptz not null,
    amount numeric(18, 7) not null default 1,
    payment_id text,
    created_at timestamptz not null default now()
);

alter table subscriptions add column if not exists duration_days integer;

create index if not exists subscriptions_pi_uid_ends_idx
    on subscriptions (pi_uid, ends_at desc);

create table if not exists payments (
    payment_id text primary key,
    pi_uid text not null,
    amount numeric(18, 7) not null,
    status text not null default 'pending',
    txid text,
    created_at timestamptz not null default now(),
    completed_at timestamptz
);

create index if not exists payments_pi_uid_idx on payments (pi_uid, created_at desc);

-- Sunucu tarafı ayarlar (ör. Pi Server API Key). Yalnızca backend okur.
create table if not exists settings (
    key text primary key,
    value text not null,
    updated_at timestamptz not null default now()
);

create table if not exists views (
    id bigserial primary key,
    movie_id text references movies (id) on delete cascade,
    pi_uid text,
    created_at timestamptz not null default now()
);

create index if not exists views_movie_idx on views (movie_id);
create index if not exists views_movie_user_idx
    on views (movie_id, pi_uid, created_at desc);
create index if not exists views_created_idx on views (created_at);

-- Aynı kullanıcı + aynı film + aynı UTC ayı = tek kayıt (yarış koşulunu önler)
create unique index if not exists views_monthly_unique_idx
    on views (movie_id, pi_uid, ((date_trunc('month', created_at at time zone 'UTC'))));

-- Film yorumları (üst ve alt yorumlar parent_id ile zincirli)
create table if not exists comments (
    id bigserial primary key,
    movie_id text not null references movies (id) on delete cascade,
    pi_uid text not null,
    parent_id bigint,
    content text not null,
    created_at timestamptz not null default now()
);

create index if not exists comments_movie_idx on comments (movie_id, created_at asc);

-- Film beğenileri (kullanıcı-film çiftleri)
create table if not exists movie_likes (
    movie_id text not null references movies (id) on delete cascade,
    pi_uid text not null,
    created_at timestamptz not null default now(),
    primary key (movie_id, pi_uid)
);

-- Favoriler / izleme listesi
create table if not exists movie_favorites (
    movie_id text not null references movies (id) on delete cascade,
    pi_uid text not null,
    created_at timestamptz not null default now(),
    primary key (movie_id, pi_uid)
);

create index if not exists movie_favorites_user_idx on movie_favorites (pi_uid, created_at desc);

-- Film puanları (1-5)
create table if not exists movie_ratings (
    movie_id text not null references movies (id) on delete cascade,
    pi_uid text not null,
    rating smallint not null check (rating between 1 and 5),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (movie_id, pi_uid)
);

-- Yorum raporları (moderasyon için)
create table if not exists comment_reports (
    id bigserial primary key,
    comment_id bigint not null references comments (id) on delete cascade,
    reporter_pi_uid text not null,
    reason text,
    created_at timestamptz not null default now()
);

create index if not exists comment_reports_comment_idx on comment_reports (comment_id, created_at desc);
create unique index if not exists comment_reports_unique_idx on comment_reports (comment_id, reporter_pi_uid);

-- Uygulama içi bildirimler
create table if not exists notifications (
    id bigserial primary key,
    pi_uid text not null,
    type text not null,
    title text not null,
    body text,
    data jsonb,
    read_at timestamptz,
    created_at timestamptz not null default now()
);

create index if not exists notifications_user_idx on notifications (pi_uid, created_at desc);

-- Geçmiş ayların gelir havuzu (ay: YYYY-MM)
create table if not exists monthly_pools (
    month text primary key,
    pool_pi numeric(18, 7) not null,
    created_at timestamptz not null default now()
);

-- İçerik üreticisi başvuruları
create table if not exists creator_applications (
    id bigserial primary key,
    pi_uid text not null references users (pi_uid) on delete cascade,
    username text not null,
    message text,
    status text not null default 'pending', -- pending, approved, rejected
    admin_note text,
    reviewed_by text,
    reviewed_at timestamptz,
    created_at timestamptz not null default now()
);

create index if not exists creator_applications_pi_uid_idx on creator_applications (pi_uid);
create index if not exists creator_applications_status_idx on creator_applications (status, created_at desc);
create unique index if not exists creator_applications_one_pending_idx
    on creator_applications (pi_uid) where status = 'pending';

-- Kullanıcıya üretici yetkisi verildiğinde işaretleme
alter table users add column if not exists is_creator boolean not null default false;

-- Eski yer tutucu filmleri kaldır
delete from movies where id in ('son-yolculuk', 'kayip-sehir', 'son-bir-umut');

-- Gerçek filmler (Blender Foundation – Caminandes üçlemesi, Creative Commons)
insert into movies
    (id, title, genre, description, poster_url, trailer_url, video_url,
     duration_seconds, release_year, license, attribution, status)
values
    ('caminandes-llama-drama',
     'Caminandes: Llama Drama',
     'Animasyon',
     'Patagonya bozkırlarında geçen bu kısa animasyon, yolun karşısına geçmeye çalışan sevimli lama Koro''nun komik mücadelesini anlatır.',
     '/assets/posters/caminandes-llama-drama.jpg',
     '/assets/videos/caminandes-llama-drama-fragman.mp4',
     '/assets/videos/caminandes-llama-drama.mp4',
     90, 2013, 'CC BY 3.0',
     'Blender Foundation – Pablo Vazquez, Beorn Leonard, Francesco Siddi',
     'published'),
    ('caminandes-gran-dillama',
     'Caminandes: Gran Dillama',
     'Animasyon',
     'Koro bu kez elektrikli çitle ve acımasız doğa koşullarıyla boğuşurken en büyük hedefi yemyeşil bir çalılığa ulaşmaktır.',
     '/assets/posters/caminandes-gran-dillama.jpg',
     '/assets/videos/caminandes-gran-dillama-fragman.mp4',
     '/assets/videos/caminandes-gran-dillama.mp4',
     146, 2013, 'CC BY-SA 3.0',
     'Blender Foundation – Pablo Vazquez, Beorn Leonard, Francesco Siddi',
     'published'),
    ('caminandes-llamigos',
     'Caminandes: Llamigos',
     'Animasyon',
     'Koro ve yeni arkadaşı Oti, karlı bir dünyada yiyecek bulma ve paylaşma üzerine tatlı bir maceraya atılır.',
     '/assets/posters/caminandes-llamigos.jpg',
     '/assets/videos/caminandes-llamigos-fragman.mp4',
     '/assets/videos/caminandes-llamigos.mp4',
     150, 2016, 'CC BY 3.0',
     'Blender Foundation',
     'published'),
    ('agent327-operation-barbershop',
     'Agent 327: Operation Barbershop',
     'Animasyon',
     'Gizli ajan 327, sıradan bir berber dükkanında başlayan kovalamacada peşindeki adamlardan kaçmaya çalışır. Blender Animation Studio''nun çizgi roman uyarlaması kısa animasyon filmi.',
     '/assets/posters/agent327-operation-barbershop.jpg',
     NULL,
     '/assets/videos/agent327-operation-barbershop.mp4',
     232, 2017, 'CC BY-ND 4.0',
     'Blender Animation Studio',
     'published')
on conflict (id) do update set
    title = excluded.title,
    genre = excluded.genre,
    description = excluded.description,
    poster_url = excluded.poster_url,
    trailer_url = excluded.trailer_url,
    video_url = excluded.video_url,
    duration_seconds = excluded.duration_seconds,
    release_year = excluded.release_year,
    license = excluded.license,
    attribution = excluded.attribution,
    status = excluded.status;


-- Film içerik çevirileri (otomatik, önbellek)
create table if not exists movie_translations (
    movie_id text not null references movies(id) on delete cascade,
    lang text not null,
    title text,
    description text,
    genre text,
    created_at timestamptz not null default now(),
    primary key (movie_id, lang)
);

-- ?ne ??karma sat?n almalar? (film sahibi taraf?ndan)
create table if not exists movie_features (
    id bigserial primary key,
    movie_id text not null,
    pi_uid text not null,
    payment_id text,
    amount_pi numeric not null default 0,
    months integer not null default 1,
    starts_at timestamptz not null default now(),
    ends_at timestamptz not null,
    created_at timestamptz not null default now()
);

create index if not exists idx_movie_features_movie on movie_features(movie_id);
create index if not exists idx_movie_features_user on movie_features(pi_uid);

-- K4: Aylık ödeme dönemleri (snapshot / kapanış)
create table if not exists payout_periods (
    month text primary key, -- YYYY-MM
    status text not null default 'closed', -- closed|paid
    monthly_pool_pi numeric not null default 0,
    viewer_pool_pi numeric not null default 0,
    creator_pool_pi numeric not null default 0,
    platform_pool_pi numeric not null default 0,
    reserve_pool_pi numeric not null default 0,
    popularity_pool_pi numeric not null default 0,
    total_views integer not null default 0,
    closed_at timestamptz not null default now(),
    closed_by text
);

-- K4: Kullanıcı bazlı ödeme ledger satırları
create table if not exists payout_ledger (
    id bigserial primary key,
    month text not null references payout_periods(month) on delete cascade,
    pi_uid text not null,
    username text,
    watch_pi numeric not null default 0,
    creator_pi numeric not null default 0,
    popularity_pi numeric not null default 0,
    total_pi numeric not null default 0,
    carryover_pi numeric not null default 0,
    payable_pi numeric not null default 0,
    status text not null default 'pending', -- pending|paid|rolled_over|on_hold
    paid_at timestamptz,
    paid_by text,
    payment_ref text,
    note text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (month, pi_uid)
);

create index if not exists idx_payout_ledger_month on payout_ledger(month);
create index if not exists idx_payout_ledger_uid on payout_ledger(pi_uid);
create index if not exists idx_payout_ledger_status on payout_ledger(status);


-- Takip edilen üreticiler (SQL)
create table if not exists user_follows (
    id bigserial primary key,
    follower_id text not null,
    followed_creator text not null,
    followed_pi_uid text,
    avatar_url text,
    created_at timestamptz not null default now(),
    unique (follower_id, followed_creator)
);

create index if not exists idx_user_follows_follower on user_follows(follower_id);
create index if not exists idx_user_follows_creator on user_follows(followed_creator);
create index if not exists idx_user_follows_followed_uid on user_follows(followed_pi_uid);
create unique index if not exists uq_user_follows_follower_uid on user_follows(follower_id, followed_pi_uid) where followed_pi_uid is not null;
