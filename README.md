# Kubernetes & Kind Practice Journal

A hands-on, beginner-friendly repository to learn **Docker**, **Kubernetes**, and **Kind (Kubernetes in Docker)** by building progressively harder real-world apps — from a single Nginx Pod to a full-stack microservices app with Ingress, Postgres PV/PVC, Redis, ConfigMaps, Secrets, and HPA.

---

## Prerequisites

Install these 3 tools before running any practice:
- **Docker** (running in the background) — [docs.docker.com](https://docs.docker.com/get-docker/)
- **Kind** (runs local multi-node K8s clusters inside Docker) — [kind.sigs.k8s.io](https://kind.sigs.k8s.io/docs/user/quick-start/)
- **`kubectl`** (Kubernetes CLI) — [kubernetes.io/docs/tasks/tools](https://kubernetes.io/docs/tasks/tools/)

---

## Learning Path (Start Here)

| Step | Folder | App / Project | Concepts You Learn | Status |
| :--- | :--- | :--- | :--- | :--- |
| **0** | [`practice0/`](./practice0) | Bare Nginx Pod | Multi-node Kind cluster, control-plane vs worker, `Pod` YAML | Done |
| **1** | [`practice1/`](./practice1) | **LinkPulse** (URL Shortener) | Multi-stage Distroless `Dockerfile`, `USER nonroot`, `Namespace`, `Deployment`, `ClusterIP`, `NodePort`, K8s DNS | Done |
| **2** | [`practice2/`](./practice2) | **DevPulse** (Notes + Status) | Multiple microservices, **`ingress-nginx`**, path-based routing, UI + API on same origin (no CORS), `kubectl scale`, `deploy.sh` | Done |
| **3** | [`practice3/`](./practice3) | **TaskFlow** (Full-Stack Tasks) | **PostgreSQL + Redis**, `ConfigMap` & `Secret`, **`PV` & `PVC`**, `resources`, **`HPA` auto-scaling**, Nginx frontend + Ingress | Done |

### Deep-Dive Notes (Beginner + Interview Ready)
- [practice2/NOTES.md](./practice2/NOTES.md) — Why `ClusterIP` + `Ingress` instead of `NodePort`
- [practice3/README.md](./practice3/README.md) — Full TaskFlow setup, live persistence & HPA tests, errors solved
- [practice3/STORAGE_NOTES.md](./practice3/STORAGE_NOTES.md) — `PV`, `PVC`, `StorageClass`, `AccessModes`, Reclaim Policy, `StatefulSet`
- [practice3/INGRESS_NOTES.md](./practice3/INGRESS_NOTES.md) — `Ingress` vs `Ingress Controller`, Layer 4 vs Layer 7, routing, debugging, Q&A

---

## Repository Structure

```text
kub_practice/
├── README.md                 # Main guide & cheat sheet (you are here)
├── practice0/                # First Kind cluster + bare Nginx Pod
│   ├── cluster.yml
│   └── pod.yml
├── practice1/                # LinkPulse: Node.js + Redis (NodePort)
│   ├── Dockerfile
│   ├── server.js
│   ├── cluster.yml           # localhost:9090 -> NodePort 30080
│   └── k8s/
├── practice2/                # DevPulse: 2 microservices + Redis (Ingress)
│   ├── NOTES.md
│   ├── deploy.sh             # One-command build, push & deploy
│   ├── cluster.yml           # localhost:9091 -> NodePort 30080
│   ├── notes-service/
│   ├── status-service/
│   └── k8s/
└── practice3/                # TaskFlow: Full-stack app (Postgres, Redis, PV/PVC, HPA, Ingress)
    ├── README.md
    ├── STORAGE_NOTES.md
    ├── INGRESS_NOTES.md
    ├── cluster.yml           # localhost:9091 -> NodePort 30080
    ├── frontend/
    ├── task-service/
    ├── analytics-service/
    └── k8s/
```

---

## Quick Run Guide

> **Tip:** Kind clusters share host ports. If `practice2` and `practice3` both use `hostPort: 9091`, delete the old cluster before starting the new one: `kind delete cluster --name <old-name>`.

### `practice0` — Bare Pod
```bash
cd practice0
kind create cluster --config cluster.yml --name p0
kubectl apply -f pod.yml
kubectl get pods -o wide
# Cleanup: kind delete cluster --name p0
```

### `practice1` — LinkPulse (NodePort)
```bash
cd practice1
kind create cluster --config cluster.yml --name linkpulse
kubectl apply -f k8s/namespace.yml
kubectl apply -f k8s/
curl http://localhost:9090/health
# Cleanup: kind delete cluster --name linkpulse
```

### `practice2` — DevPulse (Ingress)
```bash
cd practice2
./deploy.sh
# Open: http://localhost:9091/notes  |  http://localhost:9091/status
# Scale: kubectl scale deployment devpulse-notes-deployment -n devpulse-pr2 --replicas=4
# Cleanup: kind delete cluster --name devpulse-cluster
```

### `practice3` — TaskFlow (Full-Stack + PV/PVC + HPA)
See the full walkthrough, PV/PVC persistence test, and HPA load-testing guide in **[practice3/README.md](./practice3/README.md)**.
```bash
cd practice3
kind create cluster --config cluster.yml --name taskflow-cluster
# Install ingress-nginx (pin nodePort 30080) & metrics-server — see practice3/README.md
kubectl apply -f k8s/namespace.yml
kubectl apply -f k8s/
# Open: http://localhost:9091
# Cleanup: kind delete cluster --name taskflow-cluster
```

---

## Core Concepts Cheat Sheet

### 1. How Traffic Flows (Single Entry Point with Ingress)

```mermaid
flowchart LR
    Browser["Browser<br/>localhost:9091"] --> Node["Kind Node<br/>(:30080)"]
    Node --> Ing["ingress-nginx<br/>(NodePort: 30080)"]
    Ing -->|"/"| Front["frontend-service<br/>(ClusterIP :80)"]
    Ing -->|"/api/tasks"| Tasks["task-service<br/>(ClusterIP :4001)"]
    Ing -->|"/api/stats"| Stats["analytics-service<br/>(ClusterIP :4002)"]
    Tasks --> DB["postgres-service (:5432)<br/>+ PV / PVC"]
    Tasks --> Cache["redis-service (:6379)"]
```

- **Internal (`ClusterIP`):** Gives ephemeral Pods a stable IP & DNS name inside the cluster (e.g., `taskflow-redis-service`).
- **External (`NodePort`):** Exposes **one** port (`30000–32767`) on the Kind node — fine for 1 app (`practice1`), messy for many.
- **External (`Ingress`):** Layer 7 HTTP/HTTPS front door that owns `nodePort: 30080` and routes requests by URL path or domain to many internal `ClusterIP` Services.

### 2. When to Use Each Resource

| Resource | Purpose | Namespaced? |
| :--- | :--- | :--- |
| **`Namespace`** | Logical folder grouping one app's resources | — |
| **`Deployment`** | Keeps `N` Pod replicas running & handles rolling updates | Yes |
| **`Service`** | Stable virtual IP/DNS + load balancing across Pod labels | Yes |
| **`Ingress`** | HTTP/HTTPS routing rules *(needs an Ingress Controller like `ingress-nginx`)* | Yes |
| **`ConfigMap`** | Non-sensitive config (`DB_NAME`, `DB_USER`, ports) injected via Pod `env:` | Yes |
| **`Secret`** | Sensitive data (`DB_PASSWORD`, `REDIS_PASSWORD`, base64-encoded) | Yes |
| **`PersistentVolume` (PV)** | Actual storage registered in the cluster | **No** |
| **`PersistentVolumeClaim` (PVC)** | A Pod's 1-to-1 claim for storage | Yes |
| **`HPA`** | Auto-scales a Deployment based on CPU/memory *(needs `requests.cpu` + `metrics-server`)* | Yes |

### 3. Dockerfile Best Practices Used Here
- **Multi-stage build:** Install deps in a `builder` stage, copy only `node_modules` + source into `gcr.io/distroless/nodejs24-debian13` (smaller, no shell/npm inside runtime).
- **Reproducible installs:** Use `npm ci --omit=dev` with both `package.json` and `package-lock.json`.
- **Non-root user:** Always run as `USER nonroot` (or `USER 65532`).
- **`.dockerignore`:** Always exclude `node_modules/` and `.git/` from the build context.

---

## Troubleshooting Quick Lookup

| Symptom / Error | Most Likely Cause | Command to Check |
| :--- | :--- | :--- |
| **`503 Service Temporarily Unavailable`** | Ingress works, but Service has **0 ready endpoints** (Pods still `ContainerCreating`, wrong selector, or crashed) | `kubectl get pods,endpoints -n <ns>` |
| **`502 Bad Gateway`** | Ingress found the Service, but the app rejected/dropped the connection (wrong `targetPort` or crash) | `kubectl logs <pod> -n <ns>` |
| **`404 Not Found` (nginx)** | Wrong Ingress `path`, missing `ingressClassName: nginx`, or wrong namespace | `kubectl describe ingress -n <ns>` |
| **`Error` / `CrashLoopBackOff`** | Container crashed on startup; K8s retries with growing backoff (`10s → 20s → 40s ...`) | `kubectl logs <pod> -n <ns> --previous` |
| **PVC stuck in `Pending`** | `storageClassName`, `accessModes`, or `storage` size doesn't match any PV | `kubectl describe pvc <name> -n <ns>` |
| **Connection refused on `localhost:9091`** | `ingress-nginx` not installed or its `nodePort` isn't `30080` | `kubectl get svc -n ingress-nginx` |

> **Golden rule for `valueFrom:`:** Never put a `-` before `configMapKeyRef:` or `secretKeyRef:` — `valueFrom` takes a single object, not a list. And never put `valueFrom:` inside a `Service` port (Services only take plain numbers).

---

## Essential `kind` & `kubectl` Cheat Sheet

```bash
# Kind
kind create cluster --config cluster.yml --name <name>
kind get clusters
kind load docker-image <image:tag> --name <name>
kind delete cluster --name <name>

# Inspect
kubectl get all,pv,pvc,ingress,hpa -n <ns>
kubectl get endpoints -n <ns>                # Verify Service selector matched Pods
kubectl get events -n <ns> --sort-by='.lastTimestamp' | tail -n 20

# Debug & Scale
kubectl describe pod <pod> -n <ns>
kubectl logs <pod> -n <ns> -f
kubectl logs <pod> -n <ns> --previous        # Logs from before a crash
kubectl scale deployment <name> -n <ns> --replicas=4
kubectl top pods -n <ns>                     # CPU/memory (needs metrics-server)
```

---

## Learning Checklist & Next Steps

- [x] Multi-node local cluster with `kind` (`practice0`)
- [x] Secure multi-stage Distroless `Dockerfile` + `nonroot` (`practice1`)
- [x] `Namespace`, `Deployment`, `ClusterIP`, `NodePort`, internal K8s DNS (`practice1`)
- [x] `Ingress` (`ingress-nginx`) & path-based routing across microservices (`practice2`)
- [x] `ConfigMap`, `Secret`, `PV` / `PVC`, `resources`, and `HPA` (`practice3`)
- [ ] Add `readinessProbe` & `livenessProbe` (endpoints already exist at `/health`)
- [ ] Upgrade Postgres Deployment to a `StatefulSet`
- [ ] Package manifests into a **Helm** chart
- [ ] Provision cloud Kubernetes clusters with **Terraform**
