"""Fault injection in memory only. Never modify archived previews."""
import os
import unittest
from pathlib import Path

if __package__:
    from . import audio_pcm as audit
    from .current_archive import archive_for_hash, current_archive
else:
    import audio_pcm as audit
    from current_archive import archive_for_hash, current_archive


BASE = Path(os.environ["AUDIO_ARCHIVE"]) if os.getenv("AUDIO_ARCHIVE") else current_archive()
PREVIOUS = (Path(os.environ["AUDIO_PREVIOUS"]) if os.getenv("AUDIO_PREVIOUS")
            else archive_for_hash(audit.read(BASE / "pair.json")["previous"]))
MIX = BASE / "mix-chromium"


class CompletePreview(unittest.TestCase):
    def test_full_capture(self):
        tracks = audit.verify(BASE, PREVIOUS)["tracks"]
        self.assertEqual(set(tracks), {"menu", "battle", "effects"})
        for name, track in tracks.items():
            self.assertEqual(track["wavSha256"], track["referenceWavSha256"])
            if name != "effects":
                self.assertGreater(track["samples"], 28 * audit.RATE)
                self.assertEqual(track["mismatches"], 0)
        self.assertEqual(len(tracks["effects"]["afterAttacks"]), 10)

    def test_wrong_reference(self):
        with self.assertRaisesRegex(ValueError, "provenance"):
            audit.verify(BASE, BASE)

    def test_invalid_container(self):
        wav = (MIX / "effects.wav").read_bytes()
        for broken in (wav[:-2], wav + b"xx", wav[:22] + b"\x02" + wav[23:]):
            with self.assertRaisesRegex(ValueError, "size or header"):
                audit.pcm16(broken, round(5.5 * audit.RATE))

    def test_spliced_music_after_attack(self):
        pcm = bytearray((MIX / "menu.wav").read_bytes()[44:])
        source = (MIX / "battle.wav").read_bytes()[44:]
        start = 8 * audit.RATE * 2
        pcm[start:start + 4000] = source[start:start + 4000]
        score = audit.read(MIX / "mix.json")["scores"]["menu"]
        with self.assertRaisesRegex(ValueError, "menu PCM differs"):
            audit.music("menu", pcm, score)

    def test_truncated_fade_pcm(self):
        pcm = bytearray((MIX / "battle.wav").read_bytes()[44:])
        pcm[-4000:] = bytes(4000)
        score = audit.read(MIX / "mix.json")["scores"]["battle"]
        with self.assertRaisesRegex(ValueError, "battle PCM differs"):
            audit.music("battle", pcm, score)

    def test_wrong_score(self):
        pcm = (MIX / "battle.wav").read_bytes()[44:]
        score = audit.read(MIX / "mix.json")["scores"]["menu"]
        with self.assertRaisesRegex(ValueError, "score differs"):
            audit.music("battle", pcm, score)

    def test_silent_interval_after_effect_attack(self):
        pcm = bytearray((MIX / "effects.wav").read_bytes()[44:])
        onsets = audit.read(MIX / "mix.json")["samples"]["effects"]["onsets"]
        start = round((4.74 + .08) * audit.RATE) * 2
        pcm[start:] = bytes(len(pcm) - start)
        with self.assertRaisesRegex(ValueError, "after thunder"):
            audit.effects(pcm, onsets)


if __name__ == "__main__":
    unittest.main()
