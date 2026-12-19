#!/usr/bin/env python3
"""Download champion OBJ models and PNG textures from CommunityDragon.

For every playable champion the script reads the skin data
(data/characters/<champion>/skins/skinN.bin.json) to find the skin's mesh and
textures, then downloads only:

  * the OBJ models CommunityDragon converts from the mesh, one file per
    submesh (assets/.../<mesh name>/<Submesh>.obj), and
  * every texture the mesh and its materials reference, as PNG.

The OBJ files hold positions, UVs and normals but no material library, so the
script also writes manifest.json, which maps each OBJ to its PNG texture and
marks the submeshes the game hides by default (alternate parts, effects).

Files keep their game paths below <out>/<patch>/. Re-running skips files that
already exist, and manifest.json keeps entries for characters a run does not
cover. Alternate forms and companions are separate characters (gnarbig,
elisespider, nidaleecougar, annietibbers, ...); add them with
--extra-characters. Only the Python standard library is used.

Examples:
  python tools/cdragon_models.py                      # base skin of every champion
  python tools/cdragon_models.py --champions ahri,gnar --extra-characters gnarbig
  python tools/cdragon_models.py --skins all --chromas --workers 4
  python tools/cdragon_models.py --dry-run            # plan only, download nothing
"""

from __future__ import annotations

import argparse
import concurrent.futures as futures
import datetime as dt
import functools
import http.client
import json
import os
import re
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path, PurePosixPath

RAW = "https://raw.communitydragon.org"
USER_AGENT = "cdragon-model-downloader/1.0 (python-urllib)"
GAME_DATA = "plugins/rcp-be-lol-game-data/global/default/v1"
MAX_CHAMPION_ID = 1000  # IDs from 60001 up are mode-specific variants, not champions.
TEXTURE_SUFFIXES = (".tex", ".dds")
RETRYABLE_STATUS = {408, 425, 429, 500, 502, 503, 504}
SAFE_PART = re.compile(r"^[a-z0-9_.{}\-]+$")
WINDOWS_RESERVED = {"con", "prn", "aux", "nul", *(f"com{i}" for i in range(10)), *(f"lpt{i}" for i in range(10))}
DEFAULT_OUT = Path(__file__).resolve().parent.parent / "assets-cache" / "cdragon"


class NotFound(Exception):
    """The requested file does not exist on CommunityDragon."""


# --------------------------------------------------------------------------- HTTP


class Client:
    def __init__(self, retries: int, timeout: float) -> None:
        self.retries = retries
        self.timeout = timeout

    def get(self, url: str) -> bytes:
        for attempt in range(self.retries + 1):
            try:
                request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
                with urllib.request.urlopen(request, timeout=self.timeout) as response:
                    return response.read()
            except urllib.error.HTTPError as error:
                if error.code == 404:
                    raise NotFound(url) from None
                if error.code not in RETRYABLE_STATUS or attempt == self.retries:
                    raise
                delay = _retry_after(error) or 2**attempt
            except (urllib.error.URLError, http.client.HTTPException, TimeoutError, ConnectionError):
                if attempt == self.retries:
                    raise
                delay = 2**attempt
            time.sleep(min(delay, 60))
        raise AssertionError("unreachable")

    def get_json(self, url: str):
        return json.loads(self.get(url).decode("utf-8"))


def _retry_after(error: urllib.error.HTTPError) -> float | None:
    value = error.headers.get("Retry-After") if error.headers else None
    try:
        return float(value) if value else None
    except ValueError:
        return None


# --------------------------------------------------------------------------- paths


def is_safe_part(part: str) -> bool:
    """One path segment that is safe to use as a local file or folder name."""
    lowered = part.lower()
    return (
        lowered not in ("", ".", "..")
        and SAFE_PART.match(lowered) is not None
        and lowered.split(".", 1)[0] not in WINDOWS_RESERVED
    )


def game_path(reference: str) -> str:
    """Normalize an asset path found in game data to a safe lowercase relative path."""
    path = reference.replace("\\", "/").strip().lower().lstrip("/")
    parts = PurePosixPath(path).parts
    if not parts or parts[0] not in ("assets", "data"):
        raise ValueError(f"unexpected game path: {reference!r}")
    if not all(is_safe_part(part) for part in parts):
        raise ValueError(f"unsafe game path: {reference!r}")
    return "/".join(parts)


