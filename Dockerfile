FROM node:22-bookworm-slim AS dependencies
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
RUN npm ci

FROM dependencies AS api-build
COPY apps/api apps/api
RUN npm run build -w @library/api

FROM dependencies AS web-build
ARG NEXT_PUBLIC_API_URL=http://localhost:4000
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL} NEXT_TELEMETRY_DISABLED=1
COPY apps/web apps/web
RUN npm run build -w @library/web

FROM api-build AS api
ENV NODE_ENV=production
USER node
EXPOSE 4000
CMD ["sh", "-c", "npm run db:deploy && npm run db:seed && exec node apps/api/dist/main.js"]

FROM web-build AS web
ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["npm", "run", "start", "-w", "@library/web"]
