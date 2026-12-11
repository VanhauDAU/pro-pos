ALTER TABLE store_settings ADD COLUMN pos_theme TEXT NOT NULL DEFAULT 'default';
ALTER TABLE store_settings ADD COLUMN pos_theme_expires_at INTEGER;
