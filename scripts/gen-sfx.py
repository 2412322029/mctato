"""
生成 MCTATO 全部音效素材（16-bit 单声道 44.1kHz WAV，纯 Python 标准库合成，无版权问题）
用法（在 mctato 目录）：python scripts/gen-sfx.py
输出：src/assets/audio/*.wav
"""
import math
import random
import struct
import wave
from pathlib import Path

SR = 44100
OUT = Path(__file__).resolve().parent.parent / "src" / "assets" / "audio"
OUT.mkdir(parents=True, exist_ok=True)
random.seed(7)


def sweep(f0, f1, dur, tau, wave="sine", vib=0.0, vib_hz=8.0, attack=0.004):
    """指数扫频音：f0 -> f1，包络 attack 线性起音 + 指数衰减 tau"""
    n = int(SR * dur)
    out = []
    phase = 0.0
    ratio = (f1 / f0) if f0 > 0 else 1.0
    for i in range(n):
        t = i / SR
        k = min(1.0, t / dur)
        f = f0 * (ratio ** k)
        if vib:
            f *= 1.0 + vib * math.sin(2 * math.pi * vib_hz * t)
        phase += 2 * math.pi * f / SR
        if wave == "sine":
            v = math.sin(phase)
        elif wave == "triangle":
            v = 2 / math.pi * math.asin(math.sin(phase))
        elif wave == "square":
            v = 1.0 if math.sin(phase) >= 0 else -1.0
        else:  # saw
            v = 2 * ((phase / (2 * math.pi)) % 1.0) - 1.0
        env = min(1.0, t / max(attack, 1e-4)) * math.exp(-t / tau)
        out.append(v * env)
    return out


def noise(dur, tau, lowpass=1.0, attack=0.002, highpass=0.0):
    """噪声脉冲：lowpass 越小越闷，highpass >0 时叠加高通（更脆）"""
    n = int(SR * dur)
    out = []
    lp = 0.0
    hp_prev = 0.0
    hp_out = 0.0
    for i in range(n):
        t = i / SR
        w = random.uniform(-1.0, 1.0)
        lp += lowpass * (w - lp)
        v = lp
        if highpass > 0:
            hp_out = highpass * (hp_out + v - hp_prev)
            hp_prev = v
            v = hp_out
        env = min(1.0, t / max(attack, 1e-4)) * math.exp(-t / tau)
        out.append(v * env)
    return out


def mix(*parts):
    """parts: (样本数组, 起始秒, 增益)"""
    total = max(int(off * SR) + len(arr) for arr, off, _gain in parts)
    buf = [0.0] * total
    for arr, off, gain in parts:
        i0 = int(off * SR)
        for i, v in enumerate(arr):
            if i0 + i < total:
                buf[i0 + i] += v * gain
    return buf


