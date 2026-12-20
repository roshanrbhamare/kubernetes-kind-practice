# Practice 2 Notes (`devpulse`)

## Why `ClusterIP` instead of `NodePort` for App Services?

In **practice1** (`linkpulse`), there was only one app and no Ingress, so the app Service itself used `NodePort: 30080` as the front door.

In **practice2** (`devpulse`), there are multiple services (`notes` and `status`) behind an **Ingress**, so only the `ingress-nginx-controller` Service uses `NodePort: 30080`. The app Services stay internal (`ClusterIP`).

| | **practice1** (`linkpulse-app-service`) | **practice2** (`devpulse-status-service`) |
|---|---|---|
| **Type** | `NodePort` (exposed directly) | `ClusterIP` (default, internal only) |
| **Ingress?** | No — only 1 app | Yes — 2 apps (`notes` & `status`) sharing 1 port |
| **Who owns `nodePort: 30080`?** | `linkpulse-app-service` itself | `ingress-nginx-controller` Service |
| **Flow** | `localhost:9090` → `NodePort:30080` → `app:3000` | `localhost:9091` → `NodePort:30080` (Ingress) → `status-service:80` → `status:3002` |
| **Service `port`** | `3000` (same as app port) | `80` (standard HTTP; forwards to `targetPort: 3002`) |

### Key Takeaways

- Each `ClusterIP` Service gets its own virtual IP and DNS name (`devpulse-notes-service`, `devpulse-status-service`), so both can listen on port `80` without conflict.
- Redis (`devpulse-redis-service`) is internal only and uses port `6379` → `targetPort: 6379`.
- `ingress.yml` routes by path:
  - `/api/notes` → `devpulse-notes-service:80` → Pod `:3001`
  - `/api/status` → `devpulse-status-service:80` → Pod `:3002`
- To make `Ingress` work in kind with `cluster.yml` (`containerPort: 30080` → `hostPort: 9091`), install `ingress-nginx` and pin its controller Service's HTTP `nodePort` to `30080`.
