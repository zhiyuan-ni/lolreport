#!/usr/bin/env python3
"""Export rigged, animated champion GLB files from a local League of Legends install.

CommunityDragon publishes meshes and textures but no skeletons or animation
clips, so this script reads everything from the game's own WAD archives
(Game/DATA/FINAL/Champions/<Champion>.wad.client):

  * the skin data, which names the mesh, skeleton, per-submesh textures,
    submeshes hidden by default and the animation graph of each skin,
  * the skinned mesh (.skn), skeleton (.skl), every animation clip (.anm) and
    the diffuse texture of every submesh.

lol2gltf turns them into one self-contained GLB per skin with the skeleton,
skin weights, every clip and embedded PNG textures. Clip names come from
CommunityDragon's copy of the same patch; without network access, or when a
clip is not listed there, the clip is named after its path hash. The same
animation graph names the clip the game plays at rest (its Idle1 entry); that
clip comes first in the GLB, so viewers that start on the first clip show it.
If that clip could not be converted, the shortest idle loop by name comes first.

Requirements, kept in the ignored assets-cache/tools folder:
  * a Python environment with cdtb from CommunityDragon's GitHub master
    (cdtb 1.3.0 on PyPI cannot read the 64-bit hashes in 16.21+ bin files),
  * lol2gltf.exe and a .NET runtime (8 or later; run with roll-forward).

Clips that lol2gltf cannot convert are found by bisection, left out and listed
in report.json. Submeshes the game hides by default (alternate parts, effects)
are removed unless --keep-hidden is given. Texture alpha, which League often
uses as a mask, is removed unless --keep-alpha is given; the materials are
opaque, so spec-compliant viewers ignore it anyway. Vertex colors, which hold
shader masks rather than color, are removed unless --keep-vertex-colors is given.
--max-mib keeps the most useful clips (idle, run, dance, attacks, spells, ...)
that fit a size limit.

Examples (run with the environment's Python):
  assets-cache/tools/venv/Scripts/python tools/lol_rig_export.py --champions ahri
  assets-cache/tools/venv/Scripts/python tools/lol_rig_export.py --max-mib 32
  assets-cache/tools/venv/Scripts/python tools/lol_rig_export.py --champions gnar --extra-characters gnarbig
  assets-cache/tools/venv/Scripts/python tools/lol_rig_export.py --dry-run
"""

from __future__ import annotations

import argparse
import concurrent.futures as futures
import datetime as dt
import fnmatch
import io
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cdragon_models import RAW, Client, NotFound, is_safe_part, write_atomic  # noqa: E402

try:
    import cdtb.binfile as cbin
    from cdtb.binfile import BinFile, compute_binhash
    from cdtb.wad import Wad
    from PIL import Image
    from xxhash import xxh64_intdigest
except ImportError:
    sys.exit(
        "cdtb is missing. Run this script with assets-cache/tools/venv/Scripts/python, "
        "or install cdtb from https://github.com/CommunityDragon/CDTB into your environment."
    )
if not hasattr(cbin, "BinHashValue64"):
    sys.exit("This cdtb cannot read 16.21+ bin files. Install it from CommunityDragon's GitHub master.")

REPO = Path(__file__).resolve().parent.parent
TOOLS = REPO / "assets-cache" / "tools"
DEFAULT_GAME = Path(r"C:\Riot Games\League of Legends")
DEFAULT_OUT = REPO / "assets-cache" / "glb"
CLIP_MAGIC = (b"r3d2anmd", b"r3d2canm")
SKN_MAGIC = 0x00112233
# Archives in the Champions folder that are not playable champions (left out unless named).
NOT_CHAMPIONS = {"tftchampion"}
CLIP_PRIORITY = (
    "idle*", "run*", "walk*", "dance*", "attack*", "crit*", "spell*",
    "death*", "recall*", "taunt*", "laugh*", "joke*", "channel*",
)  # fmt: skip
SKIN_PROPERTIES = compute_binhash("SkinCharacterDataProperties")


# --------------------------------------------------------------------------- hashing


class _NoNames:
    """cdtb looks up readable names for every hash; lookups here go by hash, so skip them."""

    def load(self, force=False):
        return {}


def _disable_name_lookup() -> None:
    pending = [cbin.BinHashBase]
    while pending:
        cls = pending.pop()
        cls.hashfile = _NoNames()
        pending.extend(cls.__subclasses__())


_disable_name_lookup()


def path_hash(path: str) -> int:
    """WAD entries and bin path values use xxh64 of the lowercased path."""
    return xxh64_intdigest(path.lower().encode("utf-8"))


def ref_hash(value) -> int | None:
    if isinstance(value, str) and value:
        return path_hash(value)
    if isinstance(value, cbin.BinHashBase):
        return value.h
    return None


def walk_values(node):
    """Every leaf value below a cdtb bin object."""
    if isinstance(node, cbin.BinObjectWithFields):
        for item in node.fields:
            yield from walk_values(item.value)
    elif isinstance(node, cbin.BinList):
        for item in node.values:
            yield from walk_values(item)
    elif isinstance(node, cbin.BinMap):
        for key, item in node.values.items():
            yield from walk_values(key)
            yield from walk_values(item)
    elif isinstance(node, cbin.BinOption):
        yield from walk_values(node.value)
    elif isinstance(node, list):
        for item in node:
            yield from walk_values(item)
    else:
        yield node


