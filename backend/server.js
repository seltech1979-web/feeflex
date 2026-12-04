
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const jwt = require("jsonwebtoken");
const path = require("path");
const fs = require("fs");
const { listMovies, getMovie, isSubscribed, upsertUser } = require("./store");

const app = express();
const PORT = process.env.PORT || 4000;
const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET || JWT_SECRET.length < 32) {
    console.error("HATA: .env içindeki JWT_SECRET eksik veya çok kısa.");
    process.exit(1);
}

app.use(cors());
app.use(express.json({ limit: "10kb" }));

function getAuthUser(req) {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return null;
    }

    try {
        return jwt.verify(authHeader.substring(7), JWT_SECRET, {
            issuer: "FeeFlix"
        });
    } catch (error) {
        return null;
    }
}

// Sunucu kontrolü
app.get("/api/health", (req, res) => {
    res.json({
        success: true,
        message: "FeeFlix backend çalışıyor."
    });
});

// Frontend için genel yapılandırma
app.get("/api/config", (req, res) => {
    res.json({
        success: true,
        sandbox: process.env.PI_SANDBOX !== "false"
    });
});

// Film kataloğu
app.get("/api/movies", async (req, res) => {
    try {
        const movies = await listMovies();
        return res.json({ success: true, movies });
    } catch (error) {
        console.error("Film listesi hatası:", error);
        return res.status(500).json({
            success: false,
            error: "Filmler yüklenemedi."
        });
    }
});

// Film detayı (tam film yalnızca aktif aboneye açılır)
app.get("/api/movies/:id", async (req, res) => {
    try {
        const movie = await getMovie(req.params.id);

        if (!movie) {
            return res.status(404).json({
                success: false,
                error: "Film bulunamadı."
            });
        }

        const user = getAuthUser(req);
        const canWatchFull = user ? await isSubscribed(user.uid) : false;

        return res.json({
            success: true,
            canWatchFull,
            movie: {
                ...movie,
                video_url: canWatchFull ? movie.video_url : null
            }
        });
    } catch (error) {
        console.error("Film detay hatası:", error);
        return res.status(500).json({
            success: false,
            error: "Film yüklenemedi."
        });
    }
});

// Abonelik durumu
app.get("/api/subscription", async (req, res) => {
    try {
        const user = getAuthUser(req);

        if (!user) {
            return res.status(401).json({
                success: false,
                error: "Oturum bulunamadı."
            });
        }

        const active = await isSubscribed(user.uid);

        return res.json({ success: true, active });
    } catch (error) {
        console.error("Abonelik kontrol hatası:", error);
        return res.status(500).json({
            success: false,
            error: "Abonelik durumu alınamadı."
        });
    }
});

// Pi Network kimliğini doğrula ve FeeFlix oturumu oluştur
app.post("/api/auth/verify", async (req, res) => {
    try {
        const { accessToken } = req.body;

        if (!accessToken || typeof accessToken !== "string") {
            return res.status(400).json({
                success: false,
                error: "Access token gerekli."
            });
        }

        const piResponse = await fetch(
            "https://api.minepi.com/v2/me",
            {
                method: "GET",
                headers: {
                    Authorization: `Bearer ${accessToken}`
                }
            }
        );

        if (!piResponse.ok) {
            return res.status(401).json({
                success: false,
                error: "Pi Network kimlik doğrulaması başarısız."
            });
        }

        const piUser = await piResponse.json();

        if (!piUser.uid || !piUser.username) {
            return res.status(401).json({
                success: false,
                error: "Pi kullanıcı bilgileri doğrulanamadı."
            });
        }

        await upsertUser(piUser.uid, piUser.username);

        // FeeFlix oturum token'ı
        const sessionToken = jwt.sign(
            {
                uid: piUser.uid,
                username: piUser.username
            },
            JWT_SECRET,
            {
                expiresIn: "7d",
                issuer: "FeeFlix"
            }
        );

        return res.json({
            success: true,
            sessionToken,
            user: {
                uid: piUser.uid,
                username: piUser.username
            }
        });

    } catch (error) {
        console.error("Pi doğrulama hatası:", error);

        return res.status(500).json({
            success: false,
            error: "Sunucu doğrulama işlemini tamamlayamadı."
        });
    }
});

// FeeFlix oturum kontrolü
app.get("/api/auth/me", (req, res) => {
    try {
        const authHeader = req.headers.authorization;

        if (!authHeader || !authHeader.startsWith("Bearer ")) {
            return res.status(401).json({
                success: false,
                error: "Oturum token'ı bulunamadı."
            });
        }

        const token = authHeader.substring(7);

        const user = jwt.verify(token, JWT_SECRET, {
            issuer: "FeeFlix"
        });

        return res.json({
            success: true,
            user: {
                uid: user.uid,
                username: user.username
            }
        });

    } catch (error) {
        return res.status(401).json({
            success: false,
            error: "Oturum geçersiz veya süresi dolmuş."
        });
    }
});

// Frontend dosyalarını aynı origin üzerinden sun
const STATIC_DIR = process.env.STATIC_DIR || path.resolve(__dirname, "..", "frontend");

// Pi domain doğrulama anahtarı (önbelleğe alınmadan sunulur)
app.get("/validation-key.txt", (req, res) => {
    try {
        const key = fs
            .readFileSync(path.join(STATIC_DIR, "validation-key.txt"), "utf8")
            .trim();

        console.log(
            "[validation-key] istek:",
            req.method,
            req.headers["user-agent"] || "-"
        );

        res.set("Content-Type", "text/plain; charset=utf-8");
        res.set("Cache-Control", "no-store, no-cache, must-revalidate");
        res.set("Content-Length", String(Buffer.byteLength(key)));
        res.end(key);
    } catch (error) {
        res.status(404).type("text/plain").send("validation key not found");
    }
});

app.use(express.static(STATIC_DIR));

app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api/")) return next();
    res.sendFile(path.join(STATIC_DIR, "index.html"));
});

// Sunucuyu başlat
app.listen(PORT, "0.0.0.0", () => {
    console.log(`FeeFlix backend http://localhost:${PORT} adresinde çalışıyor.`);
});
