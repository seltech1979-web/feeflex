# Poster kalıcı yükleme (Supabase Storage) — Yapılacaklar

**Not (2026-04-08):** Posterler uygulamada görünüyordu ama Supabase `movies` bucket boştu; poster URL’leri `/assets/posters/...` idi. Bu, dosyaların Render local fallback ile geçici diske kaydedildiğini gösterir. Render dosya sistemi kalıcı olmadığı için deploy/restart sonrası poster dosyaları silinir (DB’deki URL kalır, poster kaybolur).

## Hedef
Poster URL’si kalıcı Supabase public URL olmalı:

- ✅ Kalıcı: `https://<project>.supabase.co/storage/v1/object/public/movies/posters/...`
- ❌ Kalıcı değil (Render geçici disk): `/assets/posters/...`
- ❌ Kalıcı değil / istenmeyen fallback: `data:image...`

## Yapılacaklar

- [ ] **1. Supabase bucket ayarını yap**
  - [ ] https://supabase.com/dashboard → doğru projeyi aç.
  - [ ] Sol menü **Storage > Buckets > movies**.
  - [ ] `movies` bucket yoksa oluştur (**Name:** `movies`).
  - [ ] **Public bucket = ON** yap ve kaydet. (Public değilse URL açılmaz.)
  - [ ] Bucket adı tam olarak `movies` olmalı.

- [ ] **2. Render env değişkenlerini doğrula**
  - [ ] Render → FeeFlix servisi → **Environment**.
  - [ ] `SUPABASE_URL` = `https://<project-ref>.supabase.co` (bucket’ın olduğu aynı proje).
  - [ ] `SUPABASE_SERVICE_ROLE_KEY` = aynı projenin **service_role secret** key’i (**anon key değil**).
  - [ ] `SUPABASE_STORAGE_BUCKET` yoksa sorun değil (kod varsayılan `movies` kullanır). Bucket adı farklıysa bu env’i ekle.
  - [ ] Env değerinde değişiklik yaptıysan Render’da **Redeploy** yap.

- [ ] **3. Test yüklemesi yap**
  - [ ] Render son deploy güncel olsun.
  - [ ] Uygulamayı açıp yenile (Pi Browser’da gerekirse kapat/aç).
  - [ ] Giriş yap.
  - [ ] Film Ekle/Düzenle sayfasında posteri **dosyadan seç** ve kaydet.

- [ ] **4. Kalıcılığı doğrula**
  - [ ] Supabase Storage > `movies` > `posters/` içinde yeni dosya görünüyor mu?
  - [ ] Posterin görsel adresi Supabase public URL mi? (sağ tık → görsel adresini kopyala)
  - [ ] Gerekirse Network kontrolü: `POST /api/uploads/signed-url` → `success: true` + `publicUrl`; ardından Supabase’e `PUT` başarılı.

- [ ] **5. Supabase’e gitmiyorsa hatayı bul**
  - [ ] `/api/uploads/signed-url` isteğinin status + JSON hata mesajını kontrol et.
  - [ ] Sık nedenler:
    - [ ] `movies` bucket yok / adı yanlış
    - [ ] `SUPABASE_URL` ile key farklı projeye ait
    - [ ] `SUPABASE_SERVICE_ROLE_KEY` yanlış (anon key girilmiş olabilir)
    - [ ] Bucket private
  - [ ] Düzelt → gerekirse redeploy → tekrar test.

- [ ] **6. Kaybolan posterleri geri yükle**
  - [ ] Etkilenen her film için: Film Ekle/Düzenle → **Filmlerim (düzenle)** combobox’ından filmi seç.
  - [ ] Posteri tekrar dosyadan seç → kaydet.
  - [ ] Poster URL’sinin Supabase public URL olduğunu doğrula (Adım 4).

## Kök neden (2026-04-10, çözüldü)

Poster'in Supabase'e gitmemesinin nedeni sunucu ayarları değildi: **tarayıcı, Supabase'e doğrudan `PUT` atıyordu** ve sayfanın CSP'sinde `connect-src` listesinde `*.supabase.co` yoktu. İstek tarayıcı tarafında engelleniyordu; bu yüzden Render loglarında Supabase hatası görünmüyordu (imzalama isteği sunucudan başarıyla çıkıyordu). Sonuç: sessizce local diske fallback → `/assets/posters/...` → deploy'da kayıp.

### Yeni akış (uygulandı)

1. Tarayıcı posteri 900x1350 JPEG'e küçültür (data URL).
2. `POST /api/uploads/poster-file` ile **kendi sunucumuza** gönderir.
3. Sunucu (`uploadPosterBufferToSupabase`) service role key ile Supabase Storage'a `POST /storage/v1/object/movies/posters/<uid>/...` yükler.
4. Başarılıysa Supabase public URL döner (`storage: "supabase"`).
5. Supabase yapılandırılmamış/başarısızsa yerel diske, o da olmazsa data URL'e düşer (uyarı loglanır).

Bucket yoksa kod `POST /storage/v1/bucket` ile `movies` bucket'ını public olarak oluşturmayı dener. Başlangıçta Render loglarında şu satır görünür:

```
Supabase storage config: url=https://<ref>.supabase.co key=set(219) bucket=movies
```

`key=MISSING` ise Render'da `SUPABASE_SERVICE_ROLE_KEY` yok/yanlış isimli; `NOT CONFIGURED` ise `SUPABASE_URL` boş.

### Doğrulama

- Poster yüklerken ağda `POST /api/uploads/poster-file` yanıtı `storage: "supabase"` olmalı.
- Render loglarında `Poster Supabase Storage'a yuklendi: https://...` satırı çıkar.
- Supabase > Storage > `movies` > `posters/<uid>/` altında dosya görünür.
- Poster adresi `https://<ref>.supabase.co/storage/v1/object/public/movies/posters/...` olur.
- Eski (`/assets/posters/...`) posterler deploy sonrası kaybolduğu için tek tek yeniden yüklenmeli.

### Ek not (2026-12-10, canlı doğrulama)

Canlıda posterin yüklenmemesinin ikinci nedeni: `movies` bucket'ı içinde `posters` klasörü yoktu. Supabase Storage'da `movies/posters/<uid>/...` şeklinde klasör oluşturulunca yükleme çalıştı ve dosya Supabase'de göründü. Klasör yapısı: `movies` (bucket, public) → `posters/` → `<pi-uid>/` → `<zaman>-<rastgele>.jpg`.

## Kod referansı (mevcut davranış)
- Frontend: `uploadPosterToSignedUrl()` postere küçültüp `POST /api/uploads/poster-file` gönderir; başarısızsa data URL fallback (tarayıcıdan Supabase'e doğrudan PUT **yok**).
- Backend: `POST /api/uploads/poster-file` önce `uploadPosterBufferToSupabase()` ile Supabase Storage'a yükler (`storage: "supabase"`), olmazsa `frontend/assets/posters/`'a yazar (**Render’da kalıcı değil**).
- Backend: `POST /api/uploads/signed-url` hâlâ mevcut (video/ileride kullanım için) ama poster akışı artık bunu kullanmıyor. CSP `connect-src`'e `https://*.supabase.co` eklendi.
- Gerekli env: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (veya `SUPABASE_SERVICE_KEY`), opsiyonel `SUPABASE_STORAGE_BUCKET` (default: `movies`).
- Poster tipleri: `image/jpeg`, `image/png`, `image/webp`.
