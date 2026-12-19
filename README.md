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
└── practice2/                # Next practice (empty — ready to start)
```

---

## Progress Tracker

| Folder | Topic | Status | Key Takeaways |
| --- | --- | --- | --- |
| `practice0` | Multi-node Kind cluster & bare Pod | Done | Control-plane vs worker nodes, `apiVersion`, `metadata`, `containerPort`, why Deployments are preferred over bare Pods |
| `practice1` | Full-stack app (**LinkPulse**: Node.js + Redis) | Done | Multi-stage Dockerfile, Distroless, `USER nonroot`, Namespaces, Deployments, `ClusterIP` vs `NodePort`, internal K8s DNS, `extraPortMappings` |
| `practice2` | Next topic (TBD) | Not started | Ideas: ConfigMaps/Secrets, Readiness & Liveness Probes, PersistentVolume/StatefulSet for Redis, Ingress |

### Beginner Learning Checklist

- [x] Create a local multi-node cluster with `kind`
- [x] Run a bare `Pod` with `kubectl apply`
- [x] Write a secure multi-stage `Dockerfile` (Distroless + `nonroot`)
- [x] Organize resources inside a custom `Namespace`
- [x] Deploy multiple replicas using a `Deployment`
- [x] Connect two services internally using a `ClusterIP` Service & K8s DNS
- [x] Expose an app locally using `NodePort` + Kind `extraPortMappings`
- [ ] Add `livenessProbe` and `readinessProbe` (using `/health` in `server.js`)
- [ ] Move config/env vars into a `ConfigMap` and passwords into a `Secret`
- [ ] Persist Redis data with a `PersistentVolumeClaim` or `StatefulSet`
- [ ] Set up `resources` (CPU/memory requests & limits)
- [ ] Learn `Ingress` instead of `NodePort`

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
