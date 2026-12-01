CREATE TABLE memory_game (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  circle_id BIGINT NOT NULL,
  creator_id BIGINT NOT NULL,
  kind VARCHAR(20) NOT NULL,
  title VARCHAR(100) NOT NULL,
  prompt VARCHAR(2000) NOT NULL,
  reveal_at TIMESTAMP(6) NOT NULL,
  revision BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMP(6) NOT NULL,
  updated_at TIMESTAMP(6) NOT NULL,
  revealed_at TIMESTAMP(6) NULL,
  CONSTRAINT fk_memory_game_circle FOREIGN KEY (circle_id) REFERENCES circle(id) ON DELETE CASCADE,
  CONSTRAINT fk_memory_game_creator FOREIGN KEY (creator_id) REFERENCES app_user(id),
  CONSTRAINT ck_memory_game_kind CHECK (kind IN ('PHOTO_GUESS', 'STORY_MATCH'))
);
CREATE INDEX ix_memory_game_circle ON memory_game(circle_id, id);

CREATE TABLE memory_game_item (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  game_id BIGINT NOT NULL,
  position INT NOT NULL,
  source_post_id BIGINT NOT NULL,
  media_id VARCHAR(36) NULL,
  clue VARCHAR(500) NOT NULL,
  target VARCHAR(100) NULL,
  answer VARCHAR(500) NOT NULL,
  story VARCHAR(2000) NOT NULL,
  preview_percent INT NOT NULL DEFAULT 100,
  CONSTRAINT fk_memory_game_item_game FOREIGN KEY (game_id) REFERENCES memory_game(id) ON DELETE CASCADE,
  CONSTRAINT fk_memory_game_item_post FOREIGN KEY (source_post_id) REFERENCES post(id),
  CONSTRAINT fk_memory_game_item_media FOREIGN KEY (media_id) REFERENCES media_asset(id),
  CONSTRAINT uq_memory_game_item_position UNIQUE (game_id, position),
  CONSTRAINT ck_memory_game_item_preview CHECK (preview_percent BETWEEN 1 AND 100)
);
CREATE INDEX ix_memory_game_item_game ON memory_game_item(game_id, position);

CREATE TABLE memory_game_submission (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  game_id BIGINT NOT NULL,
  user_id BIGINT NOT NULL,
  revision BIGINT NOT NULL DEFAULT 0,
  answers TEXT NOT NULL,
  score INT NULL,
  created_at TIMESTAMP(6) NOT NULL,
  updated_at TIMESTAMP(6) NOT NULL,
  CONSTRAINT uq_memory_game_submission_user UNIQUE (game_id, user_id),
  CONSTRAINT fk_memory_game_submission_game FOREIGN KEY (game_id) REFERENCES memory_game(id) ON DELETE CASCADE,
  CONSTRAINT fk_memory_game_submission_user FOREIGN KEY (user_id) REFERENCES app_user(id)
);
CREATE INDEX ix_memory_game_submission_game ON memory_game_submission(game_id, id);
