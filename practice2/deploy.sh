#!/bin/bash

# Stop the script immediately if any command fails
set -e

# Variables (easy to change in one place)
DOCKER_USER="roshaniits"
TAG="v2"
CLUSTER_NAME="devpulse-cluster"
NAMESPACE="devpulse-pr2"

NOTES_IMAGE="$DOCKER_USER/kubprac2devpulsenotes:$TAG"
STATUS_IMAGE="$DOCKER_USER/kubprac2devpulsestatus:$TAG"

# 1. Create Kind cluster (only if it does not already exist)
echo "Step 1: Checking Kind cluster..."
if ! kind get clusters | grep -q "^$CLUSTER_NAME$"; then
  kind create cluster --config cluster.yml --name "$CLUSTER_NAME"
fi

# 2. Build both Docker images
echo "Step 2: Building Docker images..."
docker build -t "$NOTES_IMAGE" ./notes-service
docker build -t "$STATUS_IMAGE" ./status-service

# 3. Push both images to Docker Hub
echo "Step 3: Pushing images to Docker Hub..."
docker push "$NOTES_IMAGE"
docker push "$STATUS_IMAGE"

# 4. Install ingress-nginx controller (if not already installed)
echo "Step 4: Setting up ingress-nginx..."
if ! kubectl get namespace ingress-nginx >/dev/null 2>&1; then
  kubectl apply -f https://raw.githubusercontent.com/kubernetes/ingress-nginx/main/deploy/static/provider/baremetal/deploy.yaml
fi

# Wait until the ingress controller pod is ready
kubectl wait --namespace ingress-nginx \
  --for=condition=ready pod \
  --selector=app.kubernetes.io/component=controller \
  --timeout=120s

# Pin HTTP nodePort to 30080 so it matches hostPort 9091 in cluster.yml
kubectl patch svc ingress-nginx-controller -n ingress-nginx --type='json' \
  -p='[{"op": "replace", "path": "/spec/ports/0/nodePort", "value": 30080}]'

# 5. Apply all Kubernetes YAML files
echo "Step 5: Applying Kubernetes manifests..."
kubectl apply -f k8s/namespace.yml
kubectl apply -f k8s/

# 6. Show running resources
echo "Step 6: Checking deployment status..."
kubectl get all,ingress -n "$NAMESPACE"

echo ""
echo "Done! Open these URLs in your browser:"
echo "  Notes UI:  http://localhost:9091/notes"
echo "  Status UI: http://localhost:9091/status"
