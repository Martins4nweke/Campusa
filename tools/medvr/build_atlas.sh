#!/usr/bin/env bash
# Rebuild the MedVR anatomy atlas from Z-Anatomy.
#   tools/medvr/build_atlas.sh <path to Z-Anatomy Startup.blend> [version, default v1]
# Needs: python with the bpy module (pip install bpy), and node (npx gltfpack).
# Writes client/public/medvr/atlas/<version>/<region>/{<system>.glb,index.json,paths.json}.
# Use a new version folder for every update: phones keep the old files, and the pack's BASE must change.
set -euo pipefail
SRC="$1"; VER="${2:-v1}"
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$(mktemp -d)"
python3 -I "$HERE/za_atlas.py" -- "$SRC" "$OUT"
DEST="$HERE/../../client/public/medvr/atlas/$VER"
for dir in "$OUT"/*/; do
  region="$(basename "$dir")"
  mkdir -p "$DEST/$region"
  cp "$dir/index.json" "$dir/paths.json" "$DEST/$region/"
  for raw in "$dir"/*.raw.glb; do
    npx --yes gltfpack@0.25 -i "$raw" -o "$DEST/$region/$(basename "$raw" .raw.glb).glb" -cc -kn -km -ke
  done
done
echo "Atlas written to $DEST"
