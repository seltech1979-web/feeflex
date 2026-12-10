# FeeFlix Kod Denetimi Kontrol Listesi

- **Tarih:** 11 Aralık 2026
- **Kapsam:** `backend/server.js`, `backend/store.js`, `backend/schema.sql`, `frontend/index.html`
- **Durum:** Paket A ve B tamamlandı. Paket C ve D bekliyor.
- **İşaretler:** `[x]` tamamlandı, `[ ]` bekliyor, `[~]` devam ediyor.

> Kural: Yeni Türkçe metinlerde `ı, İ, ş, Ş, ğ, Ğ, ü, Ü, ö, Ö, ç, Ç` karakterleri doğru kullanılmalı; ASCII karşılığı veya bozuk `?` kullanılmamalı.

---

## Paket A — Kritik güvenlik ve veri

### A-1. `/api/movies` video linki sızıntısı (abonelik bypass)

- [x] Genel film listesi yanıtından `video_url` kaldırıldı.
- [x] Liste yanıtına `video_available` (boolean) eklendi; kartlar oynatılabilirliği bundan anlayabilir.
- [x] `/api/movies/:id` detay ucu korunuyor: `canWatchFull` (abone/admin) ise `video_url` döner, değilse `null`.
- [x] `/api/my-movies`, admin film listeleri ve moderasyon önizlemesi etkilenmedi.
- [x] Frontend'in listedeki `video_url` alanına bağımlı olmadığı doğrulandı; oynatma yalnızca detay yanıtındaki `movie.video_url` ile yapılıyor.
- [x] Yerel doğrulama: token'sız `GET /api/movies` yanıtında 5 film döndü, `video_url` alanı 0 kayıtta vardı, `video_available` doğru geldi.
- [x] Yerel doğrulama: token'sız `GET /api/movies/:id` yanıtı `canWatchFull=false` ve `video_url=null` döndürdü; film açılışı (kilit ekranı) çalışıyor.
- [ ] Deploy sonrası canlı doğrulama: token'sız `GET /api/movies` yanıtında `video_url` bulunmamalı.

**Not:** Bu düzeltmeden sonra filmler açılmaya devam eder. Abone/admin filmi açtığında detay ucu video linkini verir; abonesiz kullanıcı önceki gibi kilit ekranını veya trailer'ı görür.

### A-2. Abonelik havuzu Tarife ayarlarını yok sayıyor

- [x] `subscriptions` tablosuna `duration_days` kolonu eklendi (`schema.sql` + çalışma anında güvenli `alter table`).
- [x] Yeni abonelik kaydı gerçek süreyi (`duration_days`) ve gerçek ödenen tutarı (`amount`) saklıyor.
- [x] Havuz hesabı her satırın gerçek `amount` / `duration_days` değeriyle prorata ediliyor.
- [x] Eski kayıtlarda (`duration_days` yoksa) varsayılan süre ve tutar ile güvenli geri dönüş yapılıyor.
- [x] `/api/revenue` yanıtındaki `subscriptionPrice` ve `subscriptionDays` artık Tarife (`pricing_config`) değerlerinden geliyor.
- [x] Yerel doğrulama: 30/60 günlük ve eski (süresi bilinmeyen) kayıtlarla Aralık havuzu `2.666666...` olarak hesaplandı; beklenen değerle eşleşti.
- [ ] Deploy sonrası kontrol: mevcut veritabanında `duration_days` kolonunun oluştuğu ve geçmiş havuzların yeniden hesaplanabildiği doğrulanmalı.

### A-5. Yayınlanmış film sonradan serbestçe değiştirilebiliyor

- [x] Sunucu tarafında Instagram Reels linki reddediliyor (`POST /api/movies`, `PUT /api/movies/:id`, `/api/uploads/validate`).
- [x] Sunucu tarafında `duration_seconds <= 0` reddediliyor.
- [x] `duration_seconds` artık film oluşturma ve güncelleme sırasında kaydediliyor.
- [x] Frontend ölçülen süreyi (`duration_seconds`) yükleme/güncelleme isteğine ekliyor.
- [x] Video linki değişen film yeniden `pending` durumuna alınıyor ve yöneticilere bildirim gidiyor.
- [x] Frontend, güncelleme sonrası film onaya düştüyse `upload_pending` mesajını gösteriyor.
- [ ] Canlı test: doğrudan MP4 yüklemede sürenin kaydedildiği ve kart/sayfada göründüğü doğrulanmalı.
- [ ] Canlı test: video linki değiştirilen filmin ana sayfadan kalkıp moderasyona düştüğü doğrulanmalı.

