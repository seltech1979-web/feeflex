const fs = require("fs");
const path = require("path");
const { pool, hasDb } = require("./db");

const DATA_FILE = path.join(__dirname, "data", "movies.json");
const SUBSCRIPTION_DAYS = Number(process.env.PI_SUBSCRIPTION_DAYS || 30);
const SUBSCRIPTION_PRICE = Number(process.env.PI_SUBSCRIPTION_PRICE || 1);

function readJsonMovies() {
    try {
        return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    } catch (error) {
        console.error("Film verisi okunamadı:", error.message);
        return [];
    }
}

// DATABASE_URL yokken kullanılan bellek içi yedek (kalıcı değildir)
const memory = {
    movies: readJsonMovies(),
    subscriptions: new Map(),
    users: new Map(),
    languages: new Map(),
    tokenVersions: new Map(),
    payments: new Map(),
    views: new Map()
};

const MOVIE_COLUMNS = `id, title, genre, description, poster_url, trailer_url,
                       video_url, duration_seconds, release_year, license,
                       attribution, status, created_at, creator_pi_uid, is_vertical, is_vertical_manual,
                       (select username from users u where u.pi_uid = movies.creator_pi_uid) as creator_username,
                       (select avatar_url from users u where u.pi_uid = movies.creator_pi_uid) as creator_avatar,
                       (select count(*)::int from views v where v.movie_id = movies.id) as view_count,
                       (select count(*)::int from views v
                        where v.movie_id = movies.id
                          and v.created_at >= (date_trunc('month', now() at time zone 'UTC') at time zone 'UTC')
                           and v.created_at < ((date_trunc('month', now() at time zone 'UTC') + interval '1 month') at time zone 'UTC')) as this_month_view_count,
                       (select count(*)::int from movie_likes ml where ml.movie_id = movies.id) as like_count,
                       (select count(*)::int from comments c where c.movie_id = movies.id) as comment_count,
                       (select count(*)::int from movie_favorites mf where mf.movie_id = movies.id) as favorite_count,
                       (select coalesce(avg(rating)::numeric(10,2),0) from movie_ratings mr where mr.movie_id = movies.id) as avg_rating,
                       (select count(*)::int from movie_ratings mr where mr.movie_id = movies.id) as rating_count,
                       (((select count(*)::int from views v
                          where v.movie_id = movies.id
                            and v.created_at >= (date_trunc('month', now() at time zone 'UTC') at time zone 'UTC')
                             and v.created_at < ((date_trunc('month', now() at time zone 'UTC') + interval '1 month') at time zone 'UTC')) * 0.40 +
                         (select count(*)::int from comments c where c.movie_id = movies.id) * 0.30 +
                         (select count(*)::int from movie_likes ml where ml.movie_id = movies.id) * 0.20 +
                         (select count(*)::int from movie_favorites mf where mf.movie_id = movies.id) * 0.10 +
                         (select coalesce(avg(rating)::numeric(10,2),0) from movie_ratings mr where mr.movie_id = movies.id) * 0.50)::numeric(10,2)) as month_popularity,
                       (((select count(*)::int from views v where v.movie_id = movies.id) * 0.40 +
                         (select count(*)::int from comments c where c.movie_id = movies.id) * 0.30 +
                         (select count(*)::int from movie_likes ml where ml.movie_id = movies.id) * 0.20 +
                         (select count(*)::int from movie_favorites mf where mf.movie_id = movies.id) * 0.10 +
                         (select coalesce(avg(rating)::numeric(10,2),0) from movie_ratings mr where mr.movie_id = movies.id) * 0.50)::numeric(10,2)) as total_popularity`;

async function listMovies() {
    await ensureMovieColumns();
    if (hasDb) {
        const { rows } = await pool.query(
            `select ${MOVIE_COLUMNS}
             from movies
             where status = 'published'
             order by created_at asc`
        );
        return rows;
    }

    return memory.movies.filter((movie) => movie.status === "published");
}

async function getMovie(id) {
    await ensureMovieColumns();
    if (hasDb) {
        const { rows } = await pool.query(
            `select ${MOVIE_COLUMNS}
             from movies
             where id = $1
             limit 1`,
            [id]
        );
        return rows[0] || null;
    }

    return memory.movies.find((movie) => movie.id === id) || null;
}

async function findActiveMovieByVideoUrl(videoUrl, excludeMovieId) {
    const normalized = String(videoUrl || '').trim();
    if (!normalized) return null;

    if (hasDb) {
        const params = [normalized];
        let sql = `select id, title, status from movies where lower(trim(video_url)) = lower(trim($1)) and status not in ('deleted', 'rejected')`;
        if (excludeMovieId) {
            params.push(String(excludeMovieId));
            sql += ` and id <> $2`;
        }
        sql += ' limit 1';
        const { rows } = await pool.query(sql, params);
        return rows[0] || null;
    }

    return (memory.movies || []).find((movie) => {
        if (!movie || movie.status === 'deleted' || movie.status === 'rejected') return false;
        if (excludeMovieId && String(movie.id) === String(excludeMovieId)) return false;
        return String(movie.video_url || '').trim().toLowerCase() === normalized.toLowerCase();
    }) || null;
}

// Bir üreticinin yayınlanmış filmleri (istatistik sütunlarıyla)
async function createMovie(movie) {
    await ensureMovieColumns();
    const status = movie.status || 'published';

    if (!hasDb) {
        const row = Object.assign({}, movie, { status: status, created_at: new Date().toISOString() });
        memory.movies.push(row);
        return row;
    }

    const id = movie.id;
    const { rows } = await pool.query(
        `insert into movies (id, title, genre, description, poster_url, trailer_url, video_url, creator_pi_uid, status, duration_seconds, release_year, is_vertical, is_vertical_manual)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         on conflict (id) do nothing
         returning *`,
        [id, movie.title, movie.genre || null, movie.description || null, movie.poster_url || null, movie.trailer_url || null, movie.video_url || null, movie.creator_pi_uid || null, status, movie.duration_seconds || null, movie.release_year || null, !!movie.is_vertical, !!movie.is_vertical_manual]
    );
    return rows[0] || null;
}

// Moderasyon: belirli durumdaki filmler (pending / rejected / published)
async function listMoviesByStatus(status, limit) {
    if (!hasDb) {
        return (memory.movies || []).filter((m) => m.status === status).slice(0, limit || 100);
    }
    const { rows } = await pool.query(
        `select ${MOVIE_COLUMNS}
         from movies
         where status = $1
         order by created_at asc
         limit $2`,
        [status, limit || 100]
    );
    return rows;
}

// Moderasyon: film durumunu degistirir (onayla / reddet).
// fromStatus verilirse yalnizca o durumdaki filmler degistirilir (ör. yalnizca pending).
async function setMovieStatus(movieId, status, fromStatus) {
    if (!hasDb) {
        const m = (memory.movies || []).find((x) => x.id === movieId);
        if (!m) return null;
        if (fromStatus && m.status !== fromStatus) return null;
        m.status = status;
        return m;
    }
    const { rows } = fromStatus
        ? await pool.query(
            `update movies set status = $2 where id = $1 and status = $3 returning *`,
            [movieId, status, fromStatus]
        )
        : await pool.query(
            `update movies set status = $2 where id = $1 returning *`,
            [movieId, status]
        );
    return rows[0] || null;
}

// Yükleme ücreti ödemesinin daha önce kullanılıp kullanılmadığını settings içinde tutar.
async function getUploadPaymentUse(paymentId) {
    if (!paymentId) return null;
    const raw = await getSetting('upload_payment_uses');
    if (!raw) return null;
    try {
        const map = JSON.parse(raw);
        return map[paymentId] || null;
    } catch (error) {
        return null;
    }
}

async function markUploadPaymentUsed(paymentId, movieId) {
    if (!paymentId) return;
    let map = {};
    const raw = await getSetting('upload_payment_uses');
    if (raw) {
        try { map = JSON.parse(raw) || {}; } catch (error) { map = {}; }
    }
    map[paymentId] = { movieId: movieId || null, at: new Date().toISOString() };
    await setSetting('upload_payment_uses', JSON.stringify(map));
}

async function updateMovieForCreator(movieId, piUid, updates, options) {
    // options.status: video gibi içerik değiştiğinde filmi yeniden onaya düşürmek için.
    const nextStatus = options && options.status ? String(options.status) : null;

    if (!hasDb) {
        const m = (memory.movies || []).find((x) => x.id === movieId && x.creator_pi_uid === piUid && x.status === 'published');
        if (!m) return null;
        if (Object.prototype.hasOwnProperty.call(updates, 'title')) m.title = updates.title;
        if (Object.prototype.hasOwnProperty.call(updates, 'genre')) m.genre = updates.genre;
        if (Object.prototype.hasOwnProperty.call(updates, 'description')) m.description = updates.description;
        if (Object.prototype.hasOwnProperty.call(updates, 'poster_url')) m.poster_url = updates.poster_url;
        if (Object.prototype.hasOwnProperty.call(updates, 'video_url')) m.video_url = updates.video_url;
        if (Object.prototype.hasOwnProperty.call(updates, 'release_year')) m.release_year = updates.release_year;
        if (Object.prototype.hasOwnProperty.call(updates, 'duration_seconds')) m.duration_seconds = updates.duration_seconds;
        if (Object.prototype.hasOwnProperty.call(updates, 'is_vertical')) m.is_vertical = !!updates.is_vertical;
        if (Object.prototype.hasOwnProperty.call(updates, 'is_vertical_manual')) m.is_vertical_manual = !!updates.is_vertical_manual;
        if (nextStatus) m.status = nextStatus;
        return m;
    }
    const manual = (typeof updates.is_vertical_manual === 'boolean') ? updates.is_vertical_manual : null;
    const vertical = (manual === true) ? true : ((typeof updates.is_vertical === 'boolean') ? updates.is_vertical : null);
    const { rows } = await pool.query(
        `update movies
         set title = coalesce($3, title),
             genre = $4,
             description = $5,
             poster_url = $6,
             video_url = coalesce($7, video_url),
             release_year = $8,
             duration_seconds = coalesce($9, duration_seconds),
             status = coalesce($10, status),
             is_vertical = coalesce($11, is_vertical),
             is_vertical_manual = coalesce($12, is_vertical_manual)
         where id = $1 and creator_pi_uid = $2 and status = 'published'
         returning *`,
        [
            movieId,
            piUid,
            updates.title || null,
            updates.genre || null,
            updates.description || null,
            updates.poster_url || null,
            updates.video_url || null,
            updates.release_year || null,
            Number.isFinite(Number(updates.duration_seconds)) && Number(updates.duration_seconds) > 0 ? Number(updates.duration_seconds) : null,
            nextStatus,
            vertical,
            manual
        ]
    );
    return rows[0] || null;
}

async function updateMoviePosterUrlSystem(movieId, posterUrl) {
    if (!hasDb) {
        const m = (memory.movies || []).find((x) => x.id === movieId);
        if (!m) return null;
        m.poster_url = posterUrl;
        return m;
    }
    const { rows } = await pool.query(
        `update movies set poster_url = $2 where id = $1 returning *`,
        [movieId, posterUrl || null]
    );
    return rows[0] || null;
}

async function listHiddenMoviesWithSupabasePoster() {
    if (!hasDb) {
        return (memory.movies || []).filter((m) => m && (m.status === 'hidden' || m.status === 'rejected') && m.poster_url);
    }
    const { rows } = await pool.query(
        `select id, poster_url, creator_pi_uid, status from movies where status in ('hidden', 'rejected') and poster_url is not null and poster_url <> ''`
    );
    return rows;
}
async function setMovieVertical(movieId, isVertical, options) {
    await ensureMovieColumns();
    const forceManual = options && options.manual === true;
    if (!hasDb) {
        const m = (memory.movies || []).find((x) => x.id === movieId);
        if (m) {
            if (forceManual) { m.is_vertical = true; m.is_vertical_manual = true; }
            else if (!m.is_vertical_manual) { m.is_vertical = !!isVertical; }
        }
        return m || null;
    }
    if (forceManual) {
        const { rows } = await pool.query(
            `update movies set is_vertical = true, is_vertical_manual = true where id = $1 returning *`,
            [movieId]
        );
        return rows[0] || null;
    }
    const { rows } = await pool.query(
        `update movies set is_vertical = $2 where id = $1 and coalesce(is_vertical_manual,false)=false returning *`,
        [movieId, !!isVertical]
    );
    return rows[0] || null;
}

async function clearMovieLocalMediaUrls(movieId, fields) {
    if (!hasDb) {
        const m = (memory.movies || []).find((x) => x.id === movieId);
        if (!m) return null;
        if (fields && fields.poster_url === null) m.poster_url = null;
        if (fields && fields.trailer_url === null) m.trailer_url = null;
        if (fields && fields.video_url === null) m.video_url = null;
        return m;
    }
    const sets = [];
    const values = [movieId];
    if (fields && fields.poster_url === null) { values.push(null); sets.push(`poster_url = ${values.length}`); }
    if (fields && fields.trailer_url === null) { values.push(null); sets.push(`trailer_url = ${values.length}`); }
    if (fields && fields.video_url === null) { values.push(null); sets.push(`video_url = ${values.length}`); }
    if (!sets.length) return null;
    const { rows } = await pool.query(
        `update movies set ${sets.join(', ')} where id = $1 returning *`,
        values
    );
    return rows[0] || null;
}

