# Kubernetes Ingress — Beginner + Interview Guide

Everything you need to understand **Ingress, Ingress Controller, IngressClass, pathType, host-based vs path-based routing, rewrite-target, TLS, and NodePort vs LoadBalancer vs Ingress** from zero — with real-life examples, TaskFlow YAMLs, and crisp interview answers.

---

## 1. The Problem First (Why Do We Even Need Ingress?)

Imagine your **TaskFlow** app has 3 services:
- `frontend-service` (port `80`)
- `task-service` (port `4001`)
- `analytics-service` (port `4002`)

Without Ingress, how would users reach them from outside the cluster?
- **Option A (`NodePort`):** Open 3 different ports (`30080`, `30081`, `30082`). Ugly URLs, painful firewall rules, and your frontend can't share one domain cleanly (CORS headaches!).
- **Option B (`LoadBalancer`):** Create 3 cloud LoadBalancers (one per service). **Expensive** — on AWS/GCP you pay for every single LoadBalancer!

**Solution:** Use **1 Ingress** as a single smart front door.
- One entry point (`http://taskflow.local` or `http://localhost:9091`).
- Routes traffic to the right internal `ClusterIP` Service based on the **URL path** or **domain name**.
- Handles **HTTPS (TLS)** in one place.

---

## 2. The 4 Core Words (Simple Analogy)

Think of Kubernetes Ingress like a **big office building**:

| Term | Real-Life Analogy | Simple Meaning |
| :--- | :--- | :--- |
| **Ingress** | The **reception directory board** ("HR → Floor 2, Sales → Floor 3") | A YAML object containing routing **rules** only (does nothing by itself!) |
| **Ingress Controller** | The actual **receptionist** who reads the board and directs visitors | A running Pod (like `ingress-nginx`, Traefik, HAProxy) that actually handles HTTP/HTTPS traffic |
| **IngressClass** | Which **reception desk** a rule belongs to (Building A vs Building B) | `ingressClassName: nginx` tells Kubernetes which controller should handle this Ingress |
| **`ClusterIP` Service** | Internal office **room extension** | Private inside the cluster — only the Ingress controller calls it |

### Golden Interview Rule #1
> **Creating an `Ingress` YAML without an `Ingress Controller` does NOTHING.**
> The YAML is just rules on paper — the controller Pod is the software that reads those rules and forwards the packets.

---

## 3. Traffic Flow (TaskFlow Example)

```mermaid
flowchart LR
    Browser["Browser<br/>http://localhost:9091"] --> Node["Kind Node<br/>(containerPort: 30080)"]
    Node --> IngCtrl["ingress-nginx-controller<br/>(NodePort: 30080)"]
    IngCtrl -->|"/api/tasks"| TaskSvc["task-service<br/>(ClusterIP :4001)"]
    IngCtrl -->|"/api/stats"| StatsSvc["analytics-service<br/>(ClusterIP :4002)"]
    IngCtrl -->|"/"| FrontSvc["frontend-service<br/>(ClusterIP :80)"]
    TaskSvc --> TaskPod["task Pods (x2)"]
    StatsSvc --> StatsPod["analytics Pods (x2)"]
    FrontSvc --> FrontPod["frontend Pod (x1)"]
```

Notice:
- **Only `ingress-nginx-controller`** is exposed via `NodePort: 30080` (or `LoadBalancer` in the cloud).
- **All 3 app Services** stay private `ClusterIP`s.
- Because UI and API share the same origin (`localhost:9091`), **no CORS configuration is needed**.

---

## 4. `ClusterIP` vs `NodePort` vs `LoadBalancer` vs `Ingress`

This is one of the **most asked fresher interview questions**:

| | `ClusterIP` | `NodePort` | `LoadBalancer` | `Ingress` |
| :--- | :--- | :--- | :--- | :--- |
| **What is it?** | Internal Service | External Service (port `30000–32767`) | External Service (cloud LB) | HTTP/HTTPS router (L7) |
| **Layer** | Layer 4 (TCP/UDP) | Layer 4 (TCP/UDP) | Layer 4 (TCP/UDP) | **Layer 7 (HTTP/HTTPS)** |
| **Path/Host routing?** | No | No | No | **Yes** (`/api/tasks`, `api.site.com`) |
| **TLS / HTTPS?** | No | No | Basic | **Yes** (SSL termination) |
| **Cost for 10 services** | Free | Free (ugly ports) | 10 paid LBs | **1 LB** for all 10 services |
| **Best for** | DBs, Redis, internal APIs | Local testing (Kind/Minikube) | Single TCP service / Ingress controller | Multiple HTTP microservices |

---

## 5. Types of Ingress Routing (With Examples)

### A. Path-Based Routing (Same domain, different paths)
Used by **TaskFlow** (`practice3/k8s/ingress.yml`):

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: taskflow-ingress
  namespace: taskflow
