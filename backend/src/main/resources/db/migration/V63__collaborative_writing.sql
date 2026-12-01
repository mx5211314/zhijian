CREATE TABLE draft_collaboration (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  draft_id BIGINT NOT NULL,
  author_id BIGINT NOT NULL,
  circle_id BIGINT NOT NULL,
  created_at TIMESTAMP(6) NOT NULL,
  CONSTRAINT uq_draft_collaboration_draft UNIQUE (draft_id),
  CONSTRAINT fk_collaboration_draft FOREIGN KEY (draft_id) REFERENCES post_draft(id) ON DELETE CASCADE,
  CONSTRAINT fk_collaboration_author FOREIGN KEY (author_id) REFERENCES app_user(id),
  CONSTRAINT fk_collaboration_circle FOREIGN KEY (circle_id) REFERENCES circle(id)
);
CREATE INDEX ix_collaboration_author ON draft_collaboration(author_id, id);
CREATE INDEX ix_collaboration_circle ON draft_collaboration(circle_id, id);

CREATE TABLE draft_collaborator (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  collaboration_id BIGINT NOT NULL,
  user_id BIGINT NOT NULL,
  invited_at TIMESTAMP(6) NOT NULL,
  CONSTRAINT uq_draft_collaborator UNIQUE (collaboration_id, user_id),
  CONSTRAINT fk_collaborator_session FOREIGN KEY (collaboration_id) REFERENCES draft_collaboration(id) ON DELETE CASCADE,
  CONSTRAINT fk_collaborator_user FOREIGN KEY (user_id) REFERENCES app_user(id)
);
CREATE INDEX ix_draft_collaborator_user ON draft_collaborator(user_id, collaboration_id);

CREATE TABLE draft_collaboration_section (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  collaboration_id BIGINT NOT NULL,
  title VARCHAR(100) NOT NULL,
  body TEXT NOT NULL,
  claimant_id BIGINT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'OPEN',
  revision BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMP(6) NOT NULL,
  updated_at TIMESTAMP(6) NOT NULL,
  CONSTRAINT fk_collaboration_section_session FOREIGN KEY (collaboration_id) REFERENCES draft_collaboration(id) ON DELETE CASCADE,
  CONSTRAINT fk_collaboration_section_claimant FOREIGN KEY (claimant_id) REFERENCES app_user(id),
  CONSTRAINT ck_collaboration_section_status CHECK (status IN ('OPEN','CLAIMED','COMPLETED'))
);
CREATE INDEX ix_collaboration_section_session ON draft_collaboration_section(collaboration_id, id);

CREATE TABLE draft_collaboration_suggestion (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  collaboration_id BIGINT NOT NULL,
  section_id BIGINT NOT NULL,
  author_id BIGINT NOT NULL,
  proposed_body TEXT NOT NULL,
  note VARCHAR(500) NOT NULL DEFAULT '',
  base_section_revision BIGINT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  revision BIGINT NOT NULL DEFAULT 0,
  decided_at TIMESTAMP(6) NULL,
  created_at TIMESTAMP(6) NOT NULL,
  CONSTRAINT fk_collaboration_suggestion_session FOREIGN KEY (collaboration_id) REFERENCES draft_collaboration(id) ON DELETE CASCADE,
  CONSTRAINT fk_collaboration_suggestion_section FOREIGN KEY (section_id) REFERENCES draft_collaboration_section(id) ON DELETE CASCADE,
  CONSTRAINT fk_collaboration_suggestion_author FOREIGN KEY (author_id) REFERENCES app_user(id),
  CONSTRAINT ck_collaboration_suggestion_status CHECK (status IN ('PENDING','ACCEPTED','REJECTED'))
);
CREATE INDEX ix_collaboration_suggestion_session ON draft_collaboration_suggestion(collaboration_id, status, id);
