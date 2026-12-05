# FeeFlix – Render Yayını

Son güncelleme: 2026-12-05

## Durum: Yayında, katalog + veritabanı çalışıyor ✅

- Pi domain doğrulaması **başarılı** (yeşil tik).
- Pi Browser (Sandbox) üzerinden **Pi girişi başarılı** (`DoGoTrader`).
- Film kataloğu ve film detayı **canlı**.
- **Supabase PostgreSQL** bağlı; kullanıcı kaydı veritabanına yazılıyor.
- Frontend ve API aynı origin'den sunuluyor.

## Canlı adresler
- Site + API: https://feeflix.onrender.com
- GitHub: https://github.com/seltech1979-web/feeflex
- Render servisi: `feeflix` (free plan, Node 20)
- Veritabanı: Supabase PostgreSQL (`eu-west-1`, Session pooler)

## API uçları
- `GET /api/health` – sağlık kontrolü
- `GET /api/config` – Pi sandbox ayarı
- `GET /api/movies` – yayındaki filmler
- `GET /api/movies/:id` – film detayı + abonelik kapısı
- `GET /api/subscription` – oturum sahibinin abonelik durumu (auth)
- `POST /api/auth/verify` – Pi access token doğrulama + JWT
- `GET /api/auth/me` – oturum kontrolü

## Yapılandırma
- Render ortam değişkenleri:
  - `NODE_ENV=production`
  - `PI_SANDBOX=true`
  - `JWT_SECRET` (Render otomatik üretti)
  - `DATABASE_URL` (Supabase Session pooler; panelden girildi)
- Sağlık kontrolü: `GET /api/health`
- Pi yapılandırması: `GET /api/config` → `{ success: true, sandbox: true }`

## Veritabanı
- Sağlayıcı: Supabase (PostgreSQL)
- Tablolar: `users`, `movies`, `subscriptions`, `views`
- Kurulum ve bağlantı: `docs/VERITABANI.md`
- `DATABASE_URL` yoksa uygulama `backend/data/movies.json` ile geçici olarak çalışır.

## Pi domain doğrulaması
- Doğrulama anahtarı: `frontend/validation-key.txt` (**128 karakter**)
- Yayın adresi: https://feeflix.onrender.com/validation-key.txt
- Anahtar `no-store` başlığıyla, önbelleğe alınmadan sunulur.
- Portaldaki App URL / Development URL: `https://feeflix.onrender.com`

## Bilinen notlar
- Render ücretsiz planı 15 dakika hareketsizlikte uyur; ilk istek 30-60 saniye sürebilir.
- Supabase **Direct connection** adresi IPv6-only olduğu için Render'da çalışmaz; **Session pooler** kullanılır.
- `backend/.env` Git'e ve Render'a gönderilmedi (GitHub'a gitmez; Render'da gizli değişken olarak tutulur).
- `chatgpt sohbeti.txt` ve `frontend/index_yedek.html` Git dışında bırakıldı.

## Sıradaki adımlar
1. **Abonelik + Pi ödeme:** aylık 1 Pi, ödeme doğrulama, tam film kilidi.
2. **Üretici paneli:** film yükleme (0,25 Pi), başlık/açıklama/poster, moderasyon.
3. **İzlenme ve gelir dağılımı:** doğrulanmış izlenme puanları, %60 üretici havuzu, aylık ödeme.
4. **Mainnet geçişi:** portalda Mainnet uygulaması + Render'da `PI_SANDBOX=false`.
5. **Özel alan adı (opsiyonel):** `feeflix.com` gibi bir adresi Render'a bağlamak.
