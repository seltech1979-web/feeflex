
require("dotenv").config();

const { pool } = require('./db');

const express = require("express");
const cors = require("cors");
const jwt = require("jsonwebtoken");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const {
    listMovies,
    getMovie,
    findActiveMovieByVideoUrl,
    listMoviesByCreator,
    hideMovieForCreator,
    createMovie,
    listMoviesByStatus,
    searchMoviesForAdmin,
    adminDeleteMovie,
    setMovieStatus,
    getUploadPaymentUse,
    markUploadPaymentUsed,
    updateMovieForCreator,
    updateMoviePosterUrlSystem,
    clearMovieLocalMediaUrls,
    setMovieVertical,
    listHiddenMoviesWithSupabasePoster,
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
    getRevenueSnapshot,
    countUserMovieViews,
    listUserWatchHistory,
    listMonthlyPools,
    getMonthViewRows,
    ensurePreviousMonthPool,
    listComments,
    createComment,
    toggleMovieLike,
    isMovieLiked,
    listLikedMovieIds,
    toggleMovieFavorite,
    listFavoritedMovieIds,
    listUserFavorites,
    getUserAvatar,
    updateUserAvatar,
    getUserPayoutWallet,
    setUserPayoutWallet,
    getMovieTranslation,
    saveMovieTranslation,
    clearMovieTranslations,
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
    closePayoutMonth,
    listPayoutPeriods,
    listPayoutLedger,
    listUserPayouts,
    markPayoutPaid,
    setPayoutStatus,
    getPayoutLedgerRow,
    getAdminTopEarners,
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
    getProratedMonthPool,
    listUserFeaturedMovies,
    createMovieFeature,
    featurePlanMonths,
    featurePriceForMonths,
    getActiveFeaturedBoostMap,
    ensureMovieFeaturesTable,
    createCreatorApplication,
    listCreatorApplications,
    getCreatorApplication,
    updateCreatorApplicationStatus,
    isCreator,
    cancelCreator,
    cancelFeature,
    getLatestCreatorApplicationByUser,
    countPendingCreatorApplications
} = require("./store");

const app = express();
const PORT = process.env.PORT || 4000;
const JWT_SECRET = process.env.JWT_SECRET;
const PI_API_BASE = process.env.PI_API_BASE || "https://api.minepi.com";

// Gelir dağılımı: %40 izleyici havuzu, %20 üretici havuzu, %25 platform, %15 rezerv
const DEFAULT_REVENUE_SPLIT = { viewers: 0.4, creators: 0.2, platform: 0.25, reserve: 0.15 };
async function getRevenueSplit() { try { const pricing = await getPricingConfig(); return revenueSplitFromPricing(pricing); } catch (e) { return DEFAULT_REVENUE_SPLIT; } }
const REVENUE_PERIOD_DAYS = Number(process.env.REVENUE_PERIOD_DAYS || 30);
// Film yukleme ucreti (Pi). Odeme alinmadan film olusturulamaz.
const UPLOAD_FEE = Number(process.env.UPLOAD_FEE || 0.25);

// Arayüzde desteklenen diller (frontend/index.html ile aynı)
const SUPPORTED_LANGUAGES = ["tr", "en", "es", "ar", "zh", "ko", "fr", "de", "ru", "sv"];

const CANONICAL_GENRES = [
  { en: "Shorts", aliases: ["shorts","shorts (kısa film)","shorts (kisa film)","kısa film","kisa film","kisafilm","cortos","أفلام قصيرة","短片","단편","courts métrages","kurzfilme","короткометражки","kortfilmer"] },
  { en: "Action", aliases: ["action","aksiyon","acción","أكشن","动作","액션"] },
  { en: "Adventure", aliases: ["adventure","macera","aventura","مغامرة","冒险","모험"] },
  { en: "Comedy", aliases: ["comedy","komedi","comedia","كوميديا","喜剧","코미디","comédie","komödie","комедия"] },
  { en: "Drama", aliases: ["drama","dram","دراما","剧情","드라마","драма"] },
  { en: "Horror", aliases: ["horror","korku","terror","رعب","恐怖","공포","horreur","ужасы","skräck"] },
  { en: "Thriller", aliases: ["thriller","gerilim","suspenso","إثارة","惊悚","스릴러","триллер"] },
  { en: "Science Fiction", aliases: ["science fiction","sci-fi","bilim kurgu","ciencia ficción","خيال علمي","科幻","sf","science-fiction","научная фантастика"] },
  { en: "Fantasy", aliases: ["fantasy","fantastik","fantasía","فانتازيا","奇幻","판타지","fantastique","фэнтези"] },
  { en: "Romance", aliases: ["romance","romantik","رومانسي","爱情","로맨스","romanze","романтика"] },
  { en: "Crime", aliases: ["crime","suç","suc","crimen","جريمة","犯罪","범죄","krimi","криминал","kriminal"] },
  { en: "Mystery", aliases: ["mystery","gizem","misterio","غموض","悬疑","미스터리","mystère","детектив","mysterium"] },
  { en: "Documentary", aliases: ["documentary","belgesel","documental","وثائقي","纪录片","다큐멘터리","documentaire","dokumentation","документальный","dokumentär"] },
  { en: "Animation", aliases: ["animation","animasyon","animación","رسوم متحركة","动画","애니메이션","анимация"] },
  { en: "Family", aliases: ["family","aile","familiar","عائلي","家庭","가족","famille","familie","семейный","familj"] },
  { en: "Biography", aliases: ["biography","biyografi","biografía","سيرة ذاتية","传记","전기","biographie","biografie","биография","biografi"] },
  { en: "History", aliases: ["history","tarih","historia","تاريخ","历史","역사","histoire","geschichte","история"] },
  { en: "War", aliases: ["war","savaş","savas","guerra","حرب","战争","전쟁","guerre","krieg","военный","krig"] },
  { en: "Western", aliases: ["western","غربي","西部","서부","вестерн"] },
  { en: "Musical", aliases: ["musical","müzikal","muzikal","موسيقي","موسيقى","音乐","뮤지컬","мюзикл","musikal"] },
  { en: "Sports", aliases: ["sports","sport","spor","deportes","رياضة","体育","스포츠","спорт"] }
];

function normalizeGenre(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';
  const lc = raw.toLowerCase();
  for (const g of CANONICAL_GENRES) {
    if (g.en.toLowerCase() === lc) return g.en;
    if ((g.aliases || []).some(a => String(a).toLowerCase() === lc)) return g.en;
  }
  return raw;
}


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

// Render/proxy arkasında gerçek istemci IP'si
app.set("trust proxy", 1);
app.disable("x-powered-by");

// CORS: yalnızca izinli kaynaklar
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || [
    "https://feeflix.onrender.com",
    "http://localhost:4000",
    "http://127.0.0.1:4000",
    "http://localhost:3000"
].join(","))
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

app.use(cors({
    origin: function (origin, callback) {
        // Origin yoksa aynı origin veya sunucu-arası istek
        if (!origin) return callback(null, true);
        return callback(null, ALLOWED_ORIGINS.indexOf(origin) !== -1);
    }
}));

// Temel güvenlik başlıkları
// Not: X-Frame-Options bilerek göndermiyoruz; Pi Browser bazı sürümlerde
// uygulamayı çerçeveye aldığı için DENY açılışı engelliyor. Koruma CSP
// frame-ancestors ile sağlanır (yalnızca kendimiz ve Pi kökeni gömebilir).
app.use(function (req, res, next) {
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Referrer-Policy", "strict-origin-when-cross-origin");
    res.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    if (process.env.NODE_ENV === "production") {
        res.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    res.set(
        "Content-Security-Policy",
        [
            "default-src 'self'",
            "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://*.minepi.com https://minepi.com https://*.pinet.com https://pinet.com",
            "style-src 'self' 'unsafe-inline'",
            "img-src 'self' data: blob: https:",
            "media-src 'self' blob: https:",
            "font-src 'self' data:",
            "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.minepi.com https://minepi.com wss://*.minepi.com wss://minepi.com https://*.pinet.com https://pinet.com wss://*.pinet.com wss://pinet.com https://socialchain.app https://*.socialchain.app wss://socialchain.app wss://*.socialchain.app",
            "frame-src 'self' https://*.minepi.com https://minepi.com https://*.pinet.com https://pinet.com https://www.youtube.com https://youtube.com https://www.youtube-nocookie.com https://youtube-nocookie.com",
            "child-src 'self' https://*.minepi.com https://minepi.com https://*.pinet.com https://pinet.com https://www.youtube.com https://youtube.com https://www.youtube-nocookie.com https://youtube-nocookie.com",
            "frame-ancestors 'self' https://*.minepi.com https://minepi.com https://*.pinet.com https://pinet.com",
            "worker-src 'self' blob: https://*.minepi.com https://minepi.com https://*.pinet.com https://pinet.com",
            "object-src 'none'",
            "base-uri 'self'",
            "form-action 'self'"
        ].join("; ")
    );
    next();
});

// Basit bellek içi rate limiter (tek Render instance için yeterli)
function createRateLimiter(name, windowMs, max) {
    const hits = new Map();

    const timer = setInterval(function () {
        const now = Date.now();
        hits.forEach(function (entry, key) {
            if (entry.reset <= now) hits.delete(key);
        });
    }, Math.min(windowMs, 60 * 1000));

    if (timer.unref) timer.unref();

    return function (req, res, next) {
        const key = name + ":" + (req.ip || req.socket.remoteAddress || "unknown");
        const now = Date.now();
        let entry = hits.get(key);

        if (!entry || entry.reset <= now) {
            entry = { count: 0, reset: now + windowMs };
            hits.set(key, entry);
        }

        entry.count += 1;

        res.set("RateLimit-Limit", String(max));
        res.set("RateLimit-Remaining", String(Math.max(0, max - entry.count)));

        if (entry.count > max) {
            res.set("Retry-After", String(Math.ceil((entry.reset - now) / 1000)));
            return res.status(429).json({
                success: false,
                error: "Çok fazla istek. Lütfen biraz sonra tekrar deneyin."
            });
        }

        next();
    };
}

const apiLimiter = createRateLimiter("api", 60 * 1000, 300);
const authLimiter = createRateLimiter("auth", 60 * 1000, 10);
const paymentLimiter = createRateLimiter("payment", 60 * 1000, 20);
const viewLimiter = createRateLimiter("view", 60 * 1000, 30);

app.use("/api", apiLimiter);
app.use(express.json({ limit: "300kb" }));

async function translateText(text, targetLang, sourceLang) {
    const raw = String(text || '').trim();
    if (!raw || !targetLang) return raw;
    const src = sourceLang || 'tr';
    if (src === targetLang) return raw;
    // MyMemory free endpoint (best-effort, cached by caller)
    const chunk = raw.slice(0, 480);
    const url = 'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(chunk) + '&langpair=' + encodeURIComponent(src + '|' + targetLang);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
        const res = await fetch(url, {
            headers: { 'Accept': 'application/json' },
            signal: controller.signal
        });
        if (!res.ok) return null;
        const data = await res.json();
        const out = data && data.responseData && data.responseData.translatedText;
        if (typeof out === 'string' && out.trim() && !out.toUpperCase().includes('MYMEMORY WARNING') && !out.toUpperCase().includes('QUERY LENGTH LIMIT')) {
            return out.trim();
        }
        return null;
    } catch (_) {
        return null;
    } finally {
        clearTimeout(timer);
    }
}

async function getOrTranslateMovie(movie, lang, opts = {}) {
    if (!movie || !lang || lang === 'tr') return movie;
    const safeLang = String(lang).slice(0,5).toLowerCase();
    const supported = ['en','es','ar','zh','ko','fr','de','ru','sv','tr'];
    if (!supported.includes(safeLang) || safeLang === 'tr') return movie;

    const cached = await getMovieTranslation(movie.id, safeLang);
    if (cached) {
        return { ...movie, title: cached.title || movie.title, description: cached.description || movie.description, genre: cached.genre || movie.genre, contentLang: safeLang, translated: true };
    }

    // Liste endpoint'inde canlı çeviri yapma (çok yavaşlar). Sadece cache kullan.
    if (opts.cacheOnly) return movie;

    try {
        const [title, description, genre] = await Promise.all([
            movie.title ? translateText(movie.title, safeLang, 'tr') : Promise.resolve(''),
            movie.description ? translateText(movie.description, safeLang, 'tr') : Promise.resolve(''),
            movie.genre ? translateText(movie.genre, safeLang, 'tr') : Promise.resolve('')
        ]);

        const translated = {
            title: (typeof title === 'string' && title.trim()) ? title : (movie.title || ''),
            description: (typeof description === 'string' && description.trim()) ? description : (movie.description || ''),
            genre: (typeof genre === 'string' && genre.trim()) ? genre : (movie.genre || '')
        };

        // Başarısız/boş çeviriyi önbelleğe yazma; bir sonraki istekte tekrar denensin.
        const anySuccess = (movie.title ? typeof title === 'string' && title.trim() : true)
            && (movie.description ? typeof description === 'string' && description.trim() : true)
            && (movie.genre ? typeof genre === 'string' && genre.trim() : true);

        if (anySuccess) {
            await saveMovieTranslation(movie.id, safeLang, translated).catch(() => {});
        }

        return { ...movie, ...translated, contentLang: safeLang, translated: anySuccess };
    } catch (e) {
        console.error('translate error:', movie.id, safeLang, e.message);
        return movie; // fallback original
    }
}

function hasValidPayoutWallet(wallet) {
    return /^G[A-Z2-7]{55}$/.test(String(wallet || '').trim().toUpperCase());
}

function isAdminUser(user) {
    if (!user) return false;
    const raw = process.env.ADMIN_PI_UIDS || '';
    const list = raw.split(',').map((s) => s.trim()).filter(Boolean);
    return Boolean(user.uid && list.includes(String(user.uid)));
}

// Yönetici hesaplarının Pi UID listesi (yalnızca ADMIN_PI_UIDS).
async function getAdminPiUids() {
    return Array.from(new Set(
        String(process.env.ADMIN_PI_UIDS || '')
            .split(',')
            .map((uid) => uid.trim())
            .filter(Boolean)
    ));
}

async function notifyAdminsMoviePending(movie, title) {
    if (!movie || !movie.id) return;
    try {
        const admins = await getAdminPiUids();
        for (const adminUid of admins) {
            await createNotification(
                adminUid,
                'movie_pending',
                title || 'Yeni film onay bekliyor',
                movie.title + ' yayın için onay bekliyor.',
                { movieId: movie.id }
            );
        }
    } catch (error) {
        console.error('Pending movie notify error:', error.message);
    }
}

const tokenVersionCache = new Map(); // uid -> { version, at }
const TOKEN_VERSION_TTL_MS = 30 * 1000;

async function getTokenVersionCached(uid) {
    const key = String(uid || '');
    if (!key) return 0;
    const now = Date.now();
    const cached = tokenVersionCache.get(key);
    if (cached && (now - cached.at) < TOKEN_VERSION_TTL_MS) return cached.version;
    const version = await getTokenVersion(key);
    tokenVersionCache.set(key, { version, at: now });
    return version;
}

function clearTokenVersionCache(uid) {
    if (!uid) return;
    tokenVersionCache.delete(String(uid));
}

