# Kubernetes & Kind Practice Journal

A hands-on repository documenting my journey learning **Kubernetes**, **Kind (Kubernetes in Docker)**, and **Docker** from scratch. Every practice folder includes detailed beginner-friendly comments inside the YAML/Dockerfile manifests alongside the notes below.

---

## Folder Structure

```text
kub_practice/
├── README.md                 # Progress tracker, notes & cheat sheet (this file)
├── practice0/                # First cluster + bare Nginx Pod
│   ├── cluster.yml           # 1 control-plane + 3 worker nodes
│   └── pod.yml               # Single Nginx Pod
├── practice1/                # LinkPulse: Node.js URL Shortener + Redis
│   ├── Dockerfile            # Multi-stage, Distroless, non-root Node.js image
│   ├── server.js             # Express API talking to Redis
│   ├── cluster.yml           # Kind cluster with extraPortMappings (9090 -> 30080)
│   └── k8s/
│       ├── namespace.yml         # linkpulse namespace
│       ├── redis-deployment.yml  # Redis Deployment (1 replica)
│       ├── redis-service.yml     # ClusterIP Service (redis-svc:6379)
│       ├── app-deployment.yml    # App Deployment (3 replicas)
│       └── app-service.yml       # NodePort Service (3000 -> 30080)
└── practice2/                # DevPulse: 2 microservices + Redis behind Ingress
    ├── cluster.yml           # Kind cluster (localhost:9091 -> NodePort 30080)
    ├── NOTES.md              # NodePort vs ClusterIP + Ingress comparison
    ├── notes-service/        # Express UI (/notes) + Redis API (/api/notes)
    │   ├── Dockerfile
    │   ├── server.js
    │   └── public/index.html
    ├── status-service/       # Express UI (/status) + health API (/api/status)
    │   ├── Dockerfile
    │   ├── server.js
    │   └── public/index.html
    └── k8s/
        ├── namespace.yml         # devpulse-pr2 namespace
        ├── redis-deployment.yml  # Redis (1 replica)
        ├── redis-service.yml     # ClusterIP (devpulse-redis-service:6379)
        ├── notes-deployment.yml  # Notes app (2 replicas)
        ├── notes-service.yml     # ClusterIP (80 -> 3001)
        ├── status-deployment.yml # Status app (1 replica)
        ├── status-service.yml    # ClusterIP (80 -> 3002)
        └── ingress.yml           # Routes /notes, /api/notes, /status, /api/status
└── practice3/                # TaskFlow: Full-stack app (Frontend + 2 APIs + Postgres + Redis)
    ├── README.md             # Setup, architecture, testing & troubleshooting guide
    ├── STORAGE_NOTES.md      # Beginner + interview guide for PV, PVC, StorageClass & StatefulSets
    ├── INGRESS_NOTES.md      # Beginner + interview guide for Ingress & Ingress Controllers
    ├── cluster.yml           # Kind cluster (localhost:9091 -> NodePort 30080)
    ├── frontend/             # Nginx static UI
    ├── task-service/         # Node.js + Express + pg + ioredis (:4001)
    ├── analytics-service/    # Node.js + Express + pg + ioredis (:4002)
    └── k8s/                  # Namespace, ConfigMap, Secret, Deployments, Services, PV/PVC, Ingress, HPA
```

---

## Progress Tracker

| Folder | Topic | Status | Key Takeaways |
| --- | --- | --- | --- |
| `practice0` | Multi-node Kind cluster & bare Pod | Done | Control-plane vs worker nodes, `apiVersion`, `metadata`, `containerPort`, why Deployments are preferred over bare Pods |
| `practice1` | Full-stack app (**LinkPulse**: Node.js + Redis) | Done | Multi-stage Dockerfile, Distroless, `USER nonroot`, Namespaces, Deployments, `ClusterIP` vs `NodePort`, internal K8s DNS, `extraPortMappings` |
| `practice2` | Microservices + **Ingress** (**DevPulse**) | Done | Multi-service architecture behind `ingress-nginx`, `ClusterIP` vs `NodePort` behind Ingress, path-based routing, serving UI + API on same origin (no CORS), scaling Deployments |
| `practice3` | Full-stack **TaskFlow** (Postgres, Redis, PV/PVC, ConfigMap, Secret, HPA, Ingress) | Done | ConfigMaps & Secrets, Redis `--requirepass`, Postgres PV/PVC persistence, resource requests/limits, `HorizontalPodAutoscaler` (`metrics-server`), Nginx frontend + API Ingress routing — see [practice3/README.md](./practice3/README.md) |

### Beginner Learning Checklist