async function listMoviesByCreator(piUid) {
    if (!hasDb || !piUid) return [];

    const { rows } = await pool.query(
        `select ${MOVIE_COLUMNS}
         from movies
         where creator_pi_uid = $1
           and status = 'published'
         order by created_at asc`,
        [piUid]
    );

    return rows;
}

async function hideMovieForCreator(movieId, piUid) {
    if (!hasDb) {
        const m = (memory.movies || []).find((x) => x.id === movieId && x.creator_pi_uid === piUid);
        if (!m || m.status !== 'published') return { hidden: false };
        m.status = 'hidden';
        return { hidden: true };
    }

    const { rowCount } = await pool.query(
        `update movies
         set status = 'hidden'
         where id = $1 and creator_pi_uid = $2 and status = 'published'`,
        [movieId, piUid]
    );
    return { hidden: rowCount > 0 };
}

async function getSubscription(piUid) {
    if (!piUid) return { active: false, endsAt: null };

    if (hasDb) {
        const { rows } = await pool.query(
            `select ends_at
             from subscriptions
             where pi_uid = $1 and ends_at > now()
             order by ends_at desc
             limit 1`,
            [piUid]
        );

        return rows[0]
            ? { active: true, endsAt: rows[0].ends_at }
            : { active: false, endsAt: null };
    }

    const endsAt = memory.subscriptions.get(piUid) || null;
    const active = Boolean(endsAt && new Date(endsAt) > new Date());
    return { active, endsAt: active ? endsAt : null };
}

async function isSubscribed(piUid) {
    const subscription = await getSubscription(piUid);
    return subscription.active;
}

// Abonelik süresi eski kayıtlarda yok; şema güvenli şekilde çalışma anında güncellenir.
let subscriptionsSchemaPromise = null;
function ensureSubscriptionsSchema() {
    if (!hasDb) return Promise.resolve();
    if (!subscriptionsSchemaPromise) {
        subscriptionsSchemaPromise = pool.query(
            "alter table subscriptions add column if not exists duration_days integer"
        ).catch((error) => {
            subscriptionsSchemaPromise = null;
            throw error;
        });
    }
    return subscriptionsSchemaPromise;
}

async function activateSubscription(piUid, paymentId, amount, days) {
    if (!piUid) throw new Error("Abonelik için kullanıcı gerekli.");
    const durationDays = Number(days) > 0 ? Number(days) : SUBSCRIPTION_DAYS;

    if (hasDb) {
        await ensureSubscriptionsSchema();
        const { rows } = await pool.query(
            `insert into subscriptions (pi_uid, starts_at, ends_at, amount, payment_id, duration_days)
             values (
                $1,
                now(),
                greatest(
                    now(),
                    coalesce(
                        (select max(ends_at) from subscriptions
                         where pi_uid = $1 and ends_at > now()),
                        now()
                    )
                ) + make_interval(days => $4),
                $2,
                $3,
                $4
             )
             returning ends_at`,
            [piUid, amount, paymentId || null, durationDays]
        );

        return rows[0].ends_at;
    }

    const now = new Date();
    const previous = memory.subscriptions.get(piUid);
    const base =
        previous && new Date(previous) > now ? new Date(previous) : now;
    const endsAt = new Date(
        base.getTime() + durationDays * 24 * 60 * 60 * 1000
    );
    memory.subscriptions.set(piUid, endsAt.toISOString());
    return endsAt.toISOString();
}

async function recordPayment(paymentId, piUid, amount, status, txid) {
    if (hasDb) {
        await pool.query(
            `insert into payments (payment_id, pi_uid, amount, status, txid, completed_at)
             values ($1, $2, $3, $4, $5, case when $4 = 'completed' then now() else null end)
             on conflict (payment_id) do update set
                status = excluded.status,
                txid = coalesce(excluded.txid, payments.txid),
                completed_at = coalesce(excluded.completed_at, payments.completed_at)`,
            [paymentId, piUid, amount, status, txid || null]
        );
        return;
    }

    memory.payments.set(paymentId, { piUid, amount, status, txid: txid || null });
}

async function listUserPayments(piUid, limit = 10) {
    if (!piUid || !hasDb) return [];
    await ensureMovieFeaturesTable().catch(() => {});

    const { rows } = await pool.query(
        `select p.payment_id, p.amount, p.status, p.txid, p.created_at, p.completed_at,
                case
                    when exists (select 1 from subscriptions s where s.payment_id = p.payment_id) then 'subscription'
                    when exists (select 1 from movie_features f where f.payment_id = p.payment_id) then 'feature'
                    else 'upload'
                end as purpose
         from payments p
         where p.pi_uid = $1
         order by p.created_at desc
         limit $2`,
        [piUid, limit]
    );

    return rows;
}

// İzlenme kaydı: aynı kullanıcı aynı filmi aynı UTC takvim ayında 1 kez sayılır.
async function getWatchInteractionBonus(movieId, piUid, durationSeconds) {
    const d = Number(durationSeconds || 0);
    // Kısa: Yorum 3, Beğeni 1, (Yıldız+Favori birlikte) 1 = 5
    // Orta: Yorum 6, Beğeni 2, Yıldız 1, Favori 1 = 10
    // Uzun: Yorum 9, Beğeni 3, Yıldız 2, Favori 1 = 15
    const commentB = d <= 180 ? 0.03 : (d <= 900 ? 0.06 : 0.09);
    const likeB    = d <= 180 ? 0.01 : (d <= 900 ? 0.02 : 0.03);
    const ratingB  = d <= 180 ? 0.01 : (d <= 900 ? 0.01 : 0.02);
    const favB     = d <= 180 ? 0.00 : (d <= 900 ? 0.01 : 0.01); // kısa: yıldız+favori birlikte tek bonus
    const pairB    = d <= 180 ? 0.01 : 0; // kısa için yıldız+favori birlikte
    let hasComment = false, hasRating = false, hasLike = false, hasFav = false;
    if (!hasDb) {
        hasComment = (memory.comments || []).some(c => c && c.movie_id === movieId && c.pi_uid === piUid && c.is_hidden !== true);
        try { hasLike = !!(memory.likes && memory.likes[movieId + '__' + piUid]); } catch(_) {}
        try { hasFav = !!(memory.favorites && memory.favorites[movieId + '__' + piUid]); } catch(_) {}
        try { hasRating = !!(memory.ratings && memory.ratings[movieId + '__' + piUid]); } catch(_) {}
    } else {
        try {
            const { rows } = await pool.query(
                `select
                    exists(select 1 from comments c where c.movie_id=$1 and c.pi_uid=$2 and coalesce(c.is_hidden,false)=false) as has_comment,
                    exists(select 1 from movie_ratings mr where mr.movie_id=$1 and mr.pi_uid=$2) as has_rating,
                    exists(select 1 from movie_likes ml where ml.movie_id=$1 and ml.pi_uid=$2) as has_like,
                    exists(select 1 from movie_favorites mf where mf.movie_id=$1 and mf.pi_uid=$2) as has_fav`,
                [movieId, piUid]
            );
            const r = rows[0] || {};
            hasComment = !!r.has_comment;
            hasRating = !!r.has_rating;
            hasLike = !!r.has_like;
            hasFav = !!r.has_fav;
        } catch (_) {}
    }
    let bonus = 0;
    if (hasComment) bonus += commentB;
    if (hasLike) bonus += likeB;
    if (d <= 180) {
        if (hasRating || hasFav) bonus += pairB; // birlikte tek bonus
    } else {
        if (hasRating) bonus += ratingB;
        if (hasFav) bonus += favB;
    }
    return { bonus, hasComment, hasRating, hasLike, hasFav };
}

function computeWatchCoeff(durationSeconds, watchedSeconds, interactionBonus = 0) {
    const d = Number(durationSeconds || 0);
    const w = Math.max(0, Number(watchedSeconds || 0));
    if (!(d > 0)) return { ratio: 0, coeff: 0, watched: Math.floor(w) };
    const ratio = Math.max(0, Math.min(1, w / d));
    const bonus = Math.max(0, Math.min(1, Number(interactionBonus || 0)));

    let baseMax = 1;
    let start = 0;
    let full = 1;
    let bonusMax = 0;
    if (d <= 180) { start = 0.70; full = 0.95; bonusMax = 0.05; }
    else if (d <= 900) { start = 0.50; full = 0.90; bonusMax = 0.10; }
    else { start = 0.40; full = 0.85; bonusMax = 0.15; }

    baseMax = 1 - bonusMax; // üst eşikte etkileşimsiz max
    let coeff = 0;
    if (ratio < start) coeff = 0;
    else if (ratio < full) coeff = ((ratio - start) / (full - start)) * baseMax;
    else coeff = Math.min(1, baseMax + bonus);

    coeff = Math.max(0, Math.min(1, coeff));
    return { ratio, coeff, watched: Math.floor(w), bonus };
}

async function getMyWatchProgress(movieId, piUid) {
    if (!hasDb || !movieId || !piUid) return { watchCoeff: 0, watchRatio: 0, watchedSeconds: 0 };
    await ensureViewWatchColumns();
    const { rows } = await pool.query(
        `select max_watched_seconds, watch_ratio_max, watch_coeff_max
         from views
         where movie_id=$1 and pi_uid=$2
           and date_trunc('month', created_at at time zone 'UTC') = date_trunc('month', now() at time zone 'UTC')
         order by created_at desc limit 1`,
        [movieId, piUid]
    );
    const r = rows[0] || {};
    return {
        watchedSeconds: Number(r.max_watched_seconds || 0),
        watchRatio: Math.max(0, Math.min(1, Number(r.watch_ratio_max || 0))),
        watchCoeff: Math.max(0, Math.min(1, Number(r.watch_coeff_max || 0))),
    };
}

async function updateWatchProgress(movieId, piUid, watchedSeconds, durationSeconds) {
    let interactionBonus = 0;
    try {
        const inter = await getWatchInteractionBonus(movieId, piUid, durationSeconds);
        interactionBonus = Number(inter.bonus || 0);
    } catch (_) {}
    const calc = computeWatchCoeff(durationSeconds, watchedSeconds, interactionBonus);
    if (!hasDb) return { ok: true, ...calc, updated: false };
    await ensureViewWatchColumns();
    let { rows } = await pool.query(
        `update views
         set max_watched_seconds = greatest(coalesce(max_watched_seconds,0), $3),
             watch_ratio_max = greatest(coalesce(watch_ratio_max,0)::real, $4::real),
             watch_coeff_max = least(1::real, greatest(coalesce(watch_coeff_max,0)::real, $5::real))
         where movie_id = $1 and pi_uid = $2
           and date_trunc('month', created_at at time zone 'UTC') = date_trunc('month', now() at time zone 'UTC')
         returning id, max_watched_seconds, watch_ratio_max, watch_coeff_max`,
        [movieId, piUid, calc.watched, calc.ratio, calc.coeff]
    );
    if (!rows.length) {
        // Bu ay kaydi yoksa once izlenme kaydini olustur, sonra katsayiyi yaz
        try { await recordView(movieId, piUid); } catch (_) {}
        const r2 = await pool.query(
            `update views
             set max_watched_seconds = greatest(coalesce(max_watched_seconds,0), $3),
                 watch_ratio_max = greatest(coalesce(watch_ratio_max,0)::real, $4::real),
                 watch_coeff_max = least(1::real, greatest(coalesce(watch_coeff_max,0)::real, $5::real))
             where movie_id = $1 and pi_uid = $2
               and date_trunc('month', created_at at time zone 'UTC') = date_trunc('month', now() at time zone 'UTC')
             returning id, max_watched_seconds, watch_ratio_max, watch_coeff_max`,
            [movieId, piUid, calc.watched, calc.ratio, calc.coeff]
        );
        rows = r2.rows || [];
    }
    return { ok: true, ...calc, updated: rows.length > 0, row: rows[0] || null };
}

async function refreshWatchCoeffForUserMovie(movieId, piUid) {
    if (!hasDb) return;
    try {
        await ensureViewWatchColumns();
        const mv = await pool.query(`select duration_seconds from movies where id=$1 limit 1`, [movieId]);
        const durationSeconds = Number(mv.rows?.[0]?.duration_seconds || 0);
        if (!(durationSeconds > 0)) return;
        const vr = await pool.query(
            `select coalesce(max_watched_seconds,0)::int as watched
             from views
             where movie_id=$1 and pi_uid=$2
               and date_trunc('month', created_at at time zone 'UTC') = date_trunc('month', now() at time zone 'UTC')
             limit 1`,
            [movieId, piUid]
        );
        if (!vr.rows.length) return;
        const watched = Number(vr.rows[0].watched || 0);
        if (!(watched > 0)) return;
        await updateWatchProgress(movieId, piUid, watched, durationSeconds);
    } catch (_) {}
}

