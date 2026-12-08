"""Compile the editable Mirage room assets using a separate Source 2 SDK directory."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess

from build_room import PALETTE, build


def compile_room(sdk, wrapper, package, logs):
    source = Path(__file__).resolve().parent / "content"
    if wrapper:
        build(wrapper, source)
    name = "vsem_hub_room_probe"
    authoring = sdk / "content/csgo_addons" / name
    target = sdk / "game/csgo_addons" / name
    logs.mkdir(parents=True, exist_ok=True)
    target.mkdir(parents=True, exist_ok=True)
    for tree in ("maps", "materials"):
        shutil.copytree(source / tree, authoring / tree, dirs_exist_ok=True)
    compiler = sdk / "game/bin/win64/resourcecompiler.exe"

    def compile_asset(label, asset, flags=()):
        params = [str(compiler), "-game", str(sdk / "game/csgo"), "-addon", name, "-i", str(asset), "-f", "-nop4", *flags]
        result = subprocess.run(params, capture_output=True, timeout=210, creationflags=subprocess.CREATE_NO_WINDOW)
        raw = result.stdout + result.stderr
        log = logs / (label + ".log")
        log.write_bytes(raw)
        if result.returncode or b"RESOURCE COMPILE ERROR" in raw:
            raise RuntimeError(f"{label} failed. See {log}.")

    compile_asset("materials", authoring / "materials/vsem_hub/*.vmat")
    compile_asset("compile", authoring / "maps/vsem_hub_room.vmap", ("-nolightmap", "-novis"))
    assets = [target / "maps/vsem_hub_room.vpk"]
    # Compiled texture names include a content-dependent suffix.
    for material in sorted(PALETTE):
        assets.append(target / "materials/vsem_hub" / (material + ".vmat_c"))
        textures = list((target / "materials/vsem_hub").glob(material + "_*_*.vtex_c"))
        if len(textures) != 1:
            raise RuntimeError(f"Expected one compiled texture for {material}, found {textures}.")
        assets.extend(textures)
    manifest = {}
    for path in assets:
        rel = path.relative_to(target)
        dest = package / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(path, dest)
        manifest[rel.as_posix()] = hashlib.sha256(dest.read_bytes()).hexdigest()
    (logs / "package-sha256.json").write_text(json.dumps(manifest, indent=2), "utf8")
    return manifest


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("sdk", "package", "logs"):
        parser.add_argument("--" + name, required=True, type=Path)
    parser.add_argument("--wrapper", type=Path, help="Optionally regenerate the authored VMAP before compilation.")
    args = parser.parse_args()
    manifest = compile_room(args.sdk.resolve(), args.wrapper, args.package.resolve(), args.logs.resolve())
    print(f"Compiled {len(manifest)} resources.")
