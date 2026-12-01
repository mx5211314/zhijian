CREATE TABLE common_habit (
  id BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT '共同习惯主键',
  circle_id BIGINT NOT NULL COMMENT '所属圈子',
  creator_id BIGINT NULL COMMENT '旅行发起人；自动周期为空',
  kind VARCHAR(20) NOT NULL COMMENT 'WEEKLY、DAILY、TRAVEL',
  title VARCHAR(100) NOT NULL COMMENT '周期标题',
  prompt VARCHAR(500) NOT NULL COMMENT '共同问题或记录提示',
  visibility VARCHAR(10) NOT NULL COMMENT 'CIRCLE 圈内或 SELF 自己',
  start_date DATE NOT NULL COMMENT '北京时间开始日期（含）',
  end_date DATE NOT NULL COMMENT '北京时间结束日期（含）',
  auto_key VARCHAR(64) NULL COMMENT '自动周期幂等键；旅行为空',
  revision BIGINT NOT NULL DEFAULT 0 COMMENT '乐观版本号',
  created_at TIMESTAMP(6) NOT NULL COMMENT 'UTC 创建时间',
  finished_at TIMESTAMP(6) NULL COMMENT 'UTC 提前结束或自动结束时间',
  CONSTRAINT fk_habit_circle FOREIGN KEY (circle_id) REFERENCES circle(id) ON DELETE CASCADE,
  CONSTRAINT fk_habit_creator FOREIGN KEY (creator_id) REFERENCES app_user(id) ON DELETE CASCADE,
  CONSTRAINT uq_habit_period UNIQUE (circle_id, auto_key),
  CONSTRAINT ck_habit_kind CHECK (kind IN ('WEEKLY','DAILY','TRAVEL')),
  CONSTRAINT ck_habit_visibility CHECK (visibility IN ('CIRCLE','SELF')),
  CONSTRAINT ck_habit_dates CHECK (start_date <= end_date)
) COMMENT '圈子共同习惯及签到周期';
CREATE INDEX ix_habit_circle_id ON common_habit(circle_id, id);
CREATE INDEX ix_habit_due ON common_habit(finished_at, end_date);

CREATE TABLE habit_entry (
  id BIGINT AUTO_INCREMENT PRIMARY KEY COMMENT '签到记录主键',
  habit_id BIGINT NOT NULL COMMENT '所属共同习惯',
  user_id BIGINT NOT NULL COMMENT '记录作者',
  entry_date DATE NOT NULL COMMENT '北京时间记录日期',
  content VARCHAR(500) NOT NULL COMMENT '一句话内容；跳过时为空',
  visibility VARCHAR(10) NOT NULL COMMENT '仅圈内或仅自己',
  skipped BOOLEAN NOT NULL DEFAULT FALSE COMMENT '仅本人可见的跳过状态',
  revision BIGINT NOT NULL DEFAULT 1 COMMENT '乐观版本号',
  created_at TIMESTAMP(6) NOT NULL COMMENT 'UTC 创建时间',
  updated_at TIMESTAMP(6) NOT NULL COMMENT 'UTC 修改时间',
  CONSTRAINT fk_habit_entry_habit FOREIGN KEY (habit_id) REFERENCES common_habit(id) ON DELETE CASCADE,
  CONSTRAINT fk_habit_entry_user FOREIGN KEY (user_id) REFERENCES app_user(id) ON DELETE CASCADE,
  CONSTRAINT uq_habit_entry_day UNIQUE (habit_id, user_id, entry_date),
  CONSTRAINT ck_habit_entry_visibility CHECK (visibility IN ('CIRCLE','SELF'))
) COMMENT '成员自主记录及私密跳过';
CREATE INDEX ix_habit_entry_visible ON habit_entry(habit_id, visibility, skipped, id);
