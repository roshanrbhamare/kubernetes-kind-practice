# Stage 1: Install production Node.js dependencies
From node:alpine3.24 as builder

Workdir /app

# Copy lockfile first so Docker caches `npm ci` when only app code changes
Copy ./package.json ./package-lock.json ./
Run npm ci --omit=dev

# Stage 2: Minimal Distroless runtime image (no shell, no npm — smaller & safer)
From gcr.io/distroless/nodejs24-debian13

Workdir /app

# Copy installed dependencies created in the builder stage
Copy --from=builder /app/node_modules /app/node_modules
# Copy plain source & frontend files directly from the build context
Copy package*.json server.js ./
Copy public ./public

# Run as non-root user for better container security
User nonroot

# Documents the port Express listens on (matches containerPort in K8s)
Expose 3002

# Distroless already sets entrypoint to `node`, so pass only the script file
CMD ["server.js"]
