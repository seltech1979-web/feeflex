const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const fs = require("fs");
const { pool, hasDb } = require("../db");

async function main() {
    if (!hasDb) {
        console.error(
            "DATABASE_URL tanımlı değil. backend/.env içine Supabase bağlantı adresini ekle."
        );
        process.exit(1);
    }

    const schemaPath = path.join(__dirname, "..", "schema.sql");
    const sql = fs.readFileSync(schemaPath, "utf8");

    await pool.query(sql);
    console.log("Veritabanı şeması ve başlangıç filmleri hazır.");

    await pool.end();
}

main().catch(async (error) => {
    console.error("Veritabanı kurulum hatası:", error.message);
    try {
        await pool.end();
    } catch (ignored) {
        // yoksay
    }
    process.exit(1);
});
