FROM node:22-alpine

WORKDIR /app
COPY package.json ./
COPY src ./src

ENV NODE_ENV=production
ENV PORT=38112
ENV DATA_DIR=/data

VOLUME ["/data"]
EXPOSE 38112

CMD ["node", "src/index.js"]
