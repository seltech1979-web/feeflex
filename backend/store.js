const fs = require("fs");
const path = require("path");
const { pool, hasDb } = require("./db");

const DATA_FILE = path.join(__dirname, "data", "movies.json");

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
    users: new Map()
};

async function listMovies() {
    if (hasDb) {
        const { rows } = await pool.query(
            `select id, title, genre, description, poster_url, trailer_url,
                    video_url, status, created_at
             from movies
             where status = 'published'
             order by created_at desc`
        );
        return rows;
    }

    return memory.movies.filter((movie) => movie.status === "published");
}

async function getMovie(id) {
    if (hasDb) {
        const { rows } = await pool.query(
            `select id, title, genre, description, poster_url, trailer_url,
                    video_url, status, created_at
             from movies
             where id = $1
             limit 1`,
            [id]
        );
        return rows[0] || null;
    }

    return memory.movies.find((movie) => movie.id === id) || null;
}

async function isSubscribed(piUid) {
    if (!piUid) return false;

    if (hasDb) {
        const { rows } = await pool.query(
            `select 1
             from subscriptions
             where pi_uid = $1 and ends_at > now()
             order by ends_at desc
             limit 1`,
            [piUid]
        );
        return rows.length > 0;
    }

    const endsAt = memory.subscriptions.get(piUid);
    return Boolean(endsAt && new Date(endsAt) > new Date());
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

module.exports = { listMovies, getMovie, isSubscribed, upsertUser };
