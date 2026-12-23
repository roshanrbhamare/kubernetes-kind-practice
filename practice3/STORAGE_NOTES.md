# Kubernetes Storage & StatefulSets — Beginner + Interview Guide

Everything you need to understand **PV, PVC, StorageClass, AccessModes, Reclaim Policy, and StatefulSets** from zero — with real-life examples, commented YAMLs, and crisp interview answers.

---

## 1. The Problem First (Why Do We Even Need This?)

Imagine you run your **TaskFlow Postgres database** in a normal Pod (no PV/PVC):

1. You open TaskFlow and add 10 tasks. Postgres saves them inside the container at `/var/lib/postgresql/data`.
2. Tomorrow, the Pod crashes and Kubernetes restarts it.
3. Kubernetes creates a **brand-new empty container** from the `postgres` image.
4. You refresh TaskFlow → **all 10 tasks are gone.**

Why? Containers are like **whiteboards**: every time you replace one, it comes back wiped clean.

**Solution:** Put the database folder on an **external hard drive** outside the container. When the container crashes and restarts, the new container plugs back into the **same hard drive** → all 10 tasks are still there.

---

## 2. The 5 Core Words (Simple Analogy)

Think of Kubernetes storage like **USB drives and laptops**:

| Term | Real-Life Analogy | Simple Meaning | Belongs to a Namespace? |
| :--- | :--- | :--- | :--- |
| **Worker Node** | A laptop (has many USB ports) | A server/VM (or Kind worker container) running Pods | No (infrastructure) |
| **PV (PersistentVolume)** | 1 physical USB drive / cloud disk | The actual storage space registered in the cluster | **No** (cluster-wide) |
| **PVC (PersistentVolumeClaim)** | A slip saying "Give me a 1 GB USB drive" | A Pod's request for storage | **Yes** (same namespace as Pod) |
| **StorageClass** | Vending machine that makes USB drives on demand | Auto-creates PVs when someone creates a PVC | **No** (cluster-wide) |
| **`volumeMounts`** | Plugging the USB drive into `D:\` on the laptop | Folder path inside the container where the disk appears | Inside Pod YAML |

### Remember these 3 golden rules
1. **1 PV ↔ 1 PVC** (strictly one-to-one). Two PVCs can **never** share one PV.
2. **1 Node can mount many PVs** at the same time (just like 1 laptop has many USB ports).
3. **PV is NOT attached to a node just because you created it.** It only attaches to a node when a **Pod** actually starts using its PVC.

---

## 3. Concrete Walkthrough: How PV → PVC → Pod Actually Connects

Suppose your cluster has 2 worker nodes (`worker-1`, `worker-2`). You want storage for **TaskFlow Postgres**.

```
Step 1: Admin creates PV (taskflow-postgres-pv, 1Gi)
        Status: Available
        (Sitting on the shelf. NOT attached to any node yet.)

Step 2: Developer creates PVC (taskflow-postgres-pvc, asks for 1Gi)
        Kubernetes checks:
          - Is PV size >= 1Gi?         Yes (1Gi >= 1Gi)
          - Does accessMode match?     Yes (ReadWriteOnce)
          - Does storageClass match?   Yes (manual)
        Result: PV and PVC link together!
        Status: Bound (1-to-1)

Step 3: Developer creates Postgres Pod referencing that PVC
        Scheduler picks a worker node (say worker-1).
        worker-1 attaches the disk and mounts it inside the container
        at /var/lib/postgresql/data.

Step 4: You add task "Learn K8s"
        Postgres writes it to /var/lib/postgresql/data → really written
        onto the external disk!

Step 5: You delete the Postgres Pod!
        Deployment creates a NEW Postgres Pod.
        New Pod mounts the SAME PVC → SAME disk → "Learn K8s" is STILL THERE!
```

### Visual diagram

```mermaid
flowchart LR
    A["1. Create PV<br/>(Available)"] --> B["2. Create PVC<br/>(Pending)"]
    B -->|Size + AccessMode +<br/>StorageClass match| C["3. Bound<br/>(1-to-1 link)"]
    C --> D["4. Pod starts on<br/>Worker Node"]
    D -->|Node attaches disk| E["5. Container sees<br/>/var/lib/postgresql/data"]
    E -->|PVC deleted| F["6. Released<br/>(Reclaim Policy runs)"]
