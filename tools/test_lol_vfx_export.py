"""Synthetic exporter checks. Run with the same Python as lol_vfx_export.py."""
import base64
import struct
import unittest

import lol_vfx_export as vfx


class Fields(dict):
    getv = dict.get


def effect(name, count=1):
    return Fields(particleName=name, complexEmitterDefinitionData=[Fields(texture="spark.tex")] * count)


class SpellExport(unittest.TestCase):
    def test_aram_94_selects_matching_slot_and_prefers_clip_event(self):
        systems = {
            1: effect("Hero_Base_W_cas"),
            2: effect("Hero_Base_R_cas", 12),
            3: effect("Hero_Base_W_impact", 4),
            4: effect("Hero_Base_W_Enemy", 10),
            5: effect("Hero_Base_Spell2_Flash", 0),
        }
        options = vfx.candidates("hero", "W", systems, {2: ("", 0), 3: ("Hand", .2)})
        self.assertEqual([row[2] for row in options], [3, 1])

    def test_aram_94_prefers_correct_form_and_preserves_a_fallback(self):
        systems = {1: effect("Jayce_Base_Q_Cas", 8), 2: effect("Jayce_Base_Q_jump_land"),
                   3: effect("Jayce_Base_Q_range_indicator", 10)}
        options = vfx.candidates("jayce", "Q", systems, {})
        self.assertEqual([row[2] for row in options], [2, 1])
        self.assertFalse(vfx.candidates("jayce", "R", systems, {}))

    def test_aram_95_curve_keeps_key_times_and_vector_channels(self):
        curve = Fields(dynamics=Fields(times=[0, .4, 1], values=[(1, .5), (0, 0), (1, .2)]))
        self.assertEqual(vfx.curve(curve), {"t": [0, .4, 1], "v": [[1, .5], [0, 0], [1, .2]]})
        self.assertEqual(vfx.curve(Fields(constantValue=0)), 0)

    def test_aram_95_mesh_uses_per_corner_uvs_and_rejects_bad_indices(self):
        for colors in (0, 1):
            offset = 192 + 3 * (16 if colors else 12)
            raw = bytearray(offset + 100)
            raw[:12] = b"r3d2Mesh\x03\0\x02\0"
            struct.pack_into("<II", raw, 140, 3, 1)
            struct.pack_into("<I9f", raw, 176, colors, 1, 0, 0, 0, 1, 0, 0, 0, 1)
            struct.pack_into("<III64s6f", raw, offset, 1, 2, 0, b"", 0, .25, 1, .5, 1, 0)
            vertices = struct.unpack("<15f", base64.b64decode(vfx.mesh_data(raw)))
            self.assertEqual(vertices, (0, 1, 0, 0, .5, 0, 0, 1, .25, 0, 1, 0, 0, 1, 1))
            self.assertIsNone(vfx.mesh_data(raw[:-1]))
            struct.pack_into("<I", raw, offset, 3)
            self.assertIsNone(vfx.mesh_data(raw))


if __name__ == "__main__":
    unittest.main()