async function getAuthUser(req) {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return null;
    }

    try {
        const user = jwt.verify(authHeader.substring(7), JWT_SECRET, {
            issuer: "FeeFlix"
        });

        // Çıkış yapıldıysa eski token geçersiz olur (token sürümü artırılır)
        const tokenVersion = await getTokenVersionCached(user.uid);
        const userVersion = Number(user.tv) || 0;

        if (userVersion !== tokenVersion) {
            // Cache eski olabilir; bir kez taze oku.
            clearTokenVersionCache(user.uid);
            const fresh = await getTokenVersionCached(user.uid);
            if (userVersion !== fresh) return null;
        }

        // Son görülme (çevrimiçi göstergesi) - yanıtı bloklamaz
        touchUserLastSeen(user.uid).catch(() => {});
        return user;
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
    let pricing = {
        subscriptionPrice: SUBSCRIPTION_PRICE,
        subscriptionDays: SUBSCRIPTION_DAYS,
        uploadFee: UPLOAD_FEE
    };

    try {
        paymentsEnabled = Boolean(await getPiApiKey());
    } catch (error) {
        paymentsEnabled = false;
    }

    try {
        pricing = await getPricingConfig();
    } catch (error) {
        console.error("Tarife okunamadı:", error.message);
    }

    res.json({
        success: true,
        sandbox: process.env.PI_SANDBOX !== "false",
        subscription: {
            price: pricing.subscriptionPrice,
            days: pricing.subscriptionDays,
            currency: "Pi",
            paymentsEnabled
        },
        upload: {
            fee: pricing.uploadFee,
            currency: "Pi",
            paymentsEnabled
        },
        feature: {
            fee: pricing.featureFee || 0.1,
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
        const user = await getAuthUser(req);
        let likedSet = new Set();
        let favoritedSet = new Set();

        if (user) {
            const [likedIds, favoritedIds] = await Promise.all([
                listLikedMovieIds(user.uid),
                listFavoritedMovieIds(user.uid)
            ]);
            likedSet = new Set(likedIds);
            favoritedSet = new Set(favoritedIds);
        }

        let featureMap = new Map();
        const favCountMap = new Map();
        try { featureMap = await getActiveFeaturedBoostMap(); } catch (e) { console.error('feature map error:', e.message); }
        try {
            const { pool } = require('./db');
            if (pool) {
                const fr = await pool.query('select movie_id, count(*)::int as favs from movie_favorites group by movie_id');
                for (const r of fr.rows) favCountMap.set(r.movie_id, Number(r.favs || 0));
            }
        } catch (_) {}

        const enriched = movies.map((m) => {
            const feat = featureMap.get(m.id);
            const favoriteCount = favCountMap.get(m.id) || 0;
            const featuredAmount = feat ? Number(feat.maxAmount || 0) : 0;
            const baseScore = (Number(m.view_count || 0) * 0.40) + (Number(m.comment_count || 0) * 0.30) + (Number(m.like_count || 0) * 0.20) + (favoriteCount * 0.10) + (Number(m.avg_rating || 0) * 0.50);
            const monthBaseScore = (Number(m.this_month_view_count || 0) * 0.40) + (Number(m.comment_count || 0) * 0.30) + (Number(m.like_count || 0) * 0.20) + (favoriteCount * 0.10) + (Number(m.avg_rating || 0) * 0.50);
            // Öne çıkarma (Pi) boost'u puanlara dahil değil (popülerlik puanı etkileşim bazlı)
            const score = baseScore;
            const monthScore = monthBaseScore;
            return {
                ...m,
                liked_by_me: likedSet.has(m.id),
                favorited_by_me: favoritedSet.has(m.id),
                favorite_count: favoriteCount,
                featured_active: !!feat,
                featured_amount: featuredAmount,
                all_feature_score: Number(score.toFixed(6)),
                feature_score: Number(score.toFixed(6)), // geri uyumluluk
                month_feature_score: Number(monthScore.toFixed(6))
            };
        });
        let top10RewardPoolPi = 0;
        try {
            const pricing = await getPricingConfig();
            const now = new Date();
            const monthKey = now.getUTCFullYear() + '-' + String(now.getUTCMonth() + 1).padStart(2, '0');
            const monthPool = Number(await getProratedMonthPool(monthKey)) || 0;
            const platform = monthPool * (Number(pricing.platformShare || 0) / 100);
            const reserve = monthPool * (Number(pricing.reserveShare || 0) / 100);

            let uploadFees = 0;
            let featureFees = 0;
            try {
                const { pool } = require('./db');
                if (pool) {
                    const feat = await pool.query(`select coalesce(sum(amount_pi),0) as total from movie_features where created_at >= date_trunc('month', now() at time zone 'UTC') and created_at < date_trunc('month', now() at time zone 'UTC') + interval '1 month'`);
                    featureFees = Number(feat.rows[0].total || 0);

                    const upRaw = await pool.query(`select value from settings where key='upload_payment_uses' limit 1`);
                    const map = upRaw.rows[0] ? JSON.parse(upRaw.rows[0].value) : {};
                    const ids = Object.keys(map || {});
                    if (ids.length) {
                        const up = await pool.query(`select coalesce(sum(amount),0) as total from payments where status='completed' and payment_id = any($1::text[]) and created_at >= date_trunc('month', now() at time zone 'UTC') and created_at < date_trunc('month', now() at time zone 'UTC') + interval '1 month'`, [ids]);
                        uploadFees = Number(up.rows[0].total || 0);
                    }
                }
            } catch (_) {}

            const ownerPool = platform + reserve + uploadFees + featureFees;
            const pct = Number(pricing.top10RewardPercent || 0) / 100;
            top10RewardPoolPi = ownerPool * pct;
        } catch (_) {}

        // Güvenlik: liste uç noktası tam video linkini asla döndürmemeli.
        // Abonelik kontrolü yalnızca /api/movies/:id detayında yapılır.
        let publicMovies = enriched.map((movie) => {
            const safe = { ...movie };
            safe.video_available = Boolean(safe.video_url);
            delete safe.video_url;
            delete safe.creator_pi_uid;
            return safe;
        });

        const sort = String(req.query.sort || 'featured').toLowerCase();
        const search = String(req.query.search || '').trim().toLowerCase();
        const genreRaw = String(req.query.genre || '').trim();
        const genre = normalizeGenre(genreRaw).toLowerCase();

        if (search) {
            publicMovies = publicMovies.filter((m) => {
                const hay = `${m.title || ''} ${m.creator_username || ''} ${normalizeGenre(m.genre) || ''}`.toLowerCase();
                return hay.includes(search);
            });
        }
        if (genre && genre !== 'all') {
            publicMovies = publicMovies.filter((m) => normalizeGenre(m.genre).toLowerCase() === genre);
        }

        if (sort === 'monthly') {
            publicMovies.sort((a, b) => (b.month_feature_score - a.month_feature_score) || (b.this_month_view_count - a.this_month_view_count) || (b.view_count - a.view_count) || (new Date(b.created_at) - new Date(a.created_at)));
        } else if (sort === 'all') {
            publicMovies.sort((a, b) => (b.all_feature_score - a.all_feature_score) || (b.view_count - a.view_count) || (b.this_month_view_count - a.this_month_view_count) || (new Date(b.created_at) - new Date(a.created_at)));
        } else if (sort === 'newest') {
            // Ana Sayfa Liste (Çarpım Sıralaması) ile aynı: aktif öne çıkarma tutarı > sıralama skoru > en yeni
            publicMovies.sort((a, b) => {
                const aAmt = Number(a.featured_amount || 0);
                const bAmt = Number(b.featured_amount || 0);
                if (bAmt !== aAmt) return bAmt - aAmt;
                const aScore = Number(a.all_feature_score || 0);
                const bScore = Number(b.all_feature_score || 0);
                const aRank = (aAmt + 1) * (aScore + 1);
                const bRank = (bAmt + 1) * (bScore + 1);
                if (bRank !== aRank) return bRank - aRank;
                return new Date(b.created_at || 0) - new Date(a.created_at || 0);
            });
        } else {
            // featured/default
            publicMovies.sort((a, b) => (b.all_feature_score - a.all_feature_score) || (b.this_month_view_count - a.this_month_view_count) || (b.view_count - a.view_count) || (new Date(b.created_at) - new Date(a.created_at)));
        }

        const genres = Array.from(new Set((enriched || []).filter((m) => m.status === 'published' && Boolean(m.video_url)).map((m) => normalizeGenre(m.genre)).filter(Boolean))).sort((a,b)=>a.localeCompare(b,'en'));

        const total = publicMovies.length;
        const pageRaw = parseInt(req.query.page || '0', 10);
        const limitRaw = parseInt(req.query.limit || '0', 10);
        const hasPaging = Number.isFinite(limitRaw) && limitRaw > 0;
        const page = Number.isFinite(pageRaw) && pageRaw >= 0 ? pageRaw : 0;
        const limit = hasPaging ? Math.min(limitRaw, 500) : total;
        const start = hasPaging ? page * limit : 0;
        const items = hasPaging ? publicMovies.slice(start, start + limit) : publicMovies;

        // Payload hafifletme: listede ağır/gereksiz alanları gönderme
        const liteMovies = items.map((m) => ({
            id: m.id,
            title: m.title,
            genre: normalizeGenre(m.genre),
            poster_url: m.poster_url,
            duration_seconds: m.duration_seconds,
            release_year: m.release_year,
            status: m.status,
            created_at: m.created_at,
            creator_username: m.creator_username,
            creator_pi_uid: m.creator_pi_uid || null,
            creator_avatar: m.creator_avatar || null,
            view_count: m.view_count,
            this_month_view_count: m.this_month_view_count,
            like_count: m.like_count,
            comment_count: m.comment_count,
            favorite_count: m.favorite_count,
            avg_rating: m.avg_rating,
            rating_count: m.rating_count,
            month_popularity: m.month_popularity,
            total_popularity: m.total_popularity,
            liked_by_me: m.liked_by_me,
            favorited_by_me: m.favorited_by_me,
            featured_active: m.featured_active,
            featured_amount: m.featured_amount,
            all_feature_score: m.all_feature_score,
            feature_score: m.all_feature_score, // geri uyumluluk
            month_feature_score: m.month_feature_score,
            video_available: m.video_available
        }));

        return res.json({ success: true, movies: liteMovies, total, page: hasPaging ? page : 0, limit: hasPaging ? limit : total, genres, top10RewardPoolPi });
    } catch (error) {
        console.error("Film listesi hatası:", error);
        return res.status(500).json({
            success: false,
            error: "Filmler yüklenemedi."
        });
    }
});

// Film detayı (tam film yalnızca aktif aboneye açılır)
function isYoutubeHost(host) {
    const h = String(host || '').toLowerCase();
    return h === 'youtu.be' || h === 'youtube.com' || h.endsWith('.youtube.com') ||
        h === 'youtube-nocookie.com' || h.endsWith('.youtube-nocookie.com');
}

function isYoutubeUrl(url) {
    try {
        const u = new URL(url);
        return isYoutubeHost(u.hostname);
    } catch (_) { return false; }
}

function isInstagramReelsUrl(url) {
    try {
        const u = new URL(String(url || '').trim());
        const host = u.hostname.replace(/^www\./, '').toLowerCase();
        return (host === 'instagram.com' || host === 'm.instagram.com') && /^\/(reels|reel)\//i.test(u.pathname || '');
    } catch (_) { return false; }
}

function parseDurationSeconds(value) {
    if (value === null || value === undefined || value === '') return null;
    const seconds = Number(value);
    if (!Number.isFinite(seconds)) return null;
    return seconds;
}

function extractYoutubeId(url) {
    try {
        const u = new URL(String(url || '').trim());
        const host = u.hostname.replace(/^www\./, '').toLowerCase();
        if (host === 'youtu.be') {
            return (u.pathname || '').replace(/^\/+/, '').split('/')[0] || '';
        }
        if (!isYoutubeHost(host)) return '';
        const v = u.searchParams.get('v');
        if (v) return v;
        const m = (u.pathname || '').match(/^\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]{6,})/);
        return m ? m[1] : '';
    } catch (_) { return ''; }
}

async function validateYoutubeEmbeddable(url) {
    // /shorts/ ve /live/ linkleri oEmbed tarafinda desteklenmeyebilir; ID'yi alip watch URL'ine cevir.
    const videoId = extractYoutubeId(url);
    const normalized = videoId ? ('https://www.youtube.com/watch?v=' + encodeURIComponent(videoId)) : url;
    const endpoint = 'https://www.youtube.com/oembed?url=' + encodeURIComponent(normalized) + '&format=json';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
        const response = await fetch(endpoint, { signal: controller.signal, headers: { 'Accept': 'application/json' } });
        if (!response.ok) return { ok: false, reason: 'Bu YouTube linki oynatılamıyor veya gömülü oynatmaya izin vermiyor.' };
        return { ok: true };
    } catch (error) {
        return { ok: false, reason: 'YouTube linki doğrulanamadı. Lütfen linki kontrol et.' };
    } finally {
        clearTimeout(timer);
    }
}

app.get("/api/my-movies", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user) return res.status(401).json({ success: false, error: "Oturum bulunamadı." });
        const movies = await listMoviesByCreator(user.uid);
        return res.json({ success: true, movies });
    } catch (error) {
        console.error("Filmlerim hatası:", error);
        return res.status(500).json({ success: false, error: "Filmler yüklenemedi." });
    }
});

app.put("/api/movies/:id", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user) return res.status(401).json({ success: false, error: "Oturum bulunamadı." });

        const existing = await getMovie(req.params.id);
        if (!existing || existing.status !== 'published') {
            return res.status(404).json({ success: false, error: "Film bulunamadı." });
        }
        if (existing.creator_pi_uid !== user.uid) {
            return res.status(403).json({ success: false, error: "Bu işlem için yetkin yok." });
        }

        const title = String((req.body && req.body.title) || '').trim().slice(0, 120);
        const genre = normalizeGenre(String((req.body && req.body.genre) || '').trim()).slice(0, 60);
        const description = String((req.body && req.body.description) || '').trim().slice(0, 2000);
        const video_url = String((req.body && req.body.video_url) || '').trim();
        const poster_url = String((req.body && req.body.poster_url) || '').trim();
        const release_year = req.body && req.body.release_year ? Number(req.body.release_year) : null;
        const duration_seconds = parseDurationSeconds(req.body && req.body.duration_seconds);

        if (!title) return res.status(400).json({ success: false, error: "Başlık gerekli." });
        if (!video_url) return res.status(400).json({ success: false, error: "Video linki gerekli." });
        if (!/^https?:\/\//i.test(video_url)) return res.status(400).json({ success: false, error: "Geçerli bir http/https video linki gir." });
        if (isInstagramReelsUrl(video_url)) {
            return res.status(400).json({ success: false, code: "instagram_reels_blocked", error: "Instagram Reels linkleri desteklenmiyor. Lütfen başka bir video linki kullan." });
        }
        if (duration_seconds !== null && duration_seconds <= 0) {
            return res.status(400).json({ success: false, code: "invalid_duration", error: "Video süresi 0 olamaz. Lütfen geçerli bir video linki kullan." });
        }
        if (poster_url && !/^https?:\/\//i.test(poster_url) && !/^data:image\//i.test(poster_url) && !/^\/assets\/posters\//i.test(poster_url)) return res.status(400).json({ success: false, error: "Geçerli bir poster URL'si gir." });
        if (poster_url && /^data:image\//i.test(poster_url) && poster_url.length > 1600000) return res.status(400).json({ success: false, error: "Poster görseli çok büyük. Daha küçük bir görsel seç." });

        if (isYoutubeUrl(video_url)) {
            const yt = await validateYoutubeEmbeddable(video_url);
            if (!yt.ok) return res.status(400).json({ success: false, error: yt.reason });
        }

        const duplicateVideo = await findActiveMovieByVideoUrl(video_url, req.params.id);
        if (duplicateVideo) {
            return res.status(409).json({
                success: false,
                code: "duplicate_video_url",
                error: "Bu film linki daha önce eklenmiş. Aynı link tekrar eklenemez."
            });
        }

        // Video linki veya kapak resmi değiştiyse film yeniden moderasyona düşer.
        const videoChanged = String(existing.video_url || '') !== video_url;
        const posterChanged = String(existing.poster_url || '') !== String(poster_url || '');
        const needsReview = videoChanged || posterChanged;
        const nextStatus = needsReview ? 'pending' : null;

        const movie = await updateMovieForCreator(req.params.id, user.uid, {
            title, genre, description, poster_url: poster_url || null, video_url, release_year, duration_seconds,
            is_vertical: req.body.is_vertical === true || req.body.is_vertical === 'true' || req.body.is_vertical === 1 || req.body.is_vertical === '1'
        }, { status: nextStatus });
        if (!movie) return res.status(404).json({ success: false, error: "Film bulunamadı." });

        // Poster degistiyse eski Supabase dosyasini sil (depolama sismesin).
        const oldPosterUrl = existing.poster_url || '';
        const newPosterUrl = movie.poster_url || '';
        if (oldPosterUrl && oldPosterUrl !== newPosterUrl) {
            const oldPath = supabasePosterPath(oldPosterUrl);
            if (oldPath) deleteSupabaseObject(oldPath).catch(() => {});
        }

        // İçerik değiştiğinde eski çeviri önbelleğini temizle.
        clearMovieTranslations(req.params.id).catch((e) => console.error('translation clear error:', e.message));

        if (needsReview) {
            const reason = posterChanged && !videoChanged ? 'Kapak resmi güncellendi, film onay bekliyor' : 'Güncellenen film onay bekliyor';
            await notifyAdminsMoviePending(movie, reason);
            try { await createNotification(user.uid, 'movie_pending_creator', 'Filmin onaya gönderildi', (movie.title || 'Filmin') + ' güncellendi ve onay bekliyor.', { movieId: movie.id }); } catch (e) { console.error('creator pending notify error:', e.message); }
        }

        return res.json({ success: true, movie, pending: needsReview });
    } catch (error) {
        console.error("Film güncelleme hatası:", error);
        return res.status(500).json({ success: false, error: "Film güncellenemedi." });
    }
});

app.post("/api/movies", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user) return res.status(401).json({ success: false, error: "Oturum bulunamadı." });

        // K3: Film eklemek icin aktif abonelik + 0.25 Pi yukleme ucreti zorunlu.
        if (!(await isSubscribed(user.uid))) {
            return res.status(403).json({
                success: false,
                code: "subscription_required",
                error: "Film eklemek için abonelik gerekli."
            });
        }

        // Yalnızca onaylı içerik üreticileri ve adminler film yükleyebilir
        const creator = await isCreator(user.uid);
        const admin = isAdminUser(user);
        if (!creator && !admin) {
            return res.status(403).json({
                success: false,
                code: "creator_required",
                error: "Film yüklemek için içerik üreticisi onaylı olmalısınız. Profil sayfasından başvuru yapabilirsiniz."
            });
        }

        const dbUser = await getUserByPiUid(user.uid);
        if (!hasValidPayoutWallet(dbUser && dbUser.payout_wallet)) {
            return res.status(403).json({
                success: false,
                code: "payout_wallet_required",
                error: "Video eklemek ve ödeme alabilmek için önce profilinize geçerli bir Pi cüzdan adresi ekleyin."
            });
        }

        const paymentId = String((req.body && req.body.paymentId) || '').trim();
        if (!paymentId) {
            return res.status(402).json({
                success: false,
                code: "payment_required",
                error: "Film yükleme ücreti ödenmedi."
            });
        }

        const usedUploadPayment = await getUploadPaymentUse(paymentId).catch(() => null);
        if (usedUploadPayment) {
            return res.status(409).json({
                success: false,
                code: "payment_used",
                error: "Bu ödeme zaten bir film için kullanıldı."
            });
        }

        const uploadRecord = await getPaymentRecord(paymentId);
        if (!uploadRecord || uploadRecord.pi_uid !== user.uid || uploadRecord.status !== "completed") {
            return res.status(402).json({
                success: false,
                code: "payment_not_completed",
                error: "Yükleme ücreti ödemesi tamamlanmadı."
            });
        }

        const uploadApiKey = await getPiApiKey();
        if (!uploadApiKey) {
            return res.status(503).json({ success: false, error: "Ödeme yapılandırması eksik (PI_API_KEY)." });
        }

        const uploadLookup = await piFetch(uploadApiKey, `/v2/payments/${encodeURIComponent(paymentId)}`);
        if (!uploadLookup.ok || !uploadLookup.data) {
            return res.status(502).json({
                success: false,
                error: "Ödeme bilgisi alınamadı. " + piErrorDetail(uploadLookup.data)
            });
        }

        const uploadPayment = uploadLookup.data;
        if (uploadPayment.user_uid && uploadPayment.user_uid !== user.uid) {
            return res.status(403).json({ success: false, error: "Bu ödeme bu kullanıcıya ait değil." });
        }
        if (!(uploadPayment.metadata && uploadPayment.metadata.type === "upload_fee")) {
            return res.status(400).json({ success: false, error: "Bu ödeme film yükleme ücreti değil." });
        }
        const pricingForUpload = await getPricingConfig();
        if (Number(uploadPayment.amount) < pricingForUpload.uploadFee) {
            return res.status(400).json({ success: false, error: "Ödeme tutarı yükleme ücretinden düşük." });
        }

        const title = String((req.body && req.body.title) || '').trim().slice(0, 120);
        const genre = normalizeGenre(String((req.body && req.body.genre) || '').trim()).slice(0, 60);
        const description = String((req.body && req.body.description) || '').trim().slice(0, 2000);
        const video_url = String((req.body && req.body.video_url) || '').trim();
        const poster_url = String((req.body && req.body.poster_url) || '').trim();
        const trailer_url = String((req.body && req.body.trailer_url) || '').trim();
        const release_year = req.body && req.body.release_year ? Number(req.body.release_year) : null;
        const duration_seconds = parseDurationSeconds(req.body && req.body.duration_seconds);

        if (!title) return res.status(400).json({ success: false, error: "Başlık gerekli." });
        if (!video_url) return res.status(400).json({ success: false, error: "Video linki gerekli." });
        if (!/^https?:\/\//i.test(video_url)) return res.status(400).json({ success: false, error: "Geçerli bir http/https video linki gir." });
        if (isInstagramReelsUrl(video_url)) {
            return res.status(400).json({ success: false, code: "instagram_reels_blocked", error: "Instagram Reels linkleri desteklenmiyor. Lütfen başka bir video linki kullan." });
        }
        if (duration_seconds !== null && duration_seconds <= 0) {
            return res.status(400).json({ success: false, code: "invalid_duration", error: "Video süresi 0 olamaz. Lütfen geçerli bir video linki kullan." });
        }
        if (poster_url && !/^https?:\/\//i.test(poster_url) && !/^data:image\//i.test(poster_url) && !/^\/assets\/posters\//i.test(poster_url)) return res.status(400).json({ success: false, error: "Geçerli bir poster URL'si gir." });
        if (poster_url && /^data:image\//i.test(poster_url) && poster_url.length > 1600000) return res.status(400).json({ success: false, error: "Poster görseli çok büyük. Daha küçük bir görsel seç." });

        if (isYoutubeUrl(video_url)) {
            const yt = await validateYoutubeEmbeddable(video_url);
            if (!yt.ok) return res.status(400).json({ success: false, error: yt.reason });
        }

        const duplicateVideo = await findActiveMovieByVideoUrl(video_url);
        if (duplicateVideo) {
            return res.status(409).json({
                success: false,
                code: "duplicate_video_url",
                error: "Bu film linki daha önce eklenmiş. Aynı link tekrar eklenemez."
            });
        }

        const base = title.toLowerCase()
            .replace(/\u0131/g,'i').replace(/\u011f/g,'g').replace(/\u00fc/g,'u').replace(/\u015f/g,'s').replace(/\u00f6/g,'o').replace(/\u00e7/g,'c')
            .replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0, 60) || 'film';
        const id = base + '-' + Date.now().toString(36).slice(-6);

        const movie = await createMovie({
            id, title, genre, description,
            poster_url: poster_url || null,
            trailer_url: trailer_url || null,
            video_url,
            creator_pi_uid: user.uid,
            duration_seconds,
            release_year,
            is_vertical: req.body.is_vertical === true || req.body.is_vertical === 'true' || req.body.is_vertical === 1 || req.body.is_vertical === '1',
            status: 'pending'
        });

        if (!movie) return res.status(500).json({ success: false, error: "Film kaydedilemedi." });

        await markUploadPaymentUsed(paymentId, movie.id);
        await notifyAdminsMoviePending(movie, 'Yeni film onay bekliyor');
        try { await createNotification(user.uid, 'movie_pending_creator', 'Filmin onaya gönderildi', (movie.title || 'Filmin') + ' onay bekliyor.', { movieId: movie.id }); } catch (e) { console.error('creator pending notify error:', e.message); }

        return res.json({ success: true, movie, pending: true });
    } catch (error) {
        console.error("Film oluşturma hatası:", error);
        return res.status(500).json({ success: false, error: "Film kaydedilemedi." });
    }
});

