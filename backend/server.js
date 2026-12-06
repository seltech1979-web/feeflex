
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const jwt = require("jsonwebtoken");
const path = require("path");
const fs = require("fs");
const {
    listMovies,
    getMovie,
    listMoviesByCreator,
    getSubscription,
    isSubscribed,
    activateSubscription,
    recordPayment,
    getPaymentRecord,
    getSetting,
    listUserPayments,
    recordView,
    getRevenueSnapshot,
    countUserMovieViews,
    listMonthlyPools,
    getMonthViewRows,
    ensurePreviousMonthPool,
    upsertUser,
    getUserLanguage,
    setUserLanguage,
    SUBSCRIPTION_DAYS,
    SUBSCRIPTION_PRICE
} = require("./store");

const app = express();
const PORT = process.env.PORT || 4000;
const JWT_SECRET = process.env.JWT_SECRET;
const PI_API_BASE = process.env.PI_API_BASE || "https://api.minepi.com";

// Gelir dağılımı: %40 izleyici havuzu, %20 üretici havuzu, %25 platform, %15 rezerv
const REVENUE_SPLIT = { viewers: 0.4, creators: 0.2, platform: 0.25, reserve: 0.15 };
const REVENUE_PERIOD_DAYS = Number(process.env.REVENUE_PERIOD_DAYS || 30);

// Arayüzde desteklenen diller (frontend/index.html ile aynı)
const SUPPORTED_LANGUAGES = ["tr", "en", "es", "ar", "zh", "ko", "fr", "de", "ru", "sv"];

// Pi Server API Key: önce ortam değişkeni, yoksa veritabanı ayarı (settings)
let piApiKeyCache = { value: process.env.PI_API_KEY || "", at: 0 };

async function getPiApiKey() {
    if (process.env.PI_API_KEY) return process.env.PI_API_KEY;
    if (piApiKeyCache.value && Date.now() - piApiKeyCache.at < 30000) {
        return piApiKeyCache.value;
    }

    try {
        const value = await getSetting("pi_api_key");
        piApiKeyCache = { value: value || "", at: Date.now() };
        return piApiKeyCache.value;
    } catch (error) {
        console.error("Pi API anahtarı okunamadı:", error.message);
        return "";
    }
}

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
app.get("/api/config", async (req, res) => {
    let paymentsEnabled = false;

    try {
        paymentsEnabled = Boolean(await getPiApiKey());
    } catch (error) {
        paymentsEnabled = false;
    }

    res.json({
        success: true,
        sandbox: process.env.PI_SANDBOX !== "false",
        subscription: {
            price: SUBSCRIPTION_PRICE,
            days: SUBSCRIPTION_DAYS,
            currency: "Pi",
            paymentsEnabled
        }
    });
});

function piErrorDetail(data) {
    if (!data) return "";
    const text = typeof data === "string" ? data : JSON.stringify(data);
    return text.slice(0, 200);
}

// Pi ödeme API'sine sunucu tarafı istek (Server API Key ile)
async function piFetch(apiKey, pathname, options = {}) {
    const response = await fetch(PI_API_BASE + pathname, {
        method: options.method || "GET",
        body: options.body ? JSON.stringify(options.body) : undefined,
        headers: {
            Authorization: `Key ${apiKey}`,
            ...(options.body ? { "Content-Type": "application/json" } : {})
        }
    });

    const text = await response.text();
    let data = null;

    try {
        data = text ? JSON.parse(text) : null;
    } catch (error) {
        data = text;
    }

    return { ok: response.ok, status: response.status, data };
}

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

// Tam film izlenmesini kaydet (abonelik gerekir)
app.post("/api/movies/:id/view", async (req, res) => {
    try {
        const user = getAuthUser(req);

        if (!user) {
            return res.status(401).json({
                success: false,
                error: "Oturum bulunamadı."
            });
        }

        const movie = await getMovie(req.params.id);

        if (!movie) {
            return res.status(404).json({
                success: false,
                error: "Film bulunamadı."
            });
        }

        if (!(await isSubscribed(user.uid))) {
            return res.status(403).json({
                success: false,
                error: "İzlenme kaydı için abonelik gerekir."
            });
        }

        const counted = await recordView(movie.id, user.uid);

        return res.json({ success: true, counted });
    } catch (error) {
        console.error("İzlenme kaydı hatası:", error);
        return res.status(500).json({
            success: false,
            error: "İzlenme kaydedilemedi."
        });
    }
});

