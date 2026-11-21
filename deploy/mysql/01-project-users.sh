#!/bin/sh
set -eu
# 只在此 Compose 新卷首次初始化时运行；凭据字符集避免动态 SQL 引入引号。
for value in "$MYSQL_PASSWORD" "$DB_MIGRATION_PASSWORD" "$MYSQL_ROOT_PASSWORD"; do
  case "$value" in *[!A-Za-z0-9_-]*|'') echo '数据库密码仅允许随机字母、数字、下划线或短横线' >&2; exit 1;; esac
  [ "${#value}" -ge 24 ] || { echo '数据库密码至少 24 位' >&2; exit 1; }
  case "$value" in replace-*|changeme*) echo '请替换示例数据库密码' >&2; exit 1;; esac
done
MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql --protocol=socket -uroot <<SQL
REVOKE ALL PRIVILEGES, GRANT OPTION FROM 'zhijian_app'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON zhijian_db.* TO 'zhijian_app'@'%';
CREATE USER 'zhijian_migrate'@'%' IDENTIFIED BY '$DB_MIGRATION_PASSWORD';
GRANT ALL PRIVILEGES ON zhijian_db.* TO 'zhijian_migrate'@'%';
SQL