// İçerik üreticisi başvurusu
app.post("/api/creator/apply", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user) return res.status(401).json({ success: false, error: "Oturum bulunamadı." });

        const { message } = req.body || {};
        const result = await createCreatorApplication(user.uid, user.username, message);
        if (!result.ok) return res.status(400).json({ success: false, error: result.error });

        try {
            const admins = await getAdminPiUids();
            for (const adminUid of admins) {
                await createNotification(adminUid, 'creator_application', 'Yeni üretici başvurusu', (user.username || user.uid) + ' üretici başvurusu yaptı.', { uid: user.uid, username: user.username || '', applicationId: result.application && result.application.id });
            }
        } catch (e) { console.error('creator apply admin notify error:', e.message); }

        return res.json({ success: true, application: result.application });
    } catch (error) {
        console.error("Creator apply error:", error);
        return res.status(500).json({ success: false, error: "Başvuru oluşturulamadı." });
    }
});

app.get("/api/creator/status", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user) return res.status(401).json({ success: false, error: "Oturum bulunamadı." });

        const creator = await isCreator(user.uid);
        const application = await getLatestCreatorApplicationByUser(user.uid);
        return res.json({
            success: true,
            isCreator: creator,
            application: application || null
        });
    } catch (error) {
        console.error("Creator status error:", error);
        return res.status(500).json({ success: false, error: "Durum alınamadı." });
    }
});

app.post("/api/creator/cancel", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user) return res.status(401).json({ success: false, error: "Oturum bulunamadı." });

        const creator = await isCreator(user.uid);
        if (!creator) return res.status(400).json({ success: false, error: "Aktif içerik üreticiliğiniz yok." });

        const result = await cancelCreator(user.uid);
        if (!result.ok) return res.status(500).json({ success: false, error: "İptal işlemi başarısız." });

        try {
            await createNotification(user.uid, 'creator_cancelled', 'İçerik üreticiliği iptal edildi', 'İçerik üreticiliğiniz iptal edildi.', { by: user.uid });
        } catch (e) { console.error('creator cancel user notify error:', e.message); }
        try {
            const admins = await getAdminPiUids();
            for (const adminUid of admins) {
                await createNotification(adminUid, 'creator_cancelled', 'Üretici iptali', (user.username || user.uid) + ' içerik üreticiliğini iptal etti.', { uid: user.uid, username: user.username || '' });
            }
        } catch (e) { console.error('creator cancel admin notify error:', e.message); }

        return res.json({ success: true });
    } catch (error) {
        console.error("Creator cancel error:", error);
        return res.status(500).json({ success: false, error: "İptal işlemi başarısız." });
    }
});



// Kullanıcı: Film öne çıkarma başvurusunu iptal et
app.post("/api/creator/cancel-feature", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user) return res.status(401).json({ success: false, error: "Oturum bulunamadı." });

        const { movie_id } = req.body || {};
        if (!movie_id) return res.status(400).json({ success: false, error: "movie_id gerekli." });

        const result = await cancelFeature(user.uid, movie_id);
        if (!result.ok) return res.status(500).json({ success: false, error: result.error || "Öne çıkarma iptal edilemedi." });

        return res.json({ success: true });
    } catch (error) {
        console.error("Creator cancel feature error:", error);
        return res.status(500).json({ success: false, error: "Öne çıkarma iptal edilemedi." });
    }
});

// Admin: Tüm başvuruları listele
app.get("/api/admin/creator-applications", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user || !isAdminUser(user)) return res.status(403).json({ success: false, error: "Yetkisiz." });

        const applications = await listCreatorApplications();
        return res.json({ success: true, applications });
    } catch (error) {
        console.error("Admin creator applications error:", error);
        return res.status(500).json({ success: false, error: "Başvurular alınamadı." });
    }
});

// Admin: Onay bekleyen başvuru sayısı
app.get("/api/admin/creator-applications/count", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user || !isAdminUser(user)) return res.status(403).json({ success: false, error: "Yetkisiz." });

        const count = await countPendingCreatorApplications();
        return res.json({ success: true, count });
    } catch (error) {
        console.error("Admin creator applications count error:", error);
        return res.status(500).json({ success: false, error: "Sayısı alınamadı." });
    }
});

// Admin: Başvuru onayla
app.post("/api/admin/creator-applications/:id/approve", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user || !isAdminUser(user)) return res.status(403).json({ success: false, error: "Yetkisiz." });

        const { adminNote } = req.body || {};
        const result = await updateCreatorApplicationStatus(Number(req.params.id), 'approved', user.uid, adminNote);
        if (!result.ok) return res.status(400).json({ success: false, error: result.error });

        return res.json({ success: true });
    } catch (error) {
        console.error("Admin creator approve error:", error);
        return res.status(500).json({ success: false, error: "Onaylanamadı." });
    }
});

// Admin: Başvuru reddet
app.post("/api/admin/creator-applications/:id/reject", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user || !isAdminUser(user)) return res.status(403).json({ success: false, error: "Yetkisiz." });

        const { adminNote } = req.body || {};
        const result = await updateCreatorApplicationStatus(Number(req.params.id), 'rejected', user.uid, adminNote);
        if (!result.ok) return res.status(400).json({ success: false, error: result.error });

        return res.json({ success: true });
    } catch (error) {
        console.error("Admin creator reject error:", error);
        return res.status(500).json({ success: false, error: "Reddedilemedi." });
    }
});

app.post("/api/movies/:id/hide", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user) return res.status(401).json({ success: false, error: "Oturum bulunamadı." });

        const movie = await getMovie(req.params.id);
        if (!movie || movie.status !== 'published') {
            return res.status(404).json({ success: false, error: "Film bulunamadı." });
        }
        if (movie.creator_pi_uid !== user.uid) {
            return res.status(403).json({ success: false, error: "Bu işlem için yetkin yok." });
        }

        const result = await hideMovieForCreator(req.params.id, user.uid);
        if (!result.hidden) {
            return res.status(404).json({ success: false, error: "Film bulunamadı." });
        }

        // Gizlenen filmin poster/video dosyalarını sil (Supabase veya local, best-effort) + medya linklerini temizle
        if (movie.poster_url) {
            deletePosterFileIfAny(movie.poster_url).catch((e) => console.warn('Gizlenen film posteri silinemedi:', e.message));
        }
        const videoPath = supabasePosterPath(movie.video_url || '');
        if (videoPath) {
            deleteSupabaseObject(videoPath).catch((e) => console.warn('Gizlenen film videosu silinemedi:', e.message));
        }
        clearMovieLocalMediaUrls(movie.id, { poster_url: null, video_url: null }).catch(() => {});
        return res.json({ success: true });
    } catch (error) {
        console.error("Film gizleme hatası:", error);
        return res.status(500).json({ success: false, error: "Film kaldırılamadı." });
    }
});

app.get("/api/movies/:id", async (req, res) => {
    try {
        const movie = await getMovie(req.params.id);
        const user = await getAuthUser(req);
        const admin = isAdminUser(user);

        if (!movie || (movie.status !== 'published' && !admin)) {
            return res.status(404).json({
                success: false,
                error: "Film bulunamadı."
            });
        }

        const canWatchFull = user ? (admin || await isSubscribed(user.uid)) : false;
        let likedByMe = false;
        let favoritedByMe = false;
        let myWatch = { watchCoeff: 0, watchRatio: 0, watchedSeconds: 0 };
        if (user) {
            const [likedIds, favoritedIds, watchProg] = await Promise.all([
                listLikedMovieIds(user.uid),
                listFavoritedMovieIds(user.uid),
                getMyWatchProgress(movie.id, user.uid).catch(() => ({ watchCoeff: 0, watchRatio: 0, watchedSeconds: 0 }))
            ]);
            likedByMe = likedIds.includes(movie.id);
            favoritedByMe = favoritedIds.includes(movie.id);
            myWatch = watchProg || myWatch;
        }

        const ratingSummary = await getMovieRatingSummary(movie.id, user ? user.uid : null);
        const lang = String(req.query.lang || '').toLowerCase().slice(0,5);
        const movieOut = (lang && lang !== 'tr') ? await getOrTranslateMovie(movie, lang) : movie;

        const detailMovie = {
                ...movieOut,
                liked_by_me: likedByMe,
                favorited_by_me: favoritedByMe,
                is_owner: Boolean(user && movie.creator_pi_uid === user.uid),
                my_watch_coeff: Math.max(0, Math.min(1, Number(myWatch.watchCoeff || 0))),
                my_watch_ratio: Math.max(0, Math.min(1, Number(myWatch.watchRatio || 0))),
                my_watched_seconds: Math.max(0, Math.floor(Number(myWatch.watchedSeconds || 0))),
                video_url: canWatchFull ? movie.video_url : null
            };
        if (!admin) delete detailMovie.creator_pi_uid;

        return res.json({
            success: true,
            canWatchFull,
            movie: detailMovie
        });
    } catch (error) {
        console.error("Film detay hatası:", error);
        return res.status(500).json({
            success: false,
            error: "Film yüklenemedi."
        });
    }
});

// Film beğeni durumu / toggle
app.get("/api/movies/:id/like", async (req, res) => {
    try {
        const user = await getAuthUser(req);

        if (!user) {
            return res.status(401).json({
                success: false,
                error: "Oturum bulunamadı."
            });
        }

        const liked = await isMovieLiked(req.params.id, user.uid);

        return res.json({ success: true, liked });
    } catch (error) {
        console.error("Film beğeni durumu hatası:", error);
        return res.status(500).json({
            success: false,
            error: "Beğeni durumu alınamadı."
        });
    }
});

app.post("/api/movies/:id/like", async (req, res) => {
    try {
        const user = await getAuthUser(req);

        if (!user) {
            return res.status(401).json({
                success: false,
                error: "Oturum bulunamadı."
            });
        }

        const liked = await toggleMovieLike(req.params.id, user.uid);

        return res.json({ success: true, liked });
    } catch (error) {
        console.error("Film beğeni hatası:", error);
        return res.status(500).json({
            success: false,
            error: "Beğeni alınamadı."
        });
    }
});


// Favori (izleme listesi) toggle
app.post("/api/movies/:id/favorite", async (req, res) => {
    try {
        const user = await getAuthUser(req);

        if (!user) {
            return res.status(401).json({
                success: false,
                error: "Oturum bulunamadı."
            });
        }

        const result = await toggleMovieFavorite(req.params.id, user.uid);

        return res.json({ success: true, favorited: result.favorited });
    } catch (error) {
        console.error("Favori hatası:", error);
        return res.status(500).json({
            success: false,
            error: "Favori güncellenemedi."
        });
    }
});

// Film yorumları (üst ve alt yorumlar parent_id ile zincirli)
app.get("/api/movies/:id/comments", async (req, res) => {
    try {
        const comments = await listComments(req.params.id);

        return res.json({ success: true, comments });
    } catch (error) {
        console.error("Film yorumları hatası:", error);
        return res.status(500).json({
            success: false,
            error: "Yorumlar alınamadı."
        });
    }
});

app.post("/api/movies/:id/comments", async (req, res) => {
    try {
        const user = await getAuthUser(req);

        if (!user) {
            return res.status(401).json({
                success: false,
                error: "Oturum bulunamadı."
            });
        }

        const content = String((req.body && req.body.content) || "").trim();
        const parentId = (req.body && req.body.parentId) ? Number(req.body.parentId) : null;

        if (!content) {
            return res.status(400).json({
                success: false,
                error: "Yorum boş olamaz."
            });
        }

        if (content.length > 1000) {
            return res.status(400).json({
                success: false,
                error: "Yorum en fazla 1000 karakter olabilir."
            });
        }

        if (parentId) {
            const parent = await getCommentById(parentId);
            if (!parent || String(parent.movie_id) !== String(req.params.id)) {
                return res.status(400).json({
                    success: false,
                    error: "Yanıtlanacak yorum bulunamadı."
                });
            }
        }

        const comment = await createComment(req.params.id, user.uid, content, parentId);

        if (!comment) {
            return res.status(500).json({
                success: false,
                error: "Yorum kaydedilemedi."
            });
        }

        
        // Yanıt geldiyse yorum sahibine bildirim
        if (parentId) {
            try {
                const parent = await getCommentById(parentId);
                if (parent && parent.pi_uid && parent.pi_uid !== user.uid) {
                    await createNotification(parent.pi_uid, 'comment_reply', 'Yorumuna yanıt geldi', (user.username || 'Bir kullanıcı') + ' yorumuna yanıt verdi.', { movieId: req.params.id, commentId: comment.id, parentId });
                }
            } catch (e) { console.error("Reply notification error:", e.message); }
        }

        // Film sahibine yeni yorum bildirimi
        try {
            const movie = await getMovie(req.params.id);
            if (movie && movie.creator_pi_uid && movie.creator_pi_uid !== user.uid) {
                await createNotification(movie.creator_pi_uid, 'movie_comment', 'Filminde yeni yorum', (user.username || 'Bir kullanıcı') + ' "' + (movie.title || 'filmine') + '" filmine yorum yaptı.', { movieId: req.params.id, commentId: comment.id });
            }
        } catch (e) { console.error("Movie comment notification error:", e.message); }
return res.json({ success: true, comment });
    } catch (error) {
        console.error("Film yorumu hatası:", error);
        return res.status(500).json({
            success: false,
            error: "Yorum kaydedilemedi."
        });
    }
});

// Tam film izlenmesini kaydet (abonelik gerekir)
// Yorum sil (sadece sahibi)
app.delete("/api/comments/:id", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user) return res.status(401).json({ success: false, error: "Oturum bulunamadı." });

        const result = await deleteComment(Number(req.params.id), user.uid);
        if (!result.deleted) {
            return res.status(403).json({ success: false, error: "Yorum silinemedi." });
        }
        return res.json({ success: true });
    } catch (error) {
        console.error("Yorum silme hatası:", error);
        return res.status(500).json({ success: false, error: "Yorum silinemedi." });
    }
});

// Yorum raporla
app.post("/api/comments/:id/report", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user) return res.status(401).json({ success: false, error: "Oturum bulunamadı." });

        const reason = String((req.body && req.body.reason) || "").slice(0, 500);
        await reportComment(Number(req.params.id), user.uid, reason);
        return res.json({ success: true });
    } catch (error) {
        console.error("Yorum rapor hatası:", error);
        return res.status(500).json({ success: false, error: "Rapor gönderilemedi." });
    }
});

// Film puanı (1-5)
app.post("/api/movies/:id/rating", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user) return res.status(401).json({ success: false, error: "Oturum bulunamadı." });

        const rating = Number(req.body && req.body.rating);
        if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
            return res.status(400).json({ success: false, error: "Puan 1-5 arasında olmalı." });
        }

        await setMovieRating(req.params.id, user.uid, rating);
        const summary = await getMovieRatingSummary(req.params.id, user.uid);
        return res.json({ success: true, ...summary });
    } catch (error) {
        console.error("Puan hatası:", error);
        return res.status(500).json({ success: false, error: "Puan kaydedilemedi." });
    }
});

app.post("/api/movies/:id/view", viewLimiter, async (req, res) => {
    try {
        const user = await getAuthUser(req);

        if (!user) {
            return res.status(401).json({
                success: false,
                error: "Oturum bulunamadı."
            });
        }

        const movie = await getMovie(req.params.id);

        if (!movie || movie.status !== 'published') {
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

        const dbUser = await getUserByPiUid(user.uid);
        if (!hasValidPayoutWallet(dbUser && dbUser.payout_wallet)) {
            return res.status(403).json({
                success: false,
                code: "payout_wallet_required",
                error: "Video izlemek ve ödeme alabilmek için önce profilinize geçerli bir Pi cüzdan adresi ekleyin."
            });
        }

        // Not: kendi filminde sayaç şimdilik aktif (kullanıcı isteği).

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

app.post("/api/movies/:id/orientation", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user) return res.status(401).json({ success: false, error: "Oturum bulunamadı." });
        const movie = await getMovie(req.params.id);
        if (!movie) return res.status(404).json({ success: false, error: "Film bulunamadı." });
        const isVertical = req.body && (req.body.isVertical === true || req.body.isVertical === 'true' || req.body.isVertical === 1 || req.body.isVertical === '1');
        await setMovieVertical(movie.id, isVertical);
        return res.json({ success: true, isVertical: !!isVertical });
    } catch (error) {
        console.error("Movie orientation error:", error);
        return res.status(500).json({ success: false, error: "Yön kaydedilemedi." });
    }
});

// Gelir modeli ve tahmini dağılım (şeffaf özet)
app.post("/api/watch-progress/:id", viewLimiter, async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user) return res.status(401).json({ success: false, error: "Oturum bulunamadi." });
        const movie = await getMovie(req.params.id);
        if (!movie || movie.status !== 'published') return res.status(404).json({ success: false, error: "Film bulunamadi." });
        const watchedSeconds = Math.max(0, Math.floor(Number((req.body || {}).watchedSeconds || (req.body || {}).deltaSeconds || 0)));
        const durationSeconds = Math.max(0, Math.floor(Number((req.body || {}).durationSeconds || movie.duration_seconds || 0)));
        const result = await updateWatchProgress(movie.id, user.uid, watchedSeconds, durationSeconds);
        return res.json({ success: true, progress: result });
    } catch (error) {
        console.error("Watch progress error:", error);
        return res.status(500).json({ success: false, error: "Izleme ilerlemesi kaydedilemedi." });
    }
});

app.post("/api/movies/:id/watch-progress", viewLimiter, async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user) return res.status(401).json({ success: false, error: "Oturum bulunamadi." });

        const movie = await getMovie(req.params.id);
        if (!movie || movie.status !== 'published') {
            return res.status(404).json({ success: false, error: "Film bulunamadi." });
        }

        const watchedSeconds = Math.max(0, Math.floor(Number((req.body || {}).watchedSeconds || 0)));
        const durationSeconds = Math.max(0, Math.floor(Number((req.body || {}).durationSeconds || movie.duration_seconds || 0)));
        const result = await updateWatchProgress(movie.id, user.uid, watchedSeconds, durationSeconds);
        return res.json({ success: true, progress: result });
    } catch (error) {
        console.error("Watch progress error:", error);
        return res.status(500).json({ success: false, error: "Izleme ilerlemesi kaydedilemedi." });
    }
});

