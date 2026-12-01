ARG NODE_IMAGE=node:24-alpine
ARG NGINX_IMAGE=nginx:stable-alpine
FROM ${NODE_IMAGE} AS build
WORKDIR /source
COPY package.json package-lock.json prepare-ocr-assets.mjs ./
RUN npm ci
COPY . .
RUN node node_modules/vue-tsc/bin/vue-tsc.js -b && node node_modules/vite/bin/vite.js build

FROM ${NGINX_IMAGE}
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /source/dist /usr/share/nginx/html
COPY deploy/20-retain-assets.sh /docker-entrypoint.d/20-retain-assets.sh
RUN chmod +x /docker-entrypoint.d/20-retain-assets.sh
EXPOSE 80