# --------------------------------------------------------------------------- game archives


class Archive:
    """The table of contents of one champion WAD; file data is read on demand."""

    def __init__(self, path: Path) -> None:
        stem = path.name.split(".", 1)[0].lower()
        toc = f"data/final/champions/{stem}.wad.subchunktoc"
        self.path = path
        self.wad = Wad(str(path), hashes={path_hash(toc): toc})
        self.entries = {entry.path_hash: entry for entry in self.wad.files}

    def __contains__(self, h: int) -> bool:
        return h in self.entries

    def read(self, hashes) -> dict[int, bytes]:
        found = {}
        with open(self.path, "rb") as handle:
            for h in hashes:
                entry = self.entries.get(h)
                data = self.wad.read_file_data(handle, entry) if entry is not None else None
                if data is not None:
                    found[h] = data
        return found

    def read_one(self, h: int) -> bytes | None:
        return self.read([h]).get(h)


class Game:
    def __init__(self, root: Path) -> None:
        self.champions_dir = root / "Game" / "DATA" / "FINAL" / "Champions"
        if not self.champions_dir.is_dir():
            raise SystemExit(f"No champion archives in {self.champions_dir}; pass --game with the install folder.")
        metadata = root / "Game" / "content-metadata.json"
        self.version = json.loads(metadata.read_text(encoding="utf-8")).get("version", "") if metadata.is_file() else ""
        match = re.match(r"^(\d+)\.(\d+)", self.version)
        self.patch = f"{match.group(1)}.{match.group(2)}" if match else "local"
        # Locale archives look like Ahri.en_US.wad.client; the main one is Ahri.wad.client.
        self.wads = {
            path.name.split(".")[0].lower(): path
            for path in self.champions_dir.glob("*.wad.client")
            if len(path.name.split(".")) == 3
        }
        self._archives: dict[str, Archive] = {}
        self._lock = threading.Lock()

    def archive(self, stem: str) -> Archive:
        with self._lock:
            if stem not in self._archives:
                self._archives[stem] = Archive(self.wads[stem])
            return self._archives[stem]

    def find(self, h: int, prefer: str | None = None) -> Archive | None:
        order = ([prefer] if prefer in self.wads else []) + sorted(s for s in self.wads if s != prefer)
        for stem in order:
            archive = self.archive(stem)
            if h in archive:
                return archive
        return None


# --------------------------------------------------------------------------- skin planning


@dataclass
class SkinJob:
    character: str
    skin: int
    archive: Archive
    mesh_path: str
    skeleton_path: str
    mesh: int
    skeleton: int
    default_texture: int | None
    overrides: dict[str, int | None]
    hidden: set[str]
    clip_hashes: list[int]
    animation_files: list[str]
    notes: list[str] = field(default_factory=list)

    @property
    def key(self) -> str:
        return f"{self.character}_skin{self.skin}"


class BinIndex:
    """Entries of a skin bin plus, on demand, the bins it links to."""

    def __init__(self, archive: Archive, game: Game, character: str, binfile: BinFile) -> None:
        self.archive = archive
        self.game = game
        self.character = character
        self.entries = {entry.path.h: entry for entry in binfile.entries}
        self.pending = [p for p in binfile.linked_files or [] if isinstance(p, str)]

    def resolve(self, link, prefer: str = "") -> object | None:
        h = link.h if isinstance(link, cbin.BinHashBase) else None
        if h is None:
            return None
        self.pending.sort(key=lambda p: prefer not in p.lower())
        while h not in self.entries and self.pending:
            linked = self.pending.pop(0)
            lh = path_hash(linked)
            archive = self.archive if lh in self.archive else self.game.find(lh, self.character)
            data = archive.read_one(lh) if archive else None
            if data is None:
                continue
            try:
                parsed = BinFile(io.BytesIO(data))
            except Exception:  # noqa: BLE001 - an unreadable linked bin only loses what it defines
                continue
            for entry in parsed.entries:
                self.entries.setdefault(entry.path.h, entry)
        return self.entries.get(h)


def diffuse_texture(material) -> int | None:
    first = diffuse = main = None
    for sampler in material.getv("samplerValues") or []:
        if not isinstance(sampler, cbin.BinObjectWithFields):
            continue
        h = ref_hash(sampler.getv("texturePath"))
        if h is None:
            continue
        name = sampler.getv("textureName")
        if isinstance(name, str):
            if "diffuse" in name.lower() and diffuse is None:
                diffuse = h
            if name.lower() == "main_texture":
                main = h
        first = first or h
    # Vex's base shader labels the eye mask as diffuse. Other champions
    # also have a Main_Texture sampler, sometimes for a completely different effect.
    if main is not None and diffuse == path_hash("assets/characters/vex/skins/base/vex_base_eyemask.tex"):
        return main
    return diffuse if diffuse is not None else first


