#!/bin/sh
set -eu
# 哈希文件只追加，容器更新后仍供未刷新的旧页面读取。
mkdir -p /var/lib/between-assets
cp -R /usr/share/nginx/html/assets/. /var/lib/between-assets/