def local_file_name(name: str) -> str | None:
    """A Windows-safe local name for a file listed by CommunityDragon, keeping its case."""
    if name in ("", ".", "..") or "/" in name or "\\" in name:
        return None
    cleaned = re.sub(r"[^A-Za-z0-9_.{}\-]", "_", name)
    return cleaned if is_safe_part(cleaned) else None


def png_path(texture: str) -> str:
    """CommunityDragon serves .tex/.dds textures as PNG conversions."""
    path = game_path(texture)
    if path.endswith(TEXTURE_SUFFIXES):
        return path.rsplit(".", 1)[0] + ".png"
    return path


# --------------------------------------------------------------------------- game data parsing


def iter_strings(node):
    if isinstance(node, str):
        yield node
    elif isinstance(node, dict):
        for value in node.values():
            yield from iter_strings(value)
    elif isinstance(node, list):
        for value in node:
            yield from iter_strings(value)


def get_key(mapping: dict, name: str):
    """Field names in CommunityDragon JSON vary in case between patches."""
    lowered = name.lower()
    for key, value in mapping.items():
        if key.lower() == lowered:
            return value
    return None


def entries_of_type(document: dict, type_name: str) -> dict:
    return {
        key: value
        for key, value in document.items()
        if isinstance(value, dict) and value.get("__type") == type_name
    }


def is_texture(value) -> bool:
    return isinstance(value, str) and value.lower().endswith(TEXTURE_SUFFIXES)


def material_textures(definition: dict) -> tuple[str | None, set[str]]:
    """Return a material's diffuse texture and every texture it references."""
    diffuse = None
    for sampler in get_key(definition, "samplerValues") or []:
        if not isinstance(sampler, dict):
            continue
        path = get_key(sampler, "texturePath")
        if not is_texture(path):
            continue
        if "diffuse" in str(get_key(sampler, "textureName") or "").lower():
            diffuse = path
            break
        diffuse = diffuse or path
    return diffuse, {text for text in iter_strings(definition) if is_texture(text)}


def data_json_path(object_path: str) -> str:
    """'DATA/Characters/Ahri/Ahri.bin' -> 'data/characters/ahri/ahri.bin.json'."""
    path = object_path.replace("\\", "/").strip().lower()
    if not path.startswith("data/"):
        path = "data/" + path
    if path.endswith(".bin"):
        path = path[: -len(".bin")]
    return game_path(path + ".bin.json")


@dataclass
class Submesh:
    name: str
    obj: str  # local path; differs from 'remote' when the served name is not Windows-safe
    remote: str
    texture: str | None
    hidden: bool


@dataclass
class SkinPlan:
    character: str
    skin: int
    name: str | None = None
    obj_folder: str | None = None
    submeshes: list[Submesh] = field(default_factory=list)
    textures: list[str] = field(default_factory=list)
    folder_textures: list[str] = field(default_factory=list)
    unresolved_materials: list[str] = field(default_factory=list)
    errors: list[str] = field(default_factory=list)