def plan_skin(game: Game, character: str, skin: int) -> SkinJob | None:
    skin_hash = path_hash(f"data/characters/{character}/skins/skin{skin}.bin")
    archive = game.find(skin_hash, character)
    if archive is None:
        return None
    binfile = BinFile(io.BytesIO(archive.read_one(skin_hash)))
    index = BinIndex(archive, game, character, binfile)
    properties = next((e for e in binfile.entries if e.type.h == SKIN_PROPERTIES), None)
    if properties is None:
        raise ValueError("skin data has no SkinCharacterDataProperties entry")
    mesh_properties = properties.getv("skinMeshProperties")
    if not isinstance(mesh_properties, cbin.BinObjectWithFields):
        raise ValueError("skin has no mesh properties")
    mesh_path = mesh_properties.getv("simpleSkin")
    skeleton_path = mesh_properties.getv("skeleton")
    if not isinstance(mesh_path, str) or not isinstance(skeleton_path, str):
        raise ValueError("skin has no mesh or skeleton")

    notes: list[str] = []

    def material_texture(link) -> int | None:
        material = index.resolve(link)
        if material is None:
            notes.append(f"material {link!r} not found")
            return None
        return diffuse_texture(material)

    default = ref_hash(mesh_properties.getv("texture"))
    if mesh_properties.getv("material") is not None:
        base = material_texture(mesh_properties.getv("material"))
        default = default or base
    overrides: dict[str, int | None] = {}
    for override in mesh_properties.getv("materialOverride") or []:
        if not isinstance(override, cbin.BinObjectWithFields) or not isinstance(override.getv("submesh"), str):
            continue
        texture = ref_hash(override.getv("texture"))
        if texture is None and override.getv("material") is not None:
            texture = material_texture(override.getv("material"))
        overrides[override.getv("submesh").lower()] = texture

    hidden_text = mesh_properties.getv("initialSubmeshToHide")
    hidden = {part.lower() for part in re.split(r"[\s,]+", hidden_text or "") if part}

    clip_hashes: list[int] = []
    graph_link = properties.get_path("skinAnimationProperties", "animationGraphData")
    graph = index.resolve(graph_link, prefer="/animations/") if graph_link is not None else None
    if graph is None:
        notes.append("no animation graph")
    else:
        candidates = dict.fromkeys(h for h in map(ref_hash, walk_values(graph)) if h is not None and h in archive)
        clip_hashes = list(candidates)
    animation_files = [p for p in binfile.linked_files or [] if "/animations/" in p.lower()]
    return SkinJob(
        character, skin, archive, mesh_path, skeleton_path, path_hash(mesh_path), path_hash(skeleton_path),
        default, overrides, hidden, clip_hashes, animation_files, notes,
    )  # fmt: skip


# --------------------------------------------------------------------------- clip names


class ClipNames:
    """Readable clip names and the resting clip from CommunityDragon's animation graphs of the same patch."""

    def __init__(self, patch: str, enabled: bool) -> None:
        self.client = Client(retries=2, timeout=30)
        self.patch = patch
        self.enabled = enabled
        self.cache: dict[str, tuple[dict[int, str], list[int]]] = {}
        self.lock = threading.Lock()

    def for_job(self, job: SkinJob) -> dict[int, str]:
        names: dict[int, str] = {}
        for linked in job.animation_files:
            names.update(self._graph(linked)[0])
        return names

    def resting(self, job: SkinJob) -> list[int]:
        """Path hashes of the clips the graph plays at rest, best first."""
        found: list[int] = []
        for linked in job.animation_files:
            found += [h for h in self._graph(linked)[1] if h not in found]
        return found

    def _graph(self, linked: str) -> tuple[dict[int, str], list[int]]:
        if not self.enabled:
            return {}, []
        path = linked.replace("\\", "/").lower()
        path = path[: -len(".bin")] if path.endswith(".bin") else path
        with self.lock:
            if path in self.cache:
                return self.cache[path]
        try:
            document = self.client.get_json(f"{RAW}/{self.patch}/game/{path}.bin.json")
            clips = {s for s in walk_json(document) if isinstance(s, str) and s.lower().endswith(".anm")}
            result = ({path_hash(c): Path(c).stem.lower() for c in clips}, [path_hash(c) for c in resting_clips(document)])
        except (NotFound, OSError, ValueError):
            result = ({}, [])
        with self.lock:
            self.cache[path] = result
        return result


# Clip names that lead into or out of a state rather than loop in it.
TRANSITION = re.compile(r"(^|_)(in\d*|to|into|out|enter|intro|leadin\d*|exit|tra|trans)(_|$)|toidle|2idle|idlein|torun", re.I)


