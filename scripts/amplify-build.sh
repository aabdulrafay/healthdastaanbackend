#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

OUT_DIR="$ROOT_DIR/.amplify-hosting"
COMPUTE_DIR="$OUT_DIR/compute/default"
STATIC_DIR="$OUT_DIR/static"

echo "Cleaning previous Amplify build output..."
rm -rf "$OUT_DIR"
mkdir -p "$COMPUTE_DIR" "$STATIC_DIR"

echo "Generating Prisma client and building NestJS..."
npx prisma generate
npm run build

echo "Assembling Amplify compute bundle..."
cp "$ROOT_DIR/deploy-manifest.json" "$OUT_DIR/deploy-manifest.json"
cp -R "$ROOT_DIR/dist" "$COMPUTE_DIR/dist"
cp "$ROOT_DIR/package.json" "$COMPUTE_DIR/package.json"
if [ -f "$ROOT_DIR/package-lock.json" ]; then
  cp "$ROOT_DIR/package-lock.json" "$COMPUTE_DIR/package-lock.json"
fi
cp -R "$ROOT_DIR/prisma" "$COMPUTE_DIR/prisma"

if [ -d "$ROOT_DIR/public" ]; then
  cp -R "$ROOT_DIR/public" "$COMPUTE_DIR/public"
fi

if [ -f "$ROOT_DIR/docs/03-api/error-codes.json" ]; then
  mkdir -p "$COMPUTE_DIR/docs/03-api"
  cp "$ROOT_DIR/docs/03-api/error-codes.json" "$COMPUTE_DIR/docs/03-api/error-codes.json"
fi

echo "Installing production dependencies in compute bundle..."
(
  cd "$COMPUTE_DIR"
  npm ci --omit=dev --ignore-scripts
  npx prisma generate
)

echo "Amplify build complete: $OUT_DIR"