```

### Status meanings (what `kubectl get pv` / `kubectl get pvc` shows)

| Status | Plain-English Meaning |
| :--- | :--- |
| `Available` | PV is free on the shelf. No PVC has claimed it yet. |
| `Pending` | PVC is waiting — either no matching PV exists, or waiting for a Pod (`WaitForFirstConsumer`). |
| `Bound` | Success! PVC is connected 1-to-1 to a PV. |
| `Released` | The PVC was deleted, but the PV still has old data inside. Nobody else can claim it until admin cleans/deletes it. |
| `Failed` | K8s tried to clean up the PV automatically and failed. |

---

## 4. Static vs Dynamic Provisioning (Manual vs Automatic)

### Option A: Static Provisioning (Manual — Good for Learning)
You write **two** YAML files:
1. `postgres-pv.yml` (creates the storage)
2. `postgres-pvc.yml` (claims the storage)

**Analogy:** You buy a USB drive, label it, put it on a shelf (`PV`), then write a slip asking for that exact USB drive (`PVC`).

### Option B: Dynamic Provisioning (Automatic — What Companies Actually Use)
You write **only one** YAML file: `postgres-pvc.yml`.
- A `StorageClass` (like `gp3` on AWS, or `standard` built into Kind) sees your PVC.
- It **automatically creates** the real cloud disk AND the `PV` object for you, then binds them.

**Analogy:** You press a button on a vending machine (`StorageClass`) and it instantly builds and hands you a USB drive of the exact size you asked for.

### `volumeBindingMode` (Beginner-friendly example)
Suppose AWS has **Zone A** and **Zone B**.
- **`Immediate`**: You create a PVC → AWS immediately builds the disk in **Zone A**. Later, your Pod gets scheduled in **Zone B** (because Zone A is full). Result: **Pod can't reach its disk!**
- **`WaitForFirstConsumer`**: You create a PVC → K8s says *"Hold on, I'll wait."* When your Pod starts and lands in **Zone B**, K8s creates the disk in **Zone B**. Result: **Always matches!**

---

## 5. Reclaim Policy (What Happens When You Delete the PVC?)

Suppose someone accidentally runs `kubectl delete pvc taskflow-postgres-pvc`. What happens to the **PV and your data**?

| Policy | Real-Life Example | When to Use |
| :--- | :--- | :--- |
| **`Retain`** | You return the reservation slip, and the warehouse **keeps the USB drive locked in a safe** with all your files intact (`Released`). Admin decides what to do later. | **Production databases!** Prevents accidental data loss. |
| **`Delete`** | You return the reservation slip, and the warehouse **throws the USB drive in the shredder** (deletes both PV and cloud disk). | Dev/test environments, temp data. (Often the default for dynamic `StorageClass`.) |
| **`Recycle`** | *(Old/deprecated)* Warehouse wipes all files (`rm -rf`) and puts the USB back on the shelf. | Don't use — legacy only. |

---

## 6. Access Modes — Explained With Examples

> **Rule people mix up in interviews:** Access modes are **per Worker Node**, NOT per Pod!

### 1. `ReadWriteOnce` (`RWO`) — "1 laptop at a time"
- **Only 1 worker node** can mount this disk read/write at the same time.
- **Example A (works):** Pod 1 and Pod 2 both land on **`worker-1`**. Both can mount the same `RWO` PVC (because only 1 node — `worker-1` — attached the disk).
- **Example B (breaks):** Pod 1 is on **`worker-1`**, Pod 2 lands on **`worker-2`**. Pod 2 gets stuck with **`Multi-Attach error`**!

```
Worker Node 1                 Worker Node 2
┌──────────────────┐          ┌──────────────────┐
│ Pod 1  ──────────┼──┐       │ Pod 2  (STUCK!)  │  ← Multi-Attach error!
└──────────────────┘  │       └──────────────────┘
                 [PV / EBS (RWO)]