async function recordView(movieId, piUid) {
    // Kural: aynı kullanıcı + aynı film = takvim ayında 1 kez sayılır/kazanır.
    if (!hasDb) {
        const key = `${movieId}:${piUid}:${new Date().toISOString().slice(0, 7)}`;
        if (memory.views.get(key)) return false;
        memory.views.set(key, Date.now());
        return true;
    }

    const { rows } = await pool.query(
        `insert into views (movie_id, pi_uid)
         select $1, $2
         where not exists (
             select 1 from views
             where movie_id = $1 and pi_uid = $2
               and date_trunc('month', created_at at time zone 'UTC') = date_trunc('month', now() at time zone 'UTC')
         )
         on conflict do nothing
         returning id`,
        [movieId, piUid]
    );

    return rows.length > 0;
}

async function getRevenueSnapshot() {
    if (!hasDb) {
        return { subscribers: memory.subscriptions.size, views: [], paymentPool: 0 };
    }

    const subscribers = await pool.query(
        `select count(distinct pi_uid)::int as total
         from subscriptions
         where ends_at > now()`
    );

    // Güncel dönem: içinde bulunulan takvim ayı, sınır UTC (geçmiş aylar ayrıca raporlanır)
    const views = await pool.query(
        `select movie_id, count(*)::int as views
         from views
         where created_at >= (date_trunc('month', now() at time zone 'UTC') at time zone 'UTC')
           and created_at < ((date_trunc('month', now() at time zone 'UTC') + interval '1 month') at time zone 'UTC')
         group by movie_id`
    );

    // Havuz: bu ayda kapsanan günlere göre prorata (1 Pi = 30 gün)
    const { rows: monthRow } = await pool.query(
        `select to_char(date_trunc('month', now() at time zone 'UTC'), 'YYYY-MM') as month`
    );
    const currentMonth = monthRow[0].month;
    const paymentPool = await getProratedMonthPool(currentMonth);

    return {
        subscribers: subscribers.rows[0].total,
        views: views.rows,
        paymentPool: Number(paymentPool) || 0
    };
}

// Geçmiş ayların gelir havuzları
async function listMonthlyPools() {
    if (!hasDb) return [];

    const { rows } = await pool.query(
        `select month, pool_pi
         from monthly_pools
         order by month desc
         limit 12`
    );

    return rows;
}

// Belirli bir ayın (YYYY-MM, UTC) film bazlı izlenmeleri ve kullanıcının izlenmeleri
async function getMonthViewRows(month, piUid) {
    if (!hasDb) return [];
    await ensureViewWatchColumns();

    const { rows } = await pool.query(
        `select movie_id,
                count(*)::int as views,
                count(*) filter (where pi_uid = $2)::int as my_views,
                coalesce(max(case when pi_uid = $2 then watch_coeff_max else 0 end), 0)::real as my_watch_coeff
         from views
         where created_at >= ($1::date::timestamp at time zone 'UTC')
           and created_at < (($1::date + interval '1 month')::timestamp at time zone 'UTC')
         group by movie_id`,
        [month + "-01", piUid || ""]
    );

    return rows;
}

// Film yorumları (üst ve alt yorumlar parent_id ile zincirli)
async function listComments(movieId) {
    if (!hasDb) return [];

    const { rows } = await pool.query(
        `select c.id, c.movie_id, c.pi_uid, c.parent_id, c.content, c.created_at,
                coalesce(u.username, c.pi_uid) as username,
                u.avatar_url
         from comments c
         left join users u on u.pi_uid = c.pi_uid
         where c.movie_id = $1
         order by c.created_at asc`,
        [movieId]
    );

    return rows;
}

async function createComment(movieId, piUid, content, parentId) {
    if (!hasDb) return null;

    const { rows } = await pool.query(
        `insert into comments (movie_id, pi_uid, parent_id, content)
         values ($1, $2, $3, $4)
         returning id, movie_id, pi_uid, parent_id, content, created_at`,
        [movieId, piUid, parentId || null, content]
    );

    try { await refreshWatchCoeffForUserMovie(movieId, piUid); } catch (_) {}
    return rows[0] || null;
}

// Film beğenisi toggle: beğendiysen beğeni kalıcı silinir, beğenmediysen eklenir.
async function toggleMovieLike(movieId, piUid) {
    if (!hasDb) return false;

    const existing = await pool.query(
        `select 1 from movie_likes
         where movie_id = $1 and pi_uid = $2
         limit 1`,
        [movieId, piUid]
    );

    if (existing.rows.length) {
        await pool.query(
            `delete from movie_likes
             where movie_id = $1 and pi_uid = $2`,
            [movieId, piUid]
        );
        try { await refreshWatchCoeffForUserMovie(movieId, piUid); } catch (_) {}
        return false;
    }

    await pool.query(
        `insert into movie_likes (movie_id, pi_uid)
         values ($1, $2)`,
        [movieId, piUid]
    );

    try { await refreshWatchCoeffForUserMovie(movieId, piUid); } catch (_) {}
    return true;
}

async function isMovieLiked(movieId, piUid) {
    if (!hasDb || !piUid) return false;

    const { rows } = await pool.query(
        `select 1 from movie_likes
         where movie_id = $1 and pi_uid = $2
         limit 1`,
        [movieId, piUid]
    );

    return rows.length > 0;
}

async function listLikedMovieIds(piUid) {
    if (!hasDb || !piUid) return [];

    const { rows } = await pool.query(
        `select movie_id from movie_likes where pi_uid = $1`,
        [piUid]
    );

    return rows.map((r) => r.movie_id);
}

async function toggleMovieFavorite(movieId, piUid) {
    if (!hasDb) {
        return { favorited: false };
    }

    const { rows } = await pool.query(
        `select 1 from movie_favorites
         where movie_id = $1 and pi_uid = $2
         limit 1`,
        [movieId, piUid]
    );

    if (rows.length > 0) {
        await pool.query(
            `delete from movie_favorites
             where movie_id = $1 and pi_uid = $2`,
            [movieId, piUid]
        );
        try { await refreshWatchCoeffForUserMovie(movieId, piUid); } catch (_) {}
        return { favorited: false };
    }

    await pool.query(
        `insert into movie_favorites (movie_id, pi_uid)
         values ($1, $2)
         on conflict do nothing`,
        [movieId, piUid]
    );

    try { await refreshWatchCoeffForUserMovie(movieId, piUid); } catch (_) {}
    return { favorited: true };
}

async function listFavoritedMovieIds(piUid) {
    if (!hasDb || !piUid) return [];

    const { rows } = await pool.query(
        `select movie_id from movie_favorites where pi_uid = $1`,
        [piUid]
    );

    return rows.map((r) => r.movie_id);
}

async function setMovieRating(movieId, piUid, rating) {
    if (!hasDb) return { rating };

    await pool.query(
        `insert into movie_ratings (movie_id, pi_uid, rating, updated_at)
         values ($1, $2, $3, now())
         on conflict (movie_id, pi_uid)
         do update set rating = excluded.rating, updated_at = now()`,
        [movieId, piUid, rating]
    );

    try { await refreshWatchCoeffForUserMovie(movieId, piUid); } catch (_) {}
    return { rating };
}

async function getMovieRatingSummary(movieId, piUid) {
    if (!hasDb) return { avg_rating: 0, rating_count: 0, my_rating: null };

    const { rows } = await pool.query(
        `select
            coalesce(avg(rating)::numeric(10,2),0) as avg_rating,
            count(*)::int as rating_count,
            max(case when pi_uid = $2 then rating end) as my_rating
         from movie_ratings
         where movie_id = $1`,
        [movieId, piUid || null]
    );

    const r = rows[0] || {};
    return {
        avg_rating: Number(r.avg_rating || 0),
        rating_count: Number(r.rating_count || 0),
        my_rating: r.my_rating == null ? null : Number(r.my_rating)
    };
}

async function deleteComment(commentId, piUid) {
    if (!hasDb) return { deleted: false };

    const { rowCount } = await pool.query(
        `delete from comments where id = $1 and pi_uid = $2`,
        [commentId, piUid]
    );

    return { deleted: rowCount > 0 };
}

async function reportComment(commentId, reporterPiUid, reason) {
    if (!hasDb) return { reported: false };

    try {
        await pool.query(
            `insert into comment_reports (comment_id, reporter_pi_uid, reason)
             values ($1, $2, $3)
             on conflict (comment_id, reporter_pi_uid) do nothing`,
            [commentId, reporterPiUid, reason || null]
        );
    } catch (error) {
        // Eski şemada unique index yoksa normal insert'e düş.
        await pool.query(
            `insert into comment_reports (comment_id, reporter_pi_uid, reason)
             values ($1, $2, $3)`,
            [commentId, reporterPiUid, reason || null]
        );
    }

    return { reported: true };
}

async function listCommentReports(limit = 100) {
    if (!hasDb) return [];
    const { rows } = await pool.query(
        `select r.id as report_id, r.comment_id, r.reporter_pi_uid, r.reason, r.created_at as reported_at,
                c.content as comment_content, c.pi_uid as comment_pi_uid, c.movie_id,
                m.title as movie_title,
                cu.username as comment_username,
                ru.username as reporter_username
         from comment_reports r
         left join comments c on c.id = r.comment_id
         left join movies m on m.id = c.movie_id
         left join users cu on cu.pi_uid = c.pi_uid
         left join users ru on ru.pi_uid = r.reporter_pi_uid
         order by r.created_at desc
         limit $1`,
        [limit]
    );
    return rows;
}

async function deleteCommentByIdAdmin(commentId) {
    if (!hasDb) return { deleted: false };
    const { rowCount } = await pool.query('delete from comments where id = $1', [commentId]);
    // raporları da temizle
    await pool.query('delete from comment_reports where comment_id = $1', [commentId]);
    return { deleted: rowCount > 0 };
}

async function resolveCommentReport(reportId) {
    if (!hasDb) return { deleted: false };
    const { rowCount } = await pool.query('delete from comment_reports where id = $1', [reportId]);
    return { deleted: rowCount > 0 };
}

async function getCommentById(commentId) {
    if (!hasDb) return null;
    const { rows } = await pool.query(
        `select id, movie_id, pi_uid, parent_id, content, created_at from comments where id = $1 limit 1`,
        [commentId]
    );
    return rows[0] || null;
}

