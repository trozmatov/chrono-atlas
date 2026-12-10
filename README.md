# ChronoAtlas — Tarixiy Tadqiqot va Tahlil Atlasi (mil. avv. 3000 – 2026)

GeaCron'ning ilmiy-tadqiqot darajasidagi zamonaviy muqobili: **2D Vektor va 3D Globus**, **60 FPS GPU JDN vaqt slayderi**, **ko'p darajali siyosiy ierarxiya** (imperiyalar, vassallar, ko'chmanchi ta'sir doiralari), **5 ta tahliliy qatlam**, **3 xil solishtirish rejimi** (`Split-Screen`, `Swipe-Parda`, `Hududiy Diff km²`), **Tadqiqotchi kabineti & Eksport** (`PNG/SVG/GeoJSON/CSV`) hamda **Yopiq Admin GIS Kurator paneli**.

## Ishga Tushirish (Lokal)

### 1. Tarixiy ma'lumotlar bazasini yig'ish (ETL)
```bash
npm run etl:seed
```

### 2. FastAPI GIS Backend (`http://localhost:8010`)
```bash
npm run dev:api
```

### 3. Next.js + MapLibre 2D/3D Frontend (`http://localhost:3000`)
```bash
npm run dev:web
```

### 4. Production Docker (PostGIS 16 + Martin Vector Tile Server + Redis)
```bash
cd infra && docker compose up -d
```

## Boshlang'ich Yopiq Platforma Akkauntlari
* **Admin / GIS Kurator:** `admin@chronoatlas.org` / `ChronoAdmin2026!`
* **Tadqiqotchi:** `researcher@chronoatlas.org` / `Research2026!`
