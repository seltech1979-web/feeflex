const { Pool } = require("pg");

const connectionString = process.env.DATABASE_URL;

let pool = null;

if (connectionString) {
    pool = new Pool({
        connectionString,
        ssl: { rejectUnauthorized: false },
        max: 5,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 10000
    });

    pool.on("error", (error) => {
        console.error("PostgreSQL bağlantı havuzu hatası:", error.message);
    });
}

const hasDb = Boolean(pool);

module.exports = { pool, hasDb };
