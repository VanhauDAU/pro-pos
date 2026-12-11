PRAGMA foreign_keys = ON;

CREATE TABLE staff_broadcast_notifications (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL REFERENCES stores(id),
  created_by_user_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'NORMAL' CHECK (priority IN ('NORMAL', 'IMPORTANT', 'URGENT')),
  target_type TEXT NOT NULL DEFAULT 'ALL' CHECK (target_type IN ('ALL', 'ROLE', 'SPECIFIC')),
  target_user_ids TEXT NOT NULL DEFAULT '[]',
  buttons TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'CANCELLED', 'EXPIRED')),
  expires_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX idx_staff_broadcast_notifications_store_status
  ON staff_broadcast_notifications(store_id, status, created_at DESC);

CREATE TABLE staff_broadcast_deliveries (
  id TEXT PRIMARY KEY,
  store_id TEXT NOT NULL REFERENCES stores(id),
  broadcast_id TEXT NOT NULL REFERENCES staff_broadcast_notifications(id) ON DELETE CASCADE,
  employee_user_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'DELIVERED' CHECK (status IN ('DELIVERED', 'RESPONDED')),
  delivered_at INTEGER NOT NULL,
  responded_at INTEGER,
  clicked_button_id TEXT,
  clicked_button_label TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(broadcast_id, employee_user_id)
);

CREATE INDEX idx_staff_broadcast_deliveries_store_emp
  ON staff_broadcast_deliveries(store_id, employee_user_id);

CREATE INDEX idx_staff_broadcast_deliveries_broadcast
  ON staff_broadcast_deliveries(broadcast_id, status);