def resting_clips(document: dict, logical: str = "Idle1") -> list[str]:
    """Animation files the graph's Idle1 clip can play, looping idles first.

    Idle1 is a tree of clip references: selectors (random, most likely first), bool
    conditions (the default false branch first), float conditions and parametric clips
    (the first range first), sequences (in order) and parallel clips. Names that
    CommunityDragon could not resolve appear as {fnv1a} hashes.
    """

    def key(name: str) -> int:
        match = re.fullmatch(r"\{([0-9a-f]{8})\}", name)
        return int(match.group(1), 16) if match else compute_binhash(name)

    clips: dict[int, dict] = {}
    for entry in document.values():
        if isinstance(entry, dict) and isinstance(entry.get("mClipDataMap"), dict):
            for name, clip in entry["mClipDataMap"].items():
                if isinstance(clip, dict):
                    clips[key(name)] = clip

    def children(clip: dict) -> list:
        kind = clip.get("__type")
        if kind == "SelectorClipData":
            pairs = sorted(clip.get("mSelectorPairDataList") or [], key=lambda p: -float(p.get("mProbability", 0)))
            return [p.get("mClipName") for p in pairs]
        if kind == "ConditionBoolClipData":
            return [clip.get("mFalseConditionClipName"), clip.get("mTrueConditionClipName")]
        if kind == "ConditionFloatClipData":
            return [p.get("mClipName") for p in clip.get("mConditionFloatPairDataList") or []]
        if kind == "ParametricClipData":
            return [p.get("mClipName") for p in clip.get("mParametricPairDataList") or []]
        if kind in ("SequencerClipData", "ParallelClipData"):
            return list(clip.get("mClipNameList") or [])
        return []

    def paths(name, depth: int, seen: frozenset):
        clip = clips.get(key(name)) if isinstance(name, str) else None
        if clip is None or depth > 12 or id(clip) in seen:
            return
        seen = seen | {id(clip)}
        path = (clip.get("mAnimationResourceData") or {}).get("mAnimationFilePath")
        if isinstance(path, str) and path.lower().endswith(".anm"):
            yield path
        for child in children(clip):
            yield from paths(child, depth + 1, seen)

    ordered = list(dict.fromkeys(paths(logical, 0, frozenset())))
    loops = [p for p in ordered if not TRANSITION.search(Path(p).stem)]
    return loops + [p for p in ordered if p not in loops]


def guess_resting(names: list[str], character: str) -> str | None:
    """Pick an idle loop by name when the animation graph is unavailable."""

    def core(name: str) -> str:
        name = name.lower()
        return name[len(character) + 1 :] if name.startswith(character + "_") else name

    loops = [n for n in names if "idle" in n.lower() and not TRANSITION.search(n)]
    return min(loops, key=lambda n: (not re.fullmatch(r"idle_?\d*", core(n)), len(n), n), default=None)


def walk_json(node):
    if isinstance(node, dict):
        for value in node.values():
            yield from walk_json(value)
    elif isinstance(node, list):
        for value in node:
            yield from walk_json(value)
    else:
        yield node


# --------------------------------------------------------------------------- conversion


def skn_submeshes(data: bytes) -> list[str]:
    magic, major, _minor = struct.unpack_from("<IHH", data)
    if magic != SKN_MAGIC:
        raise ValueError("not a skinned mesh")
    if major == 0:
        return []
    (count,) = struct.unpack_from("<I", data, 8)
    return [data[12 + 80 * i : 12 + 80 * i + 64].split(b"\0", 1)[0].decode("utf-8", "replace") for i in range(count)]


def absolute_skn_indices(data: bytes) -> tuple[bytes, list[str]]:
    """Return the mesh with submesh-relative indices made absolute, plus the submeshes changed.

    Most meshes index the shared vertex buffer directly, which lol2gltf expects. Some
    (K'Sante in 16.24) count from each submesh's first vertex instead; lol2gltf then
    reads indices outside the submesh and fails.
    """
    magic, major, _minor = struct.unpack_from("<IHH", data)
    if magic != SKN_MAGIC or major not in (2, 4):
        return data, []
    (count,) = struct.unpack_from("<I", data, 8)
    submeshes = []
    for i in range(count):
        base = 12 + 80 * i
        name = data[base : base + 64].split(b"\0", 1)[0].decode("utf-8", "replace")
        submeshes.append((name, *struct.unpack_from("<4I", data, base + 64)))
    offset = 12 + 80 * count + (4 if major == 4 else 0)
    index_count, vertex_count = struct.unpack_from("<2I", data, offset)
    offset += 8 + (48 if major == 4 else 0)
    if index_count % 3 or vertex_count > 0xFFFF or offset + 2 * index_count > len(data):
        return data, []

    indices = list(struct.unpack_from(f"<{index_count}H", data, offset))
    rebased = []
    for name, first_vertex, vertices, first_index, count_indices in submeshes:
        if not first_vertex or first_index + count_indices > index_count:
            continue
        part = indices[first_index : first_index + count_indices]
        inside = all(first_vertex <= i < first_vertex + vertices for i in part)
        local = all(i < vertices for i in part)
        if part and not inside and local and first_vertex + vertices <= vertex_count:
            indices[first_index : first_index + count_indices] = [i + first_vertex for i in part]
            rebased.append(name)
    if not rebased:
        return data, []
    patched = bytearray(data)
    struct.pack_into(f"<{index_count}H", patched, offset, *indices)
    return bytes(patched), rebased


def clip_rank(name: str, character: str = "") -> tuple[int, str]:
    """Rank clips for --max-mib; names such as kaisa_idle1 are ranked as idle1."""
    lowered = name.lower()
    if character and lowered.startswith(character + "_"):
        lowered = lowered[len(character) + 1 :]
    for rank, pattern in enumerate(CLIP_PRIORITY):
        if fnmatch.fnmatch(lowered, pattern):
            return rank, lowered
    return len(CLIP_PRIORITY), lowered


def link_or_copy(source: Path, target: Path) -> None:
    try:
        os.link(source, target)
    except OSError:
        shutil.copyfile(source, target)


