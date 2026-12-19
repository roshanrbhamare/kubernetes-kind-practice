From node:alpine3.24 as builder

Workdir /app

Copy ./package.json ./package-lock.json ./
Run npm ci --omit=dev 

From gcr.io/distroless/nodejs24-debian13

Workdir /app

Copy --from=builder /app/node_modules /app/node_modules
Copy package*.json server.js ./

User nonroot

Expose 3001

CMD ["server.js"]