app.get("/api/revenue", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        const snapshot = await getRevenueSnapshot();
        const movies = await listMovies();

        // Gelir sayfası kazancı takvim ayına göre hesaplanır (Kazananlar ile aynı dönem)
        const currentMonth = new Date().toISOString().slice(0, 7);
        const monthViewRows = await getMonthViewRows(currentMonth, user ? user.uid : null);

        const totalViews = monthViewRows.reduce(
            (sum, row) => sum + Number(row.views),
            0
        );

        const monthlyPool = Number(await getProratedMonthPool(currentMonth)) || 0;
        const revenuePricing = await getPricingConfig();
        const split = revenueSplitFromPricing(revenuePricing);
        const viewersPool = monthlyPool * split.viewers;
        const creatorsPool = monthlyPool * split.creators;
        const platformPool = monthlyPool * split.platform;
        const reservePool = monthlyPool * split.reserve;

        const viewsByMovie = new Map(
            monthViewRows.map((row) => [row.movie_id, Number(row.views)])
        );
        const myViewsByMovie = new Map(
            monthViewRows.map((row) => [row.movie_id, Math.min(1, Number(row.my_views) || 0)])
        );
        const myCoeffByMovie = new Map(
            monthViewRows.map((row) => [row.movie_id, Math.max(0, Math.min(1, Number(row.my_watch_coeff) || 0))])
        );

        let myTotalPi = 0;
        let myCreatorTotalPi = 0;

        const rows = movies
            .map((movie) => {
                const views = viewsByMovie.get(movie.id) || 0;
                const share = totalViews > 0 ? views / totalViews : 0;

                // İzleyici havuzu izleyicilere, üretici havuzu filmin üreticisine gider
                const viewerPoolPi = viewersPool * share;
                const creatorPi = creatorsPool * share;
                const perViewerPi = views > 0 ? viewerPoolPi / views : 0;

                // Aynı kişi aynı filmden yalnızca bir kez kazanç sağlar.
                // Politika (K4/C): kendi film izleme kazancı da verilir (ayda film başına 1 izlenme).
                const isOwnFilm = Boolean(user && movie.creator_pi_uid && movie.creator_pi_uid === user.uid);
                const myViews = Math.min(1, myViewsByMovie.get(movie.id) || 0);
                const myCoeff = Math.max(0, Math.min(1, Number(myCoeffByMovie.get(movie.id) || 0)));
                const myShare = views > 0 ? (myViews * myCoeff) / views : 0;
                const myEstimatedPi = viewerPoolPi * myShare;

                myTotalPi += myEstimatedPi;

                // Üretici olarak kendi filminin gelirinden (üretici payı) kazanç sağlar.
                if (isOwnFilm && creatorPi > 0) {
                    myCreatorTotalPi += creatorPi;
                }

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

        // Popülerlik (Top 10) ödülü: platform+rezerv+yükleme+öne çıkarma havuzunun %top10RewardPercent'i
        // Dağıtım: ilk 10 film (skora göre) arasında puanlama sistemine göre skor ağırlıklı bölünür; aynı üreticinin birden fazla filmi varsa her film payı ayrıca yazılır.
        let myPopularityPi = 0;
        let top10RewardPoolPi = 0;
        try {
            let uploadFees = 0;
            let featureFees = 0;
            try {
                const { pool } = require('./db');
                if (pool) {
                    const feat = await pool.query(`select coalesce(sum(amount_pi),0) as total from movie_features where created_at >= date_trunc('month', now() at time zone 'UTC') and created_at < date_trunc('month', now() at time zone 'UTC') + interval '1 month'`);
                    featureFees = Number(feat.rows[0].total || 0);
                    const upRaw = await pool.query(`select value from settings where key='upload_payment_uses' limit 1`);
                    const map = upRaw.rows[0] ? JSON.parse(upRaw.rows[0].value) : {};
                    const ids = Object.keys(map || {});
                    if (ids.length) {
                        const up = await pool.query(`select coalesce(sum(amount),0) as total from payments where status='completed' and payment_id = any($1::text[]) and created_at >= date_trunc('month', now() at time zone 'UTC') and created_at < date_trunc('month', now() at time zone 'UTC') + interval '1 month'`, [ids]);
                        uploadFees = Number(up.rows[0].total || 0);
                    }
                }
            } catch (_) {}

            const ownerPool = platformPool + reservePool + uploadFees + featureFees;
            const pct = Number(revenuePricing.top10RewardPercent || 0) / 100;
            top10RewardPoolPi = ownerPool * pct;

            const ranked = movies.map((m) => {
                const score = (Number(m.view_count || 0) * 0.40) + (Number(m.comment_count || 0) * 0.30) + (Number(m.like_count || 0) * 0.20) + (Number(m.favorite_count || 0) * 0.10) + (Number(m.avg_rating || 0) * 0.50);
                return { id: m.id, creator_pi_uid: m.creator_pi_uid, score: Number(score.toFixed(6)) };
            }).sort((a, b) => b.score - a.score || String(a.id).localeCompare(String(b.id)));

            const top = ranked.slice(0, 10).filter((x) => x.score > 0);
            const scoreSum = top.reduce((s, x) => s + x.score, 0);
            if (user && top10RewardPoolPi > 0 && scoreSum > 0) {
                for (const item of top) {
                    if (item.creator_pi_uid === user.uid) {
                        myPopularityPi += top10RewardPoolPi * (item.score / scoreSum);
                    }
                }
            }
        } catch (e) {
            console.error('Popularity reward calc error:', e && e.message ? e.message : e);
        }

        // ---- Geçmiş ay kazançları ----
        const titleById = new Map(movies.map((movie) => [movie.id, movie.title]));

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
            const monthViewers = monthPool * split.viewers;
            const monthCreators = monthPool * split.creators;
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
                    const isOwnFilm = myFilmIds.has(row.movie_id);
                    const myViews = isOwnFilm ? 0 : Math.min(1, Number(row.my_views) || 0);
                    const myCoeff = isOwnFilm ? 0 : Math.max(0, Math.min(1, Number(row.my_watch_coeff) || 0));
                    const myPi = views > 0 ? viewerPool * ((myViews * myCoeff) / views) : 0;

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
            month: currentMonth,
            currency: "Pi",
            subscribers: snapshot.subscribers,
            subscriptionPrice: revenuePricing.subscriptionPrice,
            subscriptionDays: revenuePricing.subscriptionDays,
            monthlyPool,
            split,
            amounts: {
                viewers: viewersPool,
                creators: creatorsPool,
                platform: platformPool,
                reserve: reservePool
            },
            totalViews,
            top10RewardPoolPi,
            myEarnings: {
                loggedIn: Boolean(user),
                viewerTotalPi: myTotalPi,
                creatorTotalPi: myCreatorTotalPi,
                popularityPi: myPopularityPi,
                totalPi: myTotalPi + myCreatorTotalPi + myPopularityPi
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
        const user = await getAuthUser(req);

        if (!user) {
            return res.status(401).json({
                success: false,
                error: "Oturum bulunamadı."
            });
        }

        const subscription = await getSubscription(user.uid);
        const pricing = await getPricingConfig();

        return res.json({
            success: true,
            active: subscription.active,
            endsAt: subscription.endsAt,
            price: pricing.subscriptionPrice,
            days: pricing.subscriptionDays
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
        const user = await getAuthUser(req);

        if (!user) {
            return res.status(401).json({
                success: false,
                error: "Oturum bulunamadı."
            });
        }

        const [
            subscription,
            payments,
            language,
            watchHistory,
            favorites,
            avatarUrl,
            payoutWallet,
            featuredResult,
            userSettings
        ] = await Promise.all([
            getSubscription(user.uid),
            listUserPayments(user.uid, 500),
            getUserLanguage(user.uid),
            listUserWatchHistory(user.uid, 50),
            listUserFavorites(user.uid, 50),
            getUserAvatar(user.uid),
            getUserPayoutWallet(user.uid),
            listUserFeaturedMovies(user.uid).catch((e) => { console.error('featured list error:', e.message); return []; }),
            getUserSettings(user.uid).catch(() => ({ rewatchWatchedThisMonth: false, handPreference: 'left' }))
        ]);
        let featured = Array.isArray(featuredResult) ? featuredResult : [];

        // Üreticinin filmleri: bu ayki ve toplam izlenme + üretici kazançları
        // Üreticinin filmleri + gelir verileri (paralel)
        const [creatorFilms, snapshot, poolEntries, pricing, revenueSplit] = await Promise.all([
            listMoviesByCreator(user.uid),
            getRevenueSnapshot(REVENUE_PERIOD_DAYS),
            listMonthlyPools(),
            getPricingConfig(),
            getRevenueSplit()
        ]);
        const monthTotalViews = snapshot.views.reduce(
            (sum, row) => sum + Number(row.views),
            0
        );
        const creatorsPool =
            Number(snapshot.paymentPool || 0) * (Number(revenueSplit.creators || 0));

        // Geçmiş ayların havuzları ve film izlenmeleri
        const currentMonth = new Date().toISOString().slice(0, 7);
        const creatorsShare = Number(pricing.creatorShare || 0) / 100;

        const pastMonthEntries = (poolEntries || []).filter((entry) => entry.month !== currentMonth);
        const pastMonths = (await Promise.all(pastMonthEntries.map(async (entry) => {
            const monthRows = await getMonthViewRows(entry.month, null);
            const monthViews = monthRows.reduce((sum, row) => sum + Number(row.views), 0);
            return {
                month: entry.month,
                creatorsPool: Number(entry.pool_pi) * creatorsShare,
                totalViews: monthViews,
                byMovie: new Map(monthRows.map((row) => [row.movie_id, Number(row.views)]))
            };
        })));

        const films = creatorFilms.map((film) => {
            const monthViews = Number(film.this_month_view_count) || 0;
            const totalViews = Number(film.view_count) || 0;
            const filmCreatorPi =
                monthTotalViews > 0
                    ? creatorsPool * (monthViews / monthTotalViews)
                    : 0;

            // Bu liste yalnızca kullanıcının kendi filmlerini içerir.
            // Kendi filmini izlemek izleyici kazancı sağlamaz.
            const myViews = 0;
            const estimatedPi = 0;

            // Son Ay Kazancı = bu ayki üretici kazancı
            const lastMonthPi = filmCreatorPi;
            let allTimePi = filmCreatorPi;

            for (const monthData of pastMonths) {
                const filmMonthViews = monthData.byMovie.get(film.id) || 0;
                const creatorSharePi =
                    monthData.totalViews > 0
                        ? monthData.creatorsPool * (filmMonthViews / monthData.totalViews)
                        : 0;

                allTimePi += creatorSharePi;
            }

            // Popülerlik puanları (ana sayfa ile aynı formül: view*0.40 + comment*0.30 + like*0.20 + fav*0.10 + rating*0.50)
            const monthPop =
                (monthViews * 0.40) +
                (Number(film.comment_count || 0) * 0.30) +
                (Number(film.like_count || 0) * 0.20) +
                (Number(film.favorite_count || 0) * 0.10) +
                (Number(film.avg_rating || 0) * 0.50);
            const totalPop =
                (totalViews * 0.40) +
                (Number(film.comment_count || 0) * 0.30) +
                (Number(film.like_count || 0) * 0.20) +
                (Number(film.favorite_count || 0) * 0.10) +
                (Number(film.avg_rating || 0) * 0.50);

            return {
                id: film.id,
                title: film.title,
                poster_url: film.poster_url || '',
                video_url: film.video_url || '',
                hls_url: film.hls_url || '',
                created_at: film.created_at || null,
                monthViews,
                totalViews,
                monthPopularity: Number(monthPop.toFixed(2)),
                totalPopularity: Number(totalPop.toFixed(2)),
                filmPool: 0,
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

        let spending = { monthly: 0, total: 0 };
        try {
            const { pool } = require('./db');
            if (pool) {
                const sr = await pool.query(`
                    select
                        coalesce(sum(case when date_trunc('month', coalesce(completed_at,created_at) at time zone 'UTC') = date_trunc('month', now() at time zone 'UTC') then amount else 0 end),0)::float as monthly,
                        coalesce(sum(amount),0)::float as total
                    from payments where pi_uid=$1 and status='completed'`, [user.uid]);
                spending = { monthly: Number(sr.rows[0].monthly || 0), total: Number(sr.rows[0].total || 0) };
            }
        } catch (_) {}

        let followStats = { followers: 0, following: 0 };
        try {
            const { pool } = require('./db');
            if (pool) {
                const [followersRes, followingRes] = await Promise.all([
                    pool.query(`select count(*)::int as c from user_follows where followed_pi_uid = $1`, [user.uid]),
                    pool.query(`select count(*)::int as c from user_follows where follower_id = $1`, [user.uid])
                ]);
                followStats = {
                    followers: Number((followersRes.rows[0] && followersRes.rows[0].c) || 0),
                    following: Number((followingRes.rows[0] && followingRes.rows[0].c) || 0)
                };
            }
        } catch (_) {}

        const creator = await isCreator(user.uid);

        return res.json({
            success: true,
            user: { uid: user.uid, username: user.username, language, avatarUrl: avatarUrl || null, payoutWallet: payoutWallet || '', isAdmin: isAdminUser(user), isCreator: creator, rewatchWatchedThisMonth: Boolean(userSettings && userSettings.rewatchWatchedThisMonth), handPreference: (userSettings && userSettings.handPreference === 'right') ? 'right' : 'left' },
            subscription: { ...subscription, remainingDays },
            payments,
            films,
            videoCount: Array.isArray(films) ? films.length : 0,
            followerCount: followStats.followers,
            followingCount: followStats.following,
                        watchHistory,
            favorites,
            featured,
            spending,
            price: pricing.subscriptionPrice,
            days: pricing.subscriptionDays,
            uploadFee: pricing.uploadFee,
            featureFee: pricing.featureFee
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
// Profil avatarı yükle (küçük data URL)
app.post("/api/profile/avatar", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user) return res.status(401).json({ success: false, error: "Oturum bulunamadı." });

        const { avatarDataUrl } = req.body || {};
        if (typeof avatarDataUrl !== 'string' || !/^data:image\/(png|jpeg|jpg|webp);base64,/.test(avatarDataUrl)) {
            return res.status(400).json({ success: false, error: "Geçersiz avatar." });
        }
        // ~200KB limit
        if (avatarDataUrl.length > 280000) {
            return res.status(400).json({ success: false, error: "Avatar çok büyük (maks 200KB)." });
        }

        await updateUserAvatar(user.uid, avatarDataUrl);
        return res.json({ success: true, avatarUrl: avatarDataUrl });
    } catch (error) {
        console.error("Avatar güncelleme hatası:", error);
        return res.status(500).json({ success: false, error: "Avatar güncellenemedi." });
    }
});

app.post("/api/profile/payout-wallet", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user) return res.status(401).json({ success: false, error: "Oturum bulunamadı." });
        const wallet = String((req.body || {}).payoutWallet || '').trim().toUpperCase().replace(/[^A-Z2-7]/g, '').slice(0, 56);
        if (wallet && !/^G[A-Z2-7]{55}$/.test(wallet)) {
            return res.status(400).json({ success: false, error: "Geçersiz Pi cüzdan adresi. G ile başlamalı, 56 karakter olmalı (A-Z ve 2-7)." });
        }

        if (wallet) {
            try {
                const controller = new AbortController();
                const timer = setTimeout(() => controller.abort(), 8000);
                const r = await fetch('https://api.mainnet.minepi.com/accounts/' + encodeURIComponent(wallet), {
                    method: 'GET',
                    headers: { 'Accept': 'application/json' },
                    signal: controller.signal
                });
                clearTimeout(timer);
                if (r.status === 404) {
                    return res.status(400).json({ success: false, code: 'wallet_not_active', error: 'Bu Pi cüzdan adresi aktif değil veya henüz oluşturulmamış.' });
                }
                if (!r.ok) {
                    return res.status(502).json({ success: false, code: 'wallet_check_failed', error: 'Cüzdan doğrulaması yapılamadı. Lütfen tekrar dene.' });
                }
                // 200 OK => aktif; ek kontrol: dönen account_id/id girilen adresle aynı olmalı
                const account = await r.json().catch(() => null);
                const returnedId = String((account && (account.account_id || account.id)) || '').trim().toUpperCase();
                if (!returnedId || returnedId !== wallet) {
                    return res.status(502).json({ success: false, code: 'wallet_check_failed', error: 'Cüzdan doğrulaması beklenen yanıtı vermedi. Lütfen tekrar dene.' });
                }
            } catch (e) {
                console.error('Payout wallet activation check error:', e && e.message ? e.message : e);
                return res.status(502).json({ success: false, code: 'wallet_check_failed', error: 'Cüzdan doğrulaması yapılamadı. Lütfen tekrar dene.' });
            }
        }

        await setUserPayoutWallet(user.uid, wallet);
        return res.json({ success: true, payoutWallet: wallet });
    } catch (error) {
        console.error("Payout wallet save error:", error);
        return res.status(500).json({ success: false, error: "Cüzdan adresi kaydedilemedi." });
    }
});

app.post("/api/profile/settings", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user) return res.status(401).json({ success: false, error: "Oturum bulunamadı." });

        const patch = {};
        if (Object.prototype.hasOwnProperty.call(req.body || {}, 'rewatchWatchedThisMonth')) {
            patch.rewatchWatchedThisMonth = Boolean(req.body.rewatchWatchedThisMonth);
        }
        if (Object.prototype.hasOwnProperty.call(req.body || {}, 'handPreference')) {
            const hp = req.body.handPreference === 'right' ? 'right' : 'left';
            patch.handPreference = hp;
        }
        if (!Object.keys(patch).length) {
            return res.status(400).json({ success: false, error: "Ayar değeri gerekli." });
        }
        await setUserSettings(user.uid, patch);
        const saved = await getUserSettings(user.uid);
        return res.json({ success: true, settings: saved });
    } catch (error) {
        console.error("Profile settings update error:", error);
        return res.status(500).json({ success: false, error: "Ayarlar güncellenemedi." });
    }
});

app.post("/api/profile/language", async (req, res) => {
    try {
        const user = await getAuthUser(req);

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
app.post("/api/payments/approve", paymentLimiter, async (req, res) => {
    try {
        const user = await getAuthUser(req);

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

        if (!payment.user_uid || payment.user_uid !== user.uid) {
            return res.status(403).json({
                success: false,
                error: "Bu ödeme bu kullanıcıya ait değil."
            });
        }

        const meta = (payment && payment.metadata && typeof payment.metadata === 'object') ? payment.metadata : {};
        const paymentPurpose = meta.type === 'upload_fee' ? 'upload_fee' : (meta.type === 'feature_fee' ? 'feature_fee' : 'subscription');
        const pricingForPayment = await getPricingConfig();
        let requiredAmount = pricingForPayment.subscriptionPrice;
        let featureMonths = null;
        if (paymentPurpose === 'upload_fee') {
            requiredAmount = pricingForPayment.uploadFee;
        } else if (paymentPurpose === 'feature_fee') {
            featureMonths = featurePlanMonths(meta.months);
            if (!featureMonths) return res.status(400).json({ success: false, error: "Öne çıkarma süresi geçersiz." });
            requiredAmount = featurePriceForMonths(featureMonths, pricingForPayment.featureFee);
            const movie = await getMovie(String(meta.movieId || ''));
            if (!movie) return res.status(404).json({ success: false, error: "Film bulunamadı." });
            if (movie.status !== 'published') return res.status(400).json({ success: false, error: "Yalnızca yayındaki filmler öne çıkarılabilir." });
            if (movie.creator_pi_uid !== user.uid) return res.status(403).json({ success: false, error: "Sadece kendi filmini öne çıkarabilirsin." });
        }
        if (Number(payment.amount) < Number(requiredAmount)) {
            return res.status(400).json({
                success: false,
                error: paymentPurpose === 'upload_fee'
                    ? "Ödeme tutarı yükleme ücretinden düşük."
                    : (paymentPurpose === 'feature_fee'
                        ? "Ödeme tutarı öne çıkarma ücretinden düşük."
                        : "Ödeme tutarı abonelik ücretinden düşük.")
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
app.post("/api/payments/complete", paymentLimiter, async (req, res) => {
    try {
        const user = await getAuthUser(req);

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

        if (!payment.user_uid || payment.user_uid !== user.uid) {
            return res.status(403).json({
                success: false,
                error: "Bu ödeme bu kullanıcıya ait değil."
            });
        }

        const meta = (payment && payment.metadata && typeof payment.metadata === 'object') ? payment.metadata : {};
        const paymentPurpose = meta.type === 'upload_fee' ? 'upload_fee' : (meta.type === 'feature_fee' ? 'feature_fee' : 'subscription');
        const pricingForPayment = await getPricingConfig();
        let requiredAmount = pricingForPayment.subscriptionPrice;
        let featureMonths = null;
        if (paymentPurpose === 'upload_fee') {
            requiredAmount = pricingForPayment.uploadFee;
        } else if (paymentPurpose === 'feature_fee') {
            featureMonths = featurePlanMonths(meta.months);
            if (!featureMonths) return res.status(400).json({ success: false, error: "Öne çıkarma süresi geçersiz." });
            requiredAmount = featurePriceForMonths(featureMonths, pricingForPayment.featureFee);
            const movie = await getMovie(String(meta.movieId || ''));
            if (!movie) return res.status(404).json({ success: false, error: "Film bulunamadı." });
            if (movie.status !== 'published') return res.status(400).json({ success: false, error: "Yalnızca yayındaki filmler öne çıkarılabilir." });
            if (movie.creator_pi_uid !== user.uid) return res.status(403).json({ success: false, error: "Sadece kendi filmini öne çıkarabilirsin." });
        }
        if (Number(payment.amount) < Number(requiredAmount)) {
            return res.status(400).json({
                success: false,
                error: paymentPurpose === 'upload_fee'
                    ? "Ödeme tutarı yükleme ücretinden düşük."
                    : (paymentPurpose === 'feature_fee'
                        ? "Ödeme tutarı öne çıkarma ücretinden düşük."
                        : "Ödeme tutarı abonelik ücretinden düşük.")
            });
        }

        const transactionId =
            txid ||
            (payment.transaction && payment.transaction.txid) ||
            null;

        if (!transactionId) {
            // Takılı/iptal edilmiş ödeme: Pi tarafında da iptal etmeyi dene ki SDK bloklanmasın
            try {
                await piFetch(apiKey, `/v2/payments/${encodeURIComponent(paymentId)}/cancel`, { method: "POST" });
            } catch (_) {}
            try { await recordPayment(paymentId, user.uid, Number(payment.amount || 0), "cancelled", null); } catch (_) {}
            return res.json({ success: true, cancelled: true, reason: "missing_txid" });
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

        if (paymentPurpose === 'upload_fee') {
            await recordPayment(
                paymentId,
                user.uid,
                Number(payment.amount),
                "completed",
                transactionId
            );
            return res.json({ success: true, purpose: "upload_fee" });
        }

        if (paymentPurpose === 'feature_fee') {
            await recordPayment(
                paymentId,
                user.uid,
                Number(payment.amount),
                "completed",
                transactionId
            );
            await createMovieFeature({
                movieId: String(meta.movieId || ''),
                piUid: user.uid,
                paymentId,
                amountPi: Number(payment.amount),
                months: featureMonths
            });
            return res.json({ success: true, purpose: "feature_fee" });
        }

        const endsAt = await activateSubscription(
            user.uid,
            paymentId,
            Number(payment.amount),
            pricingForPayment.subscriptionDays
        );

        await recordPayment(
            paymentId,
            user.uid,
            Number(payment.amount),
            "completed",
            transactionId
        );

        try {
            await createNotification(user.uid, 'subscription_activated', 'Aboneliğin aktif', 'Ödemen alındı ve aboneliğin aktif edildi.', { paymentId, endsAt });
        } catch (e) { console.error('Sub notif error:', e.message); }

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
app.post("/api/auth/verify", authLimiter, async (req, res) => {
    const __t0 = Date.now();
    const __mark = (name, extra) => console.log('[auth-verify-timing]', name, (Date.now()-__t0)+'ms', extra || '');
    try {
        const { accessToken } = req.body;

        if (!accessToken || typeof accessToken !== "string") {
            return res.status(400).json({
                success: false,
                error: "Access token gerekli."
            });
        }

        __mark('before_pi_me');
        const piResponse = await fetch(
            "https://api.minepi.com/v2/me",
            {
                method: "GET",
                headers: {
                    Authorization: `Bearer ${accessToken}`
                }
            }
        );
        __mark('after_pi_me', 'status=' + piResponse.status);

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

        __mark('before_upsertUser');
        await upsertUser(piUser.uid, piUser.username);
        __mark('after_upsertUser');

        const language = await getUserLanguage(piUser.uid);
        __mark('after_getUserLanguage');
        const tokenVersion = await getTokenVersion(piUser.uid);
        __mark('after_getTokenVersion');

        // FeeFlix oturum token'ı
        const sessionToken = jwt.sign(
            {
                uid: piUser.uid,
                username: piUser.username,
                tv: tokenVersion
            },
            JWT_SECRET,
            {
                expiresIn: "7d",
                issuer: "FeeFlix"
            }
        );

        __mark('done');
        return res.json({
            success: true,
            sessionToken,
            user: {
                uid: piUser.uid,
                username: piUser.username,
                language,
                isAdmin: isAdminUser({ uid: piUser.uid, username: piUser.username })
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
        const user = await getAuthUser(req);

        if (!user) {
            return res.status(401).json({
                success: false,
                error: "Oturum geçersiz veya süresi dolmuş."
            });
        }

        const language = await getUserLanguage(user.uid);

        return res.json({
            success: true,
            user: {
                uid: user.uid,
                username: user.username,
                language,
                isAdmin: isAdminUser(user)
            }
        });

    } catch (error) {
        return res.status(401).json({
            success: false,
            error: "Oturum geçersiz veya süresi dolmuş."
        });
    }
});

// Çıkış: token sürümünü artırarak eski oturumu sunucuda da geçersiz kılar
app.post("/api/auth/logout", async (req, res) => {
    try {
        const user = await getAuthUser(req);

        if (user) {
            await bumpTokenVersion(user.uid);
            clearTokenVersionCache(user.uid);
        }

        return res.json({ success: true });
    } catch (error) {
        console.error("Çıkış hatası:", error.message);
        return res.status(500).json({
            success: false,
            error: "Çıkış işlemi tamamlanamadı."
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

// Bildirimler (U5 MVP)
app.get("/api/notifications", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user) return res.status(401).json({ success: false, error: "Oturum bulunamadı." });

        // Abonelik bitiş hatırlatması (lazy)
        try {
            const sub = await getSubscription(user.uid);
            if (sub && sub.active && sub.endsAt) {
                const daysLeft = Math.ceil((new Date(sub.endsAt).getTime() - Date.now()) / (24*60*60*1000));
                if (daysLeft <= 3 && daysLeft >= 0) {
                    const key = "sub-expiry-" + String(sub.endsAt).slice(0,10);
                    const existing = await listNotifications(user.uid, 50);
                    const already = existing.some(n => n.type === 'subscription_expiring' && n.data && (n.data.key === key || n.data.endsAt === sub.endsAt));
                    if (!already) {
                        await createNotification(user.uid, 'subscription_expiring', 'Aboneliğin yakında bitiyor', 'Aboneliğin ' + daysLeft + ' gün içinde sona erecek.', { key, endsAt: sub.endsAt, daysLeft });
                    }
                }
            }
        } catch (e) { console.error("Expiry notification error:", e.message); }

        // Abonelik bitti bildirimi (lazy)
        try {
            const sub2 = await getSubscription(user.uid);
            if (sub2 && !sub2.active && sub2.endsAt) {
                const key = "sub-expired-" + String(sub2.endsAt).slice(0,10);
                const existing = await listNotifications(user.uid, 50);
                const already = existing.some(n => n.type === 'subscription_expired' && n.data && n.data.key === key);
                if (!already) {
                    await createNotification(user.uid, 'subscription_expired', 'Aboneliğin sona erdi', 'Aboneliğin sona erdi. İzlemeye devam etmek için yeniden abone ol.', { key, endsAt: sub2.endsAt });
                }
            }
        } catch (e) { console.error("Expired notification error:", e.message); }

        const [items, unreadCount] = await Promise.all([
            listNotifications(user.uid, 30),
            getUnreadNotificationCount(user.uid)
        ]);
        return res.json({ success: true, notifications: items, unreadCount });
    } catch (error) {
        console.error("Bildirimler hatası:", error);
        return res.status(500).json({ success: false, error: "Bildirimler alınamadı." });
    }
});

app.post("/api/notifications/:id/read", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user) return res.status(401).json({ success: false, error: "Oturum bulunamadı." });
        await markNotificationRead(user.uid, Number(req.params.id));
        return res.json({ success: true });
    } catch (error) {
        return res.status(500).json({ success: false, error: "Bildirim güncellenemedi." });
    }
});

app.post("/api/notifications/read-all", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user) return res.status(401).json({ success: false, error: "Oturum bulunamadı." });
        await markAllNotificationsRead(user.uid);
        return res.json({ success: true });
    } catch (error) {
        return res.status(500).json({ success: false, error: "Bildirimler güncellenemedi." });
    }
});

// Supabase Storage signed upload (Film ekle)
function getSupabaseStorageConfig() {
    // SUPABASE_URL bazen /rest/v1 ile girilebiliyor; storage endpoint'i için kök URL gerekir.
    const url = (process.env.SUPABASE_URL || '')
        .trim()
        .replace(/\/$/, '')
        .replace(/\/rest\/v1$/i, '');
    const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY || '').trim();
    const bucket = (process.env.SUPABASE_STORAGE_BUCKET || 'movies').trim();
    return { url, key, bucket };
}

// Poster binary'sini dogrudan Supabase Storage'a yukler (service role key ile, sunucu tarafi).
// Basarili olursa public URL, olmazsa null doner. Boylece tarayici CORS/CSP engeline takilmaz.
async function uploadPosterBufferToSupabase(buf, contentType, ext, userLabel, baseName) {
    const { url, key, bucket } = getSupabaseStorageConfig();
    if (!url || !key) {
        console.error('Supabase poster upload skipped: missing SUPABASE_URL or service role key');
        return null;
    }
    const safeUid = String(userLabel || 'user').replace(/[^a-zA-Z0-9_-]/g, '') || 'user';
    // Icerik adresli dosya adi: ayni gorsel tekrar yuklenirse ayni dosyanin uzerine yazilir (depolama sismez).
    const hash = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 10);
    const safeBase = String(baseName || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60);
    const objectPath = 'posters/' + safeUid + '/' + (safeBase ? safeBase + '-' : '') + hash + '.' + ext;
    const encodedPath = objectPath.split('/').map(encodeURIComponent).join('/');
    const endpoint = url + '/storage/v1/object/' + encodeURIComponent(bucket) + '/' + encodedPath;

    const doUpload = () => fetch(endpoint, {
        method: 'POST',
        headers: {
            'Authorization': 'Bearer ' + key,
            'apikey': key,
            'Content-Type': contentType,
            'x-upsert': 'true'
        },
        body: buf
    });

    try {
        let uploadRes = await doUpload();
        if (!uploadRes.ok) {
            let detail = await uploadRes.text().catch(() => '');
            const bucketMissing = /bucket[^.]*not found|Bucket not found|NoSuchBucket/i.test(detail);
            if (bucketMissing) {
                const createRes = await fetch(url + '/storage/v1/bucket', {
                    method: 'POST',
                    headers: {
                        'Authorization': 'Bearer ' + key,
                        'apikey': key,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({ id: bucket, name: bucket, public: true })
                });
                const createDetail = await createRes.text().catch(() => '');
                console.error('Supabase bucket create:', createRes.status, createDetail);
                uploadRes = await doUpload();
                if (!uploadRes.ok) detail = await uploadRes.text().catch(() => '');
            }
            if (!uploadRes.ok) {
                console.error('Supabase poster upload error:', uploadRes.status, detail);
                return null;
            }
        }
        return url + '/storage/v1/object/public/' + encodeURIComponent(bucket) + '/' + encodedPath;
    } catch (error) {
        console.error('Supabase poster upload exception:', error && error.message ? error.message : error);
        return null;
    }
}

// Supabase Storage'dan bir nesneyi siler (poster degisince eski dosya depolamada kalmasin).
async function deleteSupabaseObject(objectPath) {
    const { url, key, bucket } = getSupabaseStorageConfig();
    if (!url || !key || !objectPath) return false;
    try {
        const r = await fetch(url + '/storage/v1/object/' + encodeURIComponent(bucket), {
            method: 'DELETE',
            headers: {
                'Authorization': 'Bearer ' + key,
                'apikey': key,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ prefixes: [objectPath] })
        });
        if (!r.ok) {
            const detail = await r.text().catch(() => '');
            console.error('Supabase delete error:', r.status, detail);
            return false;
        }
        return true;
    } catch (error) {
        console.error('Supabase delete exception:', error && error.message ? error.message : error);
        return false;
    }
}

// Poster URL'si bizim bucket'imizdeyse nesne yolunu cikarir (yoksa null).
function supabasePosterPath(posterUrl) {
    const { url, bucket } = getSupabaseStorageConfig();
    if (!url || !posterUrl) return null;
    const marker = '/storage/v1/object/public/' + bucket + '/';
    const idx = String(posterUrl).indexOf(marker);
    if (idx < 0) return null;
    const rest = String(posterUrl).slice(idx + marker.length).split('?')[0];
    try { return decodeURIComponent(rest); } catch (e) { return rest; }
}


// Yerel poster kaydı (Supabase yoksa fallback): frontend/assets/posters altına yazar

function localPosterPath(posterUrl) {
    const p = String(posterUrl || '').trim();
    if (!p.startsWith('/assets/posters/')) return null;
    const name = path.basename(p);
    if (!name) return null;
    return path.join(__dirname, '..', 'frontend', 'assets', 'posters', name);
}

async function deletePosterFileIfAny(posterUrl) {
    const posterPath = supabasePosterPath(posterUrl || '');
    if (posterPath) {
        await deleteSupabaseObject(posterPath).catch((e) => console.warn('Poster silinemedi (supabase):', e.message));
        return;
    }
    const localPath = localPosterPath(posterUrl || '');
    if (localPath) {
        try { await fs.promises.unlink(localPath); } catch (e) { if (e && e.code !== 'ENOENT') console.warn('Poster silinemedi (local):', e.message); }
    }
}

app.post('/api/uploads/poster-file', async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user) return res.status(401).json({ success: false, error: 'Oturum bulunamadı.' });

        const { dataUrl, fileName, movieId } = req.body || {};
        const safeMovieId = String(movieId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60);
        if (typeof dataUrl !== 'string' || !/^data:image\/(png|jpeg|jpg|webp);base64,/.test(dataUrl)) {
            return res.status(400).json({ success: false, error: 'Geçersiz poster dosyası.' });
        }
        if (dataUrl.length > 1600000) {
            return res.status(400).json({ success: false, error: 'Poster çok büyük (maks ~1MB).' });
        }

        const m = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/);
        if (!m) return res.status(400).json({ success: false, error: 'Geçersiz poster dosyası.' });
        const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
        const buf = Buffer.from(m[2], 'base64');
        if (!buf.length) return res.status(400).json({ success: false, error: 'Geçersiz poster dosyası.' });

        // 1) Kalıcı depo: Supabase Storage (deploy sonrası kaybolmaz)
        const contentType = ext === 'jpg' ? 'image/jpeg' : ('image/' + ext);
        const supabaseUrl = await uploadPosterBufferToSupabase(buf, contentType, ext, user.uid, safeMovieId ? ('movie-' + safeMovieId) : '');
        if (supabaseUrl) {
            console.log('Poster Supabase Storage\'a yuklendi:', supabaseUrl);
            return res.json({ success: true, publicUrl: supabaseUrl, path: supabaseUrl, storage: 'supabase' });
        }

        // 2) Yedek: yerel disk (yalnızca Supabase yapılandırılmamışsa/başarısızsa)
        const postersDir = path.join(STATIC_DIR, 'assets', 'posters');
        fs.mkdirSync(postersDir, { recursive: true });

        const safeBase = String(fileName || 'poster').replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.[^.]+$/, '').slice(0, 40) || 'poster';
        const name = safeBase + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext;
        const filePath = path.join(postersDir, name);
        fs.writeFileSync(filePath, buf);

        const publicUrl = '/assets/posters/' + name;
        return res.json({ success: true, publicUrl, path: publicUrl });
    } catch (error) {
        console.error('Poster upload error:', error);
        return res.status(500).json({ success: false, error: 'Poster kaydedilemedi.' });
    }
});
app.post("/api/uploads/signed-url", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user) return res.status(401).json({ success: false, error: "Oturum bulunamadı." });

        const { url, key, bucket } = getSupabaseStorageConfig();
        if (!url || !key) {
            console.error('Storage config missing:', { hasUrl: !!url, hasKey: !!key, bucket });
            return res.status(500).json({ success: false, error: "Storage yapılandırılmadı (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)." });
        }

        const kind = String((req.body && req.body.kind) || 'video');
        const contentType = String((req.body && req.body.contentType) || '').toLowerCase();

        const allowedVideo = ['video/mp4', 'video/webm', 'video/quicktime'];
        const allowedPoster = ['image/jpeg', 'image/png', 'image/webp'];
        const isPoster = kind === 'poster';
        const allowed = isPoster ? allowedPoster : allowedVideo;
        if (!allowed.includes(contentType)) {
            return res.status(400).json({ success: false, error: "Desteklenmeyen dosya türü." });
        }

        const extMap = {
            'image/jpeg': 'jpg',
            'image/png': 'png',
            'image/webp': 'webp',
            'video/mp4': 'mp4',
            'video/webm': 'webm',
            'video/quicktime': 'mov'
        };
        const ext = extMap[contentType] || (isPoster ? 'jpg' : 'mp4');
        const safeUid = String(user.uid || '').replace(/[^a-zA-Z0-9_-]/g, '') || 'user';
        const objectPath = (isPoster ? 'posters' : 'videos') + '/' + safeUid + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 10) + '.' + ext;
        const encodedPath = objectPath.split('/').map(encodeURIComponent).join('/');

        const signRes = await fetch(url + '/storage/v1/object/upload/sign/' + encodeURIComponent(bucket) + '/' + encodedPath, {
            method: 'POST',
            headers: {
                'Authorization': 'Bearer ' + key,
                'apikey': key,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({})
        });
        const signData = await signRes.json().catch(() => ({}));
        if (!signRes.ok || !signData.url) {
            console.error('Supabase sign error:', signRes.status, signData);
            const detail = (signData && (signData.error || signData.message || signData.statusCode)) ? String(signData.error || signData.message || signData.statusCode) : ('HTTP ' + signRes.status);
            return res.status(502).json({ success: false, error: 'Upload URL alınamadı: ' + detail });
        }

        const signedUrl = signData.url.startsWith('http')
            ? signData.url
            : (url + (signData.url.startsWith('/storage/v1') ? '' : '/storage/v1') + signData.url);
        const publicUrl = url + '/storage/v1/object/public/' + encodeURIComponent(bucket) + '/' + encodedPath;

        return res.json({ success: true, signedUrl, publicUrl, path: objectPath, bucket });
    } catch (error) {
        console.error('Signed upload error:', error);
        return res.status(500).json({ success: false, error: 'Upload hazırlanamadı.' });
    }
});

// K3: Odeme oncesi video linki dogrulama (YouTube gomulebilirlik kontrolu)
app.post("/api/uploads/validate", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user) return res.status(401).json({ success: false, error: "Oturum bulunamadı." });

        const videoUrl = String((req.body && req.body.videoUrl) || '').trim();
        if (!videoUrl) return res.status(400).json({ success: false, ok: false, error: "Video linki gerekli." });
        if (!/^https?:\/\//i.test(videoUrl)) {
            return res.status(400).json({ success: false, ok: false, error: "Geçerli bir http/https video linki gir." });
        }

        if (isInstagramReelsUrl(videoUrl)) {
            return res.json({ success: true, ok: false, reason: "Instagram Reels linkleri desteklenmiyor. Lütfen başka bir video linki kullan." });
        }

        const duplicateVideo = await findActiveMovieByVideoUrl(videoUrl);
        if (duplicateVideo) {
            return res.json({ success: true, ok: false, reason: "Bu film linki daha önce eklenmiş. Aynı link tekrar eklenemez." });
        }

        if (isYoutubeUrl(videoUrl)) {
            const yt = await validateYoutubeEmbeddable(videoUrl);
            return res.json({ success: true, ok: Boolean(yt.ok), reason: yt.ok ? "" : yt.reason });
        }

        return res.json({ success: true, ok: true, reason: "" });
    } catch (error) {
        console.error("Video doğrulama hatası:", error);
        return res.status(500).json({ success: false, ok: false, error: "Video doğrulanamadı." });
    }
});

const videoMetaCache = new Map();
async function getYoutubeDurationSeconds(videoUrl) {
    const id = extractYoutubeId(videoUrl);
    if (!id) return null;
    const cacheKey = 'yt:' + id;
    const cached = videoMetaCache.get(cacheKey);
    if (cached && (Date.now() - cached.at) < 6 * 60 * 60 * 1000) return cached.duration_seconds;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
        const res = await fetch('https://www.youtube.com/watch?v=' + encodeURIComponent(id) + '&hl=en', {
            headers: { 'Accept-Language': 'en-US,en;q=0.9', 'User-Agent': 'Mozilla/5.0' },
            signal: controller.signal
        });
        if (!res.ok) {
            videoMetaCache.set(cacheKey, { at: Date.now(), duration_seconds: null });
            return null;
        }
        const html = await res.text();
        const m = html.match(/"lengthSeconds":"(\d+)"/) || html.match(/"length_seconds":"?(\d+)"?/);
        const seconds = m ? Number(m[1]) : null;
        const value = Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds) : null;
        videoMetaCache.set(cacheKey, { at: Date.now(), duration_seconds: value });
        return value;
    } catch (_) {
        return null;
    } finally {
        clearTimeout(timer);
    }
}