// Gelir modeli ve tahmini dağılım (şeffaf özet)
app.get("/api/revenue", async (req, res) => {
    try {
        const user = getAuthUser(req);
        const snapshot = await getRevenueSnapshot(REVENUE_PERIOD_DAYS);
        const movies = await listMovies();
        const myViewRows = user
            ? await countUserMovieViews(user.uid)
            : [];

        const totalViews = snapshot.views.reduce(
            (sum, row) => sum + Number(row.views),
            0
        );

        const monthlyPool = snapshot.subscribers * SUBSCRIPTION_PRICE;
        const viewersPool = monthlyPool * REVENUE_SPLIT.viewers;
        const creatorsPool = monthlyPool * REVENUE_SPLIT.creators;
        const platformPool = monthlyPool * REVENUE_SPLIT.platform;
        const reservePool = monthlyPool * REVENUE_SPLIT.reserve;

        const viewsByMovie = new Map(
            snapshot.views.map((row) => [row.movie_id, Number(row.views)])
        );
        const myViewsByMovie = new Map(
            myViewRows.map((row) => [row.movie_id, Number(row.views)])
        );

        let myTotalPi = 0;

        const rows = movies
            .map((movie) => {
                const views = viewsByMovie.get(movie.id) || 0;
                const share = totalViews > 0 ? views / totalViews : 0;

                // İzleyici havuzu izleyicilere, üretici havuzu filmin üreticisine gider
                const viewerPoolPi = viewersPool * share;
                const creatorPi = creatorsPool * share;
                const perViewerPi = views > 0 ? viewerPoolPi / views : 0;

                // Aynı kişi aynı filmden yalnızca bir kez kazanç sağlar
                const myViews = Math.min(1, myViewsByMovie.get(movie.id) || 0);
                const myShare = views > 0 ? myViews / views : 0;
                const myEstimatedPi = viewerPoolPi * myShare;

                myTotalPi += myEstimatedPi;

                return {
                    id: movie.id,
                    title: movie.title,
                    views,
                    share,
                    viewerPoolPi,
                    creatorPi,
                    perViewerPi,
                    myViews,
                    myShare,
                    myEstimatedPi
                };
            })
            .sort((a, b) => b.views - a.views);

        const perViewerTotalPi = rows.reduce(
            (sum, row) => sum + row.perViewerPi,
            0
        );

        // ---- Geçmiş ay kazançları ----
        const titleById = new Map(movies.map((movie) => [movie.id, movie.title]));
        const currentMonth = new Date().toISOString().slice(0, 7);
        await ensurePreviousMonthPool();
        const pools = await listMonthlyPools();

        // Kullanıcının filmleri: üretici havuzundan pay alır
        const myFilmIds = new Set(
            (user ? await listMoviesByCreator(user.uid) : []).map((film) => film.id)
        );

        const history = [];

        for (const entry of pools) {
            if (entry.month === currentMonth) continue;

            const monthPool = Number(entry.pool_pi);
            const monthViewers = monthPool * REVENUE_SPLIT.viewers;
            const monthCreators = monthPool * REVENUE_SPLIT.creators;
            const monthRows = await getMonthViewRows(entry.month, user ? user.uid : null);

            const monthTotalViews = monthRows.reduce(
                (sum, row) => sum + Number(row.views),
                0
            );

            // İzlenmesi olmayan gelecek ay havuzları geçmiş aylar listesinde gösterilmez
            if (entry.month > currentMonth && monthTotalViews === 0) continue;

            let monthMyPi = 0;
            let monthMyCreatorPi = 0;
            let monthMyViews = 0;

            const films = monthRows
                .map((row) => {
                    const views = Number(row.views);
                    const viewerPool = monthTotalViews > 0
                        ? monthViewers * (views / monthTotalViews)
                        : 0;
                    const creatorPool = monthTotalViews > 0
                        ? monthCreators * (views / monthTotalViews)
                        : 0;
                    const myViews = Math.min(1, Number(row.my_views) || 0);
                    const myPi = views > 0 ? viewerPool * (myViews / views) : 0;

                    monthMyPi += myPi;
                    monthMyViews += myViews;

                    if (myFilmIds.has(row.movie_id)) monthMyCreatorPi += creatorPool;

                    return {
                        id: row.movie_id,
                        title: titleById.get(row.movie_id) || row.movie_id,
                        views,
                        viewerPool,
                        myViews,
                        myPi
                    };
                })
                .filter((film) => film.myViews > 0)
                .sort((a, b) => b.myPi - a.myPi);

            history.push({
                month: entry.month,
                poolPi: monthPool,
                viewersPoolPi: monthViewers,
                creatorsPoolPi: monthCreators,
                totalViews: monthTotalViews,
                myViews: monthMyViews,
                myPi: monthMyPi,
                myCreatorPi: monthMyCreatorPi,
                films
            });
        }

        return res.json({
            success: true,
            periodDays: REVENUE_PERIOD_DAYS,
            currency: "Pi",
            subscribers: snapshot.subscribers,
            subscriptionPrice: SUBSCRIPTION_PRICE,
            monthlyPool,
            split: REVENUE_SPLIT,
            amounts: {
                viewers: viewersPool,
                creators: creatorsPool,
                platform: platformPool,
                reserve: reservePool
            },
            totalViews,
            myEarnings: {
                loggedIn: Boolean(user),
                totalPi: myTotalPi
            },
            perViewerTotalPi,
            history,
            movies: rows
        });
    } catch (error) {
        console.error("Gelir özeti hatası:", error);
        return res.status(500).json({
            success: false,
            error: "Gelir özeti alınamadı."
        });
    }
});

