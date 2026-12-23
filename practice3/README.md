# Practice 3 — TaskFlow (Full-Stack Microservices on Kubernetes)

A complete beginner-friendly, interview-ready Kubernetes project featuring **Nginx Frontend**, **Node.js APIs** (`task-service`, `analytics-service`), **PostgreSQL** with **PV/PVC**, **Redis** with password auth, **ConfigMaps & Secrets**, **Ingress**, and **HPA auto-scaling** on **Kind**.

> Deep-dive notes:
> - [STORAGE_NOTES.md](./STORAGE_NOTES.md) — PV, PVC, StorageClass, AccessModes, Reclaim Policy, StatefulSets
> - [INGRESS_NOTES.md](./INGRESS_NOTES.md) — Ingress vs Ingress Controller, Layer 4 vs Layer 7, routing, debugging, Q&A

---

## 1. Architecture

```mermaid
flowchart LR
    Browser["Browser<br/>http://localhost:9091"] --> Node["Kind Node (:30080)"]
    Node --> Ing["ingress-nginx<br/>(NodePort: 30080)"]
    Ing -->|"/"| FrontSvc["frontend-service (:80)"]
    Ing -->|"/api/tasks"| TaskSvc["task-service (:4001)"]
    Ing -->|"/api/stats"| StatsSvc["analytics-service (:4002)"]
    FrontSvc --> FrontPod["frontend Pod (x1)"]
    TaskSvc --> TaskPod["task Pods (x2, HPA 2–6)"]
    StatsSvc --> StatsPod["analytics Pods (x2)"]
    TaskPod -->|"REDIS_HOST :6379"| RedisSvc["taskflow-redis-service (:6379)"]
    StatsPod -->|"REDIS_HOST :6379"| RedisSvc
    RedisSvc --> RedisPod["redis Pod (x1, --requirepass)"]
    TaskPod -->|"DB_HOST :5432"| PgSvc["taskflow-postgres-service (:5432)"]
    StatsPod -->|"DB_HOST :5432"| PgSvc
    PgSvc --> PgPod["postgres Pod (x1)"]
    PgPod --> PVC["postgres-pvc (1Gi, RWO)"]
    PVC --- PV["postgres-pv (/mnt/data/postgres)"]
```

---

## 2. Step-by-Step Setup & Deployment

Run all commands from `practice3/`:

### Step 1: Build & push Docker images
```bash
cd ~/kub_practice/practice3

docker build -t roshaniits/pr3-task-service:v1 ./task-service
docker build -t roshaniits/pr3-analytics-service:v1 ./analytics-service
docker build -t roshaniits/pr3-frontend:v1 ./frontend

docker push roshaniits/pr3-task-service:v1
docker push roshaniits/pr3-analytics-service:v1
docker push roshaniits/pr3-frontend:v1
```

### Step 2: Create the Kind cluster
```bash
kind create cluster --config cluster.yml --name taskflow-cluster
```
> If an older cluster is already using `hostPort: 9091`, delete it first (`kind delete cluster --name <old-name>`).

### Step 3: Install `ingress-nginx` controller & pin NodePort `30080`
*(Remember: `ingress-nginx` is installed **inside each Kind cluster**, not globally on your laptop!)*

```bash
kubectl apply -f https://raw.githubusercontent.com/kubernetes/ingress-nginx/main/deploy/static/provider/baremetal/deploy.yaml

kubectl wait --namespace ingress-nginx \
  --for=condition=ready pod \
  --selector=app.kubernetes.io/component=controller \
  --timeout=120s

kubectl patch svc ingress-nginx-controller -n ingress-nginx --type='json' \
  -p='[{"op": "replace", "path": "/spec/ports/0/nodePort", "value": 30080}]'
```

Verify it's ready:
```bash
kubectl get ingressclass
kubectl get pods,svc -n ingress-nginx   # Look for 80:30080/TCP
```

### Step 4: Install `metrics-server` (required for HPA in Kind)
```bash
kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml

# Needed in Kind so metrics-server accepts self-signed kubelet TLS certs
kubectl patch deployment metrics-server -n kube-system --type='json' \
  -p='[{"op":"add","path":"/spec/template/spec/containers/0/args/-","value":"--kubelet-insecure-tls"}]'
```

### Step 5: Deploy TaskFlow manifests
```bash
kubectl apply -f k8s/namespace.yml
kubectl apply -f k8s/

# Check status of everything
kubectl get all,pv,pvc,ingress,hpa -n taskflow
```

### Step 6: Open in your browser
- **TaskFlow UI:** http://localhost:9091
- **Tasks API:** http://localhost:9091/api/tasks
- **Stats API:** http://localhost:9091/api/stats

---

## 3. Hands-On Tests (Great for Demos & Interviews)

### A. Test PV/PVC Data Persistence
1. Add a few tasks in http://localhost:9091.
2. Delete the Postgres Pod:
   ```bash
   kubectl delete pod -l app=postgres-dep -n taskflow
   ```
3. Wait for the new Pod to be `Running`, then refresh the browser → **all tasks are still there!**

### B. Test HPA Auto-Scaling
**Terminal 1 — watch HPA & Pods:**
```bash
kubectl get hpa -n taskflow -w
# (Optional in another tab)
kubectl get pods -n taskflow -w
```

