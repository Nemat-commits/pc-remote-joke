FROM node:20-alpine
WORKDIR /app
COPY relay/package.json ./
RUN npm install --omit=dev
COPY relay/src ./src
EXPOSE 3001
CMD ["node", "src/index.js"]
