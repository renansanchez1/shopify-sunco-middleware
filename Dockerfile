# ---- Build stage ----
FROM node:20-alpine AS builder

WORKDIR /app

# Copia manifests primeiro (melhor cache do Docker)
COPY package*.json tsconfig.json ./

RUN npm ci

COPY src ./src

RUN npm run build

# ---- Runtime stage ----
FROM node:20-alpine AS runtime

WORKDIR /app

ENV NODE_ENV=production

# Só instala dependências de produção
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Copia build do estágio anterior
COPY --from=builder /app/dist ./dist

# Roda como usuário não-root (boa prática de segurança)
RUN addgroup -S app && adduser -S app -G app
USER app

EXPOSE 3000

# Healthcheck pro container
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:3000/health || exit 1

CMD ["node", "dist/index.js"]