// YouTube/video süre bilgisi (best-effort, önbellekli)
app.get("/api/video-meta", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user) return res.status(401).json({ success: false, error: "Oturum bulunamadı." });

        const url = String(req.query.url || '').trim();
        if (!url) return res.status(400).json({ success: false, error: "url gerekli." });
        if (!/^https?:\/\//i.test(url)) {
            return res.status(400).json({ success: false, error: "Geçerli bir http/https video linki gir." });
        }

        if (isInstagramReelsUrl(url)) {
            return res.json({ success: true, duration_seconds: 0, blocked: true, reason: "Instagram Reels linkleri desteklenmiyor." });
        }

        if (isYoutubeUrl(url)) {
            const duration_seconds = await getYoutubeDurationSeconds(url);
            return res.json({ success: true, duration_seconds, source: 'youtube' });
        }

        return res.json({ success: true, duration_seconds: null, source: 'direct' });
    } catch (error) {
        console.error("Video meta hatası:", error);
        return res.status(500).json({ success: false, error: "Video bilgisi alınamadı." });
    }
});

// Admin / moderasyon (U8 MVP)
app.get("/api/admin/reports", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user || !isAdminUser(user)) return res.status(403).json({ success: false, error: "Yetkisiz." });
        const reports = await listCommentReports(100);
        return res.json({ success: true, reports });
    } catch (error) {
        console.error("Admin reports error:", error);
        return res.status(500).json({ success: false, error: "Raporlar alınamadı." });
    }
});

