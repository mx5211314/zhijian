ARG NODE_IMAGE=node:24-alpine
ARG NGINX_IMAGE=nginx:stable-alpine
FROM ${NODE_IMAGE} AS build
WORKDIR /source/frontend
COPY frontend/package.json frontend/package-lock.json frontend/prepare-ocr-assets.mjs ./
RUN npm ci
COPY frontend/ ./
COPY docs/announcement-history.json /source/docs/announcement-history.json
# 2GB 主机的默认 Node 堆不足以检查全部 Vue 源码；仅提高构建进程的上限。
ARG NODE_BUILD_HEAP_MB=1536
RUN node --max-old-space-size=${NODE_BUILD_HEAP_MB} node_modules/vue-tsc/bin/vue-tsc.js -b
RUN node --max-old-space-size=${NODE_BUILD_HEAP_MB} node_modules/vite/bin/vite.js build

FROM ${NGINX_IMAGE}
COPY frontend/deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /source/frontend/dist /usr/share/nginx/html
# 更新包可能在 umask 077 下展开；公开素材必须可被 Nginx worker 遍历和读取。
RUN find /usr/share/nginx/html -type d -exec chmod 755 {} + \
    && find /usr/share/nginx/html -type f -exec chmod 644 {} +
COPY frontend/deploy/20-retain-assets.sh /docker-entrypoint.d/20-retain-assets.sh
RUN chmod +x /docker-entrypoint.d/20-retain-assets.sh
EXPOSE 80