// Abonelik durumu
app.get("/api/subscription", async (req, res) => {    try {
        const user = getAuthUser(req);

        if (!user) {
            return res.status(401).json({
                success: false,
                error: "Oturum bulunamadı."
            });
        }

        const subscription = await getSubscription(user.uid);

        return res.json({
            success: true,
            active: subscription.active,
            endsAt: subscription.endsAt,
            price: SUBSCRIPTION_PRICE,
            days: SUBSCRIPTION_DAYS
        });
    } catch (error) {
        console.error("Abonelik kontrol hatası:", error);
        return res.status(500).json({
            success: false,
            error: "Abonelik durumu alınamadı."
        });
    }
});

// Profil: kullanıcı, abonelik ve ödeme geçmişi
app.get("/api/profile", async (req, res) => {
    try {
        const user = getAuthUser(req);

        if (!user) {
            return res.status(401).json({
                success: false,
                error: "Oturum bulunamadı."
            });
        }

        const subscription = await getSubscription(user.uid);
        const payments = await listUserPayments(user.uid, 10);
        const language = await getUserLanguage(user.uid);

        // Üreticinin filmleri: bu ayki ve toplam izlenme + aylık kazançlar
        const creatorFilms = await listMoviesByCreator(user.uid);
        const snapshot = await getRevenueSnapshot(REVENUE_PERIOD_DAYS);
        const myViewRows = await countUserMovieViews(user.uid);
        const myViewsByMovie = new Map(
            myViewRows.map((row) => [row.movie_id, Number(row.views)])
        );
        const monthTotalViews = snapshot.views.reduce(
            (sum, row) => sum + Number(row.views),
            0
        );
        const viewersPool =
            snapshot.subscribers * SUBSCRIPTION_PRICE * REVENUE_SPLIT.viewers;
        const creatorsPool =
            snapshot.subscribers * SUBSCRIPTION_PRICE * REVENUE_SPLIT.creators;

        // Geçmiş ayların havuzları ve film izlenmeleri
        const currentMonth = new Date().toISOString().slice(0, 7);
        const poolEntries = await listMonthlyPools();
        const pastMonths = [];

        for (const entry of poolEntries) {
            if (entry.month === currentMonth) continue;

            const monthRows = await getMonthViewRows(entry.month, null);
            const monthViews = monthRows.reduce(
                (sum, row) => sum + Number(row.views),
                0
            );

            pastMonths.push({
                month: entry.month,
                creatorsPool: Number(entry.pool_pi) * REVENUE_SPLIT.creators,
                viewersPool: Number(entry.pool_pi) * REVENUE_SPLIT.viewers,
                totalViews: monthViews,
                byMovie: new Map(
                    monthRows.map((row) => [row.movie_id, Number(row.views)])
                )
            });
        }

        const userMonthViews = new Map();
        for (const monthData of pastMonths) {
            userMonthViews.set(
                monthData.month,
                await getMonthViewRows(monthData.month, user.uid)
            );
        }

        const films = creatorFilms.map((film) => {
            const monthViews = Number(film.this_month_view_count) || 0;
            const filmViewerPool =
                monthTotalViews > 0
                    ? viewersPool * (monthViews / monthTotalViews)
                    : 0;
            const filmCreatorPi =
                monthTotalViews > 0
                    ? creatorsPool * (monthViews / monthTotalViews)
                    : 0;

            // İzleyici havuzu izleyicilere eşit dağıtılır; kişi film başına en fazla 1 pay alır
            const myViews = Math.min(1, myViewsByMovie.get(film.id) || 0);
            const estimatedPi =
                monthViews > 0 ? filmViewerPool * (myViews / monthViews) : 0;

            // Son Ay Kazancı = içinde bulunduğumuz ay (Bu ay) kazancıdır:
            // izleyici kazancı (kişisel) + üretici kazancı (film) toplamı
            const lastMonthPi = estimatedPi + filmCreatorPi;
            let allTimePi = estimatedPi + filmCreatorPi;

            for (const monthData of pastMonths) {
                const filmMonthViews = monthData.byMovie.get(film.id) || 0;
                const creatorSharePi =
                    monthData.totalViews > 0
                        ? monthData.creatorsPool * (filmMonthViews / monthData.totalViews)
                        : 0;

                const monthUserRows = userMonthViews.get(monthData.month) || [];
                const monthUserRow =
                    monthUserRows.find((row) => row.movie_id === film.id) || null;
                const monthMyViews = monthUserRow
                    ? Math.min(1, Number(monthUserRow.my_views) || 0)
                    : 0;
                const monthViewerPi =
                    monthData.totalViews > 0
                        ? monthData.viewersPool * (monthMyViews / monthData.totalViews)
                        : 0;

                allTimePi += creatorSharePi + monthViewerPi;
            }

            return {
                id: film.id,
                title: film.title,
                monthViews,
                totalViews: Number(film.view_count) || 0,
                filmPool: filmViewerPool,
                myViews,
                estimatedPi,
                lastMonthPi,
                allTimePi
            };
        });

        const remainingDays = subscription.endsAt
            ? Math.max(
                  0,
                  Math.ceil(
                      (new Date(subscription.endsAt).getTime() - Date.now()) /
                          (24 * 60 * 60 * 1000)
                  )
              )
            : 0;

        return res.json({
            success: true,
            user: { uid: user.uid, username: user.username, language },
            subscription: { ...subscription, remainingDays },
            payments,
            films,
            price: SUBSCRIPTION_PRICE,
            days: SUBSCRIPTION_DAYS
        });
    } catch (error) {
        console.error("Profil hatası:", error);
        return res.status(500).json({
            success: false,
            error: "Profil yüklenemedi."
        });
    }
});

