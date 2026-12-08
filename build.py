"""Compile this CS2 add-on with Node.js and the installed Windows Workshop Tools."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT / "rooms"))
from vpk import SOURCES, pack_resources, sdk_workspace
from compile_field import compile_field


def build(sdk, output):
    spec = json.loads((ROOT / "map.json").read_text("utf8"))
    name = spec["map"]
    if output.exists():
        raise SystemExit(f"Select a new output directory: {output}")
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="vsem-build-", dir=output.parent) as tmp:
        temp = Path(tmp)
        game = sdk_workspace(sdk, temp)
        compiler = game / "game/bin/win64/resourcecompiler.exe"
        alias = "vsem_release_" + name
        src = game / "content/csgo_addons" / alias
        compiled = game / "game/csgo_addons" / alias
        compiled.mkdir(parents=True)
        resources = {p.relative_to(ROOT / "addon").as_posix(): p.read_bytes()
                     for p in (ROOT / "addon").rglob("*") if p.is_file()}
        for notice in (ROOT / "licenses").glob("*.txt"):
            resources["licenses/" + notice.name.lower()] = notice.read_bytes()
        env = dict(os.environ, VSEM_BUILD_DIR=str(temp / "js"),
                   VSEM_HUB_LOCAL_MAP_ROOT="", VSEM_FIELD_CANDIDATES="0")
        subprocess.run(["node", str(ROOT / "build.mjs"), name], env=env, check=True)
        def compile_file(source, relative, result, flags=()):
            target = src / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, target)
            subprocess.run([compiler, "-game", game / "game/csgo", "-addon", alias,
                            "-i", target, "-f", "-nop4", *flags], check=True)
            resources[result] = (compiled / result).read_bytes()
        for source, result in SOURCES.items():
            compile_file(temp / "js" / name / source, source, result)
        compile_file(ROOT / "hammer/vsem_overlay.vmap", "maps/vsem_overlay.vmap",
                     "maps/vsem_overlay.vpk", ("-nolightmap", "-novis"))
        if name == "mirage":
            from compile_room import compile_room
            room = temp / "room"
            files = compile_room(game, None, room, temp / "room-logs")
            resources.update({n: (room / n).read_bytes() for n in files})
        resources.update(compile_field(game, name, temp / "field"))
        package = temp / "package"
        pack_resources(resources, name, package)
        package.rename(output)
    print(f"Built {output / (name + '.vpk')}")


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--sdk", type=Path, required=True, help="Counter-Strike Global Offensive installation directory")
    args.add_argument("--out", type=Path, default=ROOT / "out")
    opts = args.parse_args()
    build(opts.sdk.resolve(), opts.out.resolve())
