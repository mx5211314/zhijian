ARG NODE_IMAGE=node:24-alpine
ARG NGINX_IMAGE=nginx:stable-alpine
FROM ${NODE_IMAGE} AS build
WORKDIR /source/frontend
COPY frontend/package.json frontend/package-lock.json frontend/prepare-ocr-assets.mjs ./
RUN npm ci
COPY frontend/ ./
COPY docs/announcement-history.json /source/docs/announcement-history.json
RUN node node_modules/vue-tsc/bin/vue-tsc.js -b && node node_modules/vite/bin/vite.js build

FROM ${NGINX_IMAGE}
COPY frontend/deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /source/frontend/dist /usr/share/nginx/html
COPY frontend/deploy/20-retain-assets.sh /docker-entrypoint.d/20-retain-assets.sh
RUN chmod +x /docker-entrypoint.d/20-retain-assets.sh
EXPOSE 80
