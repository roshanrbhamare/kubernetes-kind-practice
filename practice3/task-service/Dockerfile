From node:alpine3.24 as builder

Workdir /app

Copy package*.json ./
Run npm ci --silent

From gcr.io/distroless/nodejs24-debian13

Workdir /app

Copy --from=builder  /app/node_modules ./node_modules
Copy package*.json server.js ./

Expose 4001

User nonroot

CMD ["server.js"]