async function getAdminEarningsSummary() {
    if (!hasDb) {
        return {
            dailyEarnings: 0, monthlyEarnings: 0, totalEarnings: 0,
            dailyCount: 0, monthlyCount: 0, totalCount: 0,
            monthlySeries: [],
            breakdown: {
                subscriptionFeeDaily: 0, subscriptionFeeMonthly: 0, subscriptionFeeTotal: 0,
                uploadFeeDaily: 0, uploadFeeMonthly: 0, uploadFeeTotal: 0,
                featureFeeDaily: 0, featureFeeMonthly: 0, featureFeeTotal: 0,
                subscriptionCountDaily: 0, subscriptionCountMonthly: 0, subscriptionCountTotal: 0,
                uploadCountDaily: 0, uploadCountMonthly: 0, uploadCountTotal: 0,
                featureCountDaily: 0, featureCountMonthly: 0, featureCountTotal: 0
            }
        };
    }

    // Sahip cüzdanına giren gerçek ödemeler (abonelik + yükleme + öne çıkarma)

    const { rows: monthRows } = await pool.query(
        `select to_char(date_trunc('month', now() at time zone 'UTC'), 'YYYY-MM') as month`
    );
    const currentMonth = monthRows[0]?.month;

    await ensureMovieFeaturesTable().catch(() => {});

    // Sahip cüzdanına giren gerçek ödemeler: abonelik + film yükleme + öne çıkarma
    const totalSub = await pool.query(
        `select count(*)::int as count, coalesce(sum(p.amount), 0)::float as total
         from payments p
         where p.status = 'completed'
           and exists (select 1 from subscriptions s where s.payment_id = p.payment_id)`
    );
    const totalFeature = await pool.query(
        `select count(*)::int as count, coalesce(sum(amount_pi), 0)::float as total
         from movie_features`
    );
    const monthlyFeature = await pool.query(
        `select count(*)::int as count, coalesce(sum(amount_pi), 0)::float as total
         from movie_features
         where created_at >= date_trunc('month', now() at time zone 'UTC')
           and created_at < date_trunc('month', now() at time zone 'UTC') + interval '1 month'`
    );
    const totalUpload = await pool.query(
        `select count(*)::int as count, coalesce(sum(p.amount), 0)::float as total
         from payments p
         where p.status = 'completed'
           and not exists (select 1 from subscriptions s where s.payment_id = p.payment_id)
           and not exists (select 1 from movie_features f where f.payment_id = p.payment_id)`
    );
    const monthlySub = await pool.query(
        `select count(*)::int as count, coalesce(sum(p.amount), 0)::float as total
         from payments p
         where p.status = 'completed'
           and exists (select 1 from subscriptions s where s.payment_id = p.payment_id)
           and date_trunc('month', coalesce(p.completed_at, p.created_at) at time zone 'UTC')
               = date_trunc('month', now() at time zone 'UTC')`
    );
    const monthlyUpload = await pool.query(
        `select count(*)::int as count, coalesce(sum(p.amount), 0)::float as total
         from payments p
         where p.status = 'completed'
           and not exists (select 1 from subscriptions s where s.payment_id = p.payment_id)
           and not exists (select 1 from movie_features f where f.payment_id = p.payment_id)
           and date_trunc('month', coalesce(p.completed_at, p.created_at) at time zone 'UTC')
               = date_trunc('month', now() at time zone 'UTC')`
    );

    const dailySub = await pool.query(
        `select count(*)::int as count, coalesce(sum(p.amount), 0)::float as total
         from payments p
         where p.status = 'completed'
           and exists (select 1 from subscriptions s where s.payment_id = p.payment_id)
           and date_trunc('day', coalesce(p.completed_at, p.created_at) at time zone 'UTC')
               = date_trunc('day', now() at time zone 'UTC')`
    );
    const dailyUpload = await pool.query(
        `select count(*)::int as count, coalesce(sum(p.amount), 0)::float as total
         from payments p
         where p.status = 'completed'
           and not exists (select 1 from subscriptions s where s.payment_id = p.payment_id)
           and not exists (select 1 from movie_features f where f.payment_id = p.payment_id)
           and date_trunc('day', coalesce(p.completed_at, p.created_at) at time zone 'UTC')
               = date_trunc('day', now() at time zone 'UTC')`
    );
    const dailyFeature = await pool.query(
        `select count(*)::int as count, coalesce(sum(amount_pi), 0)::float as total
         from movie_features
         where created_at >= date_trunc('day', now() at time zone 'UTC')
           and created_at < date_trunc('day', now() at time zone 'UTC') + interval '1 day'`
    );

    // İlk tamamlanan ödeme ayından bugüne (UTC)
    const { rows: firstRows } = await pool.query(
        `select to_char(date_trunc('month', min(coalesce(completed_at, created_at)) at time zone 'UTC'), 'YYYY-MM') as month
         from payments
         where status = 'completed'`
    );
    const firstMonth = firstRows[0]?.month || currentMonth;

    const { rows: monthList } = await pool.query(
        `select to_char(d, 'YYYY-MM') as month
         from generate_series(
            date_trunc('month', $1::date),
            date_trunc('month', $2::date),
            interval '1 month'
         ) d
         order by 1`,
        [firstMonth + '-01', currentMonth + '-01']
    );

    const byMonthSub = await pool.query(
        `select to_char(date_trunc('month', coalesce(p.completed_at, p.created_at) at time zone 'UTC'), 'YYYY-MM') as month,
                count(*)::int as count,
                coalesce(sum(p.amount), 0)::float as total
         from payments p
         where p.status = 'completed'
           and exists (select 1 from subscriptions s where s.payment_id = p.payment_id)
           and coalesce(p.completed_at, p.created_at) >= ($1::date::timestamp at time zone 'UTC')
         group by 1`,
        [firstMonth + '-01']
    );
    const subMap = new Map(byMonthSub.rows.map((r) => [r.month, { count: Number(r.count || 0), total: Number(r.total || 0) }]));

    const byMonthUpload = await pool.query(
        `select to_char(date_trunc('month', coalesce(p.completed_at, p.created_at) at time zone 'UTC'), 'YYYY-MM') as month,
                count(*)::int as count,
                coalesce(sum(p.amount), 0)::float as total
         from payments p
         where p.status = 'completed'
           and not exists (select 1 from subscriptions s where s.payment_id = p.payment_id)
           and not exists (select 1 from movie_features f where f.payment_id = p.payment_id)
           and coalesce(p.completed_at, p.created_at) >= ($1::date::timestamp at time zone 'UTC')
         group by 1`,
        [firstMonth + '-01']
    );
    const uploadMap = new Map(byMonthUpload.rows.map((r) => [r.month, { count: Number(r.count || 0), total: Number(r.total || 0) }]));

    const byMonthFeature = await pool.query(
        `select to_char(date_trunc('month', created_at at time zone 'UTC'), 'YYYY-MM') as month,
                count(*)::int as count,
                coalesce(sum(amount_pi), 0)::float as total
         from movie_features
         where created_at >= ($1::date::timestamp at time zone 'UTC')
         group by 1`,
        [firstMonth + '-01']
    );
    const featureMap = new Map(byMonthFeature.rows.map((r) => [r.month, { count: Number(r.count || 0), total: Number(r.total || 0) }]));

    const monthlySeries = [];
    for (const row of monthList) {
        const month = row.month;
        const subVal = subMap.has(month) ? Number(subMap.get(month).total || 0) : 0;
        const uploadVal = uploadMap.has(month) ? Number(uploadMap.get(month).total || 0) : 0;
        const featureVal = featureMap.has(month) ? Number(featureMap.get(month).total || 0) : 0;
        monthlySeries.push({
            month,
            total: Number((subVal + uploadVal + featureVal).toFixed(7)),
            subscriptionFees: Number(subVal.toFixed(7)),
            uploadFees: Number(uploadVal.toFixed(7)),
            featureFees: Number(featureVal.toFixed(7)),
            count: (subMap.has(month) ? subMap.get(month).count : 0) + (uploadMap.has(month) ? uploadMap.get(month).count : 0) + (featureMap.has(month) ? featureMap.get(month).count : 0)
        });
    }

    const subscriptionFeeMonthly = Number(Number(monthlySub.rows[0]?.total || 0).toFixed(7));
    const subscriptionFeeTotal = Number(Number(totalSub.rows[0]?.total || 0).toFixed(7));
    const subscriptionFeeDaily = Number(Number(dailySub.rows[0]?.total || 0).toFixed(7));
    const uploadFeeMonthly = Number(Number(monthlyUpload.rows[0]?.total || 0).toFixed(7));
    const uploadFeeDaily = Number(Number(dailyUpload.rows[0]?.total || 0).toFixed(7));
    const featureFeeMonthly = Number(Number(monthlyFeature.rows[0]?.total || 0).toFixed(7));
    const featureFeeDaily = Number(Number(dailyFeature.rows[0]?.total || 0).toFixed(7));
    const uploadFeeTotal = Number(Number(totalUpload.rows[0]?.total || 0).toFixed(7));
    const featureFeeTotal = Number(Number(totalFeature.rows[0]?.total || 0).toFixed(7));

    const dailyEarnings = Number((subscriptionFeeDaily + uploadFeeDaily + featureFeeDaily).toFixed(7));
    const monthlyEarnings = Number((subscriptionFeeMonthly + uploadFeeMonthly + featureFeeMonthly).toFixed(7));
    const totalEarnings = Number((subscriptionFeeTotal + uploadFeeTotal + featureFeeTotal).toFixed(7));

    return {
        totalEarnings,
        totalCount: Number(totalSub.rows[0]?.count || 0) + Number(totalUpload.rows[0]?.count || 0) + Number(totalFeature.rows[0]?.count || 0),
        monthlyEarnings,
        monthlyCount: Number(monthlySub.rows[0]?.count || 0) + Number(monthlyUpload.rows[0]?.count || 0) + Number(monthlyFeature.rows[0]?.count || 0),
        dailyEarnings,
        dailyCount: Number(dailySub.rows[0]?.count || 0) + Number(dailyUpload.rows[0]?.count || 0) + Number(dailyFeature.rows[0]?.count || 0),
        monthlySeries,
        breakdown: {
            subscriptionFeeDaily,
            subscriptionFeeMonthly,
            subscriptionFeeTotal,
            uploadFeeDaily,
            uploadFeeMonthly,
            uploadFeeTotal,
            featureFeeDaily,
            featureFeeMonthly,
            featureFeeTotal,
            subscriptionCountDaily: Number(dailySub.rows[0]?.count || 0),
            subscriptionCountMonthly: Number(monthlySub.rows[0]?.count || 0),
            subscriptionCountTotal: Number(totalSub.rows[0]?.count || 0),
            uploadCountDaily: Number(dailyUpload.rows[0]?.count || 0),
            uploadCountMonthly: Number(monthlyUpload.rows[0]?.count || 0),
            uploadCountTotal: Number(totalUpload.rows[0]?.count || 0),
            featureCountDaily: Number(dailyFeature.rows[0]?.count || 0),
            featureCountMonthly: Number(monthlyFeature.rows[0]?.count || 0),
            featureCountTotal: Number(totalFeature.rows[0]?.count || 0)
        }
    };
}

async function getAdminTopEarners(limit = 10) {
    const empty = { monthly: [], allTime: [] };
    if (!hasDb) return empty;
    const lim = Math.max(1, Math.min(50, Number(limit) || 10));

    const { rows: monthRows } = await pool.query(
        `select to_char(date_trunc('month', now() at time zone 'UTC'), 'YYYY-MM') as month`
    );
    const currentMonth = monthRows[0]?.month;
    const monthly = currentMonth ? await computeTopEarnersForMonths([currentMonth], lim) : [];
    const allTime = await computeTopEarnersAllTime(lim);
    return { month: currentMonth, monthly, allTime };
}

async function computeTopEarnersForMonths(months, limit) {
    return computeTopEarnersForMonthList(months, limit);
}

async function computeTopEarnersAllTime(limit) {
    // Collect months from monthly_pools and also current month
    const { rows: poolRows } = await pool.query(`select month, pool_pi from monthly_pools order by month desc`);
    const { rows: cur } = await pool.query(`select to_char(date_trunc('month', now() at time zone 'UTC'), 'YYYY-MM') as month`);
    const monthSet = new Set(poolRows.map(r => r.month));
    if (cur[0]?.month) monthSet.add(cur[0].month);
    const months = Array.from(monthSet);
    return computeTopEarnersForMonthList(months, limit);
}

async function computeTopEarnersForMonthList(months, limit) {
    const totals = new Map(); // pi_uid -> {pi_uid, views, watchEarnings, creatorEarnings, popularityEarnings}

    const pricing = await getPricingConfig();
    const split = revenueSplitFromPricing(pricing);
    const viewerShare = split.viewers;
    const creatorShare = split.creators;
    const platformShare = split.platform;
    const reserveShare = split.reserve;
    const top10Pct = Number(pricing.top10RewardPercent || 0) / 100;

    await ensureViewWatchColumns();
    for (const month of months) {
        const monthPool = Number(await getProratedMonthPool(month)) || 0;
        const viewersPool = monthPool * viewerShare;
        const creatorsPool = monthPool * creatorShare;
        const platformPool = monthPool * platformShare;
        const reservePool = monthPool * reserveShare;
        const start = month + '-01';

        const { rows: viewRows } = await pool.query(
            `select movie_id, pi_uid, count(*)::int as views,
                    coalesce(max(watch_coeff_max),0)::real as watch_coeff
             from views
             where created_at >= ($1::date::timestamp at time zone 'UTC')
               and created_at < (($1::date + interval '1 month')::timestamp at time zone 'UTC')
             group by movie_id, pi_uid`,
            [start]
        );

        const totalViews = viewRows.reduce((s, r) => s + Number(r.views || 0), 0);
        const movieTotals = new Map();
        for (const r of viewRows) {
            movieTotals.set(r.movie_id, (movieTotals.get(r.movie_id) || 0) + Number(r.views || 0));
        }

        const movieIds = Array.from(movieTotals.keys());
        const creatorByMovie = new Map();
        if (movieIds.length) {
            const { rows: movieOwnerRows } = await pool.query(
                `select id, creator_pi_uid from movies where id = any($1::text[])`,
                [movieIds]
            );
            for (const m of movieOwnerRows) creatorByMovie.set(m.id, m.creator_pi_uid);
        }

        // viewer earnings (from watching) - ayda film basina 1 kez (uretici kendi filminde de kazanabilir)
        if (totalViews > 0 && viewersPool > 0) {
            for (const r of viewRows) {
                const uid = r.pi_uid;
                const v = Math.min(1, Number(r.views || 0));
                const coeff = Math.max(0, Math.min(1, Number(r.watch_coeff || 0)));
                const mv = movieTotals.get(r.movie_id) || 0;
                if (!uid || v <= 0 || mv <= 0) continue;
                const movieViewerPool = viewersPool * (mv / totalViews);
                const earned = movieViewerPool * ((v * coeff) / mv);
                const rec = totals.get(uid) || { pi_uid: uid, views: 0, watchEarnings: 0, creatorEarnings: 0, popularityEarnings: 0 };
                rec.views += v;
                rec.watchEarnings += earned;
                totals.set(uid, rec);
            }

            // creator earnings (from own movies' views)
            for (const [movieId, mv] of movieTotals.entries()) {
                const creatorUid = creatorByMovie.get(movieId);
                if (!creatorUid || mv <= 0) continue;
                const earned = creatorsPool * (mv / totalViews);
                const rec = totals.get(creatorUid) || { pi_uid: creatorUid, views: 0, watchEarnings: 0, creatorEarnings: 0, popularityEarnings: 0 };
                rec.creatorEarnings += earned;
                totals.set(creatorUid, rec);
            }
        }

        // popularity earnings (Top 10, skor ağırlıklı) - K4 ile aynı mantık
        try {
            let uploadFees = 0; let featureFees = 0;
            const feat = await pool.query(`select coalesce(sum(amount_pi),0) as total from movie_features where created_at >= ($1::date::timestamp at time zone 'UTC') and created_at < (($1::date + interval '1 month')::timestamp at time zone 'UTC')`, [start]);
            featureFees = Number(feat.rows[0]?.total || 0);
            const upRaw = await pool.query(`select value from settings where key='upload_payment_uses' limit 1`);
            const map = upRaw.rows[0] ? JSON.parse(upRaw.rows[0].value) : {};
            const ids = Object.keys(map || {});
            if (ids.length) {
                const up = await pool.query(`select coalesce(sum(amount),0) as total from payments where status='completed' and payment_id = any($1::text[]) and created_at >= ($2::date::timestamp at time zone 'UTC') and created_at < (($2::date + interval '1 month')::timestamp at time zone 'UTC')`, [ids, start]);
                uploadFees = Number(up.rows[0]?.total || 0);
            }
            const ownerPool = platformPool + reservePool + uploadFees + featureFees;
            const popularityPool = ownerPool * top10Pct;
            if (popularityPool > 0) {
                const { rows: scoreRows } = await pool.query(
                    `select m.id, m.creator_pi_uid,
                        (coalesce((select count(*) from views vw where vw.movie_id=m.id),0)*0.40 +
                         coalesce((select count(*) from comments c where c.movie_id=m.id),0)*0.30 +
                         coalesce((select count(*) from movie_likes ml where ml.movie_id=m.id),0)*0.20 +
                         coalesce((select count(*) from movie_favorites mf where mf.movie_id=m.id),0)*0.10 +
                         coalesce((select avg(r.rating)::numeric from movie_ratings r where r.movie_id=m.id),0)*0.50)::numeric as score
                     from movies m
                     where coalesce(m.status,'') <> 'deleted'
                     order by score desc, m.id asc
                     limit 10`
                );
                const top = (scoreRows || []).filter(r => Number(r.score || 0) > 0).slice(0, 10);
                const scoreSum = top.reduce((s, r) => s + Number(r.score || 0), 0);
                if (scoreSum > 0) {
                    for (const item of top) {
                        const uid = item.creator_pi_uid;
                        if (!uid) continue;
                        const earned = popularityPool * (Number(item.score || 0) / scoreSum);
                        const rec = totals.get(uid) || { pi_uid: uid, views: 0, watchEarnings: 0, creatorEarnings: 0, popularityEarnings: 0 };
                        rec.popularityEarnings += earned;
                        totals.set(uid, rec);
                    }
                }
            }
        } catch (e) {
            console.error('gainers popularity calc error:', month, e && e.message ? e.message : e);
        }
    }

    // Uploader list: include all users who have published movies
    const { rows: uploadRows } = await pool.query(
        `select creator_pi_uid as pi_uid, count(*)::int as uploads
         from movies
         where status = 'published' and creator_pi_uid is not null and creator_pi_uid <> ''
         group by creator_pi_uid`
    );
    const uploadCountByUid = new Map();
    for (const r of uploadRows) {
        uploadCountByUid.set(r.pi_uid, Number(r.uploads || 0));
        if (!totals.has(r.pi_uid)) {
            totals.set(r.pi_uid, { pi_uid: r.pi_uid, views: 0, watchEarnings: 0, creatorEarnings: 0, popularityEarnings: 0 });
        }
    }

    // Yükleyici olmayan ama kazancı olan kullanıcıları da listede tut (eski liste kaybolmasın)

    const list = Array.from(totals.values());
    const uids = list.map(x => x.pi_uid);
    let nameByUid = new Map();
    if (uids.length) {
        const { rows: users } = await pool.query(`select pi_uid, username from users where pi_uid = any($1::text[])`, [uids]);
        for (const u of users) nameByUid.set(u.pi_uid, u.username || u.pi_uid);
    }
    for (const item of list) {
        item.username = nameByUid.get(item.pi_uid) || item.pi_uid;
        item.earnings = Number(item.watchEarnings || 0) + Number(item.creatorEarnings || 0) + Number(item.popularityEarnings || 0);
    }
    list.sort((a,b) => b.earnings - a.earnings || b.views - a.views || (uploadCountByUid.get(b.pi_uid)||0) - (uploadCountByUid.get(a.pi_uid)||0));
    return list.slice(0, limit).map(x => ({
        username: x.username,
        views: Number(x.views || 0),
        uploads: Number(uploadCountByUid.get(x.pi_uid) || 0),
        earningsPi: Number(Number(x.earnings || 0).toFixed(7))
    }));
}

