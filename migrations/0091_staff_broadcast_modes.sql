PRAGMA foreign_keys = ON;

ALTER TABLE staff_broadcast_notifications ADD COLUMN display_mode TEXT NOT NULL DEFAULT 'MODAL_AND_TOAST';
ALTER TABLE staff_broadcast_notifications ADD COLUMN sound_mode TEXT NOT NULL DEFAULT 'DEFAULT';
ALTER TABLE staff_broadcast_notifications ADD COLUMN enable_vibration INTEGER NOT NULL DEFAULT 1;
ALTER TABLE staff_broadcast_notifications ADD COLUMN send_push INTEGER NOT NULL DEFAULT 1;
ALTER TABLE staff_broadcast_notifications ADD COLUMN target_roles TEXT NOT NULL DEFAULT '[]';
ALTER TABLE staff_broadcast_notifications ADD COLUMN auto_dismiss_seconds INTEGER;

CREATE TABLE IF NOT EXISTS store_broadcast_settings (
  store_id TEXT PRIMARY KEY REFERENCES stores(id),
  default_priority TEXT NOT NULL DEFAULT 'NORMAL',
  default_display_mode TEXT NOT NULL DEFAULT 'MODAL_AND_TOAST',
  default_sound_mode TEXT NOT NULL DEFAULT 'DEFAULT',
  default_enable_vibration INTEGER NOT NULL DEFAULT 1,
  default_send_push INTEGER NOT NULL DEFAULT 1,
  default_auto_dismiss_seconds INTEGER,
  updated_at INTEGER NOT NULL
);