class Planner:
    def __init__(self, client: Client, patch: str) -> None:
        self.client = client
        self.patch = patch

    def url(self, path: str) -> str:
        return f"{RAW}/{self.patch}/game/{urllib.parse.quote(path)}"

    @functools.lru_cache(maxsize=256)
    def linked_materials(self, path: str) -> dict:
        try:
            return entries_of_type(self.client.get_json(self.url(path)), "StaticMaterialDef")
        except (NotFound, ValueError):
            return {}

    @functools.lru_cache(maxsize=2048)
    def list_files(self, folder: str) -> tuple[str, ...]:
        """File names (case kept) directly inside a CommunityDragon folder."""
        try:
            listing = self.client.get_json(f"{RAW}/json/{self.patch}/game/{folder}/")
        except NotFound:
            return ()
        return tuple(
            sorted(
                str(entry.get("name", ""))
                for entry in listing
                if isinstance(entry, dict) and entry.get("type") == "file"
            )
        )

    def plan_skin(self, character: str, skin: int) -> SkinPlan:
        plan = SkinPlan(character, skin)
        try:
            document = self.client.get_json(self.url(f"data/characters/{character}/skins/skin{skin}.bin.json"))
        except NotFound:
            plan.errors.append("skin data not found")
            return plan

        properties = next(iter(entries_of_type(document, "SkinCharacterDataProperties").values()), None)
        if properties is None:
            plan.errors.append("no SkinCharacterDataProperties entry")
            return plan
        plan.name = get_key(properties, "championSkinName")
        mesh_properties = get_key(properties, "skinMeshProperties") or {}

        known = entries_of_type(document, "StaticMaterialDef")
        # Shared "_Multi_" bins are not published and animation bins hold no materials.
        linked = [
            data_json_path(p)
            for p in document.get("__linked") or []
            if isinstance(p, str) and "_multi_" not in p.lower() and "/animations/" not in p.lower()
        ]
        textures: set[str] = set()

        def material(name) -> str | None:
            """Diffuse texture of a material; collects all of its textures on the way."""
            definition = known.get(name)
            for linked_path in linked:
                if definition is not None:
                    break
                definition = self.linked_materials(linked_path).get(name)
            if definition is None:
                if name not in plan.unresolved_materials:
                    plan.unresolved_materials.append(name)
                return None
            diffuse, referenced = material_textures(definition)
            textures.update(referenced)
            return diffuse

        default = get_key(mesh_properties, "texture")
        base_material = get_key(mesh_properties, "material")
        if isinstance(base_material, str) and base_material:
            base_diffuse = material(base_material)
            if not is_texture(default):
                default = base_diffuse
        overrides: dict[str, str | None] = {}
        for override in get_key(mesh_properties, "materialOverride") or []:
            if not isinstance(override, dict) or not isinstance(get_key(override, "submesh"), str):
                continue
            texture = get_key(override, "texture")
            if not is_texture(texture) and isinstance(get_key(override, "material"), str):
                texture = material(get_key(override, "material"))
            overrides[get_key(override, "submesh").lower()] = texture if is_texture(texture) else None
        textures.update(t for t in [default, *overrides.values()] if is_texture(t))

        def local_png(texture) -> str | None:
            if not is_texture(texture):
                return None
            try:
                return png_path(texture)
            except ValueError as error:
                plan.errors.append(str(error))
                return None

        plan.textures = sorted({p for p in map(local_png, textures) if p})

        mesh = get_key(mesh_properties, "simpleSkin")
        if not isinstance(mesh, str) or not mesh:
            plan.errors.append("skin has no mesh")
            return plan
        try:
            mesh_path = game_path(mesh)
        except ValueError as error:
            plan.errors.append(str(error))
            return plan

        # CommunityDragon converts <name>.skn into <name>/<Submesh>.obj next to it.
        plan.obj_folder = mesh_path.rsplit(".", 1)[0]
        hidden = {
            part.lower()
            for part in re.split(r"[\s,]+", str(get_key(mesh_properties, "initialSubmeshToHide") or ""))
            if part
        }
        for name in self.list_files(plan.obj_folder):
            if not name.lower().endswith(".obj"):
                continue
            local_name = local_file_name(name)
            if local_name is None:
                plan.errors.append(f"skipped OBJ with unsupported file name: {name!r}")
                continue
            submesh = name[: -len(".obj")]
            key = submesh.lower()
            texture = overrides[key] if key in overrides else default
            plan.submeshes.append(
                Submesh(
                    submesh,
                    f"{plan.obj_folder}/{local_name}",
                    f"{plan.obj_folder}/{name}",
                    local_png(texture),
                    key in hidden,
                )
            )
        if not plan.submeshes:
            plan.errors.append(f"no OBJ files in {plan.obj_folder}")

        # Some materials live in shared "<Champion>_Multi_Skins_..." bins that CommunityDragon
        # does not publish. Their textures sit next to the mesh, so take that folder's PNGs.
        if plan.unresolved_materials:
            folder = mesh_path.rsplit("/", 1)[0]
            pngs = [
                f"{folder}/{name}"
                for name in self.list_files(folder)
                if name.lower().endswith(".png") and "loadscreen" not in name.lower() and is_safe_part(name)
            ]
            have = {t.lower() for t in plan.textures}
            plan.folder_textures = [p for p in pngs if p.lower() not in have]
            if not pngs:
                plan.errors.append(f"{len(plan.unresolved_materials)} material(s) not published, no textures in {folder}")
        return plan


