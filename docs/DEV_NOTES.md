# FeeFlix Dev Yedek (2026-12-06)

## Canlı
- Site: https://feeflix.onrender.com
- Repo: master (son commit: c1f57f3)

## Bu oturumda yapılanlar
- Yorum render bug düzeltildi (currentUserId) + push.
- U5 MVP bildirimler: çan + modal, yorum yanıtı, filmine yorum, abonelik aktif/bitişe 3 gün/bitti. (e489117/öncesi commitler)
- Bildirim çanı her zaman görünür, ortada modal.
- Abonelik butonu takılma fix.
- Havuz hesabı düzeltildi: 1 Pi = 30 gün, gün-bazlı prorata; subscription blokları (ends_at-30g -> ends_at) ile hesaplanır. Aralık örneği: 2.5881 Pi.
- U7 (kapsamlı dar): profil avatar yükleme (data URL, 128x128, max 200KB). Kullanıcı adı değişmez / hesap silinmez.
- Avatar yorum balonlarında gösteriliyor.
- U8 MVP admin/moderasyon: ADMIN_PI_UIDS env ile admin. Profilde Raporlar bölümü (listele/kapat/yorumu sil). Render env'e ADMIN_PI_UIDS eklendi.
- U9 MVP otomatik çeviri: MyMemory + movie_translations cache. /api/movies?lang=, /api/movies/:id?lang=.
- YouTube embed desteği eklendi (player). Test filmi eklendi sonra silindi.
- Film ekleme MVP: Supabase Storage signed upload + POST /api/movies. Film Ekle ayrı sayfa, giriş zorunlu.

## Önemli notlar / açık konu
- Film yükleme "Upload URL alınamadı / Invalid path specified in request URL" hatası görüldü. Path fix pushlandı (c1f57f3) ama redeploy + tekrar test gerekiyor.
- Render env gerekli: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ADMIN_PI_UIDS.
- Supabase bucket: movies (public).
- Lokal backend/.env içinde ADMIN_PI_UIDS var; SUPABASE_* lokal .env'e eklenmeli (chatte paylaşılmadı).
- Yerel backend bazen 4000'de arka planda çalışıyor olabilir.

## Sıradaki adaylar
- Film yükleme hatasını çözmek (redeploy sonrası hata detayı).
- U13 CDN/HLS, U6 gerekirse, diğer UX maddeleri.