// Kullanıcının arayüz dil tercihini kaydet
app.post("/api/profile/language", async (req, res) => {
    try {
        const user = getAuthUser(req);

        if (!user) {
            return res.status(401).json({
                success: false,
                error: "Oturum bulunamadı."
            });
        }

        const { language } = req.body || {};

        if (!SUPPORTED_LANGUAGES.includes(language)) {
            return res.status(400).json({
                success: false,
                error: "Desteklenmeyen dil."
            });
        }

        await setUserLanguage(user.uid, language);

        return res.json({ success: true, language });
    } catch (error) {
        console.error("Dil kaydetme hatası:", error);
        return res.status(500).json({
            success: false,
            error: "Dil kaydedilemedi."
        });
    }
});

// Ödeme 1. adım: Pi SDK ödemeyi onaya hazırladığında sunucu onaylar
app.post("/api/payments/approve", async (req, res) => {
    try {
        const user = getAuthUser(req);

        if (!user) {
            return res.status(401).json({
                success: false,
                error: "Oturum bulunamadı."
            });
        }

        const apiKey = await getPiApiKey();

        if (!apiKey) {
            return res.status(503).json({
                success: false,
                error: "Ödeme yapılandırması eksik (PI_API_KEY)."
            });
        }

        const { paymentId } = req.body || {};

        if (!paymentId || typeof paymentId !== "string") {
            return res.status(400).json({
                success: false,
                error: "paymentId gerekli."
            });
        }

        const existing = await getPaymentRecord(paymentId);

        if (existing && existing.status === "completed") {
            return res.json({ success: true, alreadyCompleted: true });
        }

        const lookup = await piFetch(apiKey, `/v2/payments/${encodeURIComponent(paymentId)}`);

        if (!lookup.ok || !lookup.data) {
            console.error("Pi ödeme sorgusu hatası:", lookup.status, lookup.data);
            return res.status(502).json({
                success: false,
                error: "Pi ödeme bilgisi alınamadı. " + piErrorDetail(lookup.data)
            });
        }

        const payment = lookup.data;

        if (payment.user_uid && payment.user_uid !== user.uid) {
            return res.status(403).json({
                success: false,
                error: "Bu ödeme bu kullanıcıya ait değil."
            });
        }

        if (Number(payment.amount) < SUBSCRIPTION_PRICE) {
            return res.status(400).json({
                success: false,
                error: "Ödeme tutarı abonelik ücretinden düşük."
            });
        }

        const approve = await piFetch(apiKey, `/v2/payments/${encodeURIComponent(paymentId)}/approve`, { method: "POST" });

        if (!approve.ok) {
            console.error("Pi ödeme onay hatası:", approve.status, approve.data);
            return res.status(502).json({
                success: false,
                error: "Ödeme onaylanamadı. " + piErrorDetail(approve.data)
            });
        }

        await recordPayment(
            paymentId,
            user.uid,
            Number(payment.amount),
            "approved"
        );

        return res.json({ success: true });
    } catch (error) {
        console.error("Ödeme onay hatası:", error);
        return res.status(500).json({
            success: false,
            error: "Ödeme onaylanamadı."
        });
    }
});

