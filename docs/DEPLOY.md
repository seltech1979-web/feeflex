# FeeFlix – Render Yayını

Son güncelleme: 2026-12-06

## Durum: Yayında, katalog + gerçek filmler + veritabanı çalışıyor ✅

- Pi domain doğrulaması **başarılı** (yeşil tik).
- Pi Browser (Sandbox) üzerinden **Pi girişi başarılı** (`DoGoTrader`).
- Film kataloğu, fragman ve tam film oynatıcısı **canlı**.
- **Supabase PostgreSQL** bağlı; kullanıcı kaydı veritabanına yazılıyor.
- **Abonelik + Pi ödeme** aktif ve **uçtan uca doğrulandı** (1 Pi → 30 gün).
- Frontend ve API aynı origin'den sunuluyor.

## Canlı adresler
- Site + API: https://feeflix.onrender.com
- GitHub: https://github.com/seltech1979-web/feeflex
- Render servisi: `feeflix` (free plan, Node 20)
- Veritabanı: Supabase PostgreSQL (`eu-west-1`, Session pooler)

## Filmler
Katalogda Blender ekibinin Creative Commons lisanslı kısa animasyonları yer alır:

| Film | Süre | Fragman | Lisans |
|---|---|---|---|
| Caminandes: Llama Drama | 1:30 | Var | CC BY 3.0 |
| Caminandes: Gran Dillama | 2:26 | Var | CC BY-SA 3.0 |
| Caminandes: Llamigos | 2:30 | Var | CC BY 3.0 |
| Agent 327: Operation Barbershop | 3:52 | Yok | CC BY-ND 4.0 |

- Videolar ve afişler repoda barındırılır: `frontend/assets/videos`, `frontend/assets/posters`.
- Caminandes filmlerinin 30 saniyelik fragmanı ücretsiz; tam film abonelik gerektirir.
- Agent 327'nin fragmanı yoktur; karta tıklanınca doğrudan izleme ekranı açılır.
- Kaynak ve lisans bilgisi film detayında gösterilir.
- Demo katalog (20 film, demo abonelik/izlenmeler) 2026-12-06'da yedek alınarak temizlendi; katalogda yalnızca yukarıdaki 4 gerçek film vardır. Havuz artık gerçek aboneye göre hesaplanır (1 abone = 1 Pi).

## API uçları
- `GET /api/health` – sağlık kontrolü
- `GET /api/config` – Pi sandbox + abonelik fiyatı/süresi
- `GET /api/movies` – yayındaki filmler
- `GET /api/movies/:id` – film detayı + abonelik kapısı
- `GET /api/subscription` – oturum sahibinin abonelik durumu (auth)
- `GET /api/profile` – kullanıcı, abonelik ve ödeme geçmişi (auth)
- `POST /api/movies/:id/view` – tam film izlenmesini kaydet (auth + abonelik)
- `GET /api/revenue` – gelir havuzu ve film bazında tahmini dağılım
- `POST /api/payments/approve` – Pi ödemesini onayla (auth)
- `POST /api/payments/complete` – ödemeyi tamamla + aboneliği başlat (auth)
- `POST /api/auth/verify` – Pi access token doğrulama + JWT
- `GET /api/auth/me` – oturum kontrolü
- `POST /api/auth/logout` – oturumu sunucuda iptal eder (token sürümü artırılır)

## Güvenlik
- CORS yalnızca izinli kaynaklara açıktır (`ALLOWED_ORIGINS` ile genişletilebilir).
- IP başına dakikalık istek limitleri: genel API 300, giriş 10, ödeme 20, izlenme 30.
- Güvenlik başlıkları: `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Content-Security-Policy` (çerçeve koruması `frame-ancestors` ile; Pi Browser uyumu için `X-Frame-Options: DENY` kullanılmaz).
- JWT 7 gün geçerlidir; çıkışta `users.token_version` artırılır ve eski token sunucuda reddedilir.
- İzlenme yalnızca 30 sn / filmin yarısı gerçekten izlendikten sonra sayılır; üretici kendi filminden izleyici kazancı alamaz.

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
- Tablolar: `users`, `movies`, `subscriptions`, `views`, `payments`, `settings`, `monthly_pools`
- Kurulum ve bağlantı: `docs/VERITABANI.md`
- `DATABASE_URL` yoksa uygulama `backend/data/movies.json` ile geçici olarak çalışır.

## Pi domain doğrulaması
- Doğrulama anahtarı: `frontend/validation-key.txt` (**128 karakter**)
- Yayın adresi: https://feeflix.onrender.com/validation-key.txt
- Anahtar `no-store` başlığıyla, önbelleğe alınmadan sunulur.
- Portaldaki App URL / Development URL: `https://feeflix.onrender.com`

