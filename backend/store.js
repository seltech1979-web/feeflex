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
    payments: new Map()
};

const MOVIE_COLUMNS = `id, title, genre, description, poster_url, trailer_url,
                       video_url, duration_seconds, release_year, license,
                       attribution, status, created_at`;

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
    upsertUser,
    SUBSCRIPTION_DAYS,
    SUBSCRIPTION_PRICE
};
