/**
 * 音效系统（素材由 scripts/gen-sfx.py 程序化合成，16-bit 44.1kHz WAV）
 * - sfx(name)：统一入口，内置节流（防叠音爆音）、随机音高（减少重复感）与并发上限
 * - 主音量由 setting.volumes 控制（Howler.volume），各音效自带合理的相对音量
 */
import { Howl, Howler } from "howler"
import shootUrl from "../../assets/audio/shoot.wav"
import hitUrl from "../../assets/audio/hit.wav"
import killUrl from "../../assets/audio/kill.wav"
import explodeUrl from "../../assets/audio/explode.wav"
import hurtUrl from "../../assets/audio/hurt.wav"
import dashUrl from "../../assets/audio/dash.wav"
import pickupUrl from "../../assets/audio/pickup.wav"
import levelupUrl from "../../assets/audio/levelup.wav"
import abilityUrl from "../../assets/audio/ability.wav"
import shieldUrl from "../../assets/audio/shield.wav"
import emptyUrl from "../../assets/audio/empty.wav"
import bossUrl from "../../assets/audio/boss.wav"
import rageUrl from "../../assets/audio/rage.wav"
import ghostUrl from "../../assets/audio/ghost.wav"
import winUrl from "../../assets/audio/win.wav"
import loseUrl from "../../assets/audio/lose.wav"
import clickUrl from "../../assets/audio/click.wav"

export type SfxName =
    | "shoot" | "hit" | "kill" | "explode" | "hurt" | "dash" | "pickup" | "levelup"
    | "ability" | "shield" | "empty" | "boss" | "rage" | "ghost" | "win" | "lose" | "click"

interface SfxDef {
    url: string
    volume: number
    /** 同一音效两次播放的最小间隔（毫秒） */
    gap: number
    /** 随机音高浮动（±比例） */
    vary?: number
    /** 同时最多叠加的实例数 */
    pool?: number
}

const DEFS: Record<SfxName, SfxDef> = {
    shoot: { url: shootUrl, volume: 0.4, gap: 45, vary: 0.05, pool: 4 },
    hit: { url: hitUrl, volume: 0.48, gap: 40, vary: 0.08, pool: 4 },
    kill: { url: killUrl, volume: 0.55, gap: 55, vary: 0.1, pool: 4 },
    explode: { url: explodeUrl, volume: 0.85, gap: 90, vary: 0.06, pool: 3 },
    hurt: { url: hurtUrl, volume: 0.8, gap: 160, vary: 0.04 },
    dash: { url: dashUrl, volume: 0.58, gap: 90, vary: 0.08 },
    pickup: { url: pickupUrl, volume: 0.55, gap: 45, vary: 0.08, pool: 3 },
    levelup: { url: levelupUrl, volume: 0.75, gap: 250 },
    ability: { url: abilityUrl, volume: 0.8, gap: 200 },
    shield: { url: shieldUrl, volume: 0.7, gap: 200 },
    empty: { url: emptyUrl, volume: 0.5, gap: 250 },
    boss: { url: bossUrl, volume: 0.85, gap: 250 },
    rage: { url: rageUrl, volume: 0.5, gap: 120, vary: 0.08, pool: 3 },
    ghost: { url: ghostUrl, volume: 0.8, gap: 400 },
    win: { url: winUrl, volume: 0.8, gap: 500 },
    lose: { url: loseUrl, volume: 0.8, gap: 500 },
    click: { url: clickUrl, volume: 0.34, gap: 40 },
}

Howler.volume(0.5)

const howls = {} as Record<SfxName, InstanceType<typeof Howl>>
const lastAt = {} as Record<SfxName, number>
const active = {} as Record<SfxName, number>
for (const name of Object.keys(DEFS) as SfxName[]) {
    howls[name] = new Howl({ src: [DEFS[name].url], volume: DEFS[name].volume, preload: true })
    lastAt[name] = 0
    active[name] = 0
}

/** 播放一个音效（内置节流 / 随机音高 / 并发上限） */
export function sfx(name: SfxName, opts: { volume?: number; rate?: number } = {}): void {
    const d = DEFS[name]
    const h = howls[name]
    if (!d || !h) return
    const now = performance.now()
    if (now - lastAt[name] < d.gap) return
    if (d.pool && active[name] >= d.pool) return
    lastAt[name] = now
    const id = h.play()
    if (id == null) return
    if (d.vary || opts.rate) {
        const base = opts.rate ?? 1
        const r = base * (d.vary ? 1 + (Math.random() * 2 - 1) * d.vary : 1)
        h.rate(Math.max(0.5, Math.min(2.5, r)), id)
    }
    if (opts.volume !== undefined) h.volume(Math.max(0, d.volume * opts.volume), id)
    active[name]++
    h.once("end", () => { active[name] = Math.max(0, active[name] - 1) }, id)
}

export { Howler, howls }
