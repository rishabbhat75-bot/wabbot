FROM node:20-alpine

# Install required system packages for Baileys
RUN apk add --no-cache \
    chromium \
    nss \
    freetype \
    harfbuzz \
    ca-certificates \
    ttf-freefont \
    git

WORKDIR /app

# Copy package files first for better layer caching
COPY package.json ./

# Install dependencies
RUN npm install --production

# Copy source
COPY . .

# Create session directory (will be volume-mounted on Railway)
RUN mkdir -p /app/session

EXPOSE 3000

CMD ["node", "src/index.js"]
