# FeeFlix – SoloHost Durum Notu

Son güncelleme: 2026-12-05

## Amaç
FeeFlix'i Pi Desktop içindeki **SoloHost** üzerinden çalıştırmak.
SoloHost, uygulamayı kaynak koddan derlemez; **herkese açık, önceden build edilmiş bir Docker imajı** ister.
Paket olarak iki dosya yeterli: `docker-compose.yml` + `config_options.yml`.

## Tamamlananlar
- Frontend ve backend **tek origin** altında birleştirildi.
  - `backend/server.js` artık `frontend/` klasörünü statik olarak sunuyor.
  - `frontend/index.html` içindeki sabit `API_BASE = "http://172.20.10.4:4000"` kaldırıldı; artık göreli (`""`).
  - Pi SDK başlatma ayarı `/api/config` üzerinden okunuyor (`PI_SANDBOX` ortam değişkeni).
- `Dockerfile` oluşturuldu (node:20-alpine, non-root `node` kullanıcısı, port 4000).
- `.dockerignore` oluşturuldu (`backend/.env` imaja girmiyor).
- `solohost/docker-compose.yml` oluşturuldu.
- `solohost/config_options.yml` oluşturuldu.
- `solohost/validate.mjs` oluşturuldu (SoloHost doğrulama API'sine gönderir).
- SoloHost doğrulayıcı sonucu: **ok: true** (HTTP 201).
- Yerel Node testi başarılı:
  - `/api/health` → çalışıyor
  - `/api/config` → `sandbox: true`
  - `/` → 200, HTML
  - `/assets/FeeFlix_Logo_1024_under_1MB.jpeg` → 200

## Bekleyen / engel
- **Docker Desktop çalışmıyor:** Cihaz MacBookPro11,4 (2015 Intel Mac), yalnızca Windows kurulu (macOS yok).
  - Mac'lerde BIOS yok; VT-x'i macOS açılış sırasında etkinleştiriyor.
  - Boot Camp Windows doğrudan açılınca VT-x kapalı geliyor → Docker/WSL2 çalışmıyor.
  - Hata: "Virtualization is disabled in firmware"
  - Windows kurtarma USB'si de yok; bu yüzden rEFInd şimdilik riskli.
  - Plan: önce Internet Recovery (Cmd+Option+R) açıp oradan Windows'a yeniden başlatmayı dene.
  - Olmazsa: 8 GB+ USB ile Windows kurtarma USB'si oluştur, sonra rEFInd + `enable_and_lock_vmx true`.
  - Alternatif: SoloHost yerine Render/Cloudflare'a deploy edip Pi Browser'da test etmek (Docker gerektirmez).
- Docker Hub kullanıcı adı henüz alınmadı.
  - `solohost/docker-compose.yml` içindeki `image: feeflix/feeflix:0.1.0` satırı gerçek kullanıcı adıyla değiştirilecek.

## Docker çalışınca sıradaki adımlar
1. Docker Hub'a giriş:
   ```
   docker login
   ```
2. İmajı build et (proje kökünde):
   ```
   docker build -t KULLANICI/feeflix:0.1.0 .
   ```
3. İmajı yayınla:
   ```
   docker push KULLANICI/feeflix:0.1.0
   ```
4. `solohost/docker-compose.yml` içindeki `image:` satırını güncelle.
5. Paketi yerelde dene:
   ```
   cd solohost
   docker compose --env-file .env up -d
   ```
   (Test için `JWT_SECRET` en az 32 karakter olmalı.)
6. Doğrula:
   ```
   node solohost/validate.mjs
   ```
7. SoloHost'ta yeni uygulama oluşturup iki dosyanın içeriğini yapıştır.

## Önemli notlar
- `backend/.env` gizli anahtar içerir; imaja ve pakete **konmamalı**.
- Compose'da UI servisi `pi.ui.primary: "true"` etiketli olmalı.
- Port `127.0.0.1:18400:4000` biçiminde olmalı (loopback).
- İmaj etiketi `:latest` yerine sürümlü olmalı (`0.1.0` gibi).
- Pi Browser / Sandbox girişinde ayrıca Pi Developer Portal domain doğrulaması gerekebilir; bu, Docker paketinden bağımsız bir konu.