app.get("/api/admin/earnings", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user || !isAdminUser(user)) return res.status(403).json({ success: false, error: "Yetkisiz." });
        const summary = await getAdminEarningsSummary();

        // Popülerlik (Top10) havuzu: bu ay için ayrılan tutar
        let top10RewardPoolPi = 0;
        try {
            const pricing = await getPricingConfig();
            const now = new Date();
            const monthKey = now.getUTCFullYear() + '-' + String(now.getUTCMonth() + 1).padStart(2, '0');
            const monthPool = Number(await getProratedMonthPool(monthKey)) || 0;
            const split = revenueSplitFromPricing(pricing);
            const platformPool = monthPool * split.platform;
            const reservePool = monthPool * split.reserve;
            let uploadFees = 0;
            let featureFees = 0;
            try {
                const { pool } = require('./db');
                if (pool) {
                    const feat = await pool.query(`select coalesce(sum(amount_pi),0) as total from movie_features where created_at >= date_trunc('month', now() at time zone 'UTC') and created_at < date_trunc('month', now() at time zone 'UTC') + interval '1 month'`);
                    featureFees = Number(feat.rows[0].total || 0);
                    const upRaw = await pool.query(`select value from settings where key='upload_payment_uses' limit 1`);
                    const map = upRaw.rows[0] ? JSON.parse(upRaw.rows[0].value) : {};
                    const ids = Object.keys(map || {});
                    if (ids.length) {
                        const up = await pool.query(`select coalesce(sum(amount),0) as total from payments where status='completed' and payment_id = any($1::text[]) and created_at >= date_trunc('month', now() at time zone 'UTC') and created_at < date_trunc('month', now() at time zone 'UTC') + interval '1 month'`, [ids]);
                        uploadFees = Number(up.rows[0].total || 0);
                    }
                }
            } catch (_) {}
            const ownerPool = platformPool + reservePool + uploadFees + featureFees;
            const pct = Number(pricing.top10RewardPercent || 0) / 100;
            top10RewardPoolPi = ownerPool * pct;
        } catch (_) {}

        return res.json({ success: true, ...summary, top10RewardPoolPi });
    } catch (error) {
        console.error("Admin earnings error:", error);
        return res.status(500).json({ success: false, error: "Kazanç özeti alınamadı." });
    }
});

app.get("/api/admin/payouts/periods", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user || !isAdminUser(user)) return res.status(403).json({ success: false, error: "Yetkisiz." });
        const periods = await listPayoutPeriods(Number(req.query.limit) || 24);
        return res.json({ success: true, periods });
    } catch (error) {
        console.error("Admin payout periods error:", error);
        return res.status(500).json({ success: false, error: "Ödeme dönemleri alınamadı." });
    }
});

app.get("/api/admin/payouts/ledger", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user || !isAdminUser(user)) return res.status(403).json({ success: false, error: "Yetkisiz." });
        const month = String(req.query.month || '').slice(0, 7);
        if (!/^\d{4}-\d{2}$/.test(month)) return res.status(400).json({ success: false, error: "Geçersiz dönem (YYYY-MM)." });
        const ledger = await listPayoutLedger(month);
        return res.json({ success: true, month, ledger });
    } catch (error) {
        console.error("Admin payout ledger error:", error);
        return res.status(500).json({ success: false, error: "Ödeme listesi alınamadı." });
    }
});

app.post("/api/admin/payouts/close", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user || !isAdminUser(user)) return res.status(403).json({ success: false, error: "Yetkisiz." });
        const month = String((req.body || {}).month || '').slice(0, 7);
        if (!/^\d{4}-\d{2}$/.test(month)) return res.status(400).json({ success: false, error: "Geçersiz dönem (YYYY-MM)." });
        const result = await closePayoutMonth(month, user.uid);
        return res.json({ success: true, ...result });
    } catch (error) {
        console.error("Admin payout close error:", error);
        return res.status(500).json({ success: false, error: error.message || "Dönem kapatılamadı." });
    }
});

app.get("/api/admin/payouts/wallet-check", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user || !isAdminUser(user)) return res.status(403).json({ success: false, error: "Yetkisiz." });
        const seed = String(process.env.PI_WALLET_PRIVATE_SEED || process.env.PI_PRIVATE_SEED || '').trim();
        if (!seed) return res.status(400).json({ success: false, error: "PI_WALLET_PRIVATE_SEED tanımlı değil." });
        let StellarSdk;
        try { StellarSdk = require('stellar-sdk'); } catch (e) {
            try { StellarSdk = require('pi-backend/node_modules/stellar-sdk'); } catch (_) {}
        }
        if (!StellarSdk || !StellarSdk.Keypair) return res.status(500).json({ success: false, error: "stellar-sdk bulunamadı." });
        let publicKey;
        try { publicKey = StellarSdk.Keypair.fromSecret(seed).publicKey(); }
        catch (e) { return res.status(400).json({ success: false, error: "Seed geçersiz (format hatalı)." }); }

        const checkNet = async (name, url) => {
            try {
                const r = await fetch(url + '/accounts/' + encodeURIComponent(publicKey), { headers: { 'Accept': 'application/json' } });
                const text = await r.text();
                let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
                return { network: name, url, status: r.status, active: r.status === 200, accountId: data && (data.account_id || data.id) || null };
            } catch (e) {
                return { network: name, url, status: 0, active: false, error: e.message || String(e) };
            }
        };
        const [testnet, mainnet] = await Promise.all([
            checkNet('Pi Testnet', 'https://api.testnet.minepi.com'),
            checkNet('Pi Mainnet', 'https://api.mainnet.minepi.com')
        ]);
        return res.json({ success: true, publicKey, testnet, mainnet });
    } catch (error) {
        console.error('payout wallet-check error:', error);
        return res.status(500).json({ success: false, error: 'Wallet kontrolü başarısız.' });
    }
});

app.post("/api/admin/payouts/pay", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user || !isAdminUser(user)) return res.status(403).json({ success: false, error: "Yetkisiz." });

        const body = req.body || {};
        const month = String(body.month || '').slice(0, 7);
        const piUid = String(body.piUid || '').trim();
        if (!/^\d{4}-\d{2}$/.test(month) || !piUid) return res.status(400).json({ success: false, error: "month ve piUid gerekli." });

        const row = await getPayoutLedgerRow(month, piUid);
        if (!row) return res.status(404).json({ success: false, error: "Kayıt bulunamadı." });
        if (String(row.status) === 'paid') {
            return res.json({ success: true, alreadyPaid: true, row });
        }

        const amount = Number(row.payable_pi || 0);
        if (!(amount > 0)) return res.status(400).json({ success: false, error: "Ödenecek tutar geçersiz." });

        const wallet = String(row.payout_wallet || '').trim().toUpperCase();
        if (!/^G[A-Z2-7]{55}$/.test(wallet)) {
            return res.status(400).json({ success: false, error: "Kullanıcının geçerli Pi cüzdan adresi yok." });
        }

        const apiKey = await getPiApiKey();
        const walletPrivateSeed = String(process.env.PI_WALLET_PRIVATE_SEED || process.env.PI_PRIVATE_SEED || '').trim();
        if (!apiKey) return res.status(503).json({ success: false, error: "Ödeme yapılandırması eksik (PI_API_KEY)." });
        if (!walletPrivateSeed) {
            return res.status(503).json({
                success: false,
                code: 'a2u_not_configured',
                error: "A2U ödeme için PI_WALLET_PRIVATE_SEED (uygulama cüzdan private seed) backend env'de tanımlı olmalı. Testnet Pi Developer Portal > Wallet ayarlarından alınır."
            });
        }

        await setPayoutStatus(month, piUid, { status: 'processing', paidBy: user.uid, note: 'A2U ödeme başlatıldı' });

        let PiNetwork = null;
        try {
            PiNetwork = require('pi-backend');
            PiNetwork = PiNetwork && PiNetwork.default ? PiNetwork.default : PiNetwork;
        } catch (e) {
            await setPayoutStatus(month, piUid, { status: 'failed', paidBy: user.uid, note: 'pi-backend paketi bulunamadı' });
            return res.status(500).json({ success: false, error: "pi-backend paketi yüklü değil. Deploy/build gerekli." });
        }

        const pi = new PiNetwork(apiKey, walletPrivateSeed);
        const paymentData = {
            amount: amount,
            memo: `FeeFlix payout ${month}`,
            metadata: { type: 'payout', month, piUid, username: row.username || null, wallet },
            uid: piUid
        };

        let paymentId = null;
        let txid = null;
        let paymentStatus = null;
        let raw = null;
        let step = 'create';
        try {
            // pi-backend: createPayment -> submitPayment -> completePayment
            const created = await pi.createPayment(paymentData);
            paymentId = typeof created === 'string' ? created : (created && (created.identifier || created.paymentId || created.id)) || null;
            raw = { created };
            if (!paymentId) throw new Error('Pi ödeme kimliği alınamadı.');

            // submitPayment returns txid (string)
            step = 'submit';
            const submitted = await pi.submitPayment(paymentId);
            txid = typeof submitted === 'string' ? submitted : (submitted && (submitted.txid || submitted.transaction?.txid || submitted.id)) || null;
            raw.submitted = submitted;
            if (!txid) throw new Error('A2U submit başarılı ama txid alınamadı.');

            // completePayment returns payment object
            step = 'complete';
            const completed = await pi.completePayment(paymentId, txid);
            raw.completed = completed;
            const completedStatus = completed && completed.status;
            const verified = !!(completedStatus && (completedStatus.transaction_verified || completedStatus.developer_completed || completedStatus.verified));
            paymentStatus = verified ? 'verified' : (completedStatus && completedStatus.developer_completed ? 'completed' : 'submitted');

            const ref = `txid:${txid}`;
            const note = `A2U ${month} -> ${wallet.slice(0,4)}...${wallet.slice(-4)}${paymentStatus ? ' ['+paymentStatus+']' : ''}`;
            const updated = await setPayoutStatus(month, piUid, {
                status: verified ? 'paid' : 'processing',
                paidBy: user.uid,
                paymentRef: ref,
                note
            });

            try {
                await createNotification(piUid, 'payout_paid', 'Ödeme gönderildi', `${month} dönemi için ${amount.toFixed(6)} Pi ödeme işlemi gönderildi. Ref: ${ref}`, { month, amount, paymentId, txid, wallet });
            } catch (e) { console.error('payout notify error:', e.message); }

            return res.json({
                success: true,
                month,
                piUid,
                paymentId,
                txid,
                status: updated?.status || 'processing',
                paymentStatus,
                row: updated
            });
        } catch (e) {
            const msgRaw = (e && (e.message || e.toString())) || 'A2U ödeme başarısız.';
            let msg = `[${step}] ${String(msgRaw)}`;
            // Stellar/Horizon 404 genelde yanlış ağ (mainnet/testnet) veya cüzdan hesabı o ağda yok/aktif değil demektir
            if (msg.includes('Resource Missing') || msg.includes('"status":404') || msg.includes('not_found')) {
                msg += ' | Olası neden: Uygulama cüzdanı (seed) bu ağda bulunamadı. PI_WALLET_PRIVATE_SEED Testnet uygulama cüzdanına ait mi? Sandbox/Testnet için Pi Developer Portal\'daki Testnet wallet seed kullanılmalı.';
            }
            console.error('A2U payout error:', msg, e && e.response?.data ? e.response.data : '');
            await setPayoutStatus(month, piUid, {
                status: 'failed',
                paidBy: user.uid,
                paymentRef: txid ? `txid:${txid}` : (paymentId ? `payment:${paymentId}` : null),
                note: `A2U hata: ${String(msg).slice(0,180)}`
            });
            const failedRow = await getPayoutLedgerRow(month, piUid);
            return res.status(502).json({ success: false, error: "A2U ödeme başarısız: " + String(msg).slice(0,300), paymentId, txid, row: failedRow });
        }
    } catch (error) {
        console.error("Admin payout pay error:", error);
        return res.status(500).json({ success: false, error: "A2U ödeme başlatılamadı." });
    }
});

app.post("/api/admin/payouts/refresh", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user || !isAdminUser(user)) return res.status(403).json({ success: false, error: "Yetkisiz." });
        const body = req.body || {};
        const month = String(body.month || '').slice(0, 7);
        const piUid = String(body.piUid || '').trim();
        if (!/^\d{4}-\d{2}$/.test(month) || !piUid) return res.status(400).json({ success: false, error: "month ve piUid gerekli." });
        const row = await getPayoutLedgerRow(month, piUid);
        if (!row) return res.status(404).json({ success: false, error: "Kayıt bulunamadı." });
        const ref = String(row.payment_ref || '');
        const paymentId = ref.startsWith('payment:') ? ref.slice(8) : null;
        if (!paymentId) return res.json({ success: true, row, message: 'payment_id yok' });
        const apiKey = await getPiApiKey();
        const walletPrivateSeed = String(process.env.PI_WALLET_PRIVATE_SEED || process.env.PI_PRIVATE_SEED || '').trim();
        if (!apiKey || !walletPrivateSeed) return res.status(503).json({ success: false, error: 'PI_API_KEY / PI_WALLET_PRIVATE_SEED gerekli.' });
        let PiNetwork = require('pi-backend'); PiNetwork = PiNetwork && PiNetwork.default ? PiNetwork.default : PiNetwork;
        const pi = new PiNetwork(apiKey, walletPrivateSeed);
        if (typeof pi.getPayment !== 'function') return res.status(500).json({ success: false, error: 'SDK getPayment desteklemiyor.' });
        const p = await pi.getPayment(paymentId);
        const txid = p && (p.transaction?.txid || p.txid || null);
        const verified = !!(p && p.status && (p.status.transaction_verified || p.status.developer_completed));
        const updated = await setPayoutStatus(month, piUid, {
            status: verified ? 'paid' : (row.status || 'processing'),
            paidBy: user.uid,
            paymentRef: txid ? `txid:${txid}` : ref,
            note: verified ? `A2U doğrulandı${txid ? ' txid:'+txid : ''}` : (row.note || null)
        });
        return res.json({ success: true, row: updated, payment: p });
    } catch (error) {
        console.error('Admin payout refresh error:', error);
        return res.status(500).json({ success: false, error: 'Durum alınamadı.' });
    }
});

app.post("/api/admin/payouts/mark-paid", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user || !isAdminUser(user)) return res.status(403).json({ success: false, error: "Yetkisiz." });
        const body = req.body || {};
        const month = String(body.month || '').slice(0, 7);
        const piUid = String(body.piUid || '').trim();
        const paymentRef = String(body.paymentRef || '').trim();
        const note = String(body.note || '').trim();
        if (!/^\d{4}-\d{2}$/.test(month) || !piUid) return res.status(400).json({ success: false, error: "month ve piUid gerekli." });
        const row = await markPayoutPaid(month, piUid, user.uid, paymentRef, note);
        if (!row) return res.status(404).json({ success: false, error: "Kayıt bulunamadı." });
        try {
            await createNotification(piUid, 'payout_paid', 'Ödeme yapıldı', `${month} dönemi için ${Number(row.payable_pi || 0).toFixed(6)} Pi ödemeniz ödendi olarak işaretlendi.`, { month, amount: row.payable_pi, paymentRef });
        } catch (e) { console.error('payout_paid notify error:', e.message); }
        return res.json({ success: true, row });
    } catch (error) {
        console.error("Admin payout mark-paid error:", error);
        return res.status(500).json({ success: false, error: "Ödeme güncellenemedi." });
    }
});

app.get("/api/me/payouts", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user) return res.status(401).json({ success: false, error: "Oturum bulunamadı." });
        const payouts = await listUserPayouts(user.uid, Number(req.query.limit) || 24);
        return res.json({ success: true, payouts });
    } catch (error) {
        console.error("My payouts error:", error);
        return res.status(500).json({ success: false, error: "Ödeme geçmişi alınamadı." });
    }
});

function normalizeMaskSettings(input) {
    const d = input && typeof input === 'object' ? input : {};
    const n = (v, def, min, max) => {
        const x = Number(v);
        if (!Number.isFinite(x)) return def;
        return Math.max(min, Math.min(max, x));
    };
    // backward compat: old model edgePct / topPct/bottomPct/left/right
    const edgeDefault = (d.edgePct != null) ? d.edgePct : (d.topPct != null ? d.topPct : 40);
    const hSide = (d.hSidePct != null) ? d.hSidePct : edgeDefault;
    const hTb   = (d.hTbPct   != null) ? d.hTbPct   : edgeDefault;
    const vSide = (d.vSidePct != null) ? d.vSidePct : edgeDefault;
    const vTb   = (d.vTbPct   != null) ? d.vTbPct   : edgeDefault;
    return {
        hSidePct: n(hSide, 40, 0, 49),
        hTbPct:   n(hTb,   40, 0, 49),
        vSidePct: n(vSide, 40, 0, 49),
        vTbPct:   n(vTb,   40, 0, 49),
        opacity:  n(d.opacity, 0.85, 0, 1)
    };
}

app.get("/api/mask-settings", async (req, res) => {
    try {
        const raw = await getSetting('mask_settings');
        let parsed = {};
        try { parsed = raw ? JSON.parse(raw) : {}; } catch (_) {}
        return res.json({ success: true, maskSettings: normalizeMaskSettings(parsed) });
    } catch (error) {
        return res.status(500).json({ success: false, error: "Maske ayarları okunamadı." });
    }
});

app.post("/api/admin/mask-settings", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user || !isAdminUser(user)) return res.status(403).json({ success: false, error: "Yetkisiz." });
        const normalized = normalizeMaskSettings(req.body || {});
        await setSetting('mask_settings', JSON.stringify(normalized));
        return res.json({ success: true, maskSettings: normalized });
    } catch (error) {
        console.error("Admin mask settings save error:", error);
        return res.status(500).json({ success: false, error: "Maske ayarları kaydedilemedi." });
    }
});

app.get("/api/admin/pricing", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user || !isAdminUser(user)) return res.status(403).json({ success: false, error: "Yetkisiz." });
        const pricing = await getPricingConfig();
        return res.json({ success: true, pricing });
    } catch (error) {
        console.error("Admin pricing read error:", error);
        return res.status(500).json({ success: false, error: "Tarife okunamadı." });
    }
});

