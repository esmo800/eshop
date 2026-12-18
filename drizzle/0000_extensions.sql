-- pg_trgm powers fuzzy/partial product-name search (Mongolian has no Postgres stemmer).
CREATE EXTENSION IF NOT EXISTS pg_trgm;
