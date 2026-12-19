"""Texture selection checks. Run with the Python environment used for rig export."""
import unittest
from unittest.mock import Mock

from lol_rig_export import cbin, diffuse_texture, path_hash


def material(*pairs):
    samplers = []
    for name, path in pairs:
        sampler = Mock(spec=cbin.BinObjectWithFields)
        sampler.getv.side_effect = {"textureName": name, "texturePath": path}.get
        samplers.append(sampler)
    return Mock(getv=Mock(return_value=samplers))


class RigTextures(unittest.TestCase):
    def test_aram_98_vex_mask_is_not_the_body_atlas(self):
        mask = ("Diffuse_Texture", "ASSETS/Characters/Vex/Skins/Base/Vex_Base_EyeMask.tex")
        body = ("Main_Texture", "ASSETS/Characters/Vex/Skins/Base/Vex_Main_TX_CM.tex")
        for samplers in ((mask, body), (body, mask)):
            self.assertEqual(diffuse_texture(material(*samplers)), path_hash(body[1]))
        self.assertEqual(diffuse_texture(material(mask)), path_hash(mask[1]))

    def test_aram_98_keep_normal_diffuse_and_fallback_order(self):
        main = ("Main_Texture", "effect.tex")
        color = ("Diffuse_Texture", "color.tex")
        other = ("Diffuse_Texture_2", "detail.tex")
        self.assertEqual(diffuse_texture(material(main, color, other)), path_hash(color[1]))
        self.assertEqual(diffuse_texture(material(main)), path_hash(main[1]))


if __name__ == "__main__":
    unittest.main()
