FROM node:20-alpine

WORKDIR /app

COPY notification-service/package.json ./
RUN npm install --omit=dev

COPY notification-service/src ./src
COPY nats/certs/ca-cert.pem ./certs/ca-cert.pem

ENV NODE_ENV=production
EXPOSE 4002

USER node

CMD ["node", "src/index.js"]