# --------------------------------------------------------------------------- downloading


def write_atomic(path: Path, payload: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + f".{os.getpid()}.{threading.get_ident()}.part")
    temporary.write_bytes(payload)
    os.replace(temporary, path)


class Downloader:
    def __init__(self, client: Client, planner: Planner, root: Path, force: bool) -> None:
        self.client = client
        self.planner = planner
        self.root = root
        self.force = force
        self.lock = threading.Lock()
        self.done = 0
        self.skipped = 0
        self.bytes = 0
        self.failed: dict[str, str] = {}

    def fetch(self, item: tuple[str, str]) -> bool:
        """Download one (local path, served path) pair. Returns True when the file is present afterwards."""
        path, remote = item
        local = self.root / path
        if not self.force and local.is_file() and local.stat().st_size > 0:
            with self.lock:
                self.skipped += 1
            return True
        try:
            payload = self.client.get(self.planner.url(remote))
        except NotFound:
            with self.lock:
                self.failed[path] = "not found on CommunityDragon"
            return False
        except Exception as error:  # noqa: BLE001 - report and continue with other files
            with self.lock:
                self.failed[path] = f"{type(error).__name__}: {error}"
            return False
        write_atomic(local, payload)
        with self.lock:
            self.done += 1
            self.bytes += len(payload)
        return True


# --------------------------------------------------------------------------- champion selection


def resolve_patch(client: Client, requested: str) -> tuple[str, str | None]:
    """Turn 'latest' into a fixed patch folder such as '16.24' so a run cannot span two patches."""
    try:
        version = client.get_json(f"{RAW}/{requested}/content-metadata.json").get("version")
    except (NotFound, ValueError):
        version = None
    if requested != "latest" or not version:
        return requested, version
    match = re.match(r"^(\d+)\.(\d+)", version)
    if not match:
        return requested, version
    pinned = f"{match.group(1)}.{match.group(2)}"
    try:
        client.get(f"{RAW}/{pinned}/content-metadata.json")
    except NotFound:
        return requested, version
    return pinned, version


def select_champions(summary: list[dict], wanted: list[str]) -> list[dict]:
    champions = [c for c in summary if 0 < int(c.get("id", 0)) < MAX_CHAMPION_ID and c.get("alias")]
    champions.sort(key=lambda c: c["alias"].lower())
    if not wanted:
        return champions
    keys = {w.strip().lower() for w in wanted if w.strip()}
    chosen = [
        c
        for c in champions
        if {str(c["id"]), c["alias"].lower(), str(c.get("name", "")).lower()} & keys
    ]
    found = {str(c["id"]) for c in chosen} | {c["alias"].lower() for c in chosen}
    found |= {str(c.get("name", "")).lower() for c in chosen}
    missing = sorted(keys - found)
    if missing:
        raise SystemExit(f"Unknown champion(s): {', '.join(missing)}")
    return chosen


def skin_numbers(client: Client, patch: str, champion: dict, mode: str, chromas: bool) -> list[int]:
    if mode == "base":
        return [0]
    details = client.get_json(f"{RAW}/{patch}/{GAME_DATA}/champions/{champion['id']}.json")
    numbers: set[int] = set()
    for skin in details.get("skins") or []:
        numbers.add(int(skin["id"]) % 1000)
        if chromas:
            numbers.update(int(chroma["id"]) % 1000 for chroma in skin.get("chromas") or [])
    return sorted(numbers) or [0]


def listed_skin_numbers(client: Client, patch: str, character: str) -> list[int]:
    listing = client.get_json(f"{RAW}/json/{patch}/game/data/characters/{character}/skins/")
    numbers = {
        int(match.group(1))
        for entry in listing
        if (match := re.fullmatch(r"skin(\d+)\.bin\.json", str(entry.get("name", ""))))
    }
    return sorted(numbers) or [0]


# --------------------------------------------------------------------------- main


