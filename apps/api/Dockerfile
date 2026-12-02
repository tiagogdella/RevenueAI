# Stage 1: install everything and build
FROM node:22-slim AS build
# Prisma picks its engine by the OpenSSL version it finds, so openssl must exist here too
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
# Same npm as local and CI (honors allowScripts)
RUN npm install -g npm@11
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npx prisma generate && npm run build

# Stage 2: only what runs in production
FROM node:22-slim
# openssl: the NF-e library calls the binary to read the .pfx certificate
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json prisma.config.ts ./
COPY prisma ./prisma
COPY schemas ./schemas
EXPOSE 3000
CMD ["node", "dist/main.js"]