```
- **Backed by:** AWS EBS, Google Persistent Disk, Azure Disk, Kind `hostPath`.
- **Used for:** Single databases, `StatefulSet`s.

### 2. `ReadWriteMany` (`RWX`) — "Google Drive / shared folder"
- **Many worker nodes** can mount this disk read/write **at the same time**.
- **Example:** You build an Instagram-like app with 5 backend Pods spread across 3 nodes. All 5 Pods save user profile photos into `/app/uploads`. With **`RWX`** (backed by NFS or AWS EFS), every Pod on every node sees every uploaded photo instantly.
- **Backed by:** NFS, AWS EFS, Azure Files.
- **Used for:** Shared uploads, logs, CMS media, shared configs.

### 3. `ReadOnlyMany` (`ROX`) — "Read-only library"
- Many nodes can mount it at the same time, **nobody can edit it**.
- **Example:** 10 AI Pods across 5 nodes all read the same huge ML model file.

### 4. `ReadWriteOncePod` (`RWOP`) — "Strictly 1 single Pod"
- Newer K8s feature (GA in 1.29). Even on the **same node**, only **1 single Pod** is allowed to mount it.

---

## 7. Common Confusion: "3 Databases on 3 Nodes With 1 PV?"

**Question:** *"If I have 3 different DBs running on 3 different nodes, and I create 1 PV, what happens?"*

**Answer:** It does NOT work.
1. `PV ↔ PVC` is **1-to-1**. So `db-1`'s PVC binds to `pv-1`.
2. `db-2`'s PVC and `db-3`'s PVC stay stuck in **`Pending`** forever (no free PV left!).
3. Even if you somehow forced all 3 DB engines to share one `RWX` folder, they would **overwrite and corrupt each other's files**.

**Correct setup:**
- Node 1: `db-1` → `pvc-1` → `pv-1`
- Node 2: `db-2` → `pvc-2` → `pv-2`
- Node 3: `db-3` → `pvc-3` → `pv-3`

*(Notice how annoying it would be to write 10 PVs and 10 PVCs by hand for 10 DB replicas? That's **why StatefulSets exist**!)*

---

## 8. Line-by-Line Commented YAML for `practice3` (TaskFlow Postgres)

### Manual `PV` + `PVC` (Static Provisioning)

```yaml
# postgres-pv.yml
apiVersion: v1
kind: PersistentVolume
metadata:
  name: taskflow-postgres-pv       # Cluster-wide name (NO namespace here!)
spec:
  capacity:
    storage: 1Gi                   # Disk size offered to the cluster
  accessModes:
    - ReadWriteOnce                # 1 node can mount it read/write
  persistentVolumeReclaimPolicy: Retain  # Keep data safe if PVC is deleted
  storageClassName: manual         # Label so only PVCs asking for "manual" match
  hostPath:
    path: /mnt/data/taskflow-postgres # Real folder on the Kind worker node disk
```

```yaml
# postgres-pvc.yml
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: taskflow-postgres-pvc
  namespace: taskflow              # Must match your Postgres Deployment's namespace!
spec:
  accessModes:
    - ReadWriteOnce                # Must match the PV
  storageClassName: manual         # Must match the PV
  resources:
    requests:
      storage: 1Gi                 # Must be <= PV capacity
```

### Dynamic `PVC` only (What you do in real companies / Kind default)

```yaml
# No PV file needed! Kind's default "standard" StorageClass creates the PV for you.
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: taskflow-postgres-pvc
  namespace: taskflow
spec:
  accessModes:
    - ReadWriteOnce
  resources:
    requests:
      storage: 1Gi
```

### Connecting the PVC to `postgres-deployment.yml`

```yaml
spec:
  replicas: 1                      # 1 replica → RWO works cleanly!
  template:
    spec:
      containers:
      - name: postgres
        image: postgres:16-alpine  # Pin 16 (PG18 changed /var/lib/postgresql layout)
        volumeMounts:
        - name: postgres-storage   # Must match volumes[].name below
          mountPath: /var/lib/postgresql/data  # Where Postgres stores tables/rows
      volumes:
      - name: postgres-storage     # Internal nickname for this Pod
        persistentVolumeClaim:
          claimName: taskflow-postgres-pvc # Must match PVC metadata.name