### A-12. Moderasyon durum ve silme kuralları

- [x] `approve` yalnızca `pending` durumundaki filmlerde çalışıyor.
- [x] `reject` yalnızca `pending` durumundaki filmlerde çalışıyor.
- [x] Silinmiş veya yayındaki film yanlışlıkla approve/reject edilemiyor.
- [x] Admin film silme işleminde gerekçe zorunlu.
- [x] Gerekçe varsa film sahibine `movie_deleted` bildirimi her durumda gidiyor.
- [x] Film silinirken `movie_features` kayıtları da temizleniyor.
- [x] Yeni film bildirimi `ADMIN_PI_UIDS` yanında kullanıcı adıyla tanımlı yöneticilere de gidiyor (`ADMIN_USERNAMES`, varsayılan `dogotrader`).
- [x] Yerel doğrulama: gerekçesiz silme `400`, yayındaki filmi approve etme `400` döndürdü.
- [x] Yerel doğrulama: `/api/uploads/validate` Instagram Reels linkini `ok=false` ile reddetti.
- [ ] Canlı test: pending olmayan filmde approve/reject 400 dönmeli; gerekçesiz silme 400 dönmeli.

---

## Paket B — i18n ve metinler

### B-3. Rusça paketinde İsveççe anahtarlar

- [x] `frontend/index.html` içindeki 40 İsveççe anahtar `ru` paketinden çıkarıldı.
- [x] Aynı anahtarlar `sv` paketine taşındı.
- [x] 10 dil paketinin anahtar sayıları karşılaştırıldı; tüm diller **304** anahtar.

### B-4. Kullanıcıya görünen bozuk Türkçe metinler

