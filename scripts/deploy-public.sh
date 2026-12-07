#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TF_STATE="$ROOT_DIR/terraform/terraform.tfstate"

# Resolve bucket and distribution ID from environment or local Terraform state
read_tf_output() {
  local key="$1"
  python3 -c '
import json, sys
with open(sys.argv[1]) as f:
    data = json.load(f)
val = data.get("outputs", {}).get(sys.argv[2], {}).get("value", "")
print(val)
' "$TF_STATE" "$key"
}

BUCKET="${TLAV_S3_BUCKET:-}"
DIST_ID="${TLAV_CF_DIST_ID:-}"
PUBLIC_URL="${TLAV_PUBLIC_URL:-https://tlav.mgomez.ch}"

if [[ -z "$BUCKET" || -z "$DIST_ID" ]]; then
  if [[ ! -f "$TF_STATE" ]]; then
    echo "Error: $TF_STATE not found and TLAV_S3_BUCKET / TLAV_CF_DIST_ID not set." >&2
    exit 1
  fi
  BUCKET="${BUCKET:-$(read_tf_output s3_bucket)}"
  DIST_ID="${DIST_ID:-$(read_tf_output cloudfront_distribution_id)}"
  PUBLIC_URL="$(read_tf_output public_url)"
fi

if [[ -z "$BUCKET" || -z "$DIST_ID" ]]; then
  echo "Error: Could not resolve s3_bucket or cloudfront_distribution_id from Terraform state." >&2
  exit 1
fi

echo "==> Building production bundle..."
npm --prefix "$ROOT_DIR" run build

echo "==> Syncing assets to s3://$BUCKET..."
# 1. Sync hashed JS/CSS bundles with long immutable cache headers and clean up old bundles
aws s3 sync "$ROOT_DIR/dist/" "s3://$BUCKET/" \
  --delete \
  --exclude "index.html" \
  --exclude "assets/stars.jpg" \
  --exclude "assets/cgj11.flac" \
  --cache-control "public, max-age=31536000, immutable"

# 2. Upload unhashed static media with explicit MIME types and moderate cache headers
if [[ -f "$ROOT_DIR/dist/assets/stars.jpg" ]]; then
  aws s3 cp "$ROOT_DIR/dist/assets/stars.jpg" "s3://$BUCKET/assets/stars.jpg" \
    --content-type "image/jpeg" \
    --cache-control "public, max-age=86400"
fi

if [[ -f "$ROOT_DIR/dist/assets/cgj11.flac" ]]; then
  aws s3 cp "$ROOT_DIR/dist/assets/cgj11.flac" "s3://$BUCKET/assets/cgj11.flac" \
    --content-type "audio/flac" \
    --cache-control "public, max-age=86400"
fi

# 3. Upload index.html with no-cache so browsers and CloudFront pick up updates immediately
aws s3 cp "$ROOT_DIR/dist/index.html" "s3://$BUCKET/index.html" \
  --content-type "text/html; charset=utf-8" \
  --cache-control "public, max-age=0, must-revalidate"

echo "==> Invalidating CloudFront distribution $DIST_ID..."
INV_ID=$(aws cloudfront create-invalidation \
  --distribution-id "$DIST_ID" \
  --paths "/*" \
  --query "Invalidation.Id" \
  --output text)

echo "==> Deployed! Invalidation $INV_ID created."
echo "==> Live URL: $PUBLIC_URL"