async function createNotification(piUid, type, title, body, data) {
    if (!hasDb || !piUid) return null;
    const { rows } = await pool.query(
        `insert into notifications (pi_uid, type, title, body, data)
         values ($1,$2,$3,$4,$5)
         returning id, pi_uid, type, title, body, data, read_at, created_at`,
        [piUid, type, title, body || null, data ? JSON.stringify(data) : null]
    );
    return rows[0] || null;
}

async function listNotifications(piUid, limit = 30) {
    if (!hasDb || !piUid) return [];
    const { rows } = await pool.query(
        `select id, type, title, body, data, read_at, created_at
         from notifications
         where pi_uid = $1
         order by created_at desc
         limit $2`,
        [piUid, limit]
    );
    return rows;
}

async function getUnreadNotificationCount(piUid) {
    if (!hasDb || !piUid) return 0;
    const { rows } = await pool.query(
        `select count(*)::int as count from notifications where pi_uid = $1 and read_at is null`,
        [piUid]
    );
    return Number(rows[0]?.count || 0);
}

async function markNotificationRead(piUid, id) {
    if (!hasDb || !piUid) return { updated: false };
    const { rowCount } = await pool.query(
        `update notifications set read_at = now() where id = $1 and pi_uid = $2 and read_at is null`,
        [id, piUid]
    );
    return { updated: rowCount > 0 };
}

async function markAllNotificationsRead(piUid) {
    if (!hasDb || !piUid) return { updated: 0 };
    const { rowCount } = await pool.query(
        `update notifications set read_at = now() where pi_uid = $1 and read_at is null`,
        [piUid]
    );
    return { updated: rowCount };
}

async function getUserByUsername(username) {
    if (!hasDb) {
        for (const [uid, user] of memory.users.entries()) {
            if (user && user.username === username) return Object.assign({ pi_uid: uid }, user);
        }
        return null;
    }
    const { rows } = await pool.query(
        `select pi_uid, username, created_at, avatar_url from users where username = $1 limit 1`,
        [username]
    );
    return rows[0] || null;
}

async function getUserByPiUid(piUid) {
    if (!hasDb || !piUid) return null;
    try {
        const { rows } = await pool.query(
            `select pi_uid, username, language, avatar_url, payout_wallet, last_seen_at
             from users where pi_uid = $1 limit 1`,
            [piUid]
        );
        return rows[0] || null;
    } catch (e) {
        const { rows } = await pool.query(
            `select pi_uid, username from users where pi_uid = $1 limit 1`,
            [piUid]
        );
        return rows[0] || null;
    }
}

async function getUserByUsernameInsensitive(username) {
    const target = String(username || '').trim().toLowerCase();
    if (!target) return null;
    if (!hasDb) {
        for (const [uid, user] of memory.users.entries()) {
            if (user && String(user.username || '').toLowerCase() === target) {
                return Object.assign({ pi_uid: uid }, user);
            }
        }
        return null;
    }
    const { rows } = await pool.query(
        `select pi_uid, username, created_at from users where lower(username) = $1 limit 1`,
        [target]
    );
    return rows[0] || null;
}

async function getUserAvatar(piUid) {
    if (!hasDb || !piUid) return null;
    const { rows } = await pool.query('select avatar_url from users where pi_uid = $1 limit 1', [piUid]);
    return rows[0]?.avatar_url || null;
}

async function updateUserAvatar(piUid, avatarUrl) {
    if (!hasDb || !piUid) return { ok: false };
    await pool.query('update users set avatar_url = $2 where pi_uid = $1', [piUid, avatarUrl || null]);
    return { ok: true };
}

async function ensureUserPayoutWalletColumn() {
    if (!hasDb) return;
    try {
        await pool.query("alter table users add column if not exists payout_wallet text");
    } catch (_) {}
}

let _ensureMovieColumnsDone = false;
async function ensureMovieColumns() {
    if (!hasDb || _ensureMovieColumnsDone) return;
    try {
        await pool.query("alter table movies add column if not exists is_vertical boolean default false");
        await pool.query("alter table movies add column if not exists is_vertical_manual boolean default false");
        _ensureMovieColumnsDone = true;
    } catch (_) {}
}

async function ensureViewWatchColumns() {
    if (!hasDb) return;
    try {
        await pool.query("alter table views add column if not exists max_watched_seconds integer not null default 0");
        await pool.query("alter table views add column if not exists watch_ratio_max real not null default 0");
        await pool.query("alter table views add column if not exists watch_coeff_max real not null default 0");
    } catch (_) {}
}

async function getUserPayoutWallet(piUid) {
    if (!hasDb || !piUid) return null;
    try {
        const { rows } = await pool.query('select payout_wallet from users where pi_uid = $1 limit 1', [piUid]);
        return rows[0]?.payout_wallet || null;
    } catch (e) {
        await ensureUserPayoutWalletColumn();
        return null;
    }
}

async function setUserPayoutWallet(piUid, wallet) {
    if (!hasDb || !piUid) return { ok: false };
    const raw = String(wallet || '').trim().toUpperCase().replace(/[^A-Z2-7]/g, '').slice(0, 56);
    const value = /^G[A-Z2-7]{55}$/.test(raw) ? raw : null;
    try {
        await pool.query('update users set payout_wallet = $2 where pi_uid = $1', [piUid, value]);
        return { ok: true, payoutWallet: value };
    } catch (e) {
        await ensureUserPayoutWalletColumn();
        await pool.query('update users set payout_wallet = $2 where pi_uid = $1', [piUid, value]);
        return { ok: true, payoutWallet: value };
    }
}

async function getMovieTranslation(movieId, lang) {
    if (!hasDb || !movieId || !lang) return null;
    try {
        const { rows } = await pool.query(
            'select movie_id, lang, title, description, genre from movie_translations where movie_id = $1 and lang = $2 limit 1',
            [movieId, lang]
        );
        return rows[0] || null;
    } catch (e) {
        // tablo yoksa veya DB hatasında çeviri önbelleğini atla, film listesi çalışsın
        return null;
    }
}

async function saveMovieTranslation(movieId, lang, fields) {
    if (!hasDb || !movieId || !lang) return;
    try {
        await pool.query(
            `insert into movie_translations (movie_id, lang, title, description, genre)
             values ($1,$2,$3,$4,$5)
             on conflict (movie_id, lang) do update set
               title = excluded.title,
               description = excluded.description,
               genre = excluded.genre`,
            [movieId, lang, fields.title || null, fields.description || null, fields.genre || null]
        );
    } catch (e) {
        // çeviri önbelleği kaydedilemezse sessiz geç
    }
}

async function clearMovieTranslations(movieId) {
    if (!hasDb || !movieId) return;
    try {
        await pool.query('delete from movie_translations where movie_id = $1', [movieId]);
    } catch (e) {
        // sessiz geç
    }
}

async function listUserFavorites(piUid, limit = 50) {
    if (!hasDb || !piUid) return [];

    const { rows } = await pool.query(
        `select f.movie_id, f.created_at as favorited_at, m.title, m.poster_url
         from movie_favorites f
         left join movies m on m.id = f.movie_id
         where f.pi_uid = $1
         order by f.created_at desc
         limit $2`,
        [piUid, limit]
    );

    return rows;
}

function monthBoundsUtc(month) {
    // month: YYYY-MM
    const start = new Date(Date.UTC(Number(month.slice(0,4)), Number(month.slice(5,7)) - 1, 1, 0, 0, 0, 0));
    const end = new Date(Date.UTC(Number(month.slice(0,4)), Number(month.slice(5,7)), 1, 0, 0, 0, 0));
    return { start, end };
}

function proratedPoolForMonth(subscriptionRows, month, subscriptionDays, subscriptionPrice) {
    const { start, end } = monthBoundsUtc(month);
    const dayMs = 24 * 60 * 60 * 1000;
    let total = 0;

    for (const row of subscriptionRows) {
        const blockEnd = new Date(row.ends_at);
        if (isNaN(blockEnd.getTime())) continue;

        // Her abonelik kaydı, bitiş tarihinden geriye doğru kendi süresi kadar bir blok temsil eder.
        // Yeni kayıtlarda duration_days ve gerçek ödenen amount kullanılır; eski kayıtlar için varsayılanlar.
        const durationDays = Number(row.duration_days) > 0 ? Number(row.duration_days) : subscriptionDays;
        const paidAmount = Number(row.amount);
        const totalAmount = Number.isFinite(paidAmount) && paidAmount > 0
            ? paidAmount
            : subscriptionPrice * (durationDays / subscriptionDays);
        const dailyRate = totalAmount / durationDays;
        const blockStart = new Date(blockEnd.getTime() - durationDays * dayMs);

        const overlapStart = blockStart > start ? blockStart : start;
        const overlapEnd = blockEnd < end ? blockEnd : end;
        const overlapDays = Math.max(0, (overlapEnd.getTime() - overlapStart.getTime()) / dayMs);
        if (overlapDays <= 0) continue;

        total += overlapDays * dailyRate;
    }

    return total;
}

async function getProratedMonthPool(month) {
    if (!hasDb) return 0;
    await ensureSubscriptionsSchema().catch(() => {});
    const { start } = monthBoundsUtc(month);
    // Bu ayla örtüşebilecek abonelik blokları (bitiş tarihi ay başından sonra olanlar)
    const { rows } = await pool.query(
        `select ends_at, starts_at, amount, duration_days
         from subscriptions
         where ends_at > $1::timestamptz`,
        [start.toISOString()]
    );
    return proratedPoolForMonth(rows, month, SUBSCRIPTION_DAYS, SUBSCRIPTION_PRICE);
}

