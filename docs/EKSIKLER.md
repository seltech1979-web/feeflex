# FeeFlix – Eksikler ve İlerleme Tablosu

Son güncelleme: 2026-12-06

Durum değerleri: **Bekliyor** · **Devam ediyor** · **Tamamlandı**

Özet: 32 satır · 28 benzersiz eksik · 0 tamamlandı · 0 devam ediyor

## Kritik – lansman engelleri

| No | Kategori | Eksik | Öncelik | Durum | Not / Çözüm |
|---|---|---|---|---|---|
| K1 | Veri | Demo veri canlıda: 20 demo film, 1.999 sahte abone, 1.432 sahte izleyici | Kritik | Bekliyor | Yedek alınarak temizlenecek; gerçek 4 film kalacak |
| K2 | İçerik | Demo filmlerin poster (`x.jpg`) ve video (`x.mp4`) dosyaları yok | Kritik | Bekliyor | Placeholder poster veya demo filmlerin kaldırılması |
| K3 | Ürün | Film yükleme modülü yok (0,25 Pi ücret, form, dosya, moderasyon) | Kritik | Bekliyor | Üretici paneli + yükleme API'si geliştirilecek |
| K4 | Gelir | Üretici ödemeleri yok; sadece tahmini hesaplama var | Kritik | Bekliyor | Ay sonu Pi transferi, ledger, ödeme talebi |
| K5 | Yayın | Mainnet geçişi yapılmadı (`sandbox: true`) | Kritik | Bekliyor | Pi portalında Mainnet uygulaması + `PI_SANDBOX=false` |
| K6 | Güvenlik | İzlenme doğrulaması yok; video `play` olur olmaz sayılıyor | Kritik | Bekliyor | 30 sn veya %50 izleme eşiği; birikimli süre takibi |
| K7 | Güvenlik | Üretici kendi filmini izleyip izleyici kazancı alabiliyor | Kritik | Bekliyor | Kendi filminde izleyici payı sıfırlanacak / kayıt engellenecek |
| K8 | Operasyon | Yerel test ve canlı aynı Supabase veritabanını kullanıyor | Kritik | Bekliyor | Ayrı staging DB ve ortam değişkenleri |
| K9 | Yasal | Kullanım şartları, gizlilik/KVKK, çerez ve telif sayfaları yok | Kritik | Bekliyor | Hukuki metinler + footer linkleri |
| K10 | Güvenlik | Rate limit yok, CORS tamamen açık, Helmet/CSP yok, JWT iptal edilemiyor | Kritik | Bekliyor | Allowlist CORS, rate limit, güvenlik başlıkları |
| K11 | Operasyon | Otomatik DB yedeği, hata izleme, alarm ve CI/test yok | Kritik | Bekliyor | Zamanlanmış yedek + Sentry benzeri izleme + test hattı |

## Ürün ve UX

| No | Kategori | Eksik | Öncelik | Durum | Not / Çözüm |
|---|---|---|---|---|---|
| U1 | Keşif | Arama, tür filtresi ve sayfalama/sonsuz kaydırma yok | Yüksek | Bekliyor | Katalog büyüdükçe gerekli |
| U2 | İzleyici | İzleme geçmişi ekranı yok (kayıtlar tutuluyor) | Orta | Bekliyor | Profilde "İzlediklerim" listesi |
| U3 | İzleyici | Favoriler / izleme listesi yok | Orta | Bekliyor | Kullanıcı bazlı kayıt |
| U4 | Etkileşim | Puanlama ve yorum yok | Düşük | Bekliyor | Moderasyon gerektirir |
| U5 | Bildirim | Abonelik bitişi, ödeme ve kazanç bildirimi yok | Yüksek | Bekliyor | E-posta/Pi bildirimi veya uygulama içi |
| U6 | Abonelik | Otomatik yenileme/hatırlatma yok; yenileme manuel | Yüksek | Bekliyor | Bitişten önce hatırlatma akışı |
| U7 | Hesap | Profil düzenleme, avatar, hesap silme ve veri indirme yok | Orta | Bekliyor | KVKK/GDPR için hesap silme gerekli |
| U8 | Yönetim | Admin/moderasyon paneli yok | Yüksek | Bekliyor | Film onayı, kullanıcı/ödeme/havuz yönetimi |
| U9 | İçerik | Film başlık/açıklama/tür çevirisi yok | Orta | Bekliyor | Arayüz 10 dil, içerik tek dil |
| U10 | Keşif | PWA/SEO eksik: meta description, OG, manifest, sitemap, robots | Orta | Bekliyor | Paylaşım ve arama görünürlüğü |
| U11 | Altyapı | 404 sayfası yok; bilinmeyen yollar 200 ile ana sayfayı döndürüyor | Düşük | Bekliyor | Gerçek 404 yanıtı |
| U12 | Erişilebilirlik | Kartlarda Enter/Space yok, modallarda focus trap yok | Orta | Bekliyor | Klavye ve ekran okuyucu desteği |
| U13 | Video | MP4 doğrudan sunuluyor; CDN/HLS/transcode yok | Yüksek | Bekliyor | Mobil performans ve bant genişliği |
| U14 | Altyapı | Render free plan 15 dk sonra uyuyor; ilk açılış 30–60 sn | Orta | Bekliyor | Ücretli plan veya keep-alive |
| U15 | Doküman | `docs/DEPLOY.md` güncel değil (%50/%10 split, eksik tablolar) | Düşük | Bekliyor | %40/%20 ve güncel tablo listesi |

## Hızlı kazanımlar

| No | Kategori | Eksik | Öncelik | Durum | Not / Çözüm |
|---|---|---|---|---|---|
| H1 | İçerik | Kırık posterler için yedek görsel yok | Yüksek | Bekliyor | `onerror` ile placeholder veya geçerli `x.jpg` |
| H2 | Güvenlik | İzlenme sayımı anında yapılıyor | Yüksek | Bekliyor | K6 ile birlikte çözülecek |
| H3 | Güvenlik | Kendi filmini izleme kazancı | Yüksek | Bekliyor | K7 ile birlikte çözülecek |
| H4 | Erişilebilirlik | Film kartı klavye ile açılmıyor | Orta | Bekliyor | `keydown` Enter/Space |
| H5 | Güvenlik | CORS/rate limit/helmet eksik | Yüksek | Bekliyor | K10 ile birlikte çözülecek |
| H6 | Doküman | Gelir split'i dokümanda eski | Düşük | Bekliyor | U15 ile birlikte çözülecek |

## Güncelleme notları

- 2026-12-06: Tablo oluşturuldu. Henüz hiçbir madde tamamlanmadı.
