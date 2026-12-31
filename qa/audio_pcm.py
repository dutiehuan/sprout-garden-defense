"""Check complete mono previews against the local score and a prior Chromium capture."""
import argparse
import hashlib
import json
import struct
import subprocess
from pathlib import Path

if __package__:
    from .audio_audit import EVENTS, RATE, read, require
else:
    from audio_audit import EVENTS, RATE, read, require


ROOT = Path(__file__).resolve().parents[1]
TRACKS = ("menu", "battle", "effects")

# Only run the local audio module. Never evaluate HTML, WAV metadata or archived scripts.
# This reproduces the preview export, not a native output device or the gameplay loop seam.
COMPARE = r"""
const fs = require('node:fs'), vm = require('node:vm');
const [mode, file] = process.argv.slice(1);
const ctx = {};
vm.runInNewContext(fs.readFileSync(file, 'utf8'), ctx, {timeout: 2000});
const score = ctx.renderMusicBuffer({createBuffer(channels, length, sampleRate) {
  if (channels !== 1 || sampleRate !== 22050) throw Error('unexpected score layout');
  const channel = new Float32Array(length);
  return {getChannelData: () => channel};
}}, mode).getChannelData(0);
const gain = ctx.musicGain();
const pcm = fs.readFileSync(0);
const n = score.length * 2;
if (pcm.length !== n * 2 || gain !== .2) throw Error('unexpected length or gain');
let worst = 0, index = 0, peak = 0, power = 0, mismatches = 0;
for (let j = 0; j < score.length; j++) {
  const a = score[j], b = score[(j + 1) % score.length];
  peak = Math.max(peak, Math.abs(a));
  power += a * a;
  // At twice the sample rate, alternate original and interpolated samples.
  for (let k = 0; k < 2; k++) {
    const i = j * 2 + k, x = k ? (a + b) / 2 : a;
    const fadeIn = Math.min(1, i / (.065 * 44100));
    const fadeOut = Math.min(1, (n - i - 1) / (.15 * 44100));
    const d = Math.abs(pcm.readInt16LE(i * 2) - x * gain * fadeIn * fadeOut * 32767);
    if (!Number.isFinite(d)) throw Error('invalid sample');
    if (d > worst) { worst = d; index = i; }
    // Half a unit for PCM16 rounding plus 0.01 for float gain and waveshaper arithmetic.
    if (d > .51) mismatches++;
  }
}
console.log(JSON.stringify({samples: n, worstLsb: worst, worstFrame: index, mismatches,
  score: {duration: n / 44100, peak, rms: Math.sqrt(power / score.length),
          seamJump: Math.abs(score[0] - score[score.length - 1])}}));
"""


def sha(data):
    return hashlib.sha256(data).hexdigest()


def archive(folder, expected):
    page = (folder / "check/萌芽保卫战.html").read_bytes()
    mix = read(folder / "mix-chromium/mix.json")
    require(sha(page) == read(folder / "pair.json")["current"] == expected
            and (folder / "sound.done").read_text().strip().lower() == expected
            and mix["sha256"] == expected and mix["engine"] == "chromium"
            and mix["passed"] is True and mix["capabilities"]["offline"] is True,
            f"{folder.name} audio provenance")
    return page, mix


def pcm16(wav, frames):
    # tests/audio-mix.cjs emits a fixed single data chunk. Also reject appended data.
    size = frames * 2
    header = struct.pack("<4sI8sIHHIIHH4sI", b"RIFF", size + 36, b"WAVEfmt ", 16, 1,
                         1, RATE, 2 * RATE, 2, 16, b"data", size)
    require(len(wav) == size + 44 and wav[:44] == header, "mono preview size or header")
    return wav[44:]


def music(mode, pcm, score):
    require(mode in ("menu", "battle"), "unknown track")
    result = subprocess.run(["node", "-e", COMPARE, mode, str(ROOT / "src/audio.js")],
                            input=pcm, stdout=subprocess.PIPE, check=True, timeout=15)
    metrics = json.loads(result.stdout)
    require(metrics["score"] == score, f"{mode} score differs from capture")
    require(metrics["mismatches"] == 0,
            f"{mode} PCM differs at {metrics['mismatches']} samples, worst frame {metrics['worstFrame']}")
    return metrics


def effects(pcm, onsets):
    require(tuple((r["time"], r["name"]) for r in onsets) == EVENTS, "wrong cue order")
    spans = []
    for (start, name), end in zip(EVENTS, [t for t, _ in EVENTS[1:]] + [5.5]):
        first, last = round((start + .08) * RATE), round(end * RATE)
        tail = pcm[first * 2:last * 2]
        active = sum(x != 0 for x, in struct.iter_unpack("<h", tail))
        require(active > 0, f"silent interval after {name} attack at {start}s")
        spans.append(dict(name=name, first=first, endExclusive=last, nonzero=active))
    return dict(samples=len(pcm) // 2, afterAttacks=spans)


def verify(base, previous):
    pair = read(base / "pair.json")
    page, mix = archive(base, pair["current"])
    _, before = archive(previous, pair["previous"])
    local = (ROOT / "src/audio.js").read_text(encoding="utf-8")
    require(page.decode("utf-8").replace("\r\n", "\n").count(local) == 1, "audio source mismatch")
    tracks = {}
    for name in TRACKS:
        rel = Path("mix-chromium") / (name + ".wav")
        wav = (base / rel).read_bytes()
        prior = (previous / rel).read_bytes()
        if name == "effects":
            pcm = pcm16(wav, round(5.5 * RATE))
            metrics = effects(pcm, mix["samples"][name]["onsets"])
        else:
            score = mix["scores"][name]
            require(score == before["scores"][name], f"{name} score changed")
            metrics = music(name, pcm16(wav, round(score["duration"] * RATE)), score)
        # Specific to a fade-only fix. This is not a requirement for future music changes.
        require(wav == prior, f"{name} preview changed from reference")
        tracks[name] = dict(**metrics, wavSha256=sha(wav), referenceWavSha256=sha(prior))
    return dict(sha256=pair["current"], previous=pair["previous"], engine="chromium",
                rate=RATE, channels=1, musicToleranceLsb=.51, tracks=tracks,
                scope="Offline PCM16 previews only. Effect spans can include overlapping voices.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("previous", type=Path)
    args = parser.parse_args()
    print(json.dumps(verify(args.archive, args.previous), indent=2, allow_nan=False))