async function recomputeMonthlyPools() {
    if (!hasDb) return;
    const { rows: poolMonths } = await pool.query(`select month from monthly_pools`);
    for (const row of poolMonths) {
        const total = await getProratedMonthPool(row.month);
        await pool.query(
            `update monthly_pools set pool_pi = $2 where month = $1`,
            [row.month, total]
        );
    }
}

// Ay kapandığında o ayın havuzunu otomatik kaydeder (UTC sınırı).
// Havuz: tamamlanan ödemelerin, kapsadığı günlere göre bu aya düşen prorata toplamı.
async function ensurePreviousMonthPool() {
    if (!hasDb) return;

    const { rows: monthRows } = await pool.query(
        `select to_char(
                    date_trunc('month', now() at time zone 'UTC') - interval '1 month',
                    'YYYY-MM'
                ) as month`
    );
    const month = monthRows[0].month;

    const { rows: existing } = await pool.query(
        "select 1 from monthly_pools where month = $1",
        [month]
    );

    if (existing.length) return;

    const total = await getProratedMonthPool(month);

    if (!(total > 0)) return;

    await pool.query(
        `insert into monthly_pools (month, pool_pi)
         values ($1, $2)
         on conflict (month) do nothing`,
        [month, total]
    );
}

// Bir kullanıcının içinde bulunulan aydaki (UTC) film bazlı izlenmeleri
async function countUserMovieViews(piUid) {
    if (!hasDb || !piUid) return [];

    const { rows } = await pool.query(
        `select movie_id, count(*)::int as views
         from views
         where pi_uid = $1
           and created_at >= (date_trunc('month', now() at time zone 'UTC') at time zone 'UTC')
           and created_at < ((date_trunc('month', now() at time zone 'UTC') + interval '1 month') at time zone 'UTC')
         group by movie_id`,
        [piUid]
    );

    return rows;
}

async function listUserWatchHistory(piUid, limit = 50) {
    if (!hasDb || !piUid) return [];
    await ensureViewWatchColumns();

    const { rows } = await pool.query(
        `select v.movie_id,
                max(v.created_at) as last_watched_at,
                count(*)::int as watch_count,
                coalesce(max(v.watch_coeff_max),0)::real as watch_coeff,
                m.title,
                m.poster_url
         from views v
         left join movies m on m.id = v.movie_id
         where v.pi_uid = $1
           and v.created_at >= date_trunc('month', now() at time zone 'UTC')
           and v.created_at < date_trunc('month', now() at time zone 'UTC') + interval '1 month'
         group by v.movie_id, m.title, m.poster_url
         order by max(v.created_at) desc
         limit $2`,
        [piUid, limit]
    );

    return rows;
}

// Tarife: abonelik fiyatı/süresi, yükleme ücreti ve havuz dağılımı. settings tablosunda 'pricing_config' JSON olarak tutulur.
const DEFAULT_PRICING = {
    subscriptionPrice: SUBSCRIPTION_PRICE,
    subscriptionDays: SUBSCRIPTION_DAYS,
    uploadFee: 0.25,
    featureFee: 0.1,
    top10RewardPercent: 5,
    minPayoutPi: 0.01,
    viewerShare: 40,
    creatorShare: 20,
    platformShare: 25,
    reserveShare: 15
};

function normalizePricing(raw) {
    const data = Object.assign({}, DEFAULT_PRICING, raw && typeof raw === 'object' ? raw : {});
    const subscriptionPrice = Number(data.subscriptionPrice);
    const subscriptionDays = Number(data.subscriptionDays);
    const uploadFee = Number(data.uploadFee);
    const featureFee = Number(data.featureFee);
    const top10RewardPercent = Number(data.top10RewardPercent);
    const minPayoutPi = Number(data.minPayoutPi);
    let viewerShare = Number(data.viewerShare);
    let creatorShare = Number(data.creatorShare);
    let platformShare = Number(data.platformShare);
    let reserveShare = Number(data.reserveShare);

    const shares = [viewerShare, creatorShare, platformShare, reserveShare];
    const sharesValid = shares.every((n) => Number.isFinite(n) && n >= 0);
    const sum = shares.reduce((a, b) => a + b, 0);
    if (!sharesValid || Math.abs(sum - 100) > 0.001) {
        viewerShare = DEFAULT_PRICING.viewerShare;
        creatorShare = DEFAULT_PRICING.creatorShare;
        platformShare = DEFAULT_PRICING.platformShare;
        reserveShare = DEFAULT_PRICING.reserveShare;
    }

    return {
        subscriptionPrice: Number.isFinite(subscriptionPrice) && subscriptionPrice > 0 ? subscriptionPrice : DEFAULT_PRICING.subscriptionPrice,
        subscriptionDays: Number.isFinite(subscriptionDays) && subscriptionDays > 0 ? Math.round(subscriptionDays) : DEFAULT_PRICING.subscriptionDays,
        uploadFee: Number.isFinite(uploadFee) && uploadFee >= 0 ? uploadFee : DEFAULT_PRICING.uploadFee,
        featureFee: Number.isFinite(featureFee) && featureFee >= 0 ? featureFee : DEFAULT_PRICING.featureFee,
        top10RewardPercent: Number.isFinite(top10RewardPercent) && top10RewardPercent >= 0 && top10RewardPercent <= 100 ? top10RewardPercent : DEFAULT_PRICING.top10RewardPercent,
        minPayoutPi: Number.isFinite(minPayoutPi) && minPayoutPi >= 0 ? minPayoutPi : DEFAULT_PRICING.minPayoutPi,
        viewerShare,
        creatorShare,
        platformShare,
        reserveShare
    };
}

function revenueSplitFromPricing(pricing) {
    const p = normalizePricing(pricing);
    return {
        viewers: p.viewerShare / 100,
        creators: p.creatorShare / 100,
        platform: p.platformShare / 100,
        reserve: p.reserveShare / 100
    };
}

async function getPricingConfig() {
    const rawValue = await getSetting('pricing_config');
    if (!rawValue) return Object.assign({}, DEFAULT_PRICING);
    try {
        return normalizePricing(JSON.parse(rawValue));
    } catch (error) {
        return Object.assign({}, DEFAULT_PRICING);
    }
}

async function setPricingConfig(pricing) {
    const normalized = normalizePricing(pricing);
    await setSetting('pricing_config', JSON.stringify(normalized));
    return normalized;
}

async function getSetting(key) {
    if (!hasDb) return null;

    const { rows } = await pool.query(
        `select value from settings where key = $1 limit 1`,
        [key]
    );

    return rows[0] ? rows[0].value : null;
}

async function setSetting(key, value) {
    if (!hasDb) return;

    await pool.query(
        `insert into settings (key, value, updated_at)
         values ($1, $2, now())
         on conflict (key) do update set value = excluded.value, updated_at = now()`,
        [key, value]
    );
}

async function getPaymentRecord(paymentId) {    if (hasDb) {
        const { rows } = await pool.query(
            `select payment_id, pi_uid, amount, status, txid
             from payments
             where payment_id = $1
             limit 1`,
            [paymentId]
        );
        return rows[0] || null;
    }

    return memory.payments.get(paymentId) || null;
}

async function upsertUser(piUid, username) {
    if (!piUid || !username) return;

    if (hasDb) {
        await pool.query(
            `insert into users (pi_uid, username)
             values ($1, $2)
             on conflict (pi_uid) do update set username = excluded.username`,
            [piUid, username]
        );
        return;
    }

    memory.users.set(piUid, username);
}

async function getUserLanguage(piUid) {
    if (!piUid) return null;

    if (hasDb) {
        const { rows } = await pool.query(
            "select language from users where pi_uid = $1 limit 1",
            [piUid]
        );
        return rows[0] ? rows[0].language : null;
    }

    return memory.languages.get(piUid) || null;
}

async function setUserLanguage(piUid, language) {
    if (!piUid || !language) return;

    if (hasDb) {
        await pool.query(
            "update users set language = $2 where pi_uid = $1",
            [piUid, language]
        );
        return;
    }

    memory.languages.set(piUid, language);
}

async function getUserSettings(piUid) {
    const defaults = { rewatchWatchedThisMonth: false, handPreference: 'left' };
    if (!piUid) return defaults;
    if (hasDb) {
        try {
            const { rows } = await pool.query(
                "select rewatch_watched_this_month, hand_preference from users where pi_uid = $1 limit 1",
                [piUid]
            );
            const r = rows[0] || {};
            return {
                rewatchWatchedThisMonth: Boolean(r.rewatch_watched_this_month),
                handPreference: (r.hand_preference === 'right' ? 'right' : 'left')
            };
        } catch (e) {
            return defaults;
        }
    }
    const m = memory.userSettings && memory.userSettings.get(piUid);
    return m ? { ...defaults, ...m } : defaults;
}

async function setUserSettings(piUid, patch) {
    if (!piUid || !patch || typeof patch !== 'object') return { ok: false };
    const next = {};
    if (Object.prototype.hasOwnProperty.call(patch, 'rewatchWatchedThisMonth')) {
        next.rewatchWatchedThisMonth = Boolean(patch.rewatchWatchedThisMonth);
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'handPreference')) {
        next.handPreference = patch.handPreference === 'right' ? 'right' : 'left';
    }
    if (!Object.keys(next).length) return { ok: true };

    if (hasDb) {
        const fields = [];
        const values = [piUid];
        let i = 2;
        if (Object.prototype.hasOwnProperty.call(next, 'rewatchWatchedThisMonth')) {
            fields.push('rewatch_watched_this_month = $' + i++);
            values.push(next.rewatchWatchedThisMonth);
        }
        if (Object.prototype.hasOwnProperty.call(next, 'handPreference')) {
            fields.push('hand_preference = $' + i++);
            values.push(next.handPreference);
        }
        await pool.query('update users set ' + fields.join(', ') + ' where pi_uid = $1', values);
        return { ok: true, ...next };
    }

    if (!memory.userSettings) memory.userSettings = new Map();
    const prev = memory.userSettings.get(piUid) || { rewatchWatchedThisMonth: false, handPreference: 'left' };
    const merged = { ...prev, ...next };
    memory.userSettings.set(piUid, merged);
    return { ok: true, ...next };
}

async function touchUserLastSeen(piUid) {
    if (!hasDb || !piUid) return;
    try {
        await pool.query(
            `update users
             set last_seen_at = now()
             where pi_uid = $1
               and (last_seen_at is null or last_seen_at < now() - interval '2 minutes')`,
            [piUid]
        );
    } catch (e) {
        // kolon yoksa sessiz geç (migration sonrası düzelir)
    }
}

async function listUsersForAdmin() {
    if (!hasDb) return [];
    try {
        const { rows } = await pool.query(
            `select pi_uid, username, avatar_url, last_seen_at,
                    (last_seen_at is not null and last_seen_at > now() - interval '5 minutes') as is_online
             from users
             order by (last_seen_at is not null and last_seen_at > now() - interval '5 minutes') desc, lower(username) asc`
        );
        return rows;
    } catch (e) {
        // last_seen_at yoksa fallback
        const { rows } = await pool.query(
            `select pi_uid, username, avatar_url, null::timestamptz as last_seen_at, false as is_online
             from users order by lower(username) asc`
        );
        return rows;
    }
}

// Oturum iptali: kullanıcının token sürümü. Çıkışta artırılır; eski token geçersiz olur.
async function getTokenVersion(piUid) {
    if (!piUid) return 0;

    if (hasDb) {
        try {
            const { rows } = await pool.query(
                "select token_version from users where pi_uid = $1 limit 1",
                [piUid]
            );
            return rows[0] ? Number(rows[0].token_version) || 0 : 0;
        } catch (error) {
            // Kolon henüz eklenmemişse oturumlar çalışmaya devam etsin
            console.error("token_version okunamadı:", error.message);
            return 0;
        }
    }

    return memory.tokenVersions.get(piUid) || 0;
}

async function bumpTokenVersion(piUid) {
    if (!piUid) return 0;

    if (hasDb) {
        const { rows } = await pool.query(
            `update users set token_version = token_version + 1
             where pi_uid = $1
             returning token_version`,
            [piUid]
        );
        return rows[0] ? Number(rows[0].token_version) || 0 : 0;
    }

    const next = (memory.tokenVersions.get(piUid) || 0) + 1;
    memory.tokenVersions.set(piUid, next);
    return next;
}


// ---- İçerik Üreticisi Başvuruları ----

async function createCreatorApplication(piUid, username, message) {
    if (!hasDb || !piUid) return { ok: false, error: 'Veritabanı yok veya kullanıcı bilinmiyor.' };
    // Zaten bekleyen başvuru var mı?
    const { rows: existing } = await pool.query(
        `select id, status from creator_applications where pi_uid = $1 and status = 'pending' limit 1`,
        [piUid]
    );
    if (existing.length > 0) {
        return { ok: false, error: 'Zaten bekleyen bir başvurunuz var.' };
    }
    // Zaten onaylı mı?
    const user = await getUserByPiUid(piUid);
    if (user && user.is_creator) {
        return { ok: false, error: 'Zaten içerik üreticisisiniz.' };
    }
    const { rows } = await pool.query(
        `insert into creator_applications (pi_uid, username, message, status)
         values ($1, $2, $3, 'pending')
         returning id, pi_uid, username, message, status, created_at`,
        [piUid, username, message || null]
    );
    return { ok: true, application: rows[0] };
}

