# ChronoAtlas — Railway Deploy Qo'llanmasi (2 ta servis: API + Web)

Ushbu loyiha bitta GitHub repozitoriysidan Railway'da **2 ta mustaqil servis** (`chronoatlas-api` va `chronoatlas-web`) sifatida deploy qilinadi.

---

## 1-qadam: GitHub'ga yuklash

```bash
git init
git add .
git status   # packages/etl/raw, output, .venv va *.sqlite3 kirmaganini tekshiring
git commit -m "Initial ChronoAtlas research atlas with Railway deploy config"
git branch -M main
git remote add origin https://github.com/<USERNAME>/<REPO_NAME>.git
git push -u origin main
```

---

## 2-qadam: Railway'da Backend servisini (`chronoatlas-api`) ko'tarish

1. Railway'da **New Project → Deploy from GitHub Repo** ni tanlang va repongizni ulang.
2. Servis nomini `chronoatlas-api` deb qo'ying.
3. **Settings → Config-as-code** (yoki **Build**):
   * `Railway Config File`: `apps/api/railway.toml` (yoki Dockerfile Path: `apps/api/Dockerfile`, Root Directory: bo'sh `/`).
   * *Eslatma:* Docker build paytida `cliopatria.geojson.zip` avtomatik yuklanib, 10 ta epoch chunk yaratiladi va raw arxiv o'chiriladi.
4. **Volumes → Add Volume**:
   * **Mount Path:** `/data` (foydalanuvchilar, bookmarks, geo-eslatmalar, hukmdorlar keshi va Admin GIS tuzatishlari redeploy'da saqlanib qolishi uchun).
5. **Variables** bo'limiga quyidagilarni kiriting:
   * `CHRONOATLAS_DATA_DIR` = `/data`
   * `CHRONOATLAS_JWT_SECRET` = `<uzun-tasodifiy-maxfiy-kalit>`
   * `CHRONOATLAS_ADMIN_EMAIL` = `admin@chronoatlas.org`
   * `CHRONOATLAS_ADMIN_PASSWORD` = `<kuchli-parolingiz>`
   * `CORS_ORIGINS` = `http://localhost:3000` *(3-qadamdan keyin Web domeningizni qo'shasiz)*
6. **Settings → Networking → Generate Domain** tugmasini bosing.
   * Masalan: `https://chronoatlas-api-production.up.railway.app`
   * Brauzerda `https://<api-domain>/api/health` ni ochib `{"status":"ok", ...}` qaytishini tekshiring.

---

## 3-qadam: Railway'da Frontend servisini (`chronoatlas-web`) ko'tarish

1. Xuddi shu Railway loyihasi ichida **+ New → GitHub Repo** orqali o'sha repongizni ikkinchi marta ulang va nomini `chronoatlas-web` qo'ying.
2. **Settings → Config-as-code** (yoki **Build**):
   * `Railway Config File`: `apps/web/railway.toml` (yoki Dockerfile Path: `apps/web/Dockerfile`, Root Directory: bo'sh `/`).
3. **Variables** bo'limiga quyidagini kiriting (build'dan **oldin** kiritish muhim):
   * `NEXT_PUBLIC_API_URL` = `https://<2-qadamdagi-api-domain>/api`
4. **Settings → Networking → Generate Domain** tugmasini bosing.
   * Masalan: `https://chronoatlas-web-production.up.railway.app`

---

## 4-qadam: CORS'ni yakuniy bog'lash va tekshirish

1. `chronoatlas-api` servisining **Variables** bo'limiga qaytib:
   * `CORS_ORIGINS` = `https://<3-qadamdagi-web-domain>`
   *(saqlagach API avtomatik qayta ishga tushadi).*
2. `https://<web-domain>` ni oching va `CHRONOATLAS_ADMIN_EMAIL` / `CHRONOATLAS_ADMIN_PASSWORD` bilan tizimga kiring.