- [x] Create a local multi-node cluster with `kind`
- [x] Run a bare `Pod` with `kubectl apply`
- [x] Write a secure multi-stage `Dockerfile` (Distroless + `nonroot`)
- [x] Organize resources inside a custom `Namespace`
- [x] Deploy multiple replicas using a `Deployment`
- [x] Connect two services internally using a `ClusterIP` Service & K8s DNS
- [x] Expose an app locally using `NodePort` + Kind `extraPortMappings`
- [x] Learn `Ingress` instead of `NodePort`
- [x] Route multiple microservices through one entry port with `ingress-nginx`
- [ ] Add `livenessProbe` and `readinessProbe` (using `/health` or `/api/status`)
- [x] Move config/env vars into a `ConfigMap` and passwords into a `Secret`
- [x] Persist Postgres data with a `PersistentVolume` & `PersistentVolumeClaim`
- [x] Set up `resources` (CPU/memory requests & limits)
- [x] Auto-scale a Deployment with `HorizontalPodAutoscaler` (HPA + `metrics-server`)

---

## Detailed Beginner Notes

### 1. What is Kind (Kubernetes in Docker)?

**Kind** lets you run a real multi-node Kubernetes cluster **on your local machine** by running each Kubernetes "node" as a Docker container.

- **`control-plane` node**: The "brain" of the cluster. It runs the API server (which `kubectl` talks to), the scheduler (decides which node runs which Pod), and controllers (make sure desired state matches actual state).
- **`worker` node**: Runs your actual application Pods. Having multiple workers lets you practice scheduling across nodes.
- **Node image version (`image: kindest/node:vX.Y.Z`)**:
  - You can pin a version (like in `practice0/cluster.yml`).
  - You can also **omit** `image:` (like in `practice1/cluster.yml`) so Kind automatically picks its default compatible version. Avoid very old versions like `v1.16.4`.

#### How `extraPortMappings` Works (Kind)
Because Kind nodes are Docker containers, a `NodePort` inside Kind is **not** automatically reachable from your laptop's browser. You must map it in `cluster.yml`:

```yaml
nodes:
  - role: control-plane
    extraPortMappings:
      - containerPort: 30080   # Matches 'nodePort' in your NodePort Service YAML
        hostPort: 9090         # Port you open on your laptop (http://localhost:9090)
        protocol: TCP
```

> **Important:** `extraPortMappings` is only applied when the cluster is **created**. If you change it later, delete and recreate the cluster.

---

### 2. Core Kubernetes Concepts

#### Pod vs. Deployment
- **Pod**: The smallest unit in Kubernetes (usually 1 container). If a bare Pod dies or its node fails, it does **not** come back.
- **Deployment**: Wraps Pods and guarantees that `replicas` number of Pods are always running. If one crashes, Kubernetes automatically replaces it.
- **Rule of thumb**: Use a bare `Pod` only for quick learning/debugging; use a `Deployment` for real apps.

#### Namespace
- A virtual folder/wall inside a cluster that groups related resources (e.g., `linkpulse`).
- Prevents naming conflicts with other apps and makes cleanup easy:
  ```bash
  kubectl delete namespace linkpulse
  ```
- Always create the `Namespace` **first** before applying other manifests that reference `namespace: linkpulse`.
- **Gotcha:** A Service in the `default` namespace will **not** select Pods in the `linkpulse` namespace.

#### Labels & Selectors (How Everything Connects)
Kubernetes connects objects using matching key-value **labels** — not by resource names!
1. In a `Deployment`: `spec.selector.matchLabels` **must match** `spec.template.metadata.labels`.
2. In a `Service`: `spec.selector` **must match** the Pod's `metadata.labels` (e.g., `app: linkpulse` or `app: redis`).

If even one character doesn't match, the Service will exist but have **0 endpoints** (traffic goes nowhere).

#### Services: `ClusterIP` vs `NodePort`

| Type | Reachable From | Typical Use | Example in Repo |
| --- | --- | --- | --- |
| `ClusterIP` *(default)* | Only **inside** the cluster | Databases, caches, internal APIs | `redis-svc` (`practice1/k8s/redis-service.yml`) |
| `NodePort` | Inside & **outside** via `<node-ip>:<nodePort>` (range `30000–32767`) | Local dev / simple external access | `linkpulse-app-service` (`practice1/k8s/app-service.yml`) |
| `LoadBalancer` | External (usually cloud providers) | Production external traffic | *(not used yet)* |

#### Port Fields Explained (`port` vs `targetPort` vs `nodePort`)

```mermaid
flowchart LR
    Browser["Browser (localhost:9090)"] -->|hostPort 9090| KindNode["Kind Node (containerPort: 30080)"]
    KindNode -->|nodePort: 30080| Svc["app-service (port: 3000)"]
    Svc -->|targetPort: 3000| Pod["LinkPulse Pod (containerPort: 3000)"]
    Pod -->|"REDIS_HOST=redis-svc :6379"| RedisSvc["redis-svc (ClusterIP port: 6379)"]
    RedisSvc -->|targetPort: 6379| RedisPod["Redis Pod (containerPort: 6379)"]
```