async function listCreatorApplications() {
    if (!hasDb) return [];
    const { rows } = await pool.query(
        `select ca.id, ca.pi_uid, ca.username, ca.message, ca.status, ca.admin_note,
                ca.reviewed_by, ca.reviewed_at, ca.created_at,
                u.is_creator, u.payout_wallet
         from creator_applications ca
         left join users u on u.pi_uid = ca.pi_uid
         order by ca.created_at desc`
    );
    const result = [];
    for (const row of rows) {
        let is_subscribed = false;
        if (row.pi_uid) {
            const sub = await getSubscription(row.pi_uid);
            is_subscribed = sub && sub.active === true;
        }
        result.push({
            ...row,
            is_subscribed: !!is_subscribed
        });
    }
    return result;
}

async function countPendingCreatorApplications() {
    if (!hasDb) return 0;
    const { rows } = await pool.query(
        `select count(*)::int as cnt from creator_applications where status = 'pending'`
    );
    return rows[0] ? rows[0].cnt : 0;
}

async function getLatestCreatorApplicationByUser(piUid) {
    if (!hasDb || !piUid) return null;
    const { rows } = await pool.query(
        `select id, status, admin_note, created_at, reviewed_at
         from creator_applications
         where pi_uid = $1
         order by created_at desc
         limit 1`,
        [piUid]
    );
    return rows[0] || null;
}

async function getCreatorApplication(appId) {
    if (!hasDb || !appId) return null;
    const { rows } = await pool.query(
        `select * from creator_applications where id = $1 limit 1`,
        [appId]
    );
    return rows[0] || null;
}

async function updateCreatorApplicationStatus(appId, status, adminUid, adminNote) {
    if (!hasDb || !appId) return { ok: false, error: 'Geçersiz istek.' };
    if (status !== 'approved' && status !== 'rejected') {
        return { ok: false, error: 'Geçersiz durum.' };
    }
    const app = await getCreatorApplication(appId);
    if (!app) return { ok: false, error: 'Başvuru bulunamadı.' };
    if (app.status !== 'pending') {
        return { ok: false, error: 'Bu başvuru zaten değerlendirilmiş.' };
    }
    await pool.query(
        `update creator_applications
         set status = $1, admin_note = $2, reviewed_by = $3, reviewed_at = now()
         where id = $4`,
        [status, adminNote || null, adminUid, appId]
    );
    if (status === 'approved') {
        await pool.query(`update users set is_creator = true where pi_uid = $1`, [app.pi_uid]);
        await createNotification(
            app.pi_uid,
            'creator_approved',
            'İçerik Üreticisi Başvurunuz Onaylandı',
            'İçerik üreticisi başvurunuz onaylandı. Şimdi film yükleyebilirsiniz.',
            { application_id: appId }
        );
    } else {
        await createNotification(
            app.pi_uid,
            'creator_rejected',
            'İçerik Üreticisi Başvurunuz Reddedildi',
            'İçerik üreticisi başvurunuz reddedildi. Neden: ' + (adminNote || 'belirtilmedi'),
            { application_id: appId }
        );
    }
    return { ok: true };
}

async function isCreator(piUid) {
    if (!hasDb || !piUid) return false;
    try {
        const { rows } = await pool.query(
            `select is_creator from users where pi_uid = $1 limit 1`,
            [piUid]
        );
        return rows[0] ? Boolean(rows[0].is_creator) : false;
    } catch (e) {
        return false;
    }
}

async function cancelCreator(piUid) {
    if (!hasDb) return { ok: false, error: 'no_db' };
    if (!piUid) return { ok: false, error: 'missing_uid' };
    await pool.query(`update users set is_creator = false where pi_uid = $1`, [piUid]);
    return { ok: true };
}

async function cancelFeature(piUid, movieId) {
    if (!hasDb) return { ok: false, error: 'no_db' };
    if (!piUid) return { ok: false, error: 'missing_uid' };
    if (!movieId) return { ok: false, error: 'missing_movie_id' };
    await pool.query(`delete from movie_features where movie_id = $1 and pi_uid = $2`, [movieId, piUid]);
    return { ok: true };
}

let _featureTableEnsured = false;
async function ensureMovieFeaturesTable() {
    if (!hasDb || _featureTableEnsured) return;
    try {
        await pool.query(`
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
            )
        `);
        await pool.query(`create index if not exists idx_movie_features_movie on movie_features(movie_id)`);
        await pool.query(`create index if not exists idx_movie_features_user on movie_features(pi_uid)`);
        _featureTableEnsured = true;
    } catch (e) {
        console.error('ensureMovieFeaturesTable error:', e.message);
    }
}

function featurePlanMonths(raw) {
    const m = Number(raw);
    if (m === 1 || m === 3 || m === 6) return m;
    return null;
}

function featurePriceForMonths(months, monthlyFee) {
    const m = featurePlanMonths(months);
    const fee = Number(monthlyFee);
    if (!m || !Number.isFinite(fee) || fee < 0) return null;
    const base = m * fee;
    const discount = m === 6 ? 0.40 : (m === 3 ? 0.20 : 0);
    return Math.round(base * (1 - discount) * 1000000) / 1000000;
}

async function createMovieFeature({ movieId, piUid, paymentId, amountPi, months }) {
    if (!hasDb) return null;
    await ensureMovieFeaturesTable();
    const m = featurePlanMonths(months);
    if (!m) throw new Error('Geçersiz öne çıkarma süresi.');
    const amt = Number(amountPi) || 0;
    // Yeni satın alma, aynı film için aktif kalan sürenin sonuna eklenir.
    const { rows } = await pool.query(
        `with base as (
            select greatest(
                now(),
                coalesce(
                    (select max(ends_at) from movie_features
                     where movie_id = $1 and pi_uid = $2 and ends_at > now()),
                    now()
                )
            ) as starts_at
         )
         insert into movie_features (movie_id, pi_uid, payment_id, amount_pi, months, starts_at, ends_at)
         select $1, $2, $3, $4, $5, base.starts_at, base.starts_at + ($5::int * interval '30 days')
         from base
         returning *`,
        [movieId, piUid, paymentId || null, amt, m]
    );
    return rows[0] || null;
}

async function listUserFeaturedMovies(piUid) {
    if (!hasDb || !piUid) return [];
    await ensureMovieFeaturesTable();
    const { rows } = await pool.query(
        `select f.movie_id,
                sum(f.amount_pi)::float as amount_pi,
                sum(f.months)::int as months,
                min(f.starts_at) as starts_at,
                max(f.ends_at) as ends_at,
                max(f.created_at) as created_at,
                max(m.title) as title,
                max(m.poster_url) as poster_url,
                greatest(0, ((max(f.ends_at) at time zone 'UTC')::date - (now() at time zone 'UTC')::date))::int as days_left,
                bool_or(f.ends_at > now()) as is_active
         from movie_features f
         left join movies m on m.id = f.movie_id
         where f.pi_uid = $1
         group by f.movie_id
         order by bool_or(f.ends_at > now()) desc, sum(f.amount_pi) desc, max(f.created_at) desc
         limit 100`,
        [piUid]
    );
    return rows;
}

async function getActiveFeaturedBoostMap() {
    // Returns map movie_id -> { maxAmount, daysLeft } for active featured movies
    if (!hasDb) return new Map();
    await ensureMovieFeaturesTable();
    const { rows } = await pool.query(
        `select movie_id,
                sum(amount_pi)::float as total_amount,
                max(ends_at) as ends_at
         from movie_features
         where ends_at > now()
         group by movie_id`
    );
    const map = new Map();
    for (const r of rows) {
        const endsAtDate = r.ends_at ? new Date(r.ends_at) : null;
        let daysLeft = 0;
        if (endsAtDate) {
            const endUtc = Date.UTC(endsAtDate.getUTCFullYear(), endsAtDate.getUTCMonth(), endsAtDate.getUTCDate());
            const now = new Date();
            const nowUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
            daysLeft = Math.max(0, Math.round((endUtc - nowUtc) / 86400000));
        }
        map.set(r.movie_id, { maxAmount: Number(r.total_amount || 0), daysLeft });
    }
    return map;
}

async function searchMoviesForAdmin(query, limit = 50) {
    const q = String(query || '').trim();
    if (!q || !hasDb) return [];
    const like = `%${q}%`;
    const safeLimit = Math.min(100, Math.max(1, Number(limit) || 50));
    const { rows } = await pool.query(
        `select m.id, m.title, m.creator_pi_uid, m.status, m.video_url, m.poster_url, m.created_at, m.duration_seconds,
                coalesce(u.username, '') as creator_username,
                coalesce(u.avatar_url, '') as creator_avatar
         from movies m
         left join users u on u.pi_uid = m.creator_pi_uid
         where coalesce(m.status, 'published') <> 'deleted'
           and (
                m.title ilike $1
                or coalesce(u.username, '') ilike $1
                or m.creator_pi_uid ilike $1
                or m.id::text ilike $1
           )
         order by m.created_at desc
         limit $2`,
        [like, safeLimit]
    );
    return rows;
}

async function adminDeleteMovie(movieId) {
    if (!movieId || !hasDb) return null;
    // Silinen filmin öne çıkarma kayıtlarını da temizle (hayalet kayıt kalmasın).
    try {
        await ensureMovieFeaturesTable();
        await pool.query(`delete from movie_features where movie_id = $1`, [movieId]);
    } catch (error) {
        console.warn('movie_features temizlenemedi:', error.message);
    }
    const { rows } = await pool.query(
        `update movies set status = 'deleted' where id = $1 returning *`,
        [movieId]
    );
    return rows[0] || null;
}


async function ensurePayoutTables() {
    if (!hasDb) return;
    await pool.query(`
        create table if not exists payout_periods (
            month text primary key,
            status text not null default 'closed',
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
            status text not null default 'pending',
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
    `);
}

async function listPayoutPeriods(limit = 24) {
    if (!hasDb) return [];
    await ensurePayoutTables();
    const lim = Math.max(1, Math.min(120, Number(limit) || 24));
    const { rows } = await pool.query(
        `select month, status, monthly_pool_pi, viewer_pool_pi, creator_pool_pi, platform_pool_pi, reserve_pool_pi, popularity_pool_pi, total_views, closed_at, closed_by
         from payout_periods order by month desc limit $1`, [lim]
    );
    return rows;
}

async function listPayoutLedger(month) {
    if (!hasDb) return [];
    await ensurePayoutTables();
    try {
        const { rows } = await pool.query(
            `select l.id, l.month, l.pi_uid, coalesce(u.username, l.username) as username, u.payout_wallet,
                    l.watch_pi, l.creator_pi, l.popularity_pi, l.total_pi, l.carryover_pi, l.payable_pi, l.status, l.paid_at, l.paid_by, l.payment_ref, l.note, l.created_at, l.updated_at
             from payout_ledger l
             left join users u on u.pi_uid = l.pi_uid
             where l.month = $1
             order by (case when l.status = 'paid' then 1 else 0 end) asc,
                      (case when coalesce(u.payout_wallet, '') = '' then 1 else 0 end) asc,
                      l.payable_pi desc, l.total_pi desc, coalesce(u.username, l.username) asc`,
            [month]
        );
        return rows;
    } catch (e) {
        await ensureUserPayoutWalletColumn();
        const { rows } = await pool.query(
            `select id, month, pi_uid, username, watch_pi, creator_pi, popularity_pi, total_pi, carryover_pi, payable_pi, status, paid_at, paid_by, payment_ref, note, created_at, updated_at
             from payout_ledger where month = $1 order by (case when status = 'paid' then 1 else 0 end) asc, payable_pi desc, total_pi desc, username asc`,
            [month]
        );
        return rows.map(r => ({ ...r, payout_wallet: null }));
    }
}

async function listUserPayouts(piUid, limit = 24) {
    if (!hasDb || !piUid) return [];
    await ensurePayoutTables();
    const lim = Math.max(1, Math.min(120, Number(limit) || 24));
    const { rows } = await pool.query(
        `select id, month, watch_pi, creator_pi, popularity_pi, total_pi, carryover_pi, payable_pi, status, paid_at, payment_ref, note
         from payout_ledger where pi_uid = $1 order by month desc limit $2`, [piUid, lim]
    );
    return rows;
}

async function markPayoutPaid(month, piUid, adminUid, paymentRef, note) {
    if (!hasDb) return null;
    await ensurePayoutTables();
    const { rows } = await pool.query(
        `update payout_ledger
         set status='paid', paid_at=now(), paid_by=$3, payment_ref=$4, note=$5, updated_at=now()
         where month=$1 and pi_uid=$2
         returning *`,
        [month, piUid, adminUid || null, paymentRef || null, note || null]
    );
    return rows[0] || null;
}