spec:
  ingressClassName: nginx
  rules:
  - http:
      paths:
      # More specific paths first (nginx matches longest prefix automatically)
      - path: /api/tasks
        pathType: Prefix
        backend:
          service:
            name: task-service
            port:
              number: 4001
      - path: /api/stats
        pathType: Prefix
        backend:
          service:
            name: analytics-service
            port:
              number: 4002
      - path: /
        pathType: Prefix
        backend:
          service:
            name: frontend-service
            port:
              number: 80
```

### B. Host-Based Routing (Different subdomains, same IP)
```yaml
spec:
  ingressClassName: nginx
  rules:
  - host: tasks.taskflow.com
    http:
      paths:
      - path: /
        pathType: Prefix
        backend:
          service:
            name: task-service
            port:
              number: 4001
  - host: stats.taskflow.com
    http:
      paths:
      - path: /
        pathType: Prefix
        backend:
          service:
            name: analytics-service
            port:
              number: 4002
```

### C. `pathType` Explained (Common Trap!)
| `pathType` | Matches `/api/tasks`? | Matches `/api/tasks/5`? | Matches `/api/tasks-v2`? |
| :--- | :--- | :--- | :--- |
| **`Exact`** | Yes | No | No |
| **`Prefix`** | Yes | Yes | No (segment-based!) |
| **`ImplementationSpecific`** | Depends on controller | Depends on controller | Depends on controller |

---

## 6. Annotations & `rewrite-target` (Super Common!)

Sometimes the URL your **user visits** is different from the URL your **Express app listens on**:
- User visits: `http://localhost:9091/tasks/health`
- Express listens on: `GET /health`

Without rewriting, Express receives `/tasks/health` → **404 Not Found!**

With `nginx` annotation:
```yaml
metadata:
  annotations:
    nginx.ingress.kubernetes.io/rewrite-target: /$2
spec:
  rules:
  - http:
      paths:
      - path: /tasks(/|$)(.*)
        pathType: ImplementationSpecific
        backend:
          service:
            name: task-service
            port:
              number: 4001
```
- **In TaskFlow**, we do **NOT** need `rewrite-target` because Express already defines `/api/tasks` and `/api/stats` directly!

