# Bountwin web app. SQLite lives in /data (mount a volume).
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ARG NEXT_PUBLIC_CHAIN=aevum
ARG NEXT_PUBLIC_ESCROW_ADDRESS=
ARG NEXT_PUBLIC_ESCROW_START_BLOCK=0
ARG NEXT_PUBLIC_REPO_URL=https://github.com/SannyDermawan/Bountwin
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production DATA_DIR=/data PORT=3000
COPY --from=build /app ./
VOLUME /data
EXPOSE 3000
CMD ["npm", "start"]