// Ödeme 2. adım: işlem zincire yazıldığında aboneliği başlatır
app.post("/api/payments/complete", async (req, res) => {
    try {
        const user = getAuthUser(req);

        if (!user) {
            return res.status(401).json({
                success: false,
                error: "Oturum bulunamadı."
            });
        }

        const apiKey = await getPiApiKey();

        if (!apiKey) {
            return res.status(503).json({
                success: false,
                error: "Ödeme yapılandırması eksik (PI_API_KEY)."
            });
        }

        const { paymentId, txid } = req.body || {};

        if (!paymentId || typeof paymentId !== "string") {
            return res.status(400).json({
                success: false,
                error: "paymentId gerekli."
            });
        }

        const existing = await getPaymentRecord(paymentId);

        if (existing && existing.status === "completed") {
            const subscription = await getSubscription(user.uid);
            return res.json({
                success: true,
                alreadyCompleted: true,
                subscription
            });
        }

        const lookup = await piFetch(apiKey, `/v2/payments/${encodeURIComponent(paymentId)}`);

        if (!lookup.ok || !lookup.data) {
            console.error("Pi ödeme sorgusu hatası:", lookup.status, lookup.data);
            return res.status(502).json({
                success: false,
                error: "Pi ödeme bilgisi alınamadı. " + piErrorDetail(lookup.data)
            });
        }

        const payment = lookup.data;

        if (payment.user_uid && payment.user_uid !== user.uid) {
            return res.status(403).json({
                success: false,
                error: "Bu ödeme bu kullanıcıya ait değil."
            });
        }

        if (Number(payment.amount) < SUBSCRIPTION_PRICE) {
            return res.status(400).json({
                success: false,
                error: "Ödeme tutarı abonelik ücretinden düşük."
            });
        }

        const transactionId =
            txid ||
            (payment.transaction && payment.transaction.txid) ||
            null;

        if (!transactionId) {
            return res.status(400).json({
                success: false,
                error: "İşlem kimliği (txid) bulunamadı."
            });
        }

        if (payment.status !== "completed") {
            const complete = await piFetch(apiKey, `/v2/payments/${encodeURIComponent(paymentId)}/complete`, { method: "POST", body: { txid: transactionId } });

            if (!complete.ok) {
                console.error(
                    "Pi ödeme tamamlama hatası:",
                    complete.status,
                    complete.data
                );
                return res.status(502).json({
                    success: false,
                    error: "Ödeme tamamlanamadı. " + piErrorDetail(complete.data)
                });
            }
        }

        const endsAt = await activateSubscription(
            user.uid,
            paymentId,
            Number(payment.amount)
        );

        await recordPayment(
            paymentId,
            user.uid,
            Number(payment.amount),
            "completed",
            transactionId
        );

        return res.json({
            success: true,
            subscription: { active: true, endsAt }
        });
    } catch (error) {
        console.error("Ödeme tamamlama hatası:", error);
        return res.status(500).json({
            success: false,
            error: "Ödeme tamamlanamadı."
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

        const language = await getUserLanguage(piUser.uid);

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
                username: piUser.username,
                language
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
app.get("/api/auth/me", async (req, res) => {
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

        const language = await getUserLanguage(user.uid);

        return res.json({
            success: true,
            user: {
                uid: user.uid,
                username: user.username,
                language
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

// HTML her zaman taze sunulur (mobil tarayıcı önbelleği eski sürümü göstermesin)
app.use((req, res, next) => {
    if (req.path === "/" || req.path.endsWith(".html")) {
        res.set("Cache-Control", "no-store, no-cache, must-revalidate");
    }
    next();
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