**Terminal 2 — generate traffic inside the cluster:**
```bash
kubectl run load-generator --rm -i --tty --image=busybox:1.36 -n taskflow -- \
  /bin/sh -c "while true; do wget -q -O- http://task-service:4001/api/tasks > /dev/null; done"
```
- Wait ~30–60s → CPU climbs past `50%` of `100m` request → `REPLICAS` scales up from `2` toward `6`.
- Press `Ctrl + C` to stop traffic → scales back down after ~5 minutes of low CPU.
- Quick CPU snapshot anytime: `kubectl top pods -n taskflow`.

---

## 4. Real Errors & Doubts Solved (Cheat Sheet)

### Runtime Errors
| Error / Status | Plain-English Meaning | How to Check / Fix |
| :--- | :--- | :--- |
| **`503 Service Temporarily Unavailable`** | `ingress-nginx` works and matched the route, but the backend Service has **0 ready endpoints** (Pods still `ContainerCreating` or crashed). | `kubectl get pods,endpoints -n taskflow` |
| **`Error`** | Container started and crashed/exited with a non-zero exit code. | `kubectl logs <pod> -n taskflow --previous` |
| **`CrashLoopBackOff`** | Container keeps crashing, so Kubernetes restarts it with an increasing delay (`10s → 20s → 40s → ...` up to `5 min`). | Fix the root cause shown in `--previous` logs |
| **`502 Bad Gateway`** | Ingress reached the backend, but the container rejected/dropped the connection (wrong `targetPort` or app crashed). | Check `targetPort` matches `containerPort` |
| **`404 Not Found` (nginx)** | No Ingress rule matched the path, or wrong `ingressClassName` / namespace. | `kubectl describe ingress -n taskflow` |
| **`FailedGetResourceMetric` on HPA** | `metrics-server` isn't ready yet or `resources.requests.cpu` is missing. | Wait ~60s after Pods start; check `kubectl top pods -n taskflow` |

### YAML Mistakes Caught While Building `practice3`
| Mistake | Why It Fails | Correct Way |
| :--- | :--- | :--- |
| `valueFrom:` with `-` list items (`- configMapKeyRef:`) | `valueFrom` takes a **single object**, not a list | Remove the `-` under `valueFrom:` |
| `valueFrom:` inside `Service.spec.ports[].port` | Services only accept plain port numbers — `ConfigMap`/`Secret` are for Pods only | Use `port: 6379` / `port: 5432` directly |
| Service `selector: { app: task-deployment }` | Services select **Pod** labels (`template.metadata.labels`), not Deployment metadata labels | Use `selector: { app: task }` |
| `db-user` referenced from `taskflow-secrets` | `db-user` is stored in `taskflow-config` (ConfigMap) | Use `configMapKeyRef` for `db-user` |
| `DB_*` env vars on the `postgres` container | Official `postgres` image ignores `DB_*` and **exits** without `POSTGRES_PASSWORD` | Use `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` |
| Only `REDIS_PASSWORD` env var on Redis container | Redis doesn't read that env var automatically | Add `command: ["sh", "-c", "redis-server --requirepass \"$REDIS_PASSWORD\""]` |
| `ingress.yml` using `frontend:` instead of `backend:` | Kubernetes schema requires `backend:` for every path | Use `backend:` and include `port: { number: 80 }` |
| `ingress.yml` in wrong namespace (`taskflow-namespace`) | Ingress can only route to Services in its own namespace | Use `namespace: taskflow` |

### Key Conceptual Doubts Cleared
- **Why Ingress if Service already gives a stable IP?** Service = internal Pod-to-Pod (Layer 4). Ingress = external user-to-cluster front door (Layer 7, path/host routing, HTTPS).
- **Why can't two Services share `hostPort: 9091 -> nodePort: 30080`?** Only **one** Service can own `nodePort: 30080`. `ingress-nginx` owns it and splits traffic by URL path to all internal `ClusterIP` Services.
- **Is `ingress-nginx` installed on my laptop?** No — it lives **inside each Kind cluster**. Re-install it whenever you recreate a cluster.
- **Why is 1 PV ↔ 1 PVC strictly one-to-one?** A PV is **one whole disk** (not sliced up). A PVC binds the whole PV exclusively.
- **What if a Postgres Pod moves from Worker 1 to Worker 2?** With `hostPath` (no `nodeAffinity`), Worker 2 sees an empty folder. Kind's `standard` (`local-path`) adds `nodeAffinity` to keep the Pod on Worker 1. Production uses cloud/network disks (EBS, PD, NFS).

---

## 5. Handy Debug Commands & Cleanup

```bash
# Inspect Pods, Services, Endpoints, Storage, Ingress, HPA
kubectl get pods,svc,endpoints,pv,pvc,ingress,hpa -n taskflow

# See why a Pod crashed or is stuck
kubectl describe pod <pod-name> -n taskflow
kubectl logs <pod-name> -n taskflow -f
kubectl logs <pod-name> -n taskflow --previous

# Check recent events in chronological order
kubectl get events -n taskflow --sort-by='.lastTimestamp' | tail -n 20

# Check Ingress controller logs
kubectl logs -n ingress-nginx -l app.kubernetes.io/component=controller --tail=50

# Cleanup entire cluster when done
kind delete cluster --name taskflow-cluster
```