def parse_args(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Download champion OBJ models and PNG textures from CommunityDragon.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="Examples:" + __doc__.split("Examples:", 1)[1],
    )
    parser.add_argument("--patch", default="latest", help="patch folder such as 16.24 (default: latest, pinned at start)")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT, help=f"output root (default: {DEFAULT_OUT})")
    parser.add_argument("--champions", default="", help="comma-separated aliases, names or IDs (default: all)")
    parser.add_argument(
        "--extra-characters",
        default="",
        help="comma-separated character folders to add, such as gnarbig,elisespider,annietibbers",
    )
    parser.add_argument("--skins", choices=("base", "all"), default="base", help="base skin only, or every released skin")
    parser.add_argument("--chromas", action="store_true", help="with --skins all, also include chromas")
    parser.add_argument("--workers", type=int, default=6, help="parallel requests (default: 6; please stay modest)")
    parser.add_argument("--retries", type=int, default=4, help="retries per request (default: 4)")
    parser.add_argument("--timeout", type=float, default=60.0, help="seconds per request (default: 60)")
    parser.add_argument("--force", action="store_true", help="download again even when files exist")
    parser.add_argument("--dry-run", action="store_true", help="read skin data and report the plan without saving anything")
    args = parser.parse_args(argv)
    if not 1 <= args.workers <= 16:
        parser.error("--workers must be between 1 and 16")
    if args.chromas and args.skins != "all":
        parser.error("--chromas requires --skins all")
    return args


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    client = Client(args.retries, args.timeout)

    patch, version = resolve_patch(client, args.patch)
    root = args.out / patch
    print(f"CommunityDragon patch {patch}" + (f" ({version})" if version else ""))
    print(f"Output: {root}" + (" [dry run]" if args.dry_run else ""))

    summary = client.get_json(f"{RAW}/{patch}/{GAME_DATA}/champion-summary.json")
    wanted = [w for w in args.champions.split(",") if w.strip()]
    champions = select_champions(summary, wanted)
    extras = [e.strip().lower() for e in args.extra_characters.split(",") if e.strip()]
    invalid = [e for e in extras if not is_safe_part(e)]
    if invalid:
        raise SystemExit(f"Invalid character folder name(s): {', '.join(invalid)}")

    targets: list[dict] = [
        {"id": c["id"], "name": c.get("name"), "alias": c["alias"], "folder": c["alias"].lower()} for c in champions
    ]
    known_folders = {t["folder"] for t in targets}
    targets += [{"id": None, "name": None, "alias": None, "folder": e} for e in extras if e not in known_folders]

    planner = Planner(client, patch)
    downloader = Downloader(client, planner, root, args.force)

    def plan_target(target: dict) -> list[SkinPlan]:
        if target["id"] is not None:
            numbers = skin_numbers(client, patch, target, args.skins, args.chromas)
        elif args.skins == "all":
            numbers = listed_skin_numbers(client, patch, target["folder"])
        else:
            numbers = [0]
        return [planner.plan_skin(target["folder"], number) for number in numbers]

    started = time.monotonic()
    plans: dict[str, list[SkinPlan]] = {}
    with futures.ThreadPoolExecutor(args.workers) as pool:
        jobs = {pool.submit(plan_target, target): target for target in targets}
        for index, job in enumerate(futures.as_completed(jobs), 1):
            target = jobs[job]
            try:
                plans[target["folder"]] = job.result()
            except Exception as error:  # noqa: BLE001
                plans[target["folder"]] = []
                print(f"  ! {target['folder']}: {type(error).__name__}: {error}", file=sys.stderr)
                continue
            skins = plans[target["folder"]]
            objs = sum(len(p.submeshes) for p in skins)
            problems = sum(len(p.errors) for p in skins)
            fallbacks = sum(1 for p in skins if p.folder_textures)
            note = f", {problems} issue(s)" if problems else ""
            note += f", {fallbacks} skin(s) use mesh-folder textures" if fallbacks else ""
            print(f"[{index:>3}/{len(targets)}] {target['folder']}: {len(skins)} skin(s), {objs} OBJ{note}")

    all_plans = [plan for skins in plans.values() for plan in skins]
    objs = {s.obj: s.remote for plan in all_plans for s in plan.submeshes}
    pngs = {p: p for plan in all_plans for p in [*plan.textures, *plan.folder_textures]}
    files = sorted({**objs, **pngs}.items())
    print(f"Planned {len(all_plans)} skin(s): {len(objs)} OBJ model(s), {len(pngs)} PNG texture(s).")

    if not args.dry_run:
        with futures.ThreadPoolExecutor(args.workers) as pool:
            for index, _ in enumerate(pool.map(downloader.fetch, files), 1):
                if index % 50 == 0 or index == len(files):
                    print(f"  files {index}/{len(files)}, {downloader.bytes / 2**20:.1f} MiB downloaded")
        manifest = build_manifest(args, patch, version, root, targets, plans, downloader)
        write_atomic(root / "manifest.json", json.dumps(manifest, indent=2, ensure_ascii=False).encode("utf-8"))

    elapsed = time.monotonic() - started
    print(
        f"Done in {elapsed:.0f}s: {downloader.done} downloaded ({downloader.bytes / 2**20:.1f} MiB), "
        f"{downloader.skipped} already present, {len(downloader.failed)} failed."
    )
    for path, reason in sorted(downloader.failed.items())[:20]:
        print(f"  ! {path}: {reason}", file=sys.stderr)
    issues = [(plan.character, plan.skin, e) for plan in all_plans for e in plan.errors]
    for character, skin, issue in issues[:20]:
        print(f"  ? {character} skin{skin}: {issue}", file=sys.stderr)
    if len(issues) > 20:
        print(f"  ? ... {len(issues) - 20} more; see manifest.json", file=sys.stderr)
    return 1 if downloader.failed else 0