- **`nodePort`**: Port opened on the Kind node (`30000–32767`). Must match `extraPortMappings.containerPort` in `cluster.yml`.
- **`port`**: The port of the **Service itself** inside the cluster. Other Pods connect to this port.
- **`targetPort`**: The port your app is actually listening on inside the **Pod/container**.
- **`containerPort`**: Informational port on the Pod spec documenting what the container listens on.

#### Internal DNS & Environment Variables
- When you create a Service named `redis-svc` in namespace `linkpulse`, Kubernetes automatically creates a DNS entry:
  - Short name (same namespace): `redis-svc`
  - Full name (any namespace): `redis-svc.linkpulse.svc.cluster.local`
- In `practice1/k8s/app-deployment.yml`:
  ```yaml
  env:
    - name: PORT
      value: "3000"      # Quote numbers in YAML so K8s treats them as strings
    - name: REDIS_HOST
      value: "redis-svc" # Resolves via K8s DNS to Redis ClusterIP
    - name: REDIS_PORT
      value: "6379"
  ```

---

### 3. Docker Notes (from `practice1/Dockerfile`)

- **Multi-stage builds**:
  - **Stage 1 (`builder`)**: Uses `node:24-alpine` to install dependencies with `npm`.
  - **Stage 2 (runtime)**: Uses `gcr.io/distroless/nodejs24-debian13`, copying only the app and production `node_modules`.
  - **Benefit**: Much smaller image and smaller attack surface (no bash, curl, or package manager inside the final container).
- **`npm ci --omit=dev` instead of `npm i`**:
  - `npm i` can modify `package-lock.json`, pull untested patch versions, and install `devDependencies`.
  - `npm ci --omit=dev` does a strict, reproducible install from `package-lock.json` and skips dev packages.
- **`USER nonroot`**:
  - Containers run as `root` by default. Setting `USER nonroot` limits damage if the app is ever compromised.
- **`EXPOSE 3000`**:
  - Documentation only — it does **not** publish the port. You still map ports via Docker (`-p`) or Kubernetes Services.
- **Layer caching tip**:
  - For faster rebuilds, copy `package*.json` first, run `npm ci --omit=dev`, and *then* copy the rest of the source code.

---

### 4. Common Mistakes I Fixed (Reference)

These are real bugs I caught while building `practice1`:

| File | Mistake | Why It Failed | Fix |
| --- | --- | --- | --- |
| `practice1/cluster.yml` | `image: kindest/node:v1.16.4` | Unnecessary and severely outdated K8s version | Removed `image:` so Kind fetches its default |
| `practice1/Dockerfile` | `RUN npm i` | Non-reproducible, installs `devDependencies` | `RUN npm ci --omit=dev` |
| `practice1/Dockerfile` | No `USER` instruction | App runs as `root` inside the container | Added `USER nonroot` |
| `practice1/k8s/redis-service.yml` | `namespace:linkpulse` | Invalid YAML — missing space after `:` | `namespace: linkpulse` |
| `practice1/k8s/redis-service.yml` | `port: 80` | App connects to `REDIS_PORT=6379`, not `80` | `port: 6379` |
| `practice1/k8s/redis-service.yml` | `name: redis-service` | App uses `REDIS_HOST=redis-svc` | Renamed to `redis-svc` |
| `practice1/k8s/app-service.yml` | Missing `namespace` | Created in `default` instead of `linkpulse` | Added `namespace: linkpulse` |
| `practice1/k8s/app-service.yml` | Missing `type: NodePort` | Defaulted to `ClusterIP` (unreachable outside) | Added `type: NodePort` |
| `practice1/k8s/app-service.yml` | Selector `app.kubernetes.io/name: linkpulse` | Didn't match Pod label `app: linkpulse` | Changed to `app: linkpulse` |
| `practice1/k8s/app-service.yml` | `targetPort: 9376` | Node app listens on `3000`, not `9376` | Changed to `targetPort: 3000` |

---

### 5. `practice2`: Ingress & Multiple Microservices (DevPulse)

In `practice1`, **one** app used `NodePort: 30080` directly.
In `practice2`, **two** apps share **one** entry port through **`ingress-nginx`** — so only the Ingress controller uses `NodePort: 30080`, and every app Service stays internal (`ClusterIP`).