### Adding HTTPS (TLS Termination)
```yaml
spec:
  ingressClassName: nginx
  tls:
  - hosts:
    - taskflow.com
    secretName: taskflow-tls   # K8s TLS Secret (cert + key)
```
The Ingress controller decrypts HTTPS at the front door and talks plain HTTP to your internal `ClusterIP` Services (usually automated in prod with **cert-manager** + Let's Encrypt).

---

## 7. Common Beginner Bugs (and How to Debug Them)

| Symptom | Most Likely Cause | Command to Check |
| :--- | :--- | :--- |
| **Connection refused on `localhost:9091`** | `ingress-nginx` NodePort doesn't match `cluster.yml` (`30080`) | `kubectl get svc -n ingress-nginx` |
| **404 Not Found (nginx page)** | Wrong `path`, missing `ingressClassName: nginx`, or Ingress in wrong namespace | `kubectl describe ingress -n taskflow` |
| **502 Bad Gateway** | Ingress found the Service, but the Pod isn't listening on `targetPort` or crashed | `kubectl get pods -n taskflow` & `kubectl logs <pod>` |
| **503 Service Unavailable** | Service `selector` didn't match Pod labels → **0 endpoints**! | `kubectl get endpoints -n taskflow` |
| **ADDRESS column is `<pending>`** | Normal in Kind without MetalLB — use `localhost:9091` instead | `kubectl get ingress -n taskflow` |

### Handy Debug Commands
```bash
kubectl get ingressclass                    # Check installed controllers
kubectl get ingress -n taskflow             # List Ingress rules
kubectl describe ingress taskflow-ingress -n taskflow
kubectl get endpoints -n taskflow           # Verify Services actually point to Pods
kubectl logs -n ingress-nginx -l app.kubernetes.io/component=controller --tail=50
```

---

## 8. Common Doubts Cleared (Beginner Questions)

### Doubt 1: *"Service already gives a permanent IP to Pods so they can talk. Then why do we need Ingress?"*
- **Service** solves **internal Pod-to-Pod** communication at **Layer 4** (only knows IP + port). A `ClusterIP` is private — outside browsers cannot reach it, and a Service cannot inspect URL paths (`/api/tasks`) or domain names (`api.taskflow.com`).
- **Ingress** solves **external user-to-cluster** communication at **Layer 7** (HTTP/HTTPS) — one entry point that routes traffic to many internal Services by path/host and handles TLS.

### Doubt 2: *"But with `port-forward` or `NodePort`, users can already access a Service — why not just use that?"*
- **`kubectl port-forward`** is only a temporary debug tunnel from your laptop. Close your terminal and it dies.
- **`NodePort`** works fine for **1 app** (like `practice1`), but breaks down with multiple microservices:
  - Users would need **3 different ports** (`30080`, `30081`, `30082`).
  - Relative frontend API calls (`fetch('/api/tasks')`) break because they hit the frontend's port, not the backend's.
  - Ugly high ports (`30000–32767`) instead of `80`/`443`, no host routing, and no single place for HTTPS certificates.

### Doubt 3: *"In Kind `cluster.yml`, we map `hostPort -> containerPort` once. Doesn't that make `hostPort` common for all Services?"*
No — **only ONE Service can own `nodePort: 30080`!** If you try to assign `nodePort: 30080` to a second Service, Kubernetes rejects it:
```text
Invalid value: 30080: provided port is already allocated
```
- **Without Ingress:** `localhost:9090 -> 30080` can feed **only 1 Service**. For 3 services, you'd need 3 separate `extraPortMappings` (`9090 -> 30080`, `9091 -> 30081`, `9092 -> 30082`) and recreate the cluster.
- **With Ingress:** `ingress-nginx-controller` is the **one** Service that owns `nodePort: 30080` (mapped to `localhost:9091`), and it inspects the URL path to split traffic to all 3 internal `ClusterIP` Services (`/`, `/api/tasks`, `/api/stats`).

---

## 9. Quick Interview Q&A (Ready-to-Speak Answers)

**Q1: What is the difference between Ingress and an Ingress Controller?**
> Ingress is just a Kubernetes YAML resource defining HTTP/HTTPS routing rules. An Ingress Controller (like `ingress-nginx` or Traefik) is the actual running Pod that watches those Ingress resources and proxies incoming traffic accordingly. Without a controller, an Ingress does nothing.

**Q2: Why use Ingress instead of multiple `LoadBalancer` or `NodePort` Services?**
> `LoadBalancer` and `NodePort` work at Layer 4 (TCP/UDP) and expose one port or paid cloud LB per service. Ingress works at Layer 7 (HTTP/HTTPS), letting many microservices share **one** external IP/port with path-based routing, host-based routing, and centralized TLS termination.

**Q3: Does Ingress load-balance traffic or scale Pods?**
> Ingress **load-balances** incoming HTTP requests across healthy Pod endpoints (via the Service), but it does **not** scale Pods. To scale Pods, you scale the **Deployment** (manually with `kubectl scale` or automatically with **HPA**), and the Service + Ingress pick up the new Pods automatically.

**Q4: What is the difference between `502`, `503`, and `404` from `ingress-nginx`?**
> - **404:** No Ingress rule matched the request host/path.
> - **502:** Ingress reached the backend, but the container rejected/dropped the connection (wrong port or app crashed).
> - **503:** Service has **no ready Pods/endpoints** (wrong label selector or Pods failing readiness probe).

**Q5: Can an Ingress route to a Service in a different namespace?**
> No, directly — an Ingress only points to Services in its **own namespace**. You either place an Ingress in each namespace (controllers merge rules across namespaces) or use an `ExternalName` Service.

**Q6: How does Kubernetes know which Ingress Controller should handle an Ingress?**
> Through `spec.ingressClassName` (e.g., `nginx`), which matches an `IngressClass` resource installed by the controller.

---

## 10. Hands-On Setup in Kind (What to Install & Run)

You do **not** need to install any separate desktop software for Ingress — just run `kubectl apply` on the official `ingress-nginx` manifest!

```bash
# Step 1: Create your Kind cluster (maps localhost:9091 -> NodePort 30080)
kind create cluster --config cluster.yml --name taskflow-cluster

# Step 2: Install the ingress-nginx controller (downloads YAML from GitHub and deploys it)
kubectl apply -f https://raw.githubusercontent.com/kubernetes/ingress-nginx/main/deploy/static/provider/baremetal/deploy.yaml

# Step 3: Wait until the controller Pod is Ready
kubectl wait --namespace ingress-nginx \
  --for=condition=ready pod \
  --selector=app.kubernetes.io/component=controller \
  --timeout=120s

# Step 4: Pin ingress-nginx's HTTP NodePort to 30080 (must match cluster.yml!)
kubectl patch svc ingress-nginx-controller -n ingress-nginx --type='json' \
  -p='[{"op": "replace", "path": "/spec/ports/0/nodePort", "value": 30080}]'

# Step 5: Verify the controller and IngressClass are ready
kubectl get ingressclass
kubectl get svc ingress-nginx-controller -n ingress-nginx   # Look for 80:30080/TCP

# Step 6: Apply your app manifests (including ingress.yml)
kubectl apply -f k8s/
kubectl get ingress -n taskflow

# Step 7: Open in your browser
#   http://localhost:9091/
#   http://localhost:9091/api/tasks
#   http://localhost:9091/api/stats
```

### Bonus: What about the official Kind `ingress-nginx` URL?
You may also see this URL online:
```bash
https://raw.githubusercontent.com/kubernetes/ingress-nginx/main/deploy/static/provider/kind/deploy.yaml
```
- The **`kind/`** manifest expects `node-labels: "ingress-ready=true"` and `hostPort: 80/443` in `cluster.yml`.
- The **`baremetal/`** manifest (above) works with our `cluster.yml` (`containerPort: 30080 -> hostPort: 9091`) by patching its `NodePort` to `30080`.