@dataclass
class Converter:
    exe: Path
    dotnet_root: Path | None
    timeout: float

    def run(self, skn: Path, skl: Path, out: Path, anm_dir: Path | None, materials: list[tuple[str, Path]]) -> str | None:
        """Run lol2gltf; return None on success or the end of its error output."""
        args = [str(self.exe), "skn2gltf", "-m", str(skn), "-s", str(skl), "-g", str(out)]
        if anm_dir is not None:
            args += ["-a", str(anm_dir)]
        if materials:
            args += ["--materials", *(name for name, _ in materials), "--textures", *(str(p) for _, p in materials)]
        env = dict(os.environ, DOTNET_ROLL_FORWARD="Major")
        if self.dotnet_root is not None:
            env["DOTNET_ROOT"] = str(self.dotnet_root)
        try:
            process = subprocess.run(args, capture_output=True, text=True, env=env, timeout=self.timeout)
        except subprocess.TimeoutExpired:
            return "lol2gltf timed out"
        if process.returncode == 0 and out.is_file():
            return None
        lines = (process.stderr or process.stdout or "").strip().splitlines()
        return lines[0] if lines else f"lol2gltf exited with {process.returncode}"


def rewrite_glb(
    path: Path, hidden: set[str], flatten_alpha: bool, first_clip: str | None = None, vertex_colors: bool = False
) -> tuple[list[str], int, int]:
    """Drop hidden submeshes, flatten texture alpha, drop vertex colors and move first_clip to the front.

    Returns the removed submeshes, the number of flattened images and of primitives that lost vertex colors.
    League stores shader masks in vertex colors; glTF viewers multiply them into the base color,
    which draws those models black, so they are dropped unless vertex_colors is True.

    lol2gltf writes opaque materials, so texture alpha is ignored by the glTF spec. League often
    stores masks there, and viewers that premultiply alpha while decoding then draw those
    areas black, so the alpha channel is removed unless flatten_alpha is False.
    """
    data = path.read_bytes()
    json_length, json_type = struct.unpack_from("<I4s", data, 12)
    if data[:4] != b"glTF" or json_type != b"JSON":
        raise ValueError("unexpected GLB layout")
    document = json.loads(data[20 : 20 + json_length])
    bin_start = 20 + json_length
    bin_length, bin_type = struct.unpack_from("<I4s", data, bin_start)
    if bin_type != b"BIN\0":
        raise ValueError("unexpected GLB layout")
    binary = data[bin_start + 8 : bin_start + 8 + bin_length]

    removed = _drop_hidden(document, hidden)
    uncolored = 0
    if not vertex_colors:
        for mesh in document.get("meshes", []):
            for primitive in mesh.get("primitives", []):
                colors = [k for k in primitive.get("attributes", {}) if k.startswith("COLOR_")]
                for k in colors:
                    del primitive["attributes"][k]
                uncolored += bool(colors)
    animations = document.get("animations", [])
    lead = next((i for i, a in enumerate(animations) if first_clip and a.get("name") == first_clip), 0)
    if lead:
        animations.insert(0, animations.pop(lead))
    views = document.get("bufferViews", [])
    replacements: dict[int, bytes] = {}
    if flatten_alpha and len(document.get("buffers", [])) == 1:
        for image in document.get("images", []):
            index = image.get("bufferView")
            if index is None or image.get("mimeType") != "image/png":
                continue
            view = views[index]
            start = view.get("byteOffset", 0)
            with Image.open(io.BytesIO(binary[start : start + view["byteLength"]])) as picture:
                if picture.mode not in ("RGBA", "LA") or picture.getchannel("A").getextrema() == (255, 255):
                    continue
                encoded = io.BytesIO()
                picture.convert("RGB").save(encoded, "PNG")
            replacements[index] = encoded.getvalue()
    if not removed and not replacements and not lead and not uncolored:
        return removed, 0, 0

    if replacements:
        chunks, offset = [], 0
        for index in sorted(range(len(views)), key=lambda i: views[i].get("byteOffset", 0)):
            view = views[index]
            start = view.get("byteOffset", 0)
            blob = replacements.get(index, binary[start : start + view["byteLength"]])
            padding = -offset % 4
            chunks += [b"\0" * padding, blob]
            offset += padding
            view["byteOffset"], view["byteLength"] = offset, len(blob)
            offset += len(blob)
        binary = b"".join(chunks)
        document["buffers"][0]["byteLength"] = len(binary)
    binary += b"\0" * (-len(binary) % 4)

    encoded_json = json.dumps(document, separators=(",", ":")).encode("utf-8")
    encoded_json += b" " * (-len(encoded_json) % 4)
    total = 12 + 8 + len(encoded_json) + 8 + len(binary)
    write_atomic(
        path,
        struct.pack("<4sII", b"glTF", 2, total)
        + struct.pack("<I4s", len(encoded_json), b"JSON") + encoded_json
        + struct.pack("<I4s", len(binary), b"BIN\0") + binary,
    )  # fmt: skip
    return removed, len(replacements), uncolored


