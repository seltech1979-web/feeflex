# FeeFlix – Veritabanı Kurulumu (Supabase)

FeeFlix, kalıcı veriler için **Supabase (PostgreSQL)** kullanır.
`DATABASE_URL` tanımlı değilse uygulama geçici olarak `backend/data/movies.json` dosyasıyla çalışır
(Render'da yeniden başlatınca bu dosyaya yazılan değişiklikler kaybolur).

## 1. Supabase projesi oluştur

1. https://supabase.com adresine git → **Start your project** → GitHub ile giriş yap.
2. **New project** → ad: `feeflix`, bölge: sana yakın olan (örn. `Frankfurt`), güçlü bir **Database Password** belirle ve kaydet.
3. Proje hazır olana kadar bekle (~2 dakika).

## 2. Bağlantı adresini al

1. Projede **Project Settings → Database** bölümüne git.
2. **Connection string** → **URI** sekmesini aç.
3. **Session pooler** seçeneğini kullan (port `5432`). Bu, Render gibi kalıcı sunucular için en uyumlusudur.
4. Adresi kopyala. Şuna benzer:

```
postgresql://postgres.xxxxx:SIFREN@aws-0-eu-central-1.pooler.supabase.com:5432/postgres
```

> **Önemli:** `db.xxxxx.supabase.co` ile başlayan **Direct connection** adresi yalnızca IPv6 ile çalışır ve Render'da bağlanmaz. Mutlaka `pooler.supabase.com` içeren **Session pooler** adresini kullan.

> `SIFREN` kısmı senin veritabanı şifrendir. Bu adresi kimseyle paylaşma; sadece Render'a ekle.

## 3. Render'a ekle

1. https://dashboard.render.com → **feeflix** servisi → **Environment**.
2. **Add Environment Variable**:
   - Key: `DATABASE_URL`
   - Value: Supabase bağlantı adresi
3. **Save Changes** → servis otomatik yeniden başlar.

## 4. Şemayı ve başlangıç filmlerini yükle

Yerelde (bilgisayarda) bir kez:

```powershell
cd C:\Users\Veysel2025\Desktop\FeeFlix\backend
```

`backend\.env` dosyasına şunu ekle:

```
DATABASE_URL=postgresql://postgres.xxxxx:SIFREN@aws-0-eu-central-1.pooler.supabase.com:5432/postgres
```

Sonra:

```powershell
npm.cmd run db:init
```

Başarılıysa şu mesajı görürsün:

```
Veritabanı şeması ve başlangıç filmleri hazır.
```

## 5. Kontrol

Render'da servis yeniden başladıktan sonra:

```
https://feeflix.onrender.com/api/movies
```

`success: true` ve film listesi dönmelidir.

## Tablolar

- `users` – Pi kullanıcıları (`pi_uid`, `username`)
- `movies` – filmler (`id`, `title`, `genre`, `description`, `poster_url`, `trailer_url`, `video_url`, `status`)
- `subscriptions` – abonelikler (`pi_uid`, `starts_at`, `ends_at`, `amount`, `payment_id`)
- `views` – izlenme kayıtları (`movie_id`, `pi_uid`)

## Notlar

- `backend/.env` Git'e gönderilmez (`.gitignore` içinde).
- `DATABASE_URL` Render'da gizli ortam değişkeni olarak tutulur.
- Supabase ücretsiz planı küçük projeler için yeterlidir.