app.post("/api/admin/pricing", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user || !isAdminUser(user)) return res.status(403).json({ success: false, error: "Yetkisiz." });

                const body = req.body || {};
        const subscriptionPrice = Number(body.subscriptionPrice);
        const subscriptionDays = Number(body.subscriptionDays);
        const uploadFee = Number(body.uploadFee);
        const featureFee = Number(body.featureFee);
        const top10RewardPercent = Number(body.top10RewardPercent);
        const minPayoutPi = Number(body.minPayoutPi);
        const viewerShare = Number(body.viewerShare);
        const creatorShare = Number(body.creatorShare);
        const platformShare = Number(body.platformShare);
        const reserveShare = Number(body.reserveShare);

        if (!Number.isFinite(subscriptionPrice) || subscriptionPrice <= 0 || subscriptionPrice > 10000) {
            return res.status(400).json({ success: false, error: "Abonelik fiyatı 0'dan büyük olmalı." });
        }
        if (!Number.isFinite(subscriptionDays) || subscriptionDays < 1 || subscriptionDays > 3650) {
            return res.status(400).json({ success: false, error: "Abonelik süresi 1-3650 gün arasında olmalı." });
        }
        if (!Number.isFinite(uploadFee) || uploadFee < 0 || uploadFee > 10000) {
            return res.status(400).json({ success: false, error: "Yükleme ücreti 0-10000 Pi arasında olmalı." });
        }

        if (!Number.isFinite(featureFee) || featureFee < 0 || featureFee > 10000) {
            return res.status(400).json({ success: false, error: "Öne çıkarma ücreti 0-10000 Pi arasında olmalı." });
        }

        if (!Number.isFinite(minPayoutPi) || minPayoutPi < 0 || minPayoutPi > 10000) {
            return res.status(400).json({ success: false, error: "Minimum ödeme tutarı 0-10000 Pi arasında olmalı." });
        }

        const shares = [viewerShare, creatorShare, platformShare, reserveShare];
        if (shares.some((n) => !Number.isFinite(n) || n < 0 || n > 100)) {
            return res.status(400).json({ success: false, error: "Havuz payları 0-100 arasında olmalı." });
        }
        const shareSum = shares.reduce((a, b) => a + b, 0);
        if (Math.abs(shareSum - 100) > 0.001) {
            return res.status(400).json({ success: false, error: "Havuz payları toplamı 100 olmalı." });
        }

        const pricing = await setPricingConfig({
            subscriptionPrice, subscriptionDays, uploadFee, featureFee, top10RewardPercent, minPayoutPi,
            viewerShare, creatorShare, platformShare, reserveShare
        });
        return res.json({ success: true, pricing });
    } catch (error) {
        console.error("Admin pricing save error:", error);
        return res.status(500).json({ success: false, error: "Tarife kaydedilemedi." });
    }
});

app.post("/api/admin/migrate-posters", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user || !isAdminUser(user)) return res.status(403).json({ success: false, error: "Yetkisiz." });
        const result = await migrateLocalPostersToSupabase();
        return res.json({ success: true, ...result });
    } catch (error) {
        console.error("Poster migration endpoint error:", error);
        return res.status(500).json({ success: false, error: error.message || "Migration başarısız." });
    }
});
app.get("/api/users/lookup", async (req, res) => {
    try {
        const username = String(req.query.username || '').trim();
        if (!username) return res.status(400).json({ success: false, error: "username gerekli." });
        const found = await getUserByUsername(username);
        if (!found) return res.json({ success: true, user: null });
        return res.json({ success: true, user: { username: found.username, avatar_url: found.avatar_url || '' } });
    } catch (error) {
        return res.status(500).json({ success: false, error: "Kullanıcı bulunamadı." });
    }
});

app.get("/api/users/lookup-by-pi-uid", async (req, res) => {
    try {
        const piUid = String(req.query.pi_uid || '').trim();
        if (!piUid) return res.status(400).json({ success: false, error: "pi_uid gerekli." });
        const found = await getUserByPiUid(piUid);
        if (!found) return res.json({ success: true, user: null });
        return res.json({ success: true, user: { username: found.username || '', avatar_url: found.avatar_url || '' } });
    } catch (error) {
        return res.status(500).json({ success: false, error: "Kullanıcı bulunamadı." });
    }
});

app.get("/api/creators/public-profile", async (req, res) => {
    try {
        const piUid = String(req.query.pi_uid || '').trim();
        const username = String(req.query.username || '').trim();
        if (!piUid && !username) return res.status(400).json({ success: false, error: "pi_uid or username gerekli." });

        let resolvedUid = piUid;
        let resolvedName = username;
        let avatarUrl = '';

        if (!resolvedUid && resolvedName) {
            const found = await getUserByUsername(resolvedName);
            if (found) {
                resolvedUid = String(found.uid || '').trim();
                resolvedName = String(found.username || resolvedName).trim();
                avatarUrl = String(found.avatar_url || '').trim();
            }
        } else if (resolvedUid) {
            const found = await getUserByPiUid(resolvedUid);
            if (found) {
                resolvedName = String(found.username || resolvedName).trim();
                avatarUrl = String(found.avatar_url || '').trim();
            }
        }

        let followerCount = 0;
        let followingCount = 0;
        let videoCount = 0;

        if (pool) {
            if (resolvedUid) {
                const [followersRes, followingRes, videosRes] = await Promise.all([
                    pool.query(`select count(*)::int as c from user_follows where followed_pi_uid = $1`, [resolvedUid]),
                    pool.query(`select count(*)::int as c from user_follows where follower_id = $1`, [resolvedUid]),
                    pool.query(`select count(*)::int as c from movies where creator_pi_uid = $1 and status = 'published' and video_url is not null and btrim(video_url) <> ''`, [resolvedUid])
                ]);
                followerCount = Number((followersRes.rows[0] && followersRes.rows[0].c) || 0);
                followingCount = Number((followingRes.rows[0] && followingRes.rows[0].c) || 0);
                videoCount = Number((videosRes.rows[0] && videosRes.rows[0].c) || 0);
            } else if (resolvedName) {
                const videosRes = await pool.query(
                    `select count(*)::int as c from movies where lower(creator_username) = lower($1) and status = 'published' and video_url is not null and btrim(video_url) <> ''`,
                    [resolvedName]
                );
                videoCount = Number((videosRes.rows[0] && videosRes.rows[0].c) || 0);
            }
        }

        return res.json({
            success: true,
            profile: {
                username: resolvedName || '',
                pi_uid: resolvedUid || '',
                avatar_url: avatarUrl || '',
                videoCount,
                followerCount,
                followingCount
            }
        });
    } catch (error) {
        console.error("Public creator profile error:", error);
        return res.status(500).json({ success: false, error: "Profil y?klenemedi." });
    }
});

app.get("/api/admin/users/lookup", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user || !isAdminUser(user)) return res.status(403).json({ success: false, error: "Yetkisiz." });
        const username = String(req.query.username || '').trim();
        if (!username) return res.status(400).json({ success: false, error: "username gerekli." });
        const found = await getUserByUsername(username);
        return res.json({ success: true, user: found || null });
    } catch (error) {
        return res.status(500).json({ success: false, error: "Kullanıcı bulunamadı." });
    }
});

// ---- Takip edilen üreticiler (SQL) ----
let _userFollowsTableEnsured = false;
async function ensureUserFollowsTable() {
    if (!pool || _userFollowsTableEnsured) return;
    try {
        await pool.query(`
            create table if not exists user_follows (
                id bigserial primary key,
                follower_id text not null,
                followed_creator text not null,
                followed_pi_uid text,
                avatar_url text,
                created_at timestamptz not null default now(),
                unique (follower_id, followed_creator)
            );
        `);
        // Şema uyumsuzluklarında veri silme yok; sadece logla.
        await pool.query(`alter table user_follows alter column follower_id type text using follower_id::text`).catch((e) => console.warn('user_follows follower_id alter atlandı:', e.message));
        await pool.query(`alter table user_follows alter column followed_creator type text using followed_creator::text`).catch((e) => console.warn('user_follows followed_creator alter atlandı:', e.message));
        await pool.query(`alter table user_follows alter column avatar_url type text using avatar_url::text`).catch((e) => console.warn('user_follows avatar_url alter atlandı:', e.message));
        await pool.query(`alter table user_follows add column if not exists followed_pi_uid text`).catch((e) => console.warn('user_follows followed_pi_uid alter atlandı:', e.message));
        await pool.query(`create index if not exists idx_user_follows_follower on user_follows(follower_id)`).catch(()=>{});
        await pool.query(`create index if not exists idx_user_follows_creator on user_follows(followed_creator)`).catch(()=>{});
        await pool.query(`create index if not exists idx_user_follows_followed_uid on user_follows(followed_pi_uid)`).catch(()=>{});
        await pool.query(`create unique index if not exists uq_user_follows_follower_uid on user_follows(follower_id, followed_pi_uid) where followed_pi_uid is not null`).catch((e) => console.warn('user_follows uid unique index atlandı:', e.message));
        // Aynı isimli farklı kullanıcılar (testnet/mainnet ortak DB) için eski isim-bazlı unique'yi gevşet.
        // Veri silinmez; sadece kısıt kaldırılır. UID varsa uid unique index kullanılır.
        await pool.query(`alter table user_follows drop constraint if exists user_follows_follower_id_followed_creator_key`).catch((e) => console.warn('user_follows eski unique drop atlandı:', e.message));
        _userFollowsTableEnsured = true;
    } catch (e) {
        // Veri silen fallback yok. Sorun loglanır, bir sonraki başlangıçta tekrar denenir.
        console.warn('user_follows ensure başarısız (veri silinmedi):', e.message);
    }
}

app.get("/api/follows", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user) return res.status(401).json({ success: false, error: "Giriş gerekli." });
        const { rows } = await pool.query(
            `select
                f.followed_creator,
                f.followed_pi_uid,
                coalesce(u.avatar_url, f.avatar_url) as avatar_url,
                coalesce(u.username, f.followed_creator) as followed_creator_name,
                f.created_at
             from user_follows f
             left join users u on u.pi_uid = f.followed_pi_uid
             where f.follower_id = $1
             order by f.created_at desc`,
            [user.uid]
        );
        const follows = (rows || []).map((r) => ({
            followed_creator: r.followed_creator_name || r.followed_creator,
            followed_pi_uid: r.followed_pi_uid || null,
            avatar_url: r.avatar_url || null,
            created_at: r.created_at
        }));
        return res.json({ success: true, follows });
    } catch (error) {
        return res.status(500).json({ success: false, error: "Takip edilenler alınamadı." });
    }
});

app.post("/api/follows", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user) return res.status(401).json({ success: false, error: "Giriş gerekli." });
        const { followed_creator, followed_pi_uid, avatar_url } = req.body || {};
        const creatorName = String(followed_creator || "").trim();
        const creatorUid = String(followed_pi_uid || "").trim();
        if (!creatorUid) return res.status(400).json({ success: false, error: "followed_pi_uid gerekli." });
        if (String(user.uid) === creatorUid) {
            return res.status(400).json({ success: false, error: "Kendini takip edemezsin." });
        }

        const existingByUid = await pool.query(
            `select id from user_follows where follower_id = $1 and followed_pi_uid = $2 limit 1`,
            [user.uid, creatorUid]
        );
        if (existingByUid.rows.length) {
            await pool.query(
                `update user_follows
                 set followed_creator = coalesce($3, followed_creator),
                     avatar_url = coalesce($4, avatar_url)
                 where follower_id = $1 and followed_pi_uid = $2`,
                [user.uid, creatorUid, creatorName || null, avatar_url || null]
            );
            return res.json({ success: true });
        }

        await pool.query(
            `insert into user_follows (follower_id, followed_creator, followed_pi_uid, avatar_url)
             values ($1, $2, $3, $4)
             on conflict (follower_id, followed_pi_uid) where followed_pi_uid is not null do update
             set followed_creator = coalesce(excluded.followed_creator, user_follows.followed_creator),
                 avatar_url = coalesce(excluded.avatar_url, user_follows.avatar_url)`,
            [user.uid, creatorName || 'Bilinmiyor', creatorUid, avatar_url || null]
        );
        return res.json({ success: true });
    } catch (error) {
        return res.status(500).json({ success: false, error: "Takip edilemedi." });
    }
});

app.delete("/api/follows", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user) return res.status(401).json({ success: false, error: "Giriş gerekli." });
        const { followed_pi_uid } = req.body || {};
        const creatorUid = String(followed_pi_uid || "").trim();
        if (!creatorUid) return res.status(400).json({ success: false, error: "followed_pi_uid gerekli." });

        await pool.query(
            `delete from user_follows where follower_id = $1 and followed_pi_uid = $2`,
            [user.uid, creatorUid]
        );
        return res.json({ success: true });
    } catch (error) {
        return res.status(500).json({ success: false, error: "Takip bırakılamadı." });
    }
});

app.get("/api/admin/movies/pending", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user || !isAdminUser(user)) return res.status(403).json({ success: false, error: "Yetkisiz." });
        const movies = await listMoviesByStatus('pending', 100);
        return res.json({ success: true, movies });
    } catch (error) {
        console.error("Admin pending movies error:", error);
        return res.status(500).json({ success: false, error: "Onay bekleyen filmler alınamadı." });
    }
});

app.post("/api/admin/movies/:id/approve", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user || !isAdminUser(user)) return res.status(403).json({ success: false, error: "Yetkisiz." });
        const existing = await getMovie(req.params.id);
        if (!existing) return res.status(404).json({ success: false, error: "Film bulunamadı." });
        if (existing.status !== 'pending') {
            return res.status(400).json({ success: false, error: "Yalnızca onay bekleyen filmler onaylanabilir." });
        }
        const movie = await setMovieStatus(req.params.id, 'published', 'pending');
        if (!movie) return res.status(409).json({ success: false, error: "Film durumu değişti. Lütfen listeyi yenile." });
        try {
            await createNotification(movie.creator_pi_uid, 'movie_approved', 'Filmin yayında', movie.title + ' onaylandı ve yayına alındı.', { movieId: movie.id });
        } catch (e) { console.error('Approve notify error:', e.message); }
        return res.json({ success: true, movie });
    } catch (error) {
        console.error("Admin approve movie error:", error);
        return res.status(500).json({ success: false, error: "Film onaylanamadı." });
    }
});

app.post("/api/admin/movies/:id/reject", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user || !isAdminUser(user)) return res.status(403).json({ success: false, error: "Yetkisiz." });
        const existing = await getMovie(req.params.id);
        if (!existing) return res.status(404).json({ success: false, error: "Film bulunamadı." });
        if (existing.status !== 'pending') {
            return res.status(400).json({ success: false, error: "Yalnızca onay bekleyen filmler reddedilebilir." });
        }
        const movie = await setMovieStatus(req.params.id, 'rejected', 'pending');
        if (!movie) return res.status(409).json({ success: false, error: "Film durumu değişti. Lütfen listeyi yenile." });

        // Reddedilen filmin Supabase posterini sil (best-effort)
        const posterPath = supabasePosterPath(movie.poster_url || '');
        if (posterPath) {
            deleteSupabaseObject(posterPath).catch((e) => console.warn('Reddedilen film posteri silinemedi:', e.message));
            clearMovieLocalMediaUrls(movie.id, { poster_url: null }).catch(() => {});
        }
        try {
            await createNotification(movie.creator_pi_uid, 'movie_rejected', 'Film onaylanmadı', movie.title + ' onaylanmadı.', { movieId: movie.id });
        } catch (e) { console.error('Reject notify error:', e.message); }
        return res.json({ success: true, movie });
    } catch (error) {
        console.error("Admin reject movie error:", error);
        return res.status(500).json({ success: false, error: "Film reddedilemedi." });
    }
});

app.get("/api/admin/movies/search", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user || !isAdminUser(user)) {
            return res.status(403).json({ success: false, error: "Yetkisiz." });
        }
        const q = String(req.query.q || "").trim();
        if (!q) return res.json({ success: true, movies: [] });
        const movies = await searchMoviesForAdmin(q, 100);
        return res.json({ success: true, movies });
    } catch (error) {
        console.error("Admin movie search error:", error);
        return res.status(500).json({ success: false, error: "Arama yapılamadı." });
    }
});

app.post("/api/admin/movies/:id/delete", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user || !isAdminUser(user)) {
            return res.status(403).json({ success: false, error: "Yetkisiz." });
        }
        const movie = await getMovie(req.params.id);
        if (!movie) {
            return res.status(404).json({ success: false, error: "Film bulunamadı." });
        }
        if (movie.status === 'deleted') {
            return res.status(400).json({ success: false, error: "Bu film zaten silinmiş." });
        }

        const reason = String((req.body && req.body.reason) || "").trim().slice(0, 1000);
        if (!reason) {
            return res.status(400).json({ success: false, error: "Silme gerekçesi gerekli." });
        }
        const deleted = await adminDeleteMovie(req.params.id);
        if (!deleted) {
            return res.status(500).json({ success: false, error: "Film silinemedi." });
        }

        // Poster dosyas?n? da temizle (best-effort)
        const posterPath = supabasePosterPath(movie.poster_url || "");
        if (posterPath) {
            deleteSupabaseObject(posterPath).catch((e) => console.warn("Silinen film posteri silinemedi:", e.message));
            clearMovieLocalMediaUrls(movie.id, { poster_url: null }).catch(() => {});
        }

        if (movie.creator_pi_uid) {
            try {
                await createNotification(
                    movie.creator_pi_uid,
                    'movie_deleted',
                    'Filmin kaldırıldı',
                    reason,
                    { movieId: movie.id, title: movie.title || '' }
                );
            } catch (e) {
                console.error('movie_deleted notification error:', e.message);
            }
        }

        return res.json({ success: true, movie: deleted });
    } catch (error) {
        console.error("Admin delete movie error:", error);
        return res.status(500).json({ success: false, error: "Film silinemedi." });
    }
});

app.get("/api/admin/users", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user || !isAdminUser(user)) return res.status(403).json({ success: false, error: "Yetkisiz." });
        const items = await listUsersForAdmin();
        const myUid = String(user.uid || '');
        const sorted = (items || []).slice().sort(function (a, b) {
            const aMe = String(a.pi_uid || '') === myUid ? 1 : 0;
            const bMe = String(b.pi_uid || '') === myUid ? 1 : 0;
            if (bMe !== aMe) return bMe - aMe;
            const aOn = a.is_online ? 1 : 0;
            const bOn = b.is_online ? 1 : 0;
            if (bOn !== aOn) return bOn - aOn;
            return String(a.username || '').localeCompare(String(b.username || ''), 'tr', { sensitivity: 'base' });
        });
        const onlineCount = sorted.filter(function (u) { return !!u.is_online; }).length;
        return res.json({ success: true, items: sorted, onlineCount, total: sorted.length });
    } catch (error) {
        console.error("Admin users error:", error);
        return res.status(500).json({ success: false, error: "Kullanıcılar alınamadı." });
    }
});

app.get("/api/admin/home-ranking", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user || !isAdminUser(user)) return res.status(403).json({ success: false, error: "Yetkisiz." });
        const { pool } = require('./db');
        if (!pool) return res.status(500).json({ success: false, error: "DB yok." });
        const { rows } = await pool.query(`
            with movie_stats as (
              select
                m.id,
                m.title,
                m.created_at,
                coalesce((select count(*)::int from views v where v.movie_id = m.id), 0) as toplam_izlenme,
                coalesce((select count(*)::int from comments c where c.movie_id = m.id), 0) as yorum,
                coalesce((select count(*)::int from movie_likes ml where ml.movie_id = m.id), 0) as begeni,
                coalesce((select count(*)::int from movie_favorites mf where mf.movie_id = m.id), 0) as favori,
                coalesce((select avg(rating)::numeric(10,2) from movie_ratings mr where mr.movie_id = m.id), 0) as ort_puan
              from movies m
              where coalesce(m.status,'') = 'published'
            ),
            scored as (
              select
                ms.*,
                round((ms.toplam_izlenme * 0.40 + ms.yorum * 0.30 + ms.begeni * 0.20 + ms.favori * 0.10 + ms.ort_puan * 0.50)::numeric, 6) as populerlik_puani
              from movie_stats ms
            ),
            featured as (
              select
                movie_id,
                sum(amount_pi)::numeric as aktif_one_cikarma_tutari
              from movie_features
              where ends_at > now()
              group by movie_id
            ),
            final as (
              select
                s.id,
                s.title as film,
                s.created_at,
                coalesce(f.aktif_one_cikarma_tutari, 0) as aktif_one_cikarma_tutari,
                s.populerlik_puani,
                round(((coalesce(f.aktif_one_cikarma_tutari, 0) + 1) * (s.populerlik_puani + 1))::numeric, 6) as siralama_skoru
              from scored s
              left join featured f on f.movie_id = s.id
            )
            select
              row_number() over (order by aktif_one_cikarma_tutari desc, siralama_skoru desc, created_at desc) as sira,
              film,
              aktif_one_cikarma_tutari,
              populerlik_puani,
              siralama_skoru,
              to_char(created_at at time zone 'UTC', 'YY-MM-DD-HH24-MI-SS') as created_at_fmt
            from final
            order by aktif_one_cikarma_tutari desc, siralama_skoru desc, created_at desc
        `);
        return res.json({ success: true, items: rows });
    } catch (error) {
        console.error("Admin home-ranking error:", error);
        return res.status(500).json({ success: false, error: "Liste alınamadı." });
    }
});

