-- ChronoAtlas PostGIS Master Schema (3000 BCE - Present)
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Users & Closed Platform Roles
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email VARCHAR(255) UNIQUE NOT NULL,
    full_name VARCHAR(255) NOT NULL,
    institution VARCHAR(255),
    password_hash TEXT NOT NULL,
    role VARCHAR(32) NOT NULL DEFAULT 'researcher' CHECK (role IN ('researcher', 'curator', 'admin')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    preferred_lang VARCHAR(8) NOT NULL DEFAULT 'uz' CHECK (preferred_lang IN ('uz', 'en')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Academic Citations
CREATE TABLE IF NOT EXISTS citations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    short_code VARCHAR(120) UNIQUE NOT NULL,
    title TEXT NOT NULL,
    authors TEXT NOT NULL,
    publication_year INT,
    url_or_doi TEXT,
    notes TEXT
);

-- 3. Historical Polities (Empires, Kingdoms, Khanates, Confederations, Republics)
CREATE TABLE IF NOT EXISTS polities (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    slug VARCHAR(140) UNIQUE NOT NULL,
    name_uz VARCHAR(255) NOT NULL,
    name_en VARCHAR(255) NOT NULL,
    entity_type VARCHAR(48) NOT NULL CHECK (entity_type IN ('empire', 'kingdom', 'khanate', 'confederation', 'republic', 'sultanate', 'principality')),
    founded_jdn INT NOT NULL,
    dissolved_jdn INT NOT NULL,
    color_hex VARCHAR(9) NOT NULL,
    capital_uz VARCHAR(255),
    capital_en VARCHAR(255),
    wikidata_qid VARCHAR(32),
    summary_uz TEXT,
    summary_en TEXT
);

-- 4. Temporal Polity Territories (GPU-filterable JDN polygons)
CREATE TABLE IF NOT EXISTS polity_territories (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    polity_id UUID NOT NULL REFERENCES polities(id) ON DELETE CASCADE,
    sovereign_polity_id UUID REFERENCES polities(id) ON DELETE SET NULL,
    geom GEOMETRY(MultiPolygon, 4326) NOT NULL,
    start_jdn INT NOT NULL,
    end_jdn INT NOT NULL,
    date_precision VARCHAR(16) NOT NULL DEFAULT 'year' CHECK (date_precision IN ('year', 'month', 'day', 'circa')),
    border_type VARCHAR(32) NOT NULL DEFAULT 'fixed' CHECK (border_type IN ('fixed', 'frontier_gradient', 'nomadic_sphere', 'disputed')),
    area_sq_km DOUBLE PRECISION NOT NULL,
    confidence VARCHAR(16) NOT NULL DEFAULT 'high' CHECK (confidence IN ('high', 'medium', 'speculative')),
    is_manual_override BOOLEAN NOT NULL DEFAULT FALSE,
    citation_id UUID REFERENCES citations(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_polity_territories_geom ON polity_territories USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_polity_territories_jdn ON polity_territories (start_jdn, end_jdn);

-- 5. Dynasties & Rulers
CREATE TABLE IF NOT EXISTS dynasties (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    polity_id UUID NOT NULL REFERENCES polities(id) ON DELETE CASCADE,
    name_uz VARCHAR(255) NOT NULL,
    name_en VARCHAR(255) NOT NULL,
    start_jdn INT NOT NULL,
    end_jdn INT NOT NULL,
    origin_uz TEXT,
    origin_en TEXT
);

CREATE TABLE IF NOT EXISTS rulers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    dynasty_id UUID REFERENCES dynasties(id) ON DELETE SET NULL,
    polity_id UUID NOT NULL REFERENCES polities(id) ON DELETE CASCADE,
    name_uz VARCHAR(255) NOT NULL,
    name_en VARCHAR(255) NOT NULL,
    title_uz VARCHAR(120),
    title_en VARCHAR(120),
    reign_start_jdn INT NOT NULL,
    reign_end_jdn INT NOT NULL
);

-- 6. Military Events (Battles, Sieges, Campaigns, Treaties)
CREATE TABLE IF NOT EXISTS military_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name_uz VARCHAR(255) NOT NULL,
    name_en VARCHAR(255) NOT NULL,
    event_type VARCHAR(32) NOT NULL CHECK (event_type IN ('battle', 'siege', 'campaign', 'treaty')),
    geom GEOMETRY(Geometry, 4326) NOT NULL,
    start_jdn INT NOT NULL,
    end_jdn INT NOT NULL,
    belligerents JSONB NOT NULL DEFAULT '[]'::jsonb,
    outcome_uz TEXT,
    outcome_en TEXT,
    citation_id UUID REFERENCES citations(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_military_events_geom ON military_events USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_military_events_jdn ON military_events (start_jdn, end_jdn);

-- 7. Trade Routes
CREATE TABLE IF NOT EXISTS trade_routes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name_uz VARCHAR(255) NOT NULL,
    name_en VARCHAR(255) NOT NULL,
    route_type VARCHAR(32) NOT NULL CHECK (route_type IN ('overland', 'maritime', 'river')),
    geom GEOMETRY(MultiLineString, 4326) NOT NULL,
    active_start_jdn INT NOT NULL,
    active_end_jdn INT NOT NULL,
    key_commodities JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_trade_routes_geom ON trade_routes USING GIST (geom);

-- 8. Demographic & Economic Snapshots
CREATE TABLE IF NOT EXISTS demographic_snapshots (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    polity_id UUID NOT NULL REFERENCES polities(id) ON DELETE CASCADE,
    snapshot_jdn INT NOT NULL,
    population_est BIGINT NOT NULL,
    gdp_millions_1990_intl DOUBLE PRECISION,
    urbanization_rate DOUBLE PRECISION,
    source_code VARCHAR(120) DEFAULT 'HYDE 3.2 / Maddison'
);

-- 9. Cultural Layers (Religions & Language Families)
CREATE TABLE IF NOT EXISTS cultural_layers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    category VARCHAR(32) NOT NULL CHECK (category IN ('religion', 'language_family')),
    name_uz VARCHAR(255) NOT NULL,
    name_en VARCHAR(255) NOT NULL,
    color_hex VARCHAR(9) NOT NULL,
    geom GEOMETRY(MultiPolygon, 4326) NOT NULL,
    start_jdn INT NOT NULL,
    end_jdn INT NOT NULL,
    dominance_level VARCHAR(24) NOT NULL DEFAULT 'majority'
);

CREATE INDEX IF NOT EXISTS idx_cultural_layers_geom ON cultural_layers USING GIST (geom);

-- 10. Researcher Workspace (Bookmarks, Geo-Notes, Feedback Tickets)
CREATE TABLE IF NOT EXISTS workspace_bookmarks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    primary_jdn INT NOT NULL,
    compare_jdn INT,
    compare_mode VARCHAR(24) NOT NULL DEFAULT 'none',
    active_layers JSONB NOT NULL DEFAULT '["polities"]'::jsonb,
    camera_state JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS research_notes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    body TEXT NOT NULL,
    target_jdn INT NOT NULL,
    lng DOUBLE PRECISION NOT NULL,
    lat DOUBLE PRECISION NOT NULL,
    polity_slug VARCHAR(140),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS feedback_tickets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_jdn INT NOT NULL,
    polity_slug VARCHAR(140),
    lng DOUBLE PRECISION,
    lat DOUBLE PRECISION,
    issue_description TEXT NOT NULL,
    suggested_citation TEXT,
    status VARCHAR(24) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'applied', 'rejected')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Martin MVT Function for Zoom-Simplified Temporal Territories
CREATE OR REPLACE FUNCTION mvt_polity_territories(z integer, x integer, y integer)
RETURNS bytea AS $$
DECLARE
    mvt bytea;
    tolerance float8;
BEGIN
    tolerance := CASE
        WHEN z < 3 THEN 0.15
        WHEN z < 5 THEN 0.05
        WHEN z < 7 THEN 0.01
        ELSE 0.001
    END;

    SELECT INTO mvt ST_AsMVT(tile, 'polity_territories', 4096, 'geom')
    FROM (
        SELECT
            pt.id::text AS territory_id,
            p.slug AS polity_slug,
            p.name_uz,
            p.name_en,
            p.entity_type,
            p.color_hex,
            pt.sovereign_polity_id::text AS sovereign_id,
            pt.start_jdn,
            pt.end_jdn,
            pt.border_type,
            pt.confidence,
            pt.area_sq_km,
            ST_AsMVTGeom(
                ST_Transform(ST_SimplifyPreserveTopology(pt.geom, tolerance), 3857),
                ST_TileEnvelope(z, x, y),
                4096,
                256,
                true
            ) AS geom
        FROM polity_territories pt
        JOIN polities p ON p.id = pt.polity_id
        WHERE ST_Intersects(pt.geom, ST_Transform(ST_TileEnvelope(z, x, y), 4326))
    ) AS tile
    WHERE geom IS NOT NULL;

    RETURN mvt;
END;
$$ LANGUAGE plpgsql IMMUTABLE STRICT PARALLEL SAFE;