```mermaid
flowchart LR
    Browser["Browser (localhost:9091)"] --> Node["Kind Node (:30080)"]
    Node --> Ing["ingress-nginx (NodePort 30080)"]
    Ing -->|"/notes, /api/notes"| NotesSvc["devpulse-notes-service (:80)"]
    Ing -->|"/status, /api/status"| StatusSvc["devpulse-status-service (:80)"]
    NotesSvc -->|":3001"| NotesPod["notes Pods (x2)"]
    StatusSvc -->|":3002"| StatusPod["status Pod (x1)"]
    NotesPod -->|"REDIS_HOST :6379"| RedisSvc["devpulse-redis-service (:6379)"]
    RedisSvc -->|":6379"| RedisPod["redis Pod (x1)"]
```

**Why this pattern works so well:**
- Both `ClusterIP` Services can use port `80` with **no conflict** — each gets its own virtual IP and DNS name.
- Serving each service's HTML UI from its own `public/index.html` keeps UI and API on the **same origin** (`localhost:9091`), so **no CORS setup is needed**.
- **Scaling is on the Deployment, not the Ingress:** `kubectl scale deployment ... --replicas=N` adds Pods, and both Service and Ingress load-balance automatically.

---

## Runbook: How to Run Each Practice

### `practice0` (Bare Pod)
```bash
cd practice0
kind create cluster --config cluster.yml --name p0
kubectl get nodes
kubectl apply -f pod.yml
kubectl get pods -o wide

# Cleanup
kind delete cluster --name p0
```

### `practice1` (LinkPulse)
```bash
cd practice1

# 1. Create the Kind cluster with port mapping (9090 -> 30080)
kind create cluster --config cluster.yml --name linkpulse

# 2. (Optional) Build & push your own image if you edit server.js
# docker build -t <your-dockerhub-user>/linkpulse:latest .
# docker push <your-dockerhub-user>/linkpulse:latest

# 3. Apply manifests (namespace FIRST)
kubectl apply -f k8s/namespace.yml
kubectl apply -f k8s/

# 4. Verify everything is running
kubectl get all -n linkpulse
kubectl get endpoints -n linkpulse

# 5. Test the API on http://localhost:9090
curl http://localhost:9090/health
curl -X POST http://localhost:9090/shorten \
  -H "Content-Type: application/json" \
  -d '{"url": "https://kubernetes.io"}'
# Then visit http://localhost:9090/<code> and http://localhost:9090/stats/<code>

# Cleanup
kind delete cluster --name linkpulse
```

---

### `practice2` (DevPulse — Ingress)
```bash
cd practice2

# 1. Create the Kind cluster (maps localhost:9091 -> NodePort 30080)
kind create cluster --config cluster.yml --name devpulse-cluster

# 2. Install ingress-nginx controller and wait until ready
kubectl apply -f https://raw.githubusercontent.com/kubernetes/ingress-nginx/main/deploy/static/provider/baremetal/deploy.yaml
kubectl wait --namespace ingress-nginx \
  --for=condition=ready pod \
  --selector=app.kubernetes.io/component=controller \
  --timeout=120s

# 3. Pin ingress-nginx HTTP NodePort to 30080 (matches cluster.yml)
kubectl patch svc ingress-nginx-controller -n ingress-nginx --type='json' \
  -p='[{"op": "replace", "path": "/spec/ports/0/nodePort", "value": 30080}]'

# 4. Deploy all manifests
kubectl apply -f k8s/
kubectl get all,ingress -n devpulse-pr2

# 5. Open in your browser
#   Notes UI:   http://localhost:9091/notes
#   Status UI:  http://localhost:9091/status
#   Notes API:  http://localhost:9091/api/notes
#   Status API: http://localhost:9091/api/status

# 6. Scale a service (Ingress load-balances automatically)
kubectl scale deployment devpulse-notes-deployment -n devpulse-pr2 --replicas=4

# Cleanup
kind delete cluster --name devpulse-cluster
```

---

## Essential Cheat Sheet (`kind` & `kubectl`)

### `kind` Commands
```bash
kind create cluster --config cluster.yml --name <name>  # Create cluster
kind get clusters                                        # List local clusters
kind delete cluster --name <name>                        # Delete cluster
kind load docker-image <image:tag> --name <name>         # Load local image without pushing to Docker Hub
```

### `kubectl` Commands
```bash
# Inspect cluster & resources
kubectl get nodes -o wide
kubectl get namespaces
kubectl get all -n <namespace>
kubectl get pods -n <namespace> -o wide
kubectl get endpoints -n <namespace>          # Great for checking if Service selector matched Pods!

# Apply & delete
kubectl apply -f <file-or-dir>
kubectl delete -f <file-or-dir>

# Debugging (most useful commands when something breaks!)
kubectl describe pod <pod-name> -n <namespace>
kubectl logs <pod-name> -n <namespace> -f
kubectl exec -it <pod-name> -n <namespace> -- sh         # Note: won't work on Distroless images (no shell)
kubectl port-forward svc/<svc-name> 8080:3000 -n <namespace>
```