def build_manifest(args, patch, version, root, targets, plans, downloader) -> dict:
    """Describe this run's characters and keep entries from earlier runs for other characters."""

    def present(path: str | None) -> bool:
        return bool(path) and (root / path).is_file()

    selection = args.skins + ("+chromas" if args.chromas else "")
    current: dict[str, dict] = {}
    for target in targets:
        skins = []
        for plan in plans.get(target["folder"], []):
            textures = [{"file": t, "present": present(t), "source": "skinData"} for t in plan.textures]
            textures += [{"file": t, "present": present(t), "source": "meshFolder"} for t in plan.folder_textures]
            skins.append(
                {
                    "skin": plan.skin,
                    "name": plan.name,
                    "objFolder": plan.obj_folder,
                    "submeshes": [
                        {
                            "name": s.name,
                            "file": s.obj,
                            "present": present(s.obj),
                            "texture": s.texture,
                            "hiddenByDefault": s.hidden,
                        }
                        for s in plan.submeshes
                    ],
                    "textures": textures,
                    "unresolvedMaterials": plan.unresolved_materials,
                    "errors": plan.errors,
                }
            )
        current[target["folder"]] = {**target, "selection": selection, "skins": skins}

    characters = {
        character["folder"]: refresh_presence(character, root)
        for character in previous_characters(root / "manifest.json", patch)
        if character["folder"] not in current
    }
    characters.update(current)
    return {
        "source": f"{RAW}/{patch}/game/",
        "patch": patch,
        "contentVersion": version,
        "generatedAt": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "notes": [
            "Paths are relative to this folder. 'present' says whether a file was on disk when the "
            "manifest was written.",
            "Each submesh OBJ names the PNG its material uses as 'texture'. A null texture means the "
            "material is defined in a shared bin that CommunityDragon does not publish; the textures "
            "with source 'meshFolder' are the PNGs next to the mesh, which normally include it.",
            "Submeshes with 'hiddenByDefault' are alternate parts or effects the game hides at first.",
            "Each run replaces the entries of the characters it covers and keeps the others.",
        ],
        "lastRunFailed": [{"file": path, "reason": reason} for path, reason in sorted(downloader.failed.items())],
        "characters": [characters[folder] for folder in sorted(characters)],
    }


def previous_characters(path: Path, patch: str) -> list[dict]:
    try:
        manifest = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    if not isinstance(manifest, dict) or manifest.get("patch") != patch:
        return []
    return [c for c in manifest.get("characters") or [] if isinstance(c, dict) and isinstance(c.get("folder"), str)]


def refresh_presence(node, root: Path):
    """Update 'present' flags of an earlier manifest entry to match the disk."""
    if isinstance(node, dict):
        if isinstance(node.get("file"), str) and "present" in node:
            node["present"] = (root / node["file"]).is_file()
        for value in node.values():
            refresh_presence(value, root)
    elif isinstance(node, list):
        for value in node:
            refresh_presence(value, root)
    return node


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        sys.exit(130)