app.get("/api/admin/gainers", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user || !isAdminUser(user)) return res.status(403).json({ success: false, error: "Yetkisiz." });
        const limit = Math.max(1, Math.min(50, Number(req.query.limit) || 10));
        const data = await getAdminTopEarners(limit);
        return res.json({ success: true, ...data });
    } catch (error) {
        console.error("Admin gainers error:", error);
        return res.status(500).json({ success: false, error: "Kazananlar listesi alınamadı." });
    }
});

app.post("/api/admin/reports/:id/resolve", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user || !isAdminUser(user)) return res.status(403).json({ success: false, error: "Yetkisiz." });
        await resolveCommentReport(Number(req.params.id));
        return res.json({ success: true });
    } catch (error) {
        return res.status(500).json({ success: false, error: "Rapor güncellenemedi." });
    }
});

app.post("/api/admin/comments/:id/delete", async (req, res) => {
    try {
        const user = await getAuthUser(req);
        if (!user || !isAdminUser(user)) return res.status(403).json({ success: false, error: "Yetkisiz." });
        await deleteCommentByIdAdmin(Number(req.params.id));
        return res.json({ success: true });
    } catch (error) {
        console.error("Admin comment delete error:", error);
        return res.status(500).json({ success: false, error: "Yorum silinemedi." });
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
    res.status(404).sendFile(path.join(STATIC_DIR, "404.html"));
});

// Sunucuyu başlat
// Supabase anahtarinin turunu (service_role / anon / yeni sb_secret) loglar. Anahtar degeri yazilmaz.
function describeSupabaseKey(key) {
    if (!key) return 'MISSING';
    if (key.indexOf('sb_secret_') === 0) return 'sb_secret';
    if (key.indexOf('sb_publishable_') === 0) return 'sb_publishable (YANLIS: yukleme yapamaz)';
    if (key.split('.').length === 3) {
        try {
            const payload = JSON.parse(Buffer.from(key.split('.')[1], 'base64').toString('utf8'));
            if (payload && payload.role) return 'jwt:' + payload.role;
        } catch (e) { /* yoksay */ }
        return 'jwt:unknown';
    }
    return 'unknown(' + key.length + ')';
}

// Acilista bucket erisimini kontrol eder; sonuc Render loglarina duser.
async function logSupabaseBucketStatus() {
    const { url, key, bucket } = getSupabaseStorageConfig();
    if (!url || !key) return;
    try {
        const r = await fetch(url + '/storage/v1/bucket/' + encodeURIComponent(bucket), {
            headers: { 'Authorization': 'Bearer ' + key, 'apikey': key }
        });
        const body = await r.text().catch(() => '');
        console.log('Supabase bucket check:', r.status, body.slice(0, 300));
    } catch (error) {
        console.error('Supabase bucket check failed:', error && error.message ? error.message : error);
    }
}

const storageCfgAtBoot = getSupabaseStorageConfig();
console.log('Supabase storage config:', storageCfgAtBoot.url
    ? ('url=' + storageCfgAtBoot.url + ' key=' + describeSupabaseKey(storageCfgAtBoot.key) + ' bucket=' + storageCfgAtBoot.bucket)
    : 'NOT CONFIGURED (SUPABASE_URL empty)');


async function cleanupHiddenMoviePosters() {
    try {
        const hidden = await listHiddenMoviesWithSupabasePoster();
        let cleaned = 0;
        for (const movie of hidden) {
            const posterPath = supabasePosterPath(movie.poster_url || '');
            if (!posterPath) continue;
            await deleteSupabaseObject(posterPath).catch((e) => console.warn('Hidden poster silinemedi:', movie.id, e.message));
            await clearMovieLocalMediaUrls(movie.id, { poster_url: null }).catch(() => {});
            cleaned += 1;
            console.log('Gizli film posteri temizlendi:', movie.id, posterPath);
        }
        return { cleaned };
    } catch (error) {
        console.warn('Gizli film posteri temizleme hatası:', error.message);
        return { cleaned: 0, error: error.message };
    }
}

async function cleanupMissingLocalMediaUrls() {
    try {
        const movies = await listMovies();
        let cleared = 0;
        for (const movie of movies) {
            const updates = {};

            const trailer = String(movie.trailer_url || '').trim();
            if (trailer.startsWith('/assets/videos/')) {
                const local = path.join(__dirname, '..', 'frontend', trailer.replace(/^\/+/, ''));
                if (!fs.existsSync(local)) updates.trailer_url = null;
            }

            const poster = String(movie.poster_url || '').trim();
            if (poster.startsWith('/assets/posters/')) {
                const local = path.join(__dirname, '..', 'frontend', poster.replace(/^\/+/, ''));
                if (!fs.existsSync(local)) updates.poster_url = null;
            }

            if (Object.keys(updates).length === 0) continue;
            await clearMovieLocalMediaUrls(movie.id, updates);
            cleared += 1;
            console.log('Eksik local medya URL temizlendi:', movie.id, Object.keys(updates).join(','));
        }
        return { cleared };
    } catch (error) {
        console.warn('Local medya URL temizleme hatası:', error.message);
        return { cleared: 0, error: error.message };
    }
}

async function seedYunusksFilms() {
    try {
        const creator = await getUserByUsername('yunusks');
        if (!creator || !creator.pi_uid) {
            console.log('seedYunusksFilms: yunusks kullanicisi bulunamadi');
            return { ok: false, reason: 'user_not_found' };
        }
        const uid = creator.pi_uid;
        const films = [
            {
                id: 'sintel-2010',
                title: 'Sintel (2010)',
                genre: 'Animation',
                description: 'Blender Foundation open movie. CC BY 3.0. (Vimeo)',
                poster_url: 'https://thwuyxrabnmrmicbvixh.supabase.co/storage/v1/object/public/movies/posters/yunusks/movie-sintel-2010-fa23cec84b.jpg',
                trailer_url: null,
                video_url: 'https://archive.org/download/Sintel/sintel-2048-stereo_512kb.mp4',
                creator_pi_uid: uid,
                status: 'published',
                duration_seconds: 888,
                release_year: 2010
            },
            {
                id: 'tears-of-steel-2012',
                title: 'Tears of Steel (2012)',
                genre: 'Sci-Fi',
                description: 'Blender Foundation open movie. CC BY 3.0. (Dailymotion)',
                poster_url: 'https://s2.dmcdn.net/v/7TJWb1gvriWU5Cof2/x720',
                trailer_url: null,
                video_url: 'https://archive.org/download/Tears-of-Steel/tears_of_steel_720p.mp4',
                creator_pi_uid: uid,
                status: 'published',
                duration_seconds: 734,
                release_year: 2012
            },
            {
                id: 'night-of-the-living-dead-1968',
                title: 'Night of the Living Dead (1968)',
                genre: 'Horror',
                description: 'George A. Romero classic. Public Domain. (Internet Archive)',
                poster_url: 'https://image.tmdb.org/t/p/w500/rb2NWyb008u1EcKCOyXs2Nmj0ra.jpg',
                trailer_url: null,
                video_url: 'https://archive.org/download/nightofthelivingdead_201910/Night%20Of%20The%20Living%20Dead.mp4',
                creator_pi_uid: uid,
                status: 'published',
                duration_seconds: 5760,
                release_year: 1968
            },
            {
                id: 'big-buck-bunny-peertube',
                title: 'Big Buck Bunny (2008) - PeerTube',
                genre: 'Animation',
                description: 'Blender Foundation open movie. CC BY. (PeerTube source)',
                poster_url: 'https://i.ytimg.com/vi/aqz-KE-bpKQ/maxresdefault.jpg',
                trailer_url: null,
                video_url: 'https://media.w3.org/2010/05/bunny/movie.mp4',
                creator_pi_uid: uid,
                status: 'published',
                duration_seconds: 596,
                release_year: 2008
            }
        ];

        let created = 0;
        const overwrite = String(process.env.SEED_OVERWRITE || '').toLowerCase() === 'true';
        const { pool } = require('./db');
        for (const film of films) {
            const existing = await getMovie(film.id);
            if (existing) {
                // Varsayılan: mevcut kayıtları ezme (yükleyicinin poster/video değişiklikleri korunur).
                if (overwrite && pool) {
                    const nextPoster = film.poster_url || existing.poster_url;
                    const nextVideo = film.video_url || existing.video_url;
                    if (nextPoster !== existing.poster_url || nextVideo !== existing.video_url) {
                        await pool.query('update movies set poster_url=$2, video_url=$3 where id=$1', [film.id, nextPoster, nextVideo]);
                    }
                }
                continue;
            }
            await createMovie(film);
            created++;
        }
        return { ok: true, created, total: films.length, overwrite };
    } catch (error) {
        console.warn('seedYunusksFilms hatasi:', error.message);
        return { ok: false, reason: error.message };
    }
}

async function fixRequestedMovieCreators() {
    try {
        const creator = await getUserByUsername('yunusks');
        if (!creator || !creator.pi_uid) {
            console.log('fixRequestedMovieCreators: yunusks kullanıcısı bulunamadı.');
            return { ok: false, reason: 'user_not_found' };
        }
        const movie = await getMovie('big-buck-bunny');
        if (!movie) return { ok: false, reason: 'movie_not_found' };
        if (movie.creator_pi_uid === creator.pi_uid) return { ok: true, skipped: 'already_set' };

        // direct store update via DB if available
        const { pool } = require('./db');
        if (pool) {
            await pool.query(`update movies set creator_pi_uid = $2 where id = $1`, ['big-buck-bunny', creator.pi_uid]);
            console.log('Big Buck Bunny creator güncellendi:', creator.pi_uid);
            return { ok: true, creator_pi_uid: creator.pi_uid };
        }
        return { ok: false, reason: 'no_db' };
    } catch (error) {
        console.warn('fixRequestedMovieCreators hatası:', error.message);
        return { ok: false, reason: error.message };
    }
}

async function seedRequestedMovies() {
    try {
        const wantedId = 'elephants-dream-2006';
        const wantedDescription = 'Elephants Dream, Blender Vakfı tarafından üretilen ve tamamen açık kaynak araçlarla yapılan ilk açık film. İki karakterin gerçeklik ve hayal arasında sürüklenen yolculuğunu anlatır.';
        const existing = await getMovie(wantedId);
        if (existing) {
            // Bozuk Türkçe açıklamayı bir sonraki açılışta düzelt (poster/video'ya dokunmaz).
            if (existing.description !== wantedDescription) {
                try {
                    const { pool } = require('./db');
                    if (pool) {
                        await pool.query('update movies set description = $2 where id = $1', [wantedId, wantedDescription]);
                        return { ok: true, id: wantedId, fixed: 'description' };
                    }
                } catch (e) {
                    console.warn('Seed film açıklama düzeltme hatası:', e.message);
                }
            }
            return { skipped: 'already_exists' };
        }

        const creator = await getUserByUsername('DoGoTrader');
        const creatorUid = creator && creator.pi_uid ? creator.pi_uid : null;

        const movie = await createMovie({
            id: wantedId,
            title: 'Elephants Dream (2006)',
            genre: 'Animation, Sci-Fi, Short',
            description: wantedDescription,
            poster_url: 'https://img.youtube.com/vi/TLkA0RELQ1g/maxresdefault.jpg',
            trailer_url: null,
            video_url: 'https://www.youtube.com/watch?v=TLkA0RELQ1g',
            creator_pi_uid: creatorUid,
            status: 'published',
            duration_seconds: 654,
            release_year: 2006
        });

        if (movie) {
            console.log('Seed film eklendi:', movie.id, 'creator=', creatorUid || 'null');
            return { ok: true, id: movie.id, creator_pi_uid: creatorUid };
        }
        return { ok: false, reason: 'not_created' };
    } catch (error) {
        console.warn('Seed film hatası:', error.message);
        return { ok: false, reason: error.message };
    }
}

async function migrateLocalPostersToSupabase() {
    const supabase = getSupabaseStorageConfig();
    if (!supabase) return { migrated: 0, skipped: 'supabase_not_configured', details: [] };

    let movies = [];
    try {
        movies = await listMovies();
    } catch (error) {
        console.warn('Poster migration: film listesi alınamadı:', error.message);
        return { migrated: 0, skipped: 'list_failed', error: error.message, details: [] };
    }

    let migrated = 0;
    const details = [];

    for (const movie of movies) {
        const posterUrl = String(movie.poster_url || '').trim();
        const m = posterUrl.match(/^\/assets\/posters\/([A-Za-z0-9._-]+)$/i);
        if (!m) continue;

        const fileName = m[1];
        const localPath = path.join(__dirname, '..', 'frontend', 'assets', 'posters', fileName);
        let buffer = null;
        let source = '';

        if (fs.existsSync(localPath)) {
            buffer = fs.readFileSync(localPath);
            source = 'local';
        } else {
            // Repo'dan silinmi? olabilir: ?nce canl? siteden, sonra GitHub raw'dan dene.
            const candidates = [
                `https://feeflix.onrender.com/assets/posters/${encodeURIComponent(fileName)}`,
                `https://raw.githubusercontent.com/seltech1979-web/feeflex/master/frontend/assets/posters/${encodeURIComponent(fileName)}`
            ];
            for (const url of candidates) {
                try {
                    const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
                    if (!r.ok) continue;
                    const ab = await r.arrayBuffer();
                    if (ab && ab.byteLength > 0) { buffer = Buffer.from(ab); source = url; break; }
                } catch (e) { /* sonraki aday? dene */ }
            }
            if (!buffer) {
                console.warn('Poster migration: dosya bulunamadı, atlandı:', movie.id, fileName);
                details.push({ id: movie.id, ok: false, reason: 'file_not_found' });
                continue;
            }
        }
        if (!buffer || !buffer.length) {
            details.push({ id: movie.id, ok: false, reason: 'empty_file' });
            continue;
        }

        const ext = (path.extname(fileName).replace('.', '') || 'jpg').toLowerCase();
        const contentType = posterContentTypeFromExt(ext) || 'image/jpeg';
        const objectPath = `posters/_migrated/movie-${String(movie.id).replace(/[^A-Za-z0-9._-]+/g, '-')}-${crypto.createHash('sha1').update(buffer).digest('hex').slice(0, 10)}.${ext}`;

        try {
            const { publicUrl } = await uploadPosterBufferToSupabase({ objectPath, contentType, buffer });
            await updateMoviePosterUrlSystem(movie.id, publicUrl);
            migrated += 1;
            console.log("Poster Supabase'e ta??nd?:", movie.id, '->', publicUrl);
            details.push({ id: movie.id, ok: true, source, publicUrl });
        } catch (error) {
            console.warn('Poster migration başarısız:', movie.id, error.message);
            details.push({ id: movie.id, ok: false, reason: error.message });
        }
    }

    return { migrated, details };
}
function previousUtcMonthKey(date = new Date()) {
    const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
    d.setUTCMonth(d.getUTCMonth() - 1);
    return d.toISOString().slice(0, 7);
}

async function autoClosePreviousPayoutMonth(reason) {
    const month = previousUtcMonthKey();
    try {
        const result = await closePayoutMonth(month, 'system:auto-close');
        if (result && result.alreadyClosed) {
            console.log(`[payout:auto-close] ${month} zaten kapalı (${reason})`);
        } else {
            console.log(`[payout:auto-close] ${month} kapatıldı (${reason})`);
        }
    } catch (e) {
        // db yoksa veya geçici hata; bir sonraki denemede tekrar dener
        console.error(`[payout:auto-close] ${month} başarısız (${reason}):`, e.message);
    }
}


async function ensureFollowsTable() {
    try {
        await ensureUserFollowsTable();
        console.log('user_follows tablosu hazir.');
    } catch (e) {
        console.warn('user_follows tablosu olusturulamadi:', e.message);
    }
}

async function ensureUserOnlineColumns() {
    if (!pool) return;
    try {
        await pool.query(`alter table users add column if not exists last_seen_at timestamptz`);
        await pool.query(`create index if not exists idx_users_last_seen_at on users(last_seen_at desc)`);
        console.log('users.last_seen_at hazir.');
    } catch (e) {
        console.warn('users.last_seen_at hazirlanamadi:', e.message);
    }
}

async function ensureUserSettingsColumns() {
    if (!pool) return;
    try {
        await pool.query(`alter table users add column if not exists rewatch_watched_this_month boolean not null default false`);
        await pool.query(`alter table users add column if not exists hand_preference text not null default 'left'`);
        console.log('users settings columns hazir.');
    } catch (e) {
        console.warn('users settings columns hazirlanamadi:', e.message);
    }
}

async function ensureSettingsTable() {
    if (!pool) return;
    try {
        await pool.query(`
            create table if not exists settings (
                key text primary key,
                value text not null,
                updated_at timestamptz not null default now()
            )
        `);
        console.log('settings tablosu hazir.');
    } catch (e) {
        console.warn('settings tablosu hazirlanamadi:', e.message);
    }
}

app.listen(PORT, "0.0.0.0", () => {
    console.log(`FeeFlix backend http://localhost:${PORT} adresinde çalışıyor.`);
    logSupabaseBucketStatus().catch(() => {});
    migrateLocalPostersToSupabase()
        .then((r) => { if (r && r.migrated) console.log('Poster migration tamamland?:', r); else if (r && r.skipped) console.log('Poster migration atland?:', r.skipped); })
        .catch((e) => console.warn('Poster migration hatası:', e.message));
    ensureSettingsTable();
    ensureFollowsTable();
    ensureUserOnlineColumns();
    ensureUserSettingsColumns();
    seedRequestedMovies()
        .then((r) => { if (r && r.ok) console.log('Seed film tamamland?:', r); })
        .catch((e) => console.warn('Seed film hatası:', e.message));
    cleanupMissingLocalMediaUrls()
        .then((r) => { if (r && r.cleared) console.log('Local medya URL temizli?i:', r); })
        .catch((e) => console.warn('Local medya URL temizleme hatası:', e.message));
    cleanupHiddenMoviePosters()
        .then((r) => { if (r && r.cleaned) console.log('Gizli film posteri temizli?i:', r); })
        .catch((e) => console.warn('Gizli film posteri temizleme hatası:', e.message));
    fixRequestedMovieCreators()
        .then((r) => { if (r && r.ok) console.log('Creator fix:', r); })
        .catch((e) => console.warn('Creator fix hatası:', e.message));
    seedYunusksFilms()
        .then((r) => { if (r && r.ok) console.log('Yunusks film seed:', r); })
        .catch((e) => console.warn('Yunusks film seed hatası:', e.message));
    (async () => {
        try {
            const { pool } = require('./db');
            if (pool) await pool.query("alter table movies add column if not exists language text");
        } catch (e) { console.warn('movie language column:', e.message); }
    })();

    // K4: önceki ayı otomatik kapat (idempotent). Render uyku modunda kaçırılırsa sonraki açılışta kapanır.
    setTimeout(() => { autoClosePreviousPayoutMonth('startup').catch(() => {}); }, 15000);
    setInterval(() => { autoClosePreviousPayoutMonth('interval').catch(() => {}); }, 6 * 60 * 60 * 1000);
});
