# syntax=docker/dockerfile:1

# Every FROM names an exact version and its digest, for the reason given at
# the top of api/Dockerfile.
#
# Node 22 is also what ci.yml runs lint and tests on. Change the major in
# both together, and @types/node in package.json with them.
FROM node:22.24.0-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# nginx is the only application server that faces the internet (behind
# Caddy). 1.30 is the stable line; odd-numbered lines are development
# releases.
FROM nginx:1.30.9-alpine@sha256:83cc137be6094da4a311e2882a048eb15d463ff06250f4c05dd611d27468bdce AS prod
COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
