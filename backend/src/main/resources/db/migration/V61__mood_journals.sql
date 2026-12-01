CREATE TABLE mood_journal (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  entry_date DATE NOT NULL,
  mood VARCHAR(20) NOT NULL,
  reason VARCHAR(2000) NOT NULL,
  activity VARCHAR(300) NOT NULL,
  song VARCHAR(200) NOT NULL,
  book VARCHAR(200) NOT NULL,
  story_post_id BIGINT NULL,
  revision BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMP(6) NOT NULL,
  updated_at TIMESTAMP(6) NOT NULL,
  CONSTRAINT fk_mood_journal_user FOREIGN KEY (user_id) REFERENCES app_user(id) ON DELETE CASCADE,
  CONSTRAINT fk_mood_journal_story FOREIGN KEY (story_post_id) REFERENCES post(id) ON DELETE SET NULL,
  CONSTRAINT uq_mood_journal_user_date UNIQUE (user_id, entry_date),
  CONSTRAINT ck_mood_journal_mood CHECK (mood IN ('HAPPY','CALM','GRATEFUL','EXCITED','TIRED','ANXIOUS','SAD','ANGRY','LONELY','CONFUSED'))
);
CREATE INDEX ix_mood_journal_user_date ON mood_journal(user_id, entry_date, id);

CREATE TABLE mood_journal_share (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  journal_id BIGINT NOT NULL,
  circle_id BIGINT NOT NULL,
  author_id BIGINT NOT NULL,
  include_reason BOOLEAN NOT NULL DEFAULT FALSE,
  include_activity BOOLEAN NOT NULL DEFAULT FALSE,
  include_song BOOLEAN NOT NULL DEFAULT FALSE,
  include_book BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP(6) NOT NULL,
  updated_at TIMESTAMP(6) NOT NULL,
  CONSTRAINT fk_mood_share_journal FOREIGN KEY (journal_id) REFERENCES mood_journal(id) ON DELETE CASCADE,
  CONSTRAINT fk_mood_share_circle FOREIGN KEY (circle_id) REFERENCES circle(id) ON DELETE CASCADE,
  CONSTRAINT fk_mood_share_author FOREIGN KEY (author_id) REFERENCES app_user(id) ON DELETE CASCADE,
  CONSTRAINT uq_mood_share_journal_circle UNIQUE (journal_id, circle_id)
);
CREATE INDEX ix_mood_share_circle_journal ON mood_journal_share(circle_id, journal_id, author_id);