```

---

## 9. Deployment vs StatefulSet (With Real Example!)

**First, clear up the #1 myth:**
StatefulSet does **NOT** replace PVCs. StatefulSet **creates and manages PVCs automatically** for each Pod!

### Real-life example: Scaling Postgres from 1 Pod → 3 Pods

**If you try scaling a `Deployment` to `replicas: 3`:**
- Pod names are random: `postgres-7f8a2-xk1p`, `postgres-7f8a2-mn9q`, `postgres-7f8a2-tz4b`.
- All 3 Pods try to share the **exact same** `taskflow-postgres-pvc`!
- Result: Pods on other nodes fail with **`Multi-Attach error`**, and Pods on the same node corrupt the DB.

**If you use a `StatefulSet` with `replicas: 3`:**
- Kubernetes creates **3 separate Pods with permanent names** and **3 separate PVCs**:
  - `postgres-0` ↔ `data-postgres-0` (say Primary DB)
  - `postgres-1` ↔ `data-postgres-1` (Replica 1)
  - `postgres-2` ↔ `data-postgres-2` (Replica 2)
- Starts **in order**: `postgres-0` must be Ready before `postgres-1` starts, then `postgres-2`.
- Stops **in reverse order**: `postgres-2` → `postgres-1` → `postgres-0`.
- If `postgres-1` dies, K8s creates a new **`postgres-1`** (same name!) and plugs it back into **`data-postgres-1`** (same disk!).

### Quick Comparison Table

| Feature | Deployment | StatefulSet |
| :--- | :--- | :--- |
| **Example app** | Frontend, REST API, **1-replica DB** | **Multi-replica DB**, Kafka, Redis cluster, Elasticsearch |
| **Pod names** | Random (`api-6d4b9f-p9x2`) | Ordered (`db-0`, `db-1`, `db-2`) |
| **Storage** | All Pods share **1 PVC** | Auto-creates **1 PVC per Pod** (`volumeClaimTemplates`) |
| **DNS per Pod** | No (only shared Service IP) | Yes, via **Headless Service** (`db-0.db-headless.ns.svc.cluster.local`) |
| **Start/Stop order** | All at once (parallel) | Sequential (`0 → 1 → 2` up, `2 → 1 → 0` down) |
| **Scale down** | Kills random Pod | Kills highest number first (`db-2`), **keeps its PVC safe!** |

### Minimal StatefulSet YAML (Commented)

```yaml
# Step 1: Headless Service (clusterIP: None)
# Normal Service = 1 shared IP that load-balances traffic randomly.
# Headless Service = NO shared IP; gives each Pod its own direct DNS name!
apiVersion: v1
kind: Service
metadata:
  name: postgres-headless
  namespace: taskflow
spec:
  clusterIP: None                  # ← This single line makes it Headless!
  selector:
    app: postgres
  ports:
  - port: 5432
---
# Step 2: StatefulSet
apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: postgres
  namespace: taskflow
spec:
  serviceName: postgres-headless   # Links to the Headless Service above
  replicas: 3
  selector:
    matchLabels:
      app: postgres
  template:
    metadata:
      labels:
        app: postgres
    spec:
      containers:
      - name: postgres
        image: postgres:16-alpine
        ports:
        - containerPort: 5432
        volumeMounts:
        - name: data               # Must match volumeClaimTemplates[].metadata.name
          mountPath: /var/lib/postgresql/data
  volumeClaimTemplates:            # ← Blueprint! K8s stamps out 1 PVC per Pod:
  - metadata:                      #    data-postgres-0
      name: data                   #    data-postgres-1
    spec:                          #    data-postgres-2
      accessModes: ["ReadWriteOnce"]
      resources:
        requests:
          storage: 1Gi