## Bilinen notlar
- Render ücretsiz planı 15 dakika hareketsizlikte uyur; ilk istek 30-60 saniye sürebilir. Gündüz saatlerinde 10 dakikada bir canlı tutma pingi çalışır; gece ilk açılış yine yavaş olabilir. Kalıcı çözüm ücretli plandır.
- Pi SDK (1,1 MB) sayfa açılışını kilitlememek için arka planda yüklenir; filmler SDK beklemeden görünür, giriş/ödeme sırasında SDK hazır değilse beklenir.
- Supabase **Direct connection** adresi IPv6-only olduğu için Render'da çalışmaz; **Session pooler** kullanılır.
- `backend/.env` Git'e ve Render'a gönderilmedi (GitHub'a gitmez; Render'da gizli değişken olarak tutulur).
- `chatgpt sohbeti.txt` ve `frontend/index_yedek.html` Git dışında bırakıldı.

## Sıradaki adımlar
1. **Üretici paneli:** film yükleme (0,25 Pi), başlık/açıklama/poster, moderasyon.
2. **Ödeme dönemi:** ay sonu kesin üretici ödemeleri ve Pi transferi.
3. **Mainnet geçişi:** portalda Mainnet uygulaması + Render'da `PI_SANDBOX=false`.
4. **Özel alan adı (opsiyonel):** `feeflix.com` gibi bir adresi Render'a bağlamak.

## İzlenme ve gelir
- Tam film oynatılmaya başlandığında `POST /api/movies/:id/view` çağrılır.
- İzlenme, en az **30 sn veya filmin yarısı** (kısa filmlerde en az 5 sn) gerçekten izlendikten sonra kaydedilir; ileri sarma sayılmaz.
- Aynı kullanıcı aynı filmi **24 saatte bir** sayılır (spam koruması).
- Üretici kendi filmini izlese bile izlenme ve izleyici kazancı sayılmaz.
- İzlenme kaydı yalnızca aktif abonelere açıktır.
- Gelir havuzu: aktif abone × 1 Pi; dağılım **%40 izleyici havuzu / %20 üretici havuzu / %25 platform / %15 rezerv**.
- İzleyici havuzu film izlenmesine göre filmlere, sonra o filmin izleyicilerine eşit dağıtılır.
- Üretici havuzu film izlenmesine göre dağıtılır ve her filmin payı o filmin üreticisine gider.
- Tüm hesaplamalar **aylık** ve **takvim ayına göre** yapılır; ay sınırı **UTC** (1. gün 00:00 UTC). Yeni ayda sayaçlar sıfırdan başlar; ham `views` kayıtları silinmez.
- Bir kişi aynı filmden **ay içinde bir kez** kazanç sağlar; film havuzu izleyicilere eşit dağıtılır.
- `GET /api/revenue` içinde bulunulan ayın izlenmelerine göre film başına tahmini üretici kazancı ve kişinin kendi payını verir.
- Geçmiş aylar `monthly_pools` tablosunda tutulur; ay kapanınca havuz otomatik kaydedilir (o ay aboneliği aktif tekil kişi × 1 Pi) ve mevcut kayıtların üzerine yazılmaz.
- Profil sayfası: kullanıcı adı, abonelik durumu, kalan gün, bitiş tarihi ve ödeme geçmişi.

## Fragman davranışı
- Her film kartında **▶ Fragman** butonu vardır (fragmanı olan filmlerde).
- Fragman, abonelikten bağımsız olarak her zaman izlenebilir.
- Fragmanı olmayan filmlerde buton görünmez; karta tıklanınca izleme ekranı açılır.
- Detay ekranında tek seferde tek video gösterilir; abone "Fragmanı izle" / "Tam filmi izle" ile geçiş yapar.

## Dil desteği
- Dil seçimi profil sayfasındadır; 10 dil: Türkçe, İngilizce, İspanyolca, Arapça, Çince, Korece, Fransızca, Almanca, Rusça, İsveççe.
- Giriş yapılmamışken referans dil İngilizce'dir; çıkış yapınca arayüz İngilizce'ye döner.
- Giriş yapılmışsa seçilen dil `users.language` alanına kaydedilir ve kullanıcı bir sonraki girişinde otomatik uygulanır.
- Arapça seçildiğinde arayüz otomatik olarak sağdan sola (RTL) döner.
- Menü, film kartları, fragman/tam film etiketleri, profil, ödeme geçmişi, gelir tablosu ve uyarı mesajları seçilen dile çevrilir.
- Film adları, açıklamaları ve türleri veritabanından geldiği için çevrilmez.

## Alt menü (mobil)
- Telefon genişliğinde (≤720px) ekranın altında sabit menü: **Ana Sayfa · Keşfet · + Film Ekle · Gelir · Profil**.
- **Ana Sayfa** ana sayfayı (hero + film kartları), **Keşfet** film kataloğunu, **+ Film Ekle** üretici bölümünü açar.
- **Gelir** ve **Profil** ayrı ekranlardır; ana sayfada kartların altında gösterilmez.
- Masaüstünde üstteki yatay menü kullanılır, alt menü gizlenir.
- Seçili sekme yeşil vurgu ve üst çizgiyle işaretlenir.

## Ödeme doğrulama kaydı
- İlk test ödemesi: `8HjEvU1cf1sbM9uT8GMZeqBnnlu5`, 1 Pi, durum `completed`.
- Abonelik: 2026-12-05 → 2027-01-04 (30 gün).
- Ödeme sonrası `/api/movies/:id` → `canWatchFull: true` ve tam film adresi döndü.