async function setPayoutStatus(month, piUid, patch) {
    if (!hasDb) return null;
    await ensurePayoutTables();
    const p = patch || {};
    const status = String(p.status || 'pending');
    const paidAt = status === 'paid' ? (p.paidAt ? new Date(p.paidAt) : new Date()) : null;
    const { rows } = await pool.query(
        `update payout_ledger
         set status=$3,
             paid_at=coalesce($4, paid_at),
             paid_by=coalesce($5, paid_by),
             payment_ref=coalesce($6, payment_ref),
             note=coalesce($7, note),
             updated_at=now()
         where month=$1 and pi_uid=$2
         returning *`,
        [month, piUid, status, paidAt, p.paidBy || null, p.paymentRef || null, p.note || null]
    );
    return rows[0] || null;
}

async function getPayoutLedgerRow(month, piUid) {
    if (!hasDb) return null;
    await ensurePayoutTables();
    const { rows } = await pool.query(
        `select l.id, l.month, l.pi_uid, coalesce(u.username, l.username) as username, u.payout_wallet,
                l.watch_pi, l.creator_pi, l.popularity_pi, l.total_pi, l.carryover_pi, l.payable_pi, l.status, l.paid_at, l.paid_by, l.payment_ref, l.note
         from payout_ledger l
         left join users u on u.pi_uid = l.pi_uid
         where l.month=$1 and l.pi_uid=$2 limit 1`,
        [month, piUid]
    );
    return rows[0] || null;
}

async function closePayoutMonth(month, adminUid) {
    if (!hasDb) throw new Error('db_required');
    await ensurePayoutTables();
    const m = String(month || '').slice(0,7);
    if (!/^\d{4}-\d{2}$/.test(m)) throw new Error('invalid_month');

    const existing = await pool.query(`select month from payout_periods where month=$1 limit 1`, [m]);
    if (existing.rows[0]) {
        const period = (await pool.query(`select * from payout_periods where month=$1`, [m])).rows[0];
        const ledger = await listPayoutLedger(m);
        return { alreadyClosed: true, period, ledger };
    }

    const pricing = await getPricingConfig();
    const minPayoutPi = Number(pricing.minPayoutPi || 0);
    const viewersShare = Number(pricing.viewerShare || 0) / 100;
    const creatorsShare = Number(pricing.creatorShare || 0) / 100;
    const platformShare = Number(pricing.platformShare || 0) / 100;
    const reserveShare = Number(pricing.reserveShare || 0) / 100;
    const top10Pct = Number(pricing.top10RewardPercent || 0) / 100;

    const monthlyPool = Number(await getProratedMonthPool(m)) || 0;
    const viewersPool = monthlyPool * viewersShare;
    const creatorsPool = monthlyPool * creatorsShare;
    const platformPool = monthlyPool * platformShare;
    const reservePool = monthlyPool * reserveShare;

    const start = `${m}-01`;
    // month views (unique per user/movie/month by C policy: 1)
    const { rows: viewRows } = await pool.query(
        `select v.movie_id, v.pi_uid
         from views v
         where v.created_at >= ($1::date::timestamp at time zone 'UTC')
           and v.created_at < (($1::date + interval '1 month')::timestamp at time zone 'UTC')
         group by v.movie_id, v.pi_uid`,
        [start]
    );
    const totalViews = viewRows.length;

    const movieTotals = new Map();
    for (const r of viewRows) movieTotals.set(r.movie_id, (movieTotals.get(r.movie_id) || 0) + 1);
    const movieIds = Array.from(movieTotals.keys());
    const creatorByMovie = new Map();
    const scoreByMovie = new Map();
    if (movieIds.length) {
        const { rows: movieRows } = await pool.query(
            `select m.id, m.creator_pi_uid,
                (coalesce((select count(*) from views vw where vw.movie_id=m.id),0)*0.40 +
                 coalesce((select count(*) from comments c where c.movie_id=m.id),0)*0.30 +
                 coalesce((select count(*) from movie_likes ml where ml.movie_id=m.id),0)*0.20 +
                 coalesce((select count(*) from movie_favorites mf where mf.movie_id=m.id),0)*0.10 +
                 coalesce((select avg(r.rating)::numeric from movie_ratings r where r.movie_id=m.id),0)*0.50)::numeric as score
             from movies m where m.id = any($1::text[])`,
            [movieIds]
        );
        for (const row of movieRows) {
            creatorByMovie.set(row.id, row.creator_pi_uid);
            scoreByMovie.set(row.id, Number(row.score || 0));
        }
        // also need score for top10 over all non-deleted movies
    }

    // For popularity top10 we use all non-deleted movies by score (same as backend)
    const { rows: scoreRows } = await pool.query(
        `select m.id, m.creator_pi_uid,
            (coalesce((select count(*) from views vw where vw.movie_id=m.id),0)*0.40 +
             coalesce((select count(*) from comments c where c.movie_id=m.id),0)*0.30 +
             coalesce((select count(*) from movie_likes ml where ml.movie_id=m.id),0)*0.20 +
             coalesce((select count(*) from movie_favorites mf where mf.movie_id=m.id),0)*0.10 +
             coalesce((select avg(r.rating)::numeric from movie_ratings r where r.movie_id=m.id),0)*0.50)::numeric as score
         from movies m
         where coalesce(m.status,'') <> 'deleted'
         order by score desc, m.id asc
         limit 10`
    );
    // fees for owner pool
    let uploadFees = 0; let featureFees = 0;
    try {
        const feat = await pool.query(`select coalesce(sum(amount_pi),0) as total from movie_features where created_at >= ($1::date::timestamp at time zone 'UTC') and created_at < (($1::date + interval '1 month')::timestamp at time zone 'UTC')`, [start]);
        featureFees = Number(feat.rows[0]?.total || 0);
        const upRaw = await pool.query(`select value from settings where key='upload_payment_uses' limit 1`);
        const map = upRaw.rows[0] ? JSON.parse(upRaw.rows[0].value) : {};
        const ids = Object.keys(map || {});
        if (ids.length) {
            const up = await pool.query(`select coalesce(sum(amount),0) as total from payments where status='completed' and payment_id = any($1::text[]) and created_at >= ($2::date::timestamp at time zone 'UTC') and created_at < (($2::date + interval '1 month')::timestamp at time zone 'UTC')`, [ids, start]);
            uploadFees = Number(up.rows[0]?.total || 0);
        }
    } catch (_) {}
    const ownerPool = platformPool + reservePool + uploadFees + featureFees;
    const popularityPool = ownerPool * top10Pct;
    const top = (scoreRows || []).filter(r => Number(r.score || 0) > 0).slice(0,10);
    const scoreSum = top.reduce((s,r)=>s+Number(r.score||0),0);

    const totals = new Map(); // uid -> {watch,creator,popularity}
    function rec(uid){ if(!uid) return null; let r=totals.get(uid); if(!r){r={pi_uid:uid,watch:0,creator:0,popularity:0}; totals.set(uid,r);} return r; }

    // watch earnings (C: own film included)
    for (const r of viewRows) {
        const uid = r.pi_uid; if(!uid) continue;
        const mv = movieTotals.get(r.movie_id) || 0; if(mv<=0 || totalViews<=0) continue;
        const movieViewerPool = viewersPool * (mv / totalViews);
        const earned = movieViewerPool * (1 / mv);
        rec(uid).watch += earned;
    }
    // creator earnings
    for (const [movieId, mv] of movieTotals.entries()) {
        const creatorUid = creatorByMovie.get(movieId); if(!creatorUid || mv<=0 || totalViews<=0) continue;
        rec(creatorUid).creator += creatorsPool * (mv / totalViews);
    }
    // popularity earnings (score weighted)
    if (popularityPool > 0 && scoreSum > 0) {
        for (const item of top) {
            const uid = item.creator_pi_uid; if(!uid) continue;
            rec(uid).popularity += popularityPool * (Number(item.score||0) / scoreSum);
        }
    }

    // include previous rolled over amounts
    const { rows: prev } = await pool.query(
        `select distinct on (pi_uid) pi_uid, payable_pi
         from payout_ledger
         where month < $1 and status='rolled_over' and payable_pi > 0
         order by pi_uid, month desc`, [m]
    );
    const carryByUid = new Map();
    for (const p of prev) carryByUid.set(p.pi_uid, Number(p.payable_pi || 0));

    const uids = Array.from(new Set([...totals.keys(), ...carryByUid.keys()]));
    let nameByUid = new Map();
    if (uids.length) {
        const { rows: users } = await pool.query(`select pi_uid, username from users where pi_uid = any($1::text[])`, [uids]);
        for (const u of users) nameByUid.set(u.pi_uid, u.username || u.pi_uid);
    }

    await pool.query('begin');
    try {
        await pool.query(
            `insert into payout_periods (month,status,monthly_pool_pi,viewer_pool_pi,creator_pool_pi,platform_pool_pi,reserve_pool_pi,popularity_pool_pi,total_views,closed_at,closed_by)
             values ($1,'closed',$2,$3,$4,$5,$6,$7,$8,now(),$9)`,
            [m, monthlyPool, viewersPool, creatorsPool, platformPool, reservePool, popularityPool, totalViews, adminUid || null]
        );
        for (const uid of uids) {
            const r = totals.get(uid) || {watch:0,creator:0,popularity:0};
            const watch = Number(r.watch||0);
            const creator = Number(r.creator||0);
            const popularity = Number(r.popularity||0);
            const totalPi = watch + creator + popularity;
            const carry = Number(carryByUid.get(uid) || 0);
            const payable = totalPi + carry;
            const status = payable >= minPayoutPi ? 'pending' : 'rolled_over';
            await pool.query(
                `insert into payout_ledger (month,pi_uid,username,watch_pi,creator_pi,popularity_pi,total_pi,carryover_pi,payable_pi,status)
                 values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
                 on conflict (month,pi_uid) do nothing`,
                [m, uid, nameByUid.get(uid) || uid, watch, creator, popularity, totalPi, carry, payable, status]
            );
        }
        await pool.query('commit');
    } catch (e) {
        await pool.query('rollback');
        throw e;
    }

    const period = (await pool.query(`select * from payout_periods where month=$1`, [m])).rows[0];
    const ledger = await listPayoutLedger(m);
    return { alreadyClosed: false, period, ledger, minPayoutPi };
}

async function markPayoutRolledOver(month, piUid) {
    if (!hasDb) return null;
    await ensurePayoutTables();
    const { rows } = await pool.query(
        `update payout_ledger set status='rolled_over', updated_at=now() where month=$1 and pi_uid=$2 returning *`,
        [month, piUid]
    );
    return rows[0] || null;
}

module.exports = {
    listMovies,
    getMovie,
    findActiveMovieByVideoUrl,
    listMoviesByCreator,
    hideMovieForCreator,
    createMovie,
    listMoviesByStatus,
    setMovieStatus,
    getUploadPaymentUse,
    markUploadPaymentUsed,
    updateMovieForCreator,
    updateMoviePosterUrlSystem,
    clearMovieLocalMediaUrls,
    setMovieVertical,
    listHiddenMoviesWithSupabasePoster,
    searchMoviesForAdmin,
    adminDeleteMovie,
    getUserByUsername,
    getUserByPiUid,
    getUserByUsernameInsensitive,
    getSubscription,
    isSubscribed,
    activateSubscription,
    recordPayment,
    getPaymentRecord,
    getSetting,
    setSetting,
    listUserPayments,
    recordView,
    getMyWatchProgress,
    updateWatchProgress,
    computeWatchCoeff,
    getRevenueSnapshot,
    countUserMovieViews,
    listUserWatchHistory,
    listMonthlyPools,
    getMonthViewRows,
    ensurePreviousMonthPool,
    recomputeMonthlyPools,
    getProratedMonthPool,
    getUserAvatar,
    updateUserAvatar,
    getUserPayoutWallet,
    setUserPayoutWallet,
    getMovieTranslation,
    saveMovieTranslation,
    clearMovieTranslations,
    listComments,
    createComment,
    toggleMovieLike,
    isMovieLiked,
    listLikedMovieIds,
    toggleMovieFavorite,
    listFavoritedMovieIds,
    listUserFavorites,
    setMovieRating,
    getMovieRatingSummary,
    deleteComment,
    reportComment,
    createNotification,
    listNotifications,
    getUnreadNotificationCount,
    markNotificationRead,
    markAllNotificationsRead,
    getCommentById,
    listCommentReports,
    deleteCommentByIdAdmin,
    resolveCommentReport,
    getAdminEarningsSummary,
    getAdminTopEarners,
    ensurePayoutTables,
    closePayoutMonth,
    listPayoutPeriods,
    listPayoutLedger,
    listUserPayouts,
    markPayoutPaid,
    setPayoutStatus,
    getPayoutLedgerRow,
    markPayoutRolledOver,
    ensureMovieFeaturesTable,
    featurePlanMonths,
    featurePriceForMonths,
    createMovieFeature,
    listUserFeaturedMovies,
    getActiveFeaturedBoostMap,
    upsertUser,
    getUserLanguage,
    setUserLanguage,
    getUserSettings,
    setUserSettings,
    touchUserLastSeen,
    listUsersForAdmin,
    getTokenVersion,
    bumpTokenVersion,
    SUBSCRIPTION_DAYS,
    SUBSCRIPTION_PRICE,
    getPricingConfig,
    setPricingConfig,
    revenueSplitFromPricing,
    createCreatorApplication,
    listCreatorApplications,
    getLatestCreatorApplicationByUser,
    getCreatorApplication,
    updateCreatorApplicationStatus,
    isCreator,
    cancelCreator,
    cancelFeature,
    countPendingCreatorApplications
};