def _drop_hidden(document: dict, hidden: set[str]) -> list[str]:
    """Remove primitives whose material (named after the submesh) is hidden by default."""
    names = [str(m.get("name", "")) for m in document.get("materials", [])]
    removed: list[str] = []
    for mesh in document.get("meshes", []):
        primitives = mesh.get("primitives", [])

        def is_hidden(primitive) -> bool:
            index = primitive.get("material")
            return index is not None and names[index].lower() in hidden

        keep = [p for p in primitives if not is_hidden(p)]
        if keep and len(keep) < len(primitives):
            removed += [names[p["material"]] for p in primitives if is_hidden(p)]
            mesh["primitives"] = keep
    return removed


def glb_summary(path: Path) -> dict:
    data = path.read_bytes()
    (json_length,) = struct.unpack_from("<I", data, 12)
    document = json.loads(data[20 : 20 + json_length])
    return {
        "mib": round(len(data) / 2**20, 1),
        "joints": sum(len(s.get("joints", [])) for s in document.get("skins", [])),
        "animations": len(document.get("animations", [])),
        "images": len(document.get("images", [])),
    }


class Exporter:
    def __init__(self, args, game: Game, names: ClipNames, converter: Converter, root: Path) -> None:
        self.args = args
        self.game = game
        self.names = names
        self.converter = converter
        self.root = root

    def export(self, job: SkinJob) -> dict:
        work = self.root / ".work" / job.key
        shutil.rmtree(work, ignore_errors=True)
        work.mkdir(parents=True)
        try:
            return self._export(job, work)
        finally:
            shutil.rmtree(work, ignore_errors=True)

    def _export(self, job: SkinJob, work: Path) -> dict:
        report: dict = {"character": job.character, "skin": job.skin, "mesh": job.mesh_path.lower(),
                        "skeleton": job.skeleton_path.lower(), "notes": list(job.notes)}  # fmt: skip
        textures = {h for h in [job.default_texture, *job.overrides.values()] if h is not None}
        data = job.archive.read([job.mesh, job.skeleton, *textures, *job.clip_hashes])
        missing_textures = {h for h in textures if h not in data}
        if missing_textures:
            for h in missing_textures:
                archive = self.game.find(h, job.character)
                found = archive.read_one(h) if archive else None
                if found is not None:
                    data[h] = found
        if job.mesh not in data or job.skeleton not in data:
            raise ValueError("mesh or skeleton missing from the archive")

        skn, skl = work / "mesh.skn", work / "mesh.skl"
        mesh_data, rebased = absolute_skn_indices(data[job.mesh])
        if rebased:
            report["notes"].append(f"made submesh-relative indices absolute: {', '.join(rebased)}")
        skn.write_bytes(mesh_data)
        skl.write_bytes(data[job.skeleton])
        submeshes = skn_submeshes(mesh_data)

        texture_files: dict[int, Path] = {}
        for h in textures:
            if h in data:
                suffix = ".dds" if data[h][:4] == b"DDS " else ".tex"
                texture_files[h] = work / f"{h:016x}{suffix}"
                texture_files[h].write_bytes(data[h])
        materials: list[tuple[str, Path]] = []
        untextured: list[str] = []
        for name in submeshes:
            key = name.lower()
            h = job.overrides[key] if key in job.overrides else job.default_texture
            if h in texture_files:
                materials.append((name, texture_files[h]))
            else:
                untextured.append(name)

        names = self.names.for_job(job)
        clip_dir = work / "clips"
        clip_dir.mkdir()
        clips: dict[str, Path] = {}
        clip_by_hash: dict[int, str] = {}
        for h in job.clip_hashes:
            if h not in data or not data[h].startswith(CLIP_MAGIC):
                continue
            name = names.get(h) or f"clip_{h:016x}"
            if not is_safe_part(name) or name in clips:
                name = f"{name if is_safe_part(name) else 'clip'}_{h:016x}"
            clips[name] = clip_dir / f"{name}.anm"
            clips[name].write_bytes(data[h])
            clip_by_hash[h] = name
        selected = sorted(clips)
        if self.args.clips:
            patterns = [p.strip().lower() for p in self.args.clips.split(",") if p.strip()]
            selected = [c for c in selected if any(fnmatch.fnmatch(c.lower(), p) for p in patterns)]

        attempts = 0

        def build(subset: list[str]) -> tuple[Path | None, str | None]:
            nonlocal attempts
            attempts += 1
            out = work / f"attempt{attempts}.glb"
            anm_dir = None
            if subset:
                anm_dir = work / f"anm{attempts}"
                anm_dir.mkdir()
                for name in subset:
                    link_or_copy(clips[name], anm_dir / f"{name}.anm")
            error = self.converter.run(skn, skl, out, anm_dir, materials)
            return (out, None) if error is None else (None, error)

        def isolate(subset: list[str]) -> tuple[list[str], list[str], Path | None]:
            """Split the clips until every failing one is found."""
            out, _ = build(subset)
            if out is not None:
                return subset, [], out
            if len(subset) == 1:
                return [], subset, None
            middle = len(subset) // 2
            good_a, bad_a, _ = isolate(subset[:middle])
            good_b, bad_b, _ = isolate(subset[middle:])
            return good_a + good_b, bad_a + bad_b, None

        static, error = build([])
        if static is None:
            raise ValueError(f"lol2gltf failed without animations: {error}")
        good, bad, glb = isolate(selected) if selected else ([], [], static)
        if glb is None:
            glb, error = build(good)
            if glb is None:
                raise ValueError(f"lol2gltf failed on the remaining clips: {error}")

        # The clip the game plays at rest goes first, so viewers that start on the first clip show it.
        resting = next((clip_by_hash[h] for h in self.names.resting(job) if clip_by_hash.get(h) in good), None)
        resting_source = "animationGraph" if resting else None
        if resting is None:
            resting = guess_resting(good, job.character)
            resting_source = "clipName" if resting else None

        dropped: list[str] = []
        limit = self.args.max_mib * 2**20 if self.args.max_mib else None
        if limit and glb.stat().st_size > limit:
            ordered = sorted(good, key=lambda clip: (clip != resting, clip_rank(clip, job.character)))
            low, high, best = 0, len(ordered), static
            while high - low > 1:
                middle = (low + high) // 2
                candidate, _ = build(ordered[:middle])
                if candidate is not None and candidate.stat().st_size <= limit:
                    low, best = middle, candidate
                else:
                    high = middle
            dropped = ordered[low:]
            good, glb = ordered[:low], best
            if glb.stat().st_size > limit:
                report["notes"].append("larger than --max-mib even without animations")
            if resting not in good:
                resting = resting_source = None

        hidden = set() if self.args.keep_hidden else job.hidden
        removed, flattened, uncolored = rewrite_glb(
            glb, hidden, flatten_alpha=not self.args.keep_alpha, first_clip=resting,
            vertex_colors=self.args.keep_vertex_colors,
        )  # fmt: skip
        target = self.root / f"{job.key}.glb"
        os.replace(glb, target)

        if self.args.keep_raw:
            raw = self.root / "raw" / job.key
            shutil.rmtree(raw, ignore_errors=True)
            (raw / "animations").mkdir(parents=True)
            shutil.copyfile(skn, raw / Path(job.mesh_path.replace("\\", "/")).name.lower())
            shutil.copyfile(skl, raw / Path(job.skeleton_path.replace("\\", "/")).name.lower())
            for path in texture_files.values():
                shutil.copyfile(path, raw / path.name)
            for name, path in clips.items():
                shutil.copyfile(path, raw / "animations" / path.name)

        report.update(
            {
                "file": target.name,
                **glb_summary(target),
                "submeshes": submeshes,
                "removedHiddenSubmeshes": removed,
                "flattenedTextures": flattened,
                "primitivesWithoutVertexColors": uncolored,
                "untexturedSubmeshes": untextured,
                "restingClip": resting,
                "restingClipSource": resting_source,
                "clips": sorted(good),
                "failedClips": sorted(bad),
                "droppedForSize": dropped,
                "unnamedClips": sum(1 for c in good if c.startswith("clip_")),
                "lol2gltfRuns": attempts,
            }
        )
        return report


