# FeeFlix – Render Yayını

Son güncelleme: 2026-12-05

## Durum: Yayında, katalog + gerçek filmler + veritabanı çalışıyor ✅

- Pi domain doğrulaması **başarılı** (yeşil tik).
- Pi Browser (Sandbox) üzerinden **Pi girişi başarılı** (`DoGoTrader`).
- Film kataloğu, fragman ve tam film oynatıcısı **canlı**.
- **Supabase PostgreSQL** bağlı; kullanıcı kaydı veritabanına yazılıyor.
- **Abonelik + Pi ödeme** altyapısı hazır; `PI_API_KEY` eklenince aktifleşir.
- Frontend ve API aynı origin'den sunuluyor.

## Canlı adresler
- Site + API: https://feeflix.onrender.com
- GitHub: https://github.com/seltech1979-web/feeflex
- Render servisi: `feeflix` (free plan, Node 20)
- Veritabanı: Supabase PostgreSQL (`eu-west-1`, Session pooler)

## Filmler
Katalogdaki üç film Blender Foundation'ın **Caminandes** üçlemesidir
(Creative Commons lisanslı, her biri 3 dakikanın altında):

| Film | Süre | Lisans |
|---|---|---|
| Caminandes: Llama Drama | 1:30 | CC BY 3.0 |
| Caminandes: Gran Dillama | 2:26 | CC BY-SA 3.0 |
| Caminandes: Llamigos | 2:30 | CC BY 3.0 |

- Videolar ve afişler repoda barındırılır: `frontend/assets/videos`, `frontend/assets/posters`.
- Her filmin 30 saniyelik fragmanı ücretsiz; tam film abonelik gerektirir.
- Kaynak ve lisans bilgisi film detayında gösterilir.

## API uçları
- `GET /api/health` – sağlık kontrolü
- `GET /api/config` – Pi sandbox + abonelik fiyatı/süresi
- `GET /api/movies` – yayındaki filmler
- `GET /api/movies/:id` – film detayı + abonelik kapısı
- `GET /api/subscription` – oturum sahibinin abonelik durumu (auth)
- `POST /api/payments/approve` – Pi ödemesini onayla (auth)
- `POST /api/payments/complete` – ödemeyi tamamla + aboneliği başlat (auth)
- `POST /api/auth/verify` – Pi access token doğrulama + JWT
- `GET /api/auth/me` – oturum kontrolü

## Yapılandırma
- Render ortam değişkenleri:
  - `NODE_ENV=production`
  - `PI_SANDBOX=true`
  - `JWT_SECRET` (Render otomatik üretti)
  - `DATABASE_URL` (Supabase Session pooler; panelden girildi)
  - `PI_API_KEY` (Pi Developer Portal → Server API Key). Render'da tanımlı değilse sunucu anahtarı Supabase `settings` tablosundan (`pi_api_key`) okur.
  - `PI_SUBSCRIPTION_PRICE=1`, `PI_SUBSCRIPTION_DAYS=30` (isteğe bağlı)
- Sağlık kontrolü: `GET /api/health`
- Pi yapılandırması: `GET /api/config` → `subscription.paymentsEnabled` alanı `PI_API_KEY` varsa `true` olur.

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
1. **Pi Server API Key:** Render'da `PI_API_KEY` eklenince abonelik ödemeleri aktifleşir.
2. **Üretici paneli:** film yükleme (0,25 Pi), başlık/açıklama/poster, moderasyon.
3. **İzlenme ve gelir dağılımı:** doğrulanmış izlenme puanları, %60 üretici havuzu, aylık ödeme.
4. **Mainnet geçişi:** portalda Mainnet uygulaması + Render'da `PI_SANDBOX=false`.
5. **Özel alan adı (opsiyonel):** `feeflix.com` gibi bir adresi Render'a bağlamak.
