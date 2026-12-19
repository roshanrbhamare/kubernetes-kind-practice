# =============================================================================
# Multi-stage Dockerfile for LinkPulse (Node.js App)
# Why multi-stage?
#   Stage 1 (builder): Installs dependencies using full Node + npm tools.
#   Stage 2 (runtime): Copies only what's needed into a tiny, secure Distroless
#                      image (no shell, no package manager, smaller attack surface).
# Build: docker build -t <dockerhub-user>/linkpulse:latest .
# =============================================================================

# --- Stage 1: Builder ---
# 'node:24-alpine' is a lightweight Linux image that includes Node.js 24 and npm.
FROM node:24-alpine AS builder

# Sets the working directory inside the image (creates it if it doesn't exist).
WORKDIR /app

# Copy project files into /app.
# Beginner Tip: For faster rebuilds (Docker layer caching), copy package*.json first,
# run 'npm ci --omit=dev', and THEN copy the rest of the code.
COPY . .

# PREVIOUS MISTAKE (kept for reference):
# RUN npm i
# Why it's wrong for Docker/production:
# 1. 'npm i' (npm install) can modify package-lock.json and pull newer patch versions
#    than what you tested locally (breaking reproducibility).
# 2. It also installs devDependencies (linters, test tools, etc.), making the image larger.
#
# FIX: 'npm ci --omit=dev'
# - Performs a clean, strict install directly from package-lock.json (never modifies it).
# - '--omit=dev' skips devDependencies so only production packages are installed.
RUN npm ci --omit=dev

# --- Stage 2: Final Production Image ---
# Distroless contains ONLY the Node.js runtime and your app — no bash, no curl, no npm.
# Smaller image = faster downloads + much smaller security attack surface.
FROM gcr.io/distroless/nodejs24-debian13
WORKDIR /app

# Copy the app code and production node_modules from the 'builder' stage.
COPY --from=builder /app .

# SECURITY BEST PRACTICE:
# By default, containers run as the 'root' user inside the container.
# If an attacker exploits a bug in your Node app, they would have root privileges
# inside the container (and potentially a bigger blast radius if a container escape happens).
# Distroless provides a built-in unprivileged user called 'nonroot'.
USER nonroot

# Documents which port the app listens on (3000).
# Note: EXPOSE does NOT actually publish the port; you still map it in Docker/K8s.
EXPOSE 3000

# Distroless nodejs image already uses 'node' as its ENTRYPOINT,
# so CMD only needs the script filename (array form is preferred).
CMD ["server.js"]
