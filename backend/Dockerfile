FROM node:24-alpine

WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

EXPOSE 4000 4001
CMD ["npm", "start"]

