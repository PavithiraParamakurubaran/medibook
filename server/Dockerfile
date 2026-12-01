
# Stage 1: Build the backend
FROM node:24-alpine AS builder

WORKDIR /app

# Copy dependency files
COPY package*.json ./

# Install dependencies
RUN npm install

# Copy backend source code
COPY . .

# Compile TypeScript
RUN npm run build


# Stage 2: Run the backend
FROM node:24-alpine AS production

WORKDIR /app

ENV NODE_ENV=production

# Copy package files
COPY package*.json ./

# Install production dependencies
RUN npm install --omit=dev

# Copy compiled application
COPY --from=builder /app/dist ./dist

# Expose backend port
EXPOSE 5000

# Start the backend
CMD ["node", "dist/index.js"]