# --------------------------------------------------------------------------- main


def normalize(name: str) -> str:
    return re.sub(r"[^a-z0-9]", "", name.lower())


def parse_args(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Export rigged, animated champion GLB files from a local League of Legends install.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="Examples" + __doc__.split("Examples", 1)[1],
    )
    parser.add_argument("--game", type=Path, default=DEFAULT_GAME, help=f"install folder (default: {DEFAULT_GAME})")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT, help=f"output root (default: {DEFAULT_OUT})")
    parser.add_argument("--champions", default="", help="comma-separated archive names such as ahri,monkeyking (default: all)")
    parser.add_argument("--extra-characters", default="", help="comma-separated character folders to add, such as gnarbig")
    parser.add_argument("--skins", default="base", help="base, all, or comma-separated skin numbers (default: base)")
    parser.add_argument("--clips", default="", help="comma-separated clip name patterns to keep, such as idle*,run*,dance*")
    parser.add_argument("--max-mib", type=float, default=0, help="keep the most useful clips that fit this size in MiB")
    parser.add_argument("--keep-hidden", action="store_true", help="keep submeshes the game hides by default")
    parser.add_argument("--keep-alpha", action="store_true", help="keep texture alpha (often a mask that some viewers draw black)")
    parser.add_argument("--keep-vertex-colors", action="store_true", help="keep vertex colors (shader masks that viewers draw dark)")
    parser.add_argument("--keep-raw", action="store_true", help="also save the extracted .skn, .skl, textures and .anm files")
    parser.add_argument("--no-names", action="store_true", help="do not fetch clip names from CommunityDragon")
    parser.add_argument("--workers", type=int, default=3, help="parallel exports (default: 3)")
    parser.add_argument("--force", action="store_true", help="export again even when the GLB exists")
    parser.add_argument("--dry-run", action="store_true", help="read the skin data and report the plan only")
    parser.add_argument("--lol2gltf", type=Path, default=TOOLS / "lol2gltf" / "lol2gltf.exe", help="path to lol2gltf.exe")
    parser.add_argument("--dotnet-root", type=Path, default=TOOLS / "dotnet", help="portable .NET folder (ignored if missing)")
    parser.add_argument("--timeout", type=float, default=900, help="seconds per lol2gltf run (default: 900)")
    args = parser.parse_args(argv)
    if not 1 <= args.workers <= 8:
        parser.error("--workers must be between 1 and 8")
    if args.max_mib < 0:
        parser.error("--max-mib must be positive")
    return args