- [x] `backend/server.js` içindeki bozuk Türkçe mesajlar düzeltildi (ödeme, Tarife, moderasyon, bildirim, doğrulama/log metinleri).
- [x] `backend/store.js` içindeki bozuk öne çıkarma süresi hatası ve bozuk Türkçe yorumlar düzeltildi.
- [x] Seed film açıklaması (`server.js`) doğru Türkçe karakterlerle düzeltildi.
- [x] Seed açılışında `elephants-dream-2006` açıklaması bozuksa yalnızca açıklama alanı otomatik düzeltilir (poster/video'ya dokunmaz).
- [x] `frontend/index.html` içindeki `?` ayırıcıları `·` ile değiştirildi; görünen bozuk fallback etiketler düzeltildi.
- [ ] Canlı veritabanındaki mevcut bozuk film açıklaması kaydı, deploy sonrası seed/self-heal ile güncellenmeli (bu ortamdan canlı DB'ye yazılmadı).

---

## Paket C — Orta öncelik

### C-6. Öne çıkarma “Kalan gün” değeri şişiyor

- [ ] Yeni öne çıkarma alımı mevcut bitiş tarihinin üzerine eklenmeli (`greatest(now(), max(ends_at))`).
- [ ] `days_left` satır toplamı yerine `max(ends_at) - now()` olmalı.
- [ ] Frontend'deki manuel `months * 30` eklemesi kaldırılmalı.

### C-7. `/api/video-meta` endpoint'i yok

- [ ] Endpoint eklenmeli (timeout + cache) veya ölü çağrılar kaldırılmalı.
- [ ] YouTube süresi bilinemediğinde süre 0 kontrolünün davranışı netleştirilmeli.
- [ ] Ölçülen sürelerin kartlarda ve oynatıcıda görünmesi sağlanmalı.

### C-8. Ana sayfa `Top (N/10)` rozeti farklı sıralama kullanıyor

- [ ] Rozet, Keşfet “Aylık Popüler” ve Top-10 ödülüyle aynı `feature_score` sıralamasını kullanmalı.

### C-9. Seed fonksiyonu yükleyici değişikliklerini geri alıyor

- [ ] `seedYunusksFilms` mevcut kayıtların poster/video alanlarını ezmemeli.
- [ ] Gerekirse `SEED_OVERWRITE=true` gibi açık bir bayrak eklenmeli.

### C-10. Çeviri akışı yavaş ve güvenilmez

- [ ] `translateText` için `AbortController` ve timeout eklenmeli.
- [ ] `/api/movies` çevirileri sıralı yerine paralel yapılmalı.
- [ ] Başarısız çeviriler önbelleğe yazılmamalı.
- [ ] Film güncellenince `movie_translations` kayıtları temizlenmeli.

### C-11. Admin kullanıcı adı koda gömülü

- [ ] Yalnızca `ADMIN_PI_UIDS` veya rol tablosu kullanılmalı.
- [ ] Frontend'deki kullanıcı adı kontrolü kaldırılmalı.

---

## Paket D — Düşük öncelik / iyileştirme

- [ ] `getAuthUser` her istekte `getTokenVersion` sorgusu yapıyor; kısa TTL cache veya yalnızca mutasyonlarda kontrol.
- [ ] `Dockerfile` yalnızca `backend/server.js` kopyalıyor; `store.js` ve `db.js` de kopyalanmalı.
- [ ] Öne çıkarma yalnızca yayındaki filmler için izin vermeli.
- [ ] Yorumlarda üst uzunluk sınırı ve `parentId` film kontrolü eklenmeli.
- [ ] `comment_reports` için aynı kullanıcı + yorum unique constraint.
- [ ] `recordView` yarış koşulu için atomik upsert / unique index.
- [ ] Ödeme sahipliğinde `payment.user_uid` zorunlu eşleşmeli.
- [ ] `/api/movies` yanıtından gerekiyorsa `creator_pi_uid` çıkarılmalı.
- [ ] `X-Powered-By` kapatılmalı; production'da HSTS değerlendirilmeli.
- [ ] `getRevenueSnapshot(periodDays)` kullanılmayan parametresi temizlenmeli.
- [ ] `movie_features` tablosu `schema.sql` içine eklenmeli.
- [ ] CSP'deki `unsafe-inline` / `unsafe-eval` ihtiyacı gözden geçirilmeli.

---

## Tamamlanma izleme

| Tarih | Paket / Madde | Yapılan iş | Doğrulama |
|---|---|---|---|
| 11.12.2026 | A-1 | `/api/movies` yanıtından `video_url` çıkarıldı; `video_available` eklendi | `node --check` + frontend kullanım taraması |
| 11.12.2026 | A-2 | `duration_days`, gerçek tutar/süre ile havuz hesabı, Tarife kaynaklı fiyat | `node --check` |
| 11.12.2026 | A-5 | Sunucu tarafı Reels/süre kontrolü, süre kaydı, video değişince yeniden moderasyon | `node --check` + inline script kontrolü |
| 11.12.2026 | A-12 | Approve/reject durum kontrolü, zorunlu silme gerekçesi, feature temizliği, admin bildirimi | `node --check` |
| 11.12.2026 | B-3 | `ru` içindeki 40 İsveççe anahtar `sv` paketine taşındı | Anahtar sayısı kontrolü (10 dil × 304) |
| 11.12.2026 | B-4 | Bozuk Türkçe mesajlar/ayırıcılar düzeltildi; seed açıklaması self-heal eklendi | `node --check` + metin taraması |

---

## Doğrulama komutları

```powershell
node --check backend/server.js
node --check backend/store.js
python C:\Users\Veysel2025\AppData\Local\Temp\opencode\check_inline.py
```

## Bilinen sınırlar

- Canlı veritabanına bu ortamdan migration çalıştırılmadı; `duration_days` kolonu ilk istekte güvenli `alter table` ile oluşturulur.
- `/api/video-meta` hâlâ olmadığı için YouTube süresi bilinmiyor; bu C-7 kapsamında çözülecek.
- Ödeme akışı Pi SDK gerektirdiği için yerel ortamda uçtan uca test edilemiyor.
- Paket B'deki bozuk Türkçe metinler henüz düzeltilmedi.
