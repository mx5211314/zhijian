ALTER TABLE memory_book ADD COLUMN cover_theme VARCHAR(16) NOT NULL DEFAULT 'FOREST' COMMENT '实体回忆册封面配色';
ALTER TABLE memory_book ADD COLUMN participants_json VARCHAR(5000) NOT NULL DEFAULT '[]' COMMENT '用户选择的册内参与人署名';
ALTER TABLE memory_book_submission ADD COLUMN output_allowed BOOLEAN NOT NULL DEFAULT FALSE COMMENT '提交者是否允许本册实体输出';