def skin_numbers(game: Game, character: str, spec: str) -> list[int]:
    if spec == "base":
        return [0]
    if spec == "all":
        stem = character if character in game.wads else None
        archive = game.archive(stem) if stem else game.find(path_hash(f"data/characters/{character}/skins/skin0.bin"))
        if archive is None:
            return []
        return [n for n in range(1000) if path_hash(f"data/characters/{character}/skins/skin{n}.bin") in archive]
    try:
        return sorted({int(part) for part in spec.split(",") if part.strip()})
    except ValueError:
        raise SystemExit("--skins takes base, all or comma-separated numbers") from None


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    game = Game(args.game)
    root = args.out / game.patch
    print(f"Game {game.version or 'version unknown'}; {len(game.wads)} champion archives")
    print(f"Output: {root}" + (" [dry run]" if args.dry_run else ""))
    if not args.dry_run and not args.lol2gltf.is_file():
        raise SystemExit(f"lol2gltf not found at {args.lol2gltf}")

    wanted = [normalize(w) for w in args.champions.split(",") if w.strip()]
    unknown = [w for w in wanted if w not in game.wads]
    if unknown:
        raise SystemExit(f"No archive for: {', '.join(unknown)} (names follow the archives, e.g. monkeyking, xinzhao)")
    characters = wanted or sorted(set(game.wads) - NOT_CHAMPIONS)
    extras = [normalize(e) for e in args.extra_characters.split(",") if e.strip()]
    characters += [e for e in extras if e not in characters]

    names = ClipNames(game.patch, enabled=not args.no_names)
    converter = Converter(args.lol2gltf, args.dotnet_root if args.dotnet_root.is_dir() else None, args.timeout)
    exporter = Exporter(args, game, names, converter, root)
    report_path = root / "report.json"
    previous = {}
    if report_path.is_file():
        try:
            previous = json.loads(report_path.read_text(encoding="utf-8")).get("skins", {})
        except (OSError, ValueError):
            previous = {}

    started = time.monotonic()
    results: dict[str, dict] = {}
    failures: dict[str, str] = {}
    skipped = 0
    lock = threading.Lock()

    def process(character: str) -> list[str]:
        nonlocal skipped
        lines = []
        for number in skin_numbers(game, character, args.skins):
            key = f"{character}_skin{number}"
            try:
                job = plan_skin(game, character, number)
                if job is None:
                    lines.append(f"{key}: no skin data")
                    continue
                if args.dry_run:
                    lines.append(
                        f"{key}: {len(job.clip_hashes)} clip candidate(s), {len(job.overrides)} material override(s), "
                        f"{len(job.hidden)} hidden submesh(es)" + (f", notes: {job.notes}" if job.notes else "")
                    )
                    continue
                if not args.force and (root / f"{key}.glb").is_file():
                    with lock:
                        skipped += 1
                    lines.append(f"{key}: exists, skipped")
                    continue
                report = exporter.export(job)
                with lock:
                    results[key] = report
                extra = []
                if report["failedClips"]:
                    extra.append(f"{len(report['failedClips'])} clip(s) failed")
                if report["droppedForSize"]:
                    extra.append(f"{len(report['droppedForSize'])} dropped for size")
                if report["untexturedSubmeshes"]:
                    extra.append(f"untextured: {', '.join(report['untexturedSubmeshes'])}")
                lines.append(
                    f"{key}: {report['animations']} clip(s), {report['joints']} joints, {report['mib']} MiB"
                    + (f" ({'; '.join(extra)})" if extra else "")
                )
            except Exception as error:  # noqa: BLE001 - report and continue with other characters
                with lock:
                    failures[key] = f"{type(error).__name__}: {error}"
                lines.append(f"{key}: FAILED {type(error).__name__}: {error}")
        return lines

    with futures.ThreadPoolExecutor(args.workers) as pool:
        jobs = {pool.submit(process, character): character for character in characters}
        for index, job in enumerate(futures.as_completed(jobs), 1):
            for line in job.result() or [f"{jobs[job]}: nothing to export"]:
                print(f"[{index:>3}/{len(characters)}] {line}", flush=True)

    if not args.dry_run:
        merged = {**previous, **results}
        report = {
            "gameVersion": game.version,
            "generatedAt": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "notes": [
                "Each GLB holds the skin's mesh, skeleton, skin weights, clips and embedded PNG textures.",
                "'failedClips' could not be converted by lol2gltf; 'droppedForSize' were left out for --max-mib.",
                "Clips named clip_<hash> had no readable name on CommunityDragon.",
            ],
            "lastRunFailed": failures,
            "skins": {key: merged[key] for key in sorted(merged)},
        }
        root.mkdir(parents=True, exist_ok=True)
        write_atomic(report_path, json.dumps(report, indent=2, ensure_ascii=False).encode("utf-8"))
        shutil.rmtree(root / ".work", ignore_errors=True)

    elapsed = time.monotonic() - started
    total = sum(r["mib"] for r in results.values())
    print(f"Done in {elapsed:.0f}s: {len(results)} exported ({total:.0f} MiB), {skipped} skipped, {len(failures)} failed.")
    return 1 if failures else 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        sys.exit(130)
