# FeeFlix – Eksikler ve İlerleme Tablosu

Son güncelleme: 2026-12-07

Durum değerleri: **Bekliyor** · **Devam ediyor** · **Tamamlandı**

Özet: 32 satır · 27 benzersiz eksik · 20 tamamlandı · 2 devam ediyor · 9 bekliyor · 1 pas geçildi

## Kritik – lansman engelleri

| No | Kategori | Eksik | Öncelik | Durum | Not / Çözüm |
|---|---|---|---|---|---|
| K1 | Veri | Demo veri canlıda: 20 demo film, 1.999 sahte abone, 1.432 sahte izleyici | Kritik | Tamamlandı | Yedek alınarak temizlendi; 4 gerçek film, 1 gerçek abone ve 1 Pi havuz kaldı |
| K2 | İçerik | Demo filmlerin poster (`x.jpg`) ve video (`x.mp4`) dosyaları yok | Kritik | Tamamlandı | Demo filmler kaldırıldı; kalan 4 filmin poster/video/fragman dosyaları canlıda 200 doğrulandı |
| K3 | Ürün | Film yükleme modülü (0,25 Pi ücret, form, dosya, moderasyon) | Kritik | Tamamlandı | Poster: sunucu taraflı Supabase Storage (kalıcı). Film eklemek için **aktif abonelik** + **0,25 Pi yükleme ücreti** zorunlu. Ödeme öncesi **ön izleme** (izlenme sayaçlarına yansımaz). Ödeme sonrası film **onay kuyruğuna** düşer; moderasyon panelinde yeni **Onay** sekmesinden onaylanır/reddedilir, sonuç bildirim olarak gider. |
| K4 | Gelir | Üretici ödemeleri yok; sadece tahmini hesaplama var | Kritik | Bekliyor | Ay sonu Pi transferi, ledger, ödeme talebi |
| K5 | Yayın | Mainnet geçişi yapılmadı (`sandbox: true`) | Kritik | Bekliyor | Pi portalında Mainnet uygulaması + `PI_SANDBOX=false` |
| K6 | Güvenlik | İzlenme doğrulaması yok; video `play` olur olmaz sayılıyor | Kritik | Tamamlandı | Birikimli süre; 30 sn veya %50 (min 5 sn) eşiği eklendi |
| K7 | Güvenlik | Üretici kendi filmini izleyip izleyici kazancı alabiliyor | Kritik | Tamamlandı | Kendi filminde izleyici payı sıfırlandı; self-view kaydı engellendi |
| K8 | Operasyon | Yerel test ve canlı aynı Supabase veritabanını kullanıyor | Kritik | Bekliyor | Ayrı staging DB ve ortam değişkenleri |
| K9 | Yasal | Kullanım şartları, gizlilik/KVKK, çerez ve telif sayfaları yok | Kritik | Devam ediyor | Temel gizlilik ve şartlar sayfaları yayında; KVKK/çerez/telif bildirim sayfaları kaldı |
| K10 | Güvenlik | Rate limit yok, CORS tamamen açık, Helmet/CSP yok, JWT iptal edilemiyor | Kritik | Tamamlandı | CORS allowlist, rate limit, güvenlik başlıkları/CSP ve sunucu taraflı JWT iptali eklendi |
| K11 | Operasyon | Otomatik DB yedeği, hata izleme, alarm ve CI/test yok | Kritik | Bekliyor | Zamanlanmış yedek + Sentry benzeri izleme + test hattı |

## Ürün ve UX