def save(name, arr, peak=0.85, fade_ms=8):
    mx = max((abs(v) for v in arr), default=1.0) or 1.0
    g = peak / mx
    n = len(arr)
    fade = max(1, int(SR * fade_ms / 1000))
    data = bytearray()
    for i, v in enumerate(arr):
        k = g
        if i < fade:
            k *= i / fade
        if n - 1 - i < fade:
            k *= (n - 1 - i) / fade
        s = int(max(-1.0, min(1.0, v * k)) * 32767)
        data += struct.pack("<h", s)
    with wave.open(str(OUT / name), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(bytes(data))
    print(f"{name:14s} {len(arr) / SR * 1000:5.0f}ms  peak={peak}")


# 玩家射击：轻快激光
save("shoot.wav", mix(
    (sweep(1050, 380, 0.11, 0.032, "sine"), 0, 0.75),
    (sweep(1050, 380, 0.11, 0.022, "triangle"), 0, 0.3),
    (noise(0.03, 0.01, 0.8, highpass=0.6), 0, 0.25),
), peak=0.7)

# 命中敌人：闷响
save("hit.wav", mix(
    (sweep(190, 110, 0.09, 0.026, "sine"), 0, 0.8),
    (noise(0.07, 0.016, 0.45), 0, 0.7),
), peak=0.75)

# 击杀：下行音 + 碎裂
save("kill.wav", mix(
    (sweep(560, 130, 0.22, 0.06, "square"), 0, 0.32),
    (sweep(560, 130, 0.22, 0.07, "sine"), 0, 0.6),
    (noise(0.14, 0.035, 0.5), 0.01, 0.55),
), peak=0.8)

# 爆炸（苦力怕自爆 / 炸弹 / 熔岩喷发）
save("explode.wav", mix(
    (noise(0.6, 0.15, 0.18), 0, 1.0),
    (noise(0.4, 0.06, 0.7, highpass=0.3), 0, 0.5),
    (sweep(70, 30, 0.5, 0.16, "sine"), 0, 0.9),
    (sweep(140, 40, 0.2, 0.05, "triangle"), 0, 0.35),
), peak=0.9)

# 玩家受伤
save("hurt.wav", mix(
    (sweep(340, 120, 0.26, 0.085, "saw", vib=0.05, vib_hz=28), 0, 0.55),
    (sweep(170, 70, 0.26, 0.09, "square"), 0, 0.35),
    (noise(0.1, 0.03, 0.6), 0, 0.5),
), peak=0.85)

# 冲刺
save("dash.wav", mix(
    (noise(0.24, 0.07, 0.35, attack=0.05, highpass=0.5), 0, 0.8),
    (sweep(260, 720, 0.2, 0.09, "sine", attack=0.03), 0, 0.4),
), peak=0.7)

# 拾取宝石 / 道具
save("pickup.wav", mix(
    (sweep(880, 880, 0.08, 0.04, "sine"), 0, 0.6),
    (sweep(1320, 1320, 0.14, 0.05, "sine"), 0.055, 0.66),
    (sweep(1760, 1760, 0.12, 0.04, "triangle"), 0.055, 0.22),
), peak=0.7)

# 升级：上行琶音
_notes = [523.25, 659.25, 783.99, 1046.5]
_parts = []
for _i, _f in enumerate(_notes):
    _parts.append((sweep(_f, _f, 0.28, 0.1, "triangle"), _i * 0.075, 0.5))
    _parts.append((sweep(_f * 2, _f * 2, 0.22, 0.07, "sine"), _i * 0.075, 0.22))
_parts.append((sweep(2093, 2093, 0.35, 0.12, "sine"), 0.3, 0.2))
save("levelup.wav", mix(*_parts), peak=0.8)

# 主动能力释放：魔法冲击
save("ability.wav", mix(
    (noise(0.5, 0.16, 0.2, attack=0.06), 0, 0.7),
    (sweep(160, 520, 0.38, 0.16, "sine", attack=0.05), 0, 0.6),
    (sweep(1568, 1568, 0.4, 0.12, "sine"), 0.1, 0.3),
), peak=0.85)

# 护盾
save("shield.wav", mix(
    (sweep(620, 1240, 0.42, 0.18, "sine", vib=0.03, vib_hz=14, attack=0.03), 0, 0.55),
    (sweep(930, 1860, 0.42, 0.16, "triangle", vib=0.03, vib_hz=11, attack=0.05), 0, 0.3),
), peak=0.75)

# 空蓝哑火
save("empty.wav", mix(
    (sweep(150, 110, 0.07, 0.02, "square"), 0, 0.5),
    (noise(0.02, 0.008, 0.9), 0, 0.4),
), peak=0.5)

# Boss 技能 / 低吼
save("boss.wav", mix(
    (sweep(62, 78, 0.7, 0.3, "saw", vib=0.04, vib_hz=6, attack=0.08), 0, 0.55),
    (sweep(93, 117, 0.7, 0.25, "saw", vib=0.05, vib_hz=5, attack=0.1), 0, 0.3),
    (sweep(42, 36, 0.7, 0.35, "sine", attack=0.06), 0, 0.6),
    (noise(0.5, 0.18, 0.15, attack=0.08), 0, 0.4),
), peak=0.9)

# 敌人狂暴 / 蓄力
save("rage.wav", mix(
    (sweep(110, 190, 0.36, 0.13, "saw", vib=0.06, vib_hz=22, attack=0.04), 0, 0.5),
    (noise(0.3, 0.09, 0.3, attack=0.03), 0, 0.5),
), peak=0.75)

# 联机阵亡化作幽灵
save("ghost.wav", mix(
    (sweep(540, 250, 0.65, 0.28, "sine", vib=0.04, vib_hz=5, attack=0.04), 0, 0.5),
    (sweep(810, 375, 0.65, 0.24, "sine", vib=0.03, vib_hz=7, attack=0.06), 0, 0.25),
    (noise(0.6, 0.25, 0.25, attack=0.1, highpass=0.6), 0, 0.35),
), peak=0.75)

# 通关
save("win.wav", mix(
    (sweep(523.25, 523.25, 0.3, 0.12, "triangle"), 0, 0.45),
    (sweep(659.25, 659.25, 0.3, 0.12, "triangle"), 0.12, 0.45),
    (sweep(783.99, 783.99, 0.3, 0.12, "triangle"), 0.24, 0.45),
    (sweep(1046.5, 1046.5, 0.55, 0.22, "triangle"), 0.36, 0.5),
    (sweep(1318.5, 1318.5, 0.55, 0.2, "sine"), 0.36, 0.3),
    (sweep(1568, 1568, 0.5, 0.18, "sine"), 0.48, 0.22),
), peak=0.8)

# 单人阵亡
save("lose.wav", mix(
    (sweep(440, 440, 0.32, 0.14, "saw", attack=0.02), 0, 0.3),
    (sweep(349.2, 349.2, 0.32, 0.14, "saw", attack=0.02), 0.16, 0.32),
    (sweep(293.7, 220, 0.7, 0.3, "triangle", attack=0.03), 0.32, 0.45),
    (sweep(146.8, 110, 0.7, 0.32, "sine", attack=0.04), 0.32, 0.4),
), peak=0.8)

# 界面 / 按钮点击
save("click.wav", mix(
    (sweep(820, 700, 0.05, 0.014, "sine"), 0, 0.6),
    (noise(0.015, 0.006, 0.9), 0, 0.3),
), peak=0.45)

print("done ->", OUT)
