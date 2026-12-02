# Super Admin web app. It listens on 3001 inside the container, as it does locally.
# The VPS port (8011 main, 8013 dev) is set in docker-compose.yml, not here.
FROM node:22-bookworm-slim

ENV NEXT_TELEMETRY_DISABLED=1

# NEXT_PUBLIC_API_URL is baked into the browser bundle at build time, so each environment builds its own image.
ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}

RUN mkdir /app && chown node:node /app
WORKDIR /app
USER node

COPY --chown=node:node package.json package-lock.json ./
RUN npm ci

COPY --chown=node:node . .
RUN npm run build

EXPOSE 3001

# Dev dependencies stay: Next loads next.config.ts at start and needs TypeScript for that.
CMD ["npm", "run", "start"]
