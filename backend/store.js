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
    payments: new Map(),
    views: new Map()
};

const MOVIE_COLUMNS = `id, title, genre, description, poster_url, trailer_url,
                       video_url, duration_seconds, release_year, license,
                       attribution, status, created_at,
                       (select count(*)::int from views v where v.movie_id = movies.id) as view_count,
                       (select count(*)::int from views v
                        where v.movie_id = movies.id
                          and v.created_at >= date_trunc('month', now())) as this_month_view_count,
                       (select count(*)::int from views v
                        where v.movie_id = movies.id
                          and v.created_at >= date_trunc('month', now()) - interval '1 month'
                          and v.created_at < date_trunc('month', now())) as last_month_view_count`;

async function listMovies() {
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

async function activateSubscription(piUid, paymentId, amount) {
    if (!piUid) throw new Error("Abonelik için kullanıcı gerekli.");

    if (hasDb) {
        const { rows } = await pool.query(
            `insert into subscriptions (pi_uid, starts_at, ends_at, amount, payment_id)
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
                $3
             )
             returning ends_at`,
            [piUid, amount, paymentId || null, SUBSCRIPTION_DAYS]
        );

        return rows[0].ends_at;
    }

    const now = new Date();
    const previous = memory.subscriptions.get(piUid);
    const base =
        previous && new Date(previous) > now ? new Date(previous) : now;
    const endsAt = new Date(
        base.getTime() + SUBSCRIPTION_DAYS * 24 * 60 * 60 * 1000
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

    const { rows } = await pool.query(
        `select payment_id, amount, status, txid, created_at, completed_at
         from payments
         where pi_uid = $1
         order by created_at desc
         limit $2`,
        [piUid, limit]
    );

    return rows;
}

// İzlenme kaydı: aynı kullanıcı aynı filmi 24 saatte bir kez sayılır
async function recordView(movieId, piUid) {
    if (!hasDb) {
        const key = `${movieId}:${piUid}`;
        const last = memory.views.get(key) || 0;
        if (Date.now() - last < 24 * 60 * 60 * 1000) return false;
        memory.views.set(key, Date.now());
        return true;
    }

    const { rows } = await pool.query(
        `insert into views (movie_id, pi_uid)
         select $1, $2
         where not exists (
             select 1 from views
             where movie_id = $1 and pi_uid = $2
               and created_at > now() - interval '24 hours'
         )
         returning id`,
        [movieId, piUid]
    );

    return rows.length > 0;
}

async function getRevenueSnapshot(periodDays = 30) {
    if (!hasDb) {
        return { subscribers: memory.subscriptions.size, views: [] };
    }

    const subscribers = await pool.query(
        `select count(distinct pi_uid)::int as total
         from subscriptions
         where ends_at > now()`
    );

    // Güncel dönem: içinde bulunulan takvim ayı (geçmiş aylar ayrıca raporlanır)
    const views = await pool.query(
        `select movie_id, count(*)::int as views
         from views
         where created_at >= date_trunc('month', now())
         group by movie_id`
    );

    return {
        subscribers: subscribers.rows[0].total,
        views: views.rows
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

// Belirli bir ayın (YYYY-MM) film bazlı izlenmeleri ve kullanıcının izlenmeleri
async function getMonthViewRows(month, piUid) {
    if (!hasDb) return [];

    const { rows } = await pool.query(
        `select movie_id,
                count(*)::int as views,
                count(*) filter (where pi_uid = $2)::int as my_views
         from views
         where created_at >= $1::date
           and created_at < $1::date + interval '1 month'
         group by movie_id`,
        [month + "-01", piUid || ""]
    );

    return rows;
}

// Bir kullanıcının dönem içindeki film bazlı izlenmeleri
async function countUserMovieViews(piUid, periodDays = 30) {
    if (!hasDb || !piUid) return [];

    const { rows } = await pool.query(
        `select movie_id, count(*)::int as views
         from views
         where pi_uid = $1
           and created_at > now() - make_interval(days => $2)
         group by movie_id`,
        [piUid, periodDays]
    );

    return rows;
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

module.exports = {
    listMovies,
    getMovie,
    getSubscription,
    isSubscribed,
    activateSubscription,
    recordPayment,
    getPaymentRecord,
    getSetting,
    setSetting,
    listUserPayments,
    recordView,
    getRevenueSnapshot,
    countUserMovieViews,
    listMonthlyPools,
    getMonthViewRows,
    upsertUser,
    getUserLanguage,
    setUserLanguage,
    SUBSCRIPTION_DAYS,
    SUBSCRIPTION_PRICE
};
