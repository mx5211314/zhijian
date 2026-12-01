ALTER TABLE notification_preference ADD COLUMN subscribed_verified_at DATETIME(6);
ALTER TABLE notification_preference ADD COLUMN response_subscribed_at DATETIME(6);
ALTER TABLE notification_preference ADD COLUMN announcement_subscribed_at DATETIME(6);
