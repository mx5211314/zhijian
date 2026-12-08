#!/bin/sh
set -eu
# 哈希文件只追加，容器更新后仍供未刷新的旧页面读取。
mkdir -p /var/lib/between-assets
cp -R /usr/share/nginx/html/assets/. /var/lib/between-assets/
# 资源卷会跨版本保留，旧构建复制过来的受限模式也需要一起修正。
find /var/lib/between-assets -type d -exec chmod 755 {} +
find /var/lib/between-assets -type f -exec chmod 644 {} +