| No | Kategori | Eksik | Öncelik | Durum | Not / Çözüm |
|---|---|---|---|---|---|
| U1 | Keşif | Arama, tür filtresi ve sayfalama/sonsuz kaydırma yok | Yüksek | Tamamlandı | Ana sayfa arama, tür filtresi, "Daha fazla göster" eklendi. |
| U2 | İzleyici | İzleme geçmişi ekranı yok (kayıtlar tutuluyor) | Orta | Tamamlandı | Profilde "İzlediklerim" listesi eklendi (son izleme + izleme sayısı) |
| U3 | İzleyici | Favoriler / izleme listesi yok | Orta | Tamamlandı | Favori toggle + profil listesi eklendi. |
| U4 | Etkileşim | Puanlama ve yorum yok | Düşük | Tamamlandı (temel) | Beğeni/yorum/yanıt + 1-5 puan + kendi yorumunu silme + yorum raporlama eklendi (admin moderasyon paneli U8'de) |
| U5 | Bildirim | Abonelik bitişi, ödeme ve kazanç bildirimi yok | Yüksek | MVP tamamlandı | Uygulama içi çan+modal: yorum yanıtı, filmine yorum, abonelik aktif, bitişe 3 gün kala, abonelik bitti. E-posta/push yok. |
| U6 | Abonelik | Otomatik yenileme/hatırlatma yok; yenileme manuel | Yüksek | Pas geçildi | Otomatik Pi çekimi yapılmayacak. Bitiş hatırlatması ve manuel "Aboneliği Uzat" yeterli. |
| U7 | Hesap | Profil düzenleme/avatar/hesap silme/veri indirme | Orta | Kısmen tamamlandı | Avatar yükleme eklendi. Pi kimliği nedeniyle kullanıcı adı değişmez ve hesap silme yok; KVKK veri indirme beklemede. |
| U8 | Yönetim | Admin/moderasyon paneli yok | Düşük | MVP tamamlandı | Admin yetkisi `ADMIN_PI_UIDS` env ile. Profilde adminlere “Raporlar” bölümü: yorum raporlarını listele, raporu kapat, yorumu sil. Film/kullanıcı/ödeme yönetimi beklemede. |
| U9 | İçerik | Film başlık/açıklama/tür çevirisi yok (sadece UI dili değişiyor) | Düşük | MVP tamamlandı | Otomatik çeviri (MyMemory) + DB önbellek (`movie_translations`). `/api/movies?lang=` ve `/api/movies/:id?lang=`; frontend seçili dili gönderir. Sınırlar: ücretsiz API/rate-limit, uzun açıklama 480 karaktere kadar çevrilir. |
| U10 | Keşif | PWA/SEO eksik (meta/OG/manifest/sitemap/robots) | Orta | Tamamlandı | Meta/OG/Twitter/canonical + manifest/robots/sitemap eklendi. |
| U11 | Altyapı | 404 sayfası yok; bilinmeyen yollar 200 dönüyor | Düşük | Tamamlandı | 404 sayfası ve gerçek 404 route eklendi. |
| U12 | Erişilebilirlik | Kartlarda Enter/Space yok, modallarda focus trap yok | Orta | Tamamlandı | Enter/Space, odak tuzağı ve kapanınca odağın geri dönmesi eklendi |
| U13 | Video | MP4 doğrudan sunuluyor; CDN/HLS/transcode yok | Yüksek | Bekliyor | Supabase Storage upload MVP var; CDN/HLS/transcode yok. |
| U14 | Altyapı | Render free plan 15 dk sonra uyuyor; ilk açılış 30–60 sn | Orta | Devam ediyor | Pi SDK arka planda yükleniyor; gündüzleri 10 dk canlı tutma pingi kuruldu. Kalıcı çözüm ücretli plan |
| U15 | Doküman | `docs/DEPLOY.md` güncel değil (%50/%10 split, eksik tablolar) | Düşük | Tamamlandı | %40/%20 ve güncel tablo listesi yapıldı |

## Hızlı kazanımlar

| No | Kategori | Eksik | Öncelik | Durum | Not / Çözüm |
|---|---|---|---|---|---|
| H1 | İçerik | Kırık posterler için yedek görsel yok | Yüksek | Tamamlandı | Kart görsellerine `onerror` ile mor-altın placeholder yedeği eklendi |
| H2 | Güvenlik | İzlenme sayımı anında yapılıyor | Yüksek | Tamamlandı | K6 ile birlikte çözüldü |
| H3 | Güvenlik | Kendi filmini izleme kazancı | Yüksek | Tamamlandı | K7 ile birlikte çözüldü |
| H4 | Erişilebilirlik | Film kartı klavye ile açılmıyor | Orta | Tamamlandı | Enter/Space desteği eklendi |
| H5 | Güvenlik | CORS/rate limit/helmet eksik | Yüksek | Tamamlandı | CORS allowlist, rate limit, güvenlik başlıkları ve CSP eklendi |
| H6 | Doküman | Gelir split'i dokümanda eski | Düşük | Tamamlandı | U15 ile birlikte çözüldü |

## Güncelleme notları

- 2026-12-06: Tablo oluşturuldu.
- 2026-12-06: İzlenme doğrulaması (K6/H2), kendi filmini izleme engeli (K7/H3), kart klavye erişimi (H4) tamamlandı. CORS allowlist + rate limit + güvenlik başlıkları eklendi (K10/H5 devam ediyor). `DEPLOY.md` split ve tablo listesi güncellendi (U15/H6).
- 2026-12-06: CSP başlığı ve sunucu taraflı JWT iptali (çıkışta `token_version` artışı) eklendi; K10/H5 tamamlandı. `users.token_version` kolonu Supabase'e uygulandı.
- 2026-12-06: Modal odak tuzağı ve kapanınca odağın geri dönmesi eklendi; U12 tamamlandı.
- 2026-12-06: Demo temizliği yapıldı (K1/K2): önce tam `pg_dump` yedeği (`FeeFlix_backups/feeflix-before-demo-cleanup-2026-12-06-10-16-19.dump`) ve demo alt kümesi JSON'u alındı. 20 demo film, 1.999 demo abonelik, 11 demo kullanıcı ve 1.433 demo izlenmesi silindi; sahte aylık havuzlar (3 × 2.000 Pi) kaldırıldı. Canlıda 4 gerçek film, 1 gerçek abone, 1 Pi havuz kaldı. Kart posterlerine placeholder yedeği eklendi (H1).
- 2026-12-06: Telefonda açılmama şikâyeti üzerine Pi SDK arka planda yüklenmeye alındı ve gündüz canlı tutma pingi kuruldu (U14 devam ediyor).
- 2026-12-06: Pi Browser'da açılmama üzerine SDK statik (async) etikete geri alındı, CSP Pi SDK için genişletildi (`unsafe-eval`, `wss:`, `child-src`) ve `X-Frame-Options: DENY` yerine CSP `frame-ancestors` kullanıldı.
- 2026-12-06: Gizlilik Politikası ve Kullanım Şartları sayfaları eklendi (`/privacy.html`, `/terms.html`) ve footer'a bağlandı (K9 devam ediyor). Adresler Pi portalına girilecek.
- 2026-12-06: Pi Browser girişi düzeltildi (CSP'ye `socialchain.app` eklendi, Pi SDK init/scope akışı iyileştirildi); `feeflix.onrender.com` üzerinden giriş çalışıyor.
- 2026-12-06: "Sign in" butonundaki Pi simgesi kaldırıldı.
- 2026-12-06: Gelir sayfası "Senin Kazancın" hesabına üreticinin kendi film kazancı dahil edildi; Profil etiketi "Bu Ay Kazancı" olarak düzeltildi.
- 2026-12-06: 4 filmdeki tüm izlenmeler sıfırlandı (canlı DB).
- 2026-12-06: Film kartlarına/izleme sayfasına beğeni ve yorum sayaçlı ikonlar eklendi; yorumlar inline + kullanıcı adı görünüyor (U4 devam ediyor).
- 2026-12-06: Profil sayfasına "İzlediklerim" (izleme geçmişi) eklendi (U2 tamamlandı).
- 2026-12-06: Ana sayfaya film arama, tür filtresi ve "Daha fazla göster" eklendi (U1 tamamlandı).
- 2026-12-06: Favoriler/izleme listesi eklendi (U3 tamamlandı).
- 2026-12-06: SEO/OG/manifest/robots/sitemap eklendi; gerçek 404 sayfası ve 404 route davranışı eklendi (U10/U11 tamamlandı).
- 2026-12-06: U4 temel tamamlama: 1-5 yıldız puan, kendi yorumunu silme, yorum raporlama eklendi.
- 2026-12-06: U5 MVP uygulama içi bildirimler eklendi (yorum yanıtı + abonelik bitiş hatırlatması). Yorum raporlarının admin görünümü U8 notuna eklendi.
- 2026-12-10: Poster kalıcılığı kök nedeni bulundu ve çözüldü: tarayıcı Supabase'e doğrudan `PUT` atıyordu, CSP `connect-src`'te `*.supabase.co` olmadığı için istek engelleniyor ve sessizce `/assets/posters/...` local fallback'e düşüyordu (deploy'da kayboluyordu). Artık poster dosyası `/api/uploads/poster-file` üzerinden sunucuda Supabase Storage'a (service role key) yükleniyor; bucket yoksa otomatik oluşturuluyor; CSP `connect-src`'e `*.supabase.co` eklendi. Detay: `docs/POSTER_KALICI_YUKLEME_TODO.md`. Kalan: eski (`/assets/posters/...`) posterlerin yeniden yüklenmesi + Render logunda `Supabase storage config:` satırıyla env doğrulaması.
- 2026-12-10: K3 tamamlandı: film ekleme artık abonelik + 0,25 Pi yükleme ücreti gerektiriyor. Akış: form -> ön izleme (sayaçlara yansımaz) -> Pi ödemesi (`metadata.type: upload_fee`) -> film `pending` olarak oluşturulur -> moderasyon "Onay" sekmesinde onay/red -> onaylanınca yayına girer. Ödeme başına tek film (`upload_payment_uses` settings kaydı), YouTube gömülebilirlik kontrolü ödeme öncesi `/api/uploads/validate` ile yapılıyor. Yeni metinler 10 dil paketine eklendi. Kalan: eski `/assets/posters/...` posterlerin yeniden yüklenmesi.


## ?dev / Notlar (2026-12-10)

- **Video dili (b?lgesel i?erik) ?zelli?i**: Profildeki dil se?imi uygulama dili olarak kal?r; ama kullan?c?lar kendi dilindeki i?erikleri ?ne almak isteyebilir (?r. Arap kullan?c? T?rk?e videolar? en ba?ta g?rmek istemeyebilir).
  - Film ekleme formuna **Video dili** alan? eklenecek (combobox). Se?enekler: profil dil se?enekleri + `Animasyon / Sessiz` (dilsiz i?erik).
  - Ana sayfada **video dili filtresi** olacak; se?ilen dile g?re videolar listelenecek.
  - Dilsiz/animasyon (seslendirme olmayan) videolar t?m dil se?imlerinde listede g?r?nmeli.
  - ?lgili alanlar?n backend/API/DB (movie kayd?) ve frontend filtre/s?ralama taraf?na eklenmesi gerekiyor.

- **KURAL (kalıcı görev):** Her yeni eklediğin kelime Türkçe dil paketinde Türkçe karakter uyumuna uygun olmalı (ı,İ,ş,Ş,ğ,Ğ,ü,Ü,ö,Ö,ç,Ç). TR i18n metinleri ASCII/bozuk karakterle yazılmamalı.

- 2026-12-11: İzleme sayacı geç güncelleniyor (eşik: süre/2, min 5 sn, max 30 sn). Eşik kısaltma/ayarı yapılacaklar listesinde (ürün kuralı etkisi değerlendirilecek). İzlenme sayılınca UI/local yenileme eklendi.
