-- Snapshot the intended recipients, never their endpoint or encryption keys.
CREATE TABLE push_deliveries (
  id INTEGER PRIMARY KEY,
  event_key TEXT NOT NULL,
  subscription_id TEXT NOT NULL REFERENCES push_subscriptions(id) ON DELETE CASCADE,
  store_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  device_id TEXT,
  payload TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'ACCEPTED', 'FAILED', 'SKIPPED')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  last_http_status INTEGER,
  UNIQUE (event_key, subscription_id)
);

CREATE INDEX idx_push_deliveries_due ON push_deliveries(next_attempt_at) WHERE status = 'PENDING';
CREATE INDEX idx_push_deliveries_expiry ON push_deliveries(expires_at);
CREATE INDEX idx_push_deliveries_subscription ON push_deliveries(subscription_id);