```

Each Pod automatically gets its own permanent DNS address:
- `postgres-0.postgres-headless.taskflow.svc.cluster.local`
- `postgres-1.postgres-headless.taskflow.svc.cluster.local`
- `postgres-2.postgres-headless.taskflow.svc.cluster.local`

---

## 10. `emptyDir` vs `hostPath` vs `PVC` (Quick Example)

Imagine you wrote a file `/data/hello.txt`:

| Type | Container restarts inside same Pod? | You delete the Pod & new Pod starts? | The whole Worker Node dies? | Real-world use |
| :--- | :--- | :--- | :--- | :--- |
| **`emptyDir`** | File is still there | **File is GONE** | **File is GONE** | Temp cache, sharing files between 2 containers in the same Pod |
| **`hostPath`** | File is still there | File is there (only if new Pod lands on *same* node) | **File is GONE** | Local Kind testing, reading node logs (DaemonSet) |
| **`PVC` (Cloud disk)** | File is still there | **File is still there** | **File is still there** | Real production databases & persistent apps |

---

## 11. Top Interview Questions & Crisp Answers

**Q1: What is the difference between PV and PVC?**
> PV is the actual storage resource (cluster-wide, no namespace). PVC is a namespaced claim requesting storage. Pods only reference PVCs, so developers don't depend on cloud-specific disk configs.

**Q2: When do you use Deployment + PVC vs StatefulSet?**
> Both use PVCs. Use **Deployment + standalone PVC** for a single-replica DB (`RWO`) or shared files across Pods (`RWX`, e.g., user uploads). Use **StatefulSet + `volumeClaimTemplates`** for multi-replica stateful systems (Postgres/MySQL cluster, Kafka, Redis cluster) where each Pod needs its own dedicated disk, stable name (`db-0`, `db-1`), stable DNS, and ordered startup/shutdown.

**Q3: Is `ReadWriteOnce` (`RWO`) per Pod or per Node?**
> Per **node**. Multiple Pods on the *same* node can mount the same `RWO` PVC, but a Pod on a *different* node gets a `Multi-Attach error`. For strict single-Pod access, K8s provides `ReadWriteOncePod` (`RWOP`).

**Q4: Why would a PVC stay stuck in `Pending`?**
> 1. No PV matches the requested **size**, **accessMode**, or **storageClassName**.
> 2. StorageClass uses `WaitForFirstConsumer` and no Pod is using the PVC yet.
> 3. Dynamic provisioner / CSI driver error (check `kubectl describe pvc <name>` → Events).

**Q5: Can 3 different DBs on 3 nodes share 1 PV?**
> No. PV ↔ PVC binding is strictly **1-to-1**. You need 3 PVs + 3 PVCs. Even with `RWX`, multiple DB engines can't safely write to the same raw folder without corrupting data.

**Q6: If you scale down a StatefulSet from 3 to 1, what happens to the PVCs?**
> K8s deletes `postgres-2` and `postgres-1` (highest ordinal first), **but keeps `data-postgres-2` and `data-postgres-1` PVCs** so data isn't lost. When you scale back up to 3, the recreated Pods re-attach their exact original disks.

**Q7: What is a Headless Service and why does StatefulSet need it?**
> A Service with `clusterIP: None`. Instead of giving one shared load-balanced IP, DNS returns each Pod's individual IP, giving every StatefulSet Pod a permanent DNS name (`postgres-0.postgres-headless...`).

**Q8: What happens when a Pod using AWS EBS (`RWO`) dies and moves to Node 2?**
> K8s detaches the EBS volume from Node 1 and re-attaches it to Node 2 (same Availability Zone) before starting the Pod. With `hostPath`, this fails because the folder only exists on Node 1.

**Q9: Why is a PVC stuck in `Terminating` when I try to delete it?**
> **Storage Object in Use Protection** (`kubernetes.io/pvc-protection` finalizer). K8s blocks deleting a PVC while any Pod is still mounting it. Delete the Pod first, then the PVC deletes cleanly.

**Q10: Difference between `Retain` and `Delete` reclaim policy?**
> `Delete` removes both PV and underlying cloud disk when PVC is deleted (default for dynamic provisioning). `Retain` puts the PV in `Released` state and preserves all data for manual recovery — always use `Retain` for critical production databases.

**Q11: Why do we pin `postgres:16-alpine` instead of `postgres:latest`?**
> Postgres 18+ changed the default data directory/mount path behavior (`/var/lib/postgresql`). Pinning `postgres:16-alpine` keeps the standard `/var/lib/postgresql/data` mount path working cleanly.

---

## 12. Hands-On Debug & Proof Commands (`practice3`)

```bash
# View PVs, PVCs, and StorageClasses
kubectl get pv
kubectl get pvc -n taskflow
kubectl get sc

# Always read the Events section at the bottom when stuck!
kubectl describe pvc taskflow-postgres-pvc -n taskflow
kubectl describe pod -n taskflow -l app=postgres-dep

# Prove your data survives Pod death in practice3:
# 1. Open TaskFlow and create a task ("Test persistence")
# 2. Delete the Postgres Pod:
kubectl delete pod -n taskflow -l app=postgres-dep
# 3. Wait for the new Postgres Pod to become Running:
kubectl get pods -n taskflow -w
# 4. Refresh TaskFlow → "Test persistence" is still there!
```
