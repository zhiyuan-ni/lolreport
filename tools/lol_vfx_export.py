"""Build optional offline spell effects from the user's local game archives.

Run an annual recap first so the exporter can match the viewer's selected cast.
No game files are modified. Only the local cache contains textures and effects.
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import io
import json
import math
import re
import struct
from pathlib import Path

from cdtb.export import TexConverter
from PIL import Image

from lol_rig_export import (
    DEFAULT_GAME, REPO, BinFile, Game, cbin, compute_binhash, path_hash,
    ref_hash, walk_values, write_atomic,
)

SYSTEM = compute_binhash("VfxSystemDefinitionData")
RESOLVER = compute_binhash("ResourceResolver")
PRIMITIVES = {compute_binhash("VfxPrimitive" + name): name.lower() for name in (
    "CameraQuad", "ArbitraryQuad", "PlanarQuad", "Ray", "Beam", "Mesh", "CameraTrail", "ArbitraryTrail"
)}
MAX_EMITTERS = 24
MAX_BYTES = 6 * 1024 * 1024
# Prefer the base form and self-contained systems over tiny attachment
# effects or emitters that only drive other systems in the game client.
PREFERRED = {
    "aatrox": "R_Fear", "ashe": "Q_buf", "aurelionsol": "R_Impact", "blitzcrank": "Q_mis",
    "darius": "R_tar", "diana": "Q_Trail", "elise": "Q_mis", "fiddlesticks": "R_AOE",
    "gnar": "Q_mis", "gwen": "R_Cast01", "ivern": "R_Tar_Impact", "jax": "Q_tar",
    "jayce": "Q_jump_land", "jinx": "R_Booster", "kayn": "Primary_W_hit",
    "khazix": "Q_SingleEnemy_Tar", "kogmaw": "W_buf", "lissandra": "R_expand",
    "masteryi": "E_buff", "milio": "R_AoE", "naafiri": "W_Windup", "nasus": "Q_Buf",
    "nidalee": "Q_Mis", "ornn": "R_Wave_Mis", "pantheon": "R_cas", "quinn": "R_channel",
    "rell": "Q_Stab_Child", "rengar": "E_Mis", "riven": "W_Cast", "ryze": "R_Start_Ally", "sion": "E_Mis",
    "tahmkench": "Q_Mis", "talon": "R_Cas_Invis", "taric": "R_Delay", "vex": "Q_Spawn",
    "viktor": "E_Beam", "vladimir": "Q_Strokes", "warwick": "Q_Hit", "xinzhao": "W_ThrustImpact2",
    "yasuo": "R_land_tar", "yorick": "R_Wraith_Spawn_Appear", "zaahen": "W_Tell", "zeri": "Q_Mis_Cas",
}
# The frame has an opaque sandbox origin. Its only message is inert JSON.
PREFIX = """<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><script type="application/json" id="effect">"""
SUFFIX = """</script><script>if(parent!==window)parent.postMessage(document.getElementById('effect').textContent,'*')</script>"""


def model_info(page: Path) -> tuple[str, dict[int, str]]:
    # Match the actual cached animation, including aliases like PunkGenius.
    encoded = page.read_bytes().split(b'id="model">', 1)[1].split(b"<", 1)[0]
    glb = base64.b64decode(encoded, validate=True)
    if glb[:4] != b"glTF":
        raise ValueError("Invalid cached model")
    size = struct.unpack_from("<I", glb, 12)[0]
    doc = json.loads(glb[20:20 + size])
    clip = next((a["name"] for a in doc["animations"][1:] if re.search(r"spell[1-4]", a["name"], re.I)), "")
    bones = {compute_binhash(n["name"]): n["name"] for n in doc["nodes"] if n.get("name")}
    return clip, bones


def number(value):
    if isinstance(value, (tuple, list)):
        return [number(v) for v in value]
    if not isinstance(value, (float, int)) or not math.isfinite(value):
        return 0
    return round(value, 5)


def curve(value):
    """Keep the original time/value samples and per-component random ranges."""
    if value is None:
        return None
    if not hasattr(value, "getv"):
        return number(value)
    dyn = value.getv("dynamics")
    constant = value.getv("constantValue")
    if not dyn:
        return number(constant) if constant is not None else None
    times, values = dyn.getv("times", []), dyn.getv("values", [])
    result = {}
    if values and len(times) == len(values):
        result.update(t=number(times), v=number(values))
    elif constant is not None:
        result.update(t=[0], v=[number(constant)])
    variation = []
    for table in dyn.getv("probabilityTables", []):
        # The second array holds the multiplier at each probability knot.
        samples = next((f.value.values for f in table.fields if f.name.h == 0xE44B7382), []) if table else []
        variation.append(number(samples))
    if any(variation):
        result["random"] = variation
    return result or None


def systems(archive, hero, clip, bones):
    def read(path):
        data = archive.read_one(path_hash(path))
        return BinFile(io.BytesIO(data)) if data else None

    skin = read(f"data/characters/{hero}/skins/skin0.bin")
    if not skin:
        raise ValueError("Missing base skin")
    docs = [skin]
    for path in skin.linked_files or []:
        if isinstance(path, str):
            linked = read(path)
            if linked:
                docs.append(linked)
    entries = {e.path.h: e for doc in docs for e in doc.entries if e.type.h == SYSTEM}
    resources = {k.h: v.h for doc in docs for obj in doc.entries if obj.type.h == RESOLVER
                 for k, v in obj.getv("resourceMap", {}).items()}
    # A linked file may be shared across skins. Ignore unrelated skin variants.
    entries = {key: obj for key, obj in entries.items() if key in resources.values()
               or re.search(r"/skins/(?:skin0|base)/", obj.getv("particlePath", ""), re.I)}
    match = re.search(r"spell([1-4])", clip, re.I)
    slot = "QWER"[int(match[1]) - 1]
    names = {compute_binhash(x) for x in (clip, clip[match.start():], match[0])}
    events = {}
    for doc in docs:
        for record in doc.entries:
            for name, anim in record.getv("mClipDataMap", {}).items():
                if name.h not in names or not anim:
                    continue
                for event in anim.getv("mEventDataMap", {}).values():
                    link = event.getv("mEffectKey") if event else None
                    if not link or link.h not in resources:
                        continue
                    bone = next((bones[x.h] for x in walk_values(event)
                                 if isinstance(x, cbin.BinHashBase) and x.h in bones), "")
                    events[resources[link.h]] = (bone, number(event.getv("mStartFrame", 0) / 30))
    return slot, entries, events


def candidates(hero, slot, entries, events):
    suffix = PREFERRED.get(hero, "").lower()
    spell = "spell" + str("QWER".index(slot) + 1)
    pattern = re.compile(r"(?:^|_)" + slot + r"(?:$|_|\d|cast|cas|tar|hit|missile|activate|impact|mis|aoe)|" + spell, re.I)
    choices = []
    for key, obj in entries.items():
        name = obj.getv("particleName", "").lower()
        if not pattern.search(name) or re.search(r"enemy|audio|sound|_sfx|debug|debuff|minion|_dead|revive|_red|_icon|ui_|_timer|_range_|_indicator|outofrange|turret", name):
            continue
        emitters = [e for e in obj.getv("complexEmitterDefinitionData", []) if e and e.getv("texture")]
        if not emitters:
            continue
        rank = min(16, len(emitters)) + (32 if key in events else 0)
        if suffix and name.endswith("_" + suffix):
            rank += 100
        if re.search(r"(?:^|_)cas(t)?$", name):
            rank += 42
        elif re.search(r"cas(t)?(_|\d|$)", name):
            rank += 24
        elif re.search(r"activate|muzzle|charge|start|jump_land|launch|slash|burst|laser|swing|sword|whirl|spin|channel", name):
            rank += 18
        elif re.search(r"_hand|trail|_aoe|_mis$|_ground|impact|_attack|_swipe|_beam", name):
            rank += 10
        choices.append((-rank, name, key, emitters))
    return sorted(choices, key=lambda x: x[:2])


def texture(archive, reference):
    key = ref_hash(reference)
    data = archive.read_one(key) if key in archive else None
    if not data:
        return None
    if data.startswith(b"TEX\0"):
        data = TexConverter.tex_to_dds(data)
    with Image.open(io.BytesIO(data)) as image:
        if max(image.size) > 2048:
            return None
        out = io.BytesIO()
        image.save(out, format="PNG")
    return base64.b64encode(out.getvalue()).decode("ascii")


def mesh_data(raw):
    """Unroll SCB 3.2 triangles. Each face has its own three U and V values."""
    if not raw or len(raw) < 192 or raw[:12] != b"r3d2Mesh\x03\0\x02\0":
        return None
    vertices, faces = struct.unpack_from("<II", raw, 140)
    colors = struct.unpack_from("<I", raw, 176)[0]
    start = 192 + vertices * (16 if colors else 12)
    if not 0 < faces <= 8192 or start + faces * 100 > len(raw):
        return None
    result = bytearray()
    for face in range(faces):
        indices = struct.unpack_from("<3I", raw, start)
        uv = struct.unpack_from("<6f", raw, start + 76)
        for i, index in enumerate(indices):
            if index >= vertices:
                return None
            point = struct.unpack_from("<3f", raw, 180 + index * 12)
            result.extend(struct.pack("<5f", *point, uv[i], 1 - uv[i+3]))
        start += 100
    return base64.b64encode(result).decode("ascii")


def emitter(obj, index):
    primitive = obj.getv("primitive")
    kind = PRIMITIVES.get(primitive.type.h, "quad") if primitive else "quad"
    result = {"name": obj.getv("emitterName", ""), "type": kind, "texture": index}
    # These patch 16.24 shape fields do not have names in the local dictionary.
    # Preserve the spawn offset and ring radius in the model's native units.
    fields = {f.name.h: f.value for f in obj.fields}
    shape = fields.get(0x3BF0B4ED)
    if shape:
        for field in shape.fields:
            if field.name.h == 0xE5F268DD:
                result["offset"] = curve(field.value)
            elif field.name.h == 0x0DBA4CB3:
                result["radius"] = curve(field.value)
    if 0x563D4A22 in fields:
        result["translation"] = curve(fields[0x563D4A22])
    for key in ("timeBeforeFirstEmission", "lifetime", "rate", "particleLifetime", "color", "birthColor",
                "birthScale0", "scale0", "birthVelocity", "birthAcceleration", "birthRotation0",
                "birthRotationalVelocity0", "rotation0", "birthUvScrollRate", "texDiv", "startFrame", "frameRate", "numFrames",
                "isRandomStartFrame", "isUniformScale", "isGroundLayer", "isSingleParticle", "blendMode"):
        v = curve(obj.getv(key))
        if v is not None:
            result[key] = v
    return result


def pack(archive, hero, clip, bones):
    slot, entries, events = systems(archive, hero, clip, bones)
    for _, _, key, emitters in candidates(hero, slot, entries, events):
        system = entries[key].getv("particleName")
        bone, start = events.get(key, ("", 0))
        data = {"clip": clip, "slot": slot, "system": system, "bone": bone, "start": start,
                "textures": [], "meshes": [], "emitters": []}
        indexes = {}
        meshes = {}
        size = 0
        for source in emitters:
            ref = source.getv("texture")
            # Screen refraction maps, avatar masks and shader inputs are
            # not visible sprites. Drawing them directly leaves solid tiles.
            if re.search(r"distort|distot|avatar|color-hold|color-ramp|_normalmap|_noise\.",
                         f"{source.getv('emitterName', '')} {ref}", re.I):
                continue
            h = ref_hash(ref)
            if h not in indexes:
                try:
                    encoded = texture(archive, ref)
                except (ValueError, OSError, NotImplementedError, struct.error):
                    continue
                if not encoded or size + len(encoded) > MAX_BYTES:
                    continue
                size += len(encoded)
                indexes[h] = len(data["textures"])
                data["textures"].append(encoded)
            layer = emitter(source, indexes[h])
            if layer["type"] == "mesh":
                path = next((p for p in walk_values(source.getv("primitive"))
                             if isinstance(p, str) and p.lower().endswith(".scb")), None)
                if path and path not in meshes:
                    mesh = mesh_data(archive.read_one(path_hash(path)))
                    if mesh and size + len(mesh) <= MAX_BYTES:
                        size += len(mesh)
                        meshes[path] = len(data["meshes"])
                        data["meshes"].append(mesh)
                if path in meshes:
                    layer["mesh"] = meshes[path]
            data["emitters"].append(layer)
            if len(data["emitters"]) == MAX_EMITTERS:
                break
        if data["emitters"]:
            return data
    raise ValueError(f"No usable {slot} system with textures")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--game", type=Path, default=DEFAULT_GAME)
    parser.add_argument("--cache", type=Path, default=REPO / "assets-cache")
    parser.add_argument("--champion", action="append", help="Limit to a champion alias. Repeat for multiple champions.")
    args = parser.parse_args()
    game = Game(args.game)
    models = args.cache / "idle" / game.patch / "v2"
    output = args.cache / "vfx" / game.patch / "v1"
    if not models.is_dir():
        parser.error(f"Generate a private recap for patch {game.patch} before exporting effects.")
    catalog = json.loads((REPO / "annual/assets/champion-art.json").read_text(encoding="utf-8"))
    report = output / "report.json"
    manifest = json.loads(report.read_text(encoding="utf-8")) if report.is_file() else {}
    selected = {c.lower() for c in args.champion or []}
    if selected and selected.difference(alias.lower() for alias in catalog.values()):
        parser.error("Unknown champion alias")
    count = 0
    for hero_id, alias in catalog.items():
        hero = alias.lower()
        if selected and hero not in selected:
            continue
        pages = list(models.glob(f"{hero_id}-*.html"))
        if not pages:
            continue
        try:
            page = max(pages, key=lambda x: x.stat().st_mtime_ns)
            clip, bones = model_info(page)
            if not clip:
                raise ValueError("No cast in model cache")
            data = pack(game.archive(hero), hero, clip, bones)
            text = json.dumps(data, separators=(",", ":"), allow_nan=False).replace("<", "\\u003c")
            digest = hashlib.sha256(text.encode()).hexdigest()[:16]
            name = f"{hero_id}-{digest}.html"
            if not (output / name).is_file():
                write_atomic(output / name, (PREFIX + text + SUFFIX).encode())
            manifest[hero_id] = {"file": name, "clip": clip, "system": data["system"],
                                 "emitters": len(data["emitters"]), "textures": len(data["textures"])}
            count += 1
        except Exception as error:
            print(f"Skipped {hero}. {error}", flush=True)
    if count:
        write_atomic(report, json.dumps(manifest, indent=2, sort_keys=True).encode())
    print(f"Exported spell effects for {count} champions to {output}")
    return 0 if count else 1


if __name__ == "__main__":
    raise SystemExit(main())
