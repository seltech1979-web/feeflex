# FeeFlix – Render Yayını

Son güncelleme: 2026-12-05

## Durum: Yayında ve Pi girişi çalışıyor ✅

- Pi domain doğrulaması **başarılı** (yeşil tik).
- Pi Browser (Sandbox) üzerinden **Pi girişi test edildi ve başarılı** (`DoGoTrader`).
- Frontend ve API aynı origin'den sunuluyor.

## Canlı adresler
- Site + API: https://feeflix.onrender.com
- GitHub: https://github.com/seltech1979-web/feeflex
- Render servisi: `feeflix` (free plan, Node 20)

## Yapılandırma
- Frontend ve backend aynı origin'den sunuluyor (`backend/server.js` → `frontend/`).
- Render ortam değişkenleri:
  - `NODE_ENV=production`
  - `PI_SANDBOX=true`
  - `JWT_SECRET` (Render tarafından otomatik üretildi)
- Sağlık kontrolü: `GET /api/health`
- Pi yapılandırması: `GET /api/config` → `{ success: true, sandbox: true }`

## Pi domain doğrulaması
- Doğrulama anahtarı: `frontend/validation-key.txt`
- Yayın adresi: https://feeflix.onrender.com/validation-key.txt
- Anahtar **128 karakter**. Önemli: anahtarın tamamı kullanılmalı; ilk 40 karakteri eksik/kesik olduğu için ilk denemeler başarısız olmuştu.
- Anahtar `no-store` başlığıyla, önbelleğe alınmadan sunulur (`backend/server.js`).
- Pi Developer Portal'da App URL / Development URL: `https://feeflix.onrender.com`

## Pi Browser testi
- Pi Browser → `feeflix.onrender.com` → "Pi Network ile Giriş" → onay → başarılı.
- Oturum `sessionStorage` içinde JWT olarak tutulur (`/api/auth/verify` → `/api/auth/me`).

## Bilinen notlar
- Render ücretsiz planı 15 dakika hareketsizlikte uyur; ilk istek 30-60 saniye sürebilir.
- Pi Browser testinden önce siteyi normal tarayıcıda açıp uyandırmak faydalı olur.
- `backend/.env` Git'e ve Render'a gönderilmedi.
- `chatgpt sohbeti.txt` ve `frontend/index_yedek.html` Git dışında bırakıldı.

## Sıradaki adımlar (opsiyonel)
1. **Mainnet'e geçiş:** Pi portalında uygulamayı Mainnet'e almak (not: App Network kayıttan sonra değiştirilemez; gerekirse yeni Mainnet uygulaması açılır) ve Render'da `PI_SANDBOX=false` yapmak.
2. **Kalıcı uyanık kalma:** Ücretsiz plan uyuduğu için, canlı kullanım öncesi Render ücretli plana geçmek veya harici keep-alive kullanmak.
3. **Ürün geliştirme:** film listesi, abonelik, ödeme, üretici paneli.
4. **Özel alan adı (opsiyonel):** `feeflix.com` gibi bir alan adını Render'a bağlayıp `onrender.com` adresinden bağımsız hale gelmek.
