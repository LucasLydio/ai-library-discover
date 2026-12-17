FROM node:22.22.3-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22.22.3-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production PORT=8080
COPY --chown=node:node package*.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY --from=build --chown=node:node /app/dist/angular-rendering-lab ./dist/angular-rendering-lab
COPY --chown=node:node db ./db
USER node
EXPOSE 8080
CMD ["node", "dist/angular-rendering-lab/server/server.mjs"]
