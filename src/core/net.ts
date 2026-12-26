/**
 * 多人联机客户端（WebSocket）
 * - 房间：创建 / 加入 / 离开，房主选择关卡并开始
 * - 每个客户端以 20Hz 上报自己的角色状态（位置、朝向、血量、武器），互相显示队友
 * - 房主模拟世界（怪物、波次、掉落），以约 12Hz 广播快照；客机镜像怪物与掉落，
 *   本地子弹命中 / 拾取后把请求发给房主结算
 */
import { reactive } from "vue"
import $ from "jquery"
import { gameState, runState } from "./state"
import { currentWeapon, weaponState, WEAPONS } from "./weapons"
import { player } from "./entities/myself"
import { ctx, player1 } from "./world"
import { Enemy } from "./entities/enemy"
import { items } from "./entities/Items"
import { props, PROP_STYLE } from "./entities/props"
import { CONSUMABLE_INFO, CONSUMABLE_ORDER, resetBag } from "./bag"
import { Effects } from "./effects"
import { P2Pdistance } from "./math"
import { Stage } from "./stage"
import { resetUpgrades } from "./upgrades"
import { saveState } from "./save"
import { stageMaps } from "./utils/stageloader"
import { stopLoop } from "./game"
import { remotePlayers, mp, mpClientHooks, type RemotePlayer, type RemoteBullet } from "./remote"
import { snapshotBullets, applySnapshotBullets, resetEnemyBullets } from "./entities/ebullets"
import { sfx } from "./utils/audio"

export interface NetPlayer {
    id: string
    name: string
    color: string
    host: boolean
}

export interface NetRoomInfo {
    code: string
    host: string
    players: number
    max: number
    playing: boolean
    level: number
    age?: number
}

const NAME_KEY = "mctato_mp_name"
function loadName(): string {
    try {
        return localStorage.getItem(NAME_KEY) || ""
    } catch {
        return ""
    }
}
function saveName(name: string) {
    try {
        localStorage.setItem(NAME_KEY, name)
    } catch {
        // 忽略存储异常
    }
}

export const net = reactive({
    wsState: "idle" as "idle" | "connecting" | "open" | "closed",
    room: "",
    id: "",
    host: false,
    players: [] as NetPlayer[],
    playing: false,
    level: 0,
    msg: "",
    msgKind: "info" as "info" | "error",
    ping: 0,
    busy: false,
    /** 自增计数：请求主菜单切到「联机」页签 */
    tabRequest: 0,
    /** 公共房间列表（大厅） */
    rooms: [] as NetRoomInfo[],
    /** 创建房间时是否公开 */
    publicRoom: true,
    /** 当前所在房间是否公开 */
    roomPublic: true,
    /** 联机对局内按顺序解锁到的最远关卡（仅本次房间会话有效，不写入单机存档） */
    mpMax: -1,
    name: loadName() || "玩家" + Math.floor(100 + Math.random() * 900),
})

const KIND_NAMES = ["Zombie", "Skeleton", "Creeper", "ZombieKing", "Brute", "Charger", "Ghost", "Archer"] as const
const KIND_INDEX: Record<string, number> = {
    Zombie: 0, Skeleton: 1, Creeper: 2, ZombieKing: 3, Brute: 4, Charger: 5, Ghost: 6, Archer: 7,
}
const WEAPON_INDEX: Record<string, number> = {}
WEAPONS.forEach((w, i) => { WEAPON_INDEX[w.id] = i })
const FX_HEX = /^#[0-9a-fA-F]{3,8}$/

let ws: WebSocket | null = null
let connectPromise: Promise<WebSocket> | null = null
let stateTimer = 0
let stateTick = 0
let lastSnapAt = 0
let nextEnemyNid = 1
let nextItemNid = 1
let nextFxBulletId = 1

/** 客机镜像：房主世界里的怪物 / 掉落 */
const mirrorEnemies = new Map<number, any>()
const mirrorItems = new Map<string, any>()
/** 客机刚拾取、等待房主确认移除的掉落，避免旧快照把它重新加回来 */
const pickedItems = new Map<string, number>()

function wsUrl(): string {
    const proto = location.protocol === "https:" ? "wss:" : "ws:"
    // 部署在子路径（如 https://unrun.top/mctato/）时，WebSocket 端点跟在子路径后面
    const base = location.pathname.replace(/\/index\.html?$/i, "").replace(/\/+$/, "")
    return `${proto}//${location.host}${base}/ws`
}

function connect(): Promise<WebSocket> {
    if (ws && ws.readyState === WebSocket.OPEN) return Promise.resolve(ws)
    if (connectPromise) return connectPromise
    net.wsState = "connecting"
    connectPromise = new Promise<WebSocket>((resolve, reject) => {
        let sock: WebSocket
        try {
            sock = new WebSocket(wsUrl())
        } catch (e) {
            connectPromise = null
            net.wsState = "closed"
            reject(e)
            return
        }
        let settled = false
        const timer = window.setTimeout(() => {
            if (settled) return
            settled = true
            connectPromise = null
            net.wsState = "closed"
            try { sock.close() } catch { /* ignore */ }
            reject(new Error("timeout"))
        }, 4500)
        sock.onopen = () => {
            if (settled) return
            settled = true
            window.clearTimeout(timer)
            ws = sock
            connectPromise = null
            net.wsState = "open"
            resolve(sock)
        }
        sock.onmessage = (ev) => {
            try {
                handleMessage(JSON.parse(ev.data))
            } catch (e) {
                console.error("联机消息处理失败", e)
            }
        }
        sock.onclose = () => {
            if (ws === sock) {
                ws = null
                net.wsState = "closed"
                if (net.room) {
                    endMpGameToMenu(true)
                    resetRoomState()
                    net.msgKind = "error"
                    net.msg = "与联机服务器的连接已断开"
                }
            }
        }
        sock.onerror = () => {
            if (settled) return
            settled = true
            window.clearTimeout(timer)
            connectPromise = null
            net.wsState = "closed"
            reject(new Error("connect failed"))
        }
    })
    return connectPromise
}

function sendTo(msg: Record<string, any>): boolean {
    if (ws && ws.readyState === WebSocket.OPEN) {
        try {
            ws.send(JSON.stringify(msg))
            return true
        } catch {
            return false
        }
    }
    return false
}

// ---------------------------------------------------------------- 房间操作
function readName(): string {
    const name = (net.name || "").trim().slice(0, 12) || "玩家"
    net.name = name
    saveName(name)
    return name
}

export async function createRoom() {
    const name = readName()
    net.busy = true
    net.msg = ""
    net.msgKind = "info"
    try {
        const sock = await connect()
        sock.send(JSON.stringify({ t: "create", name, public: net.publicRoom !== false }))
    } catch {
        net.msgKind = "error"
        net.msg = "无法连接联机服务器，请先在 server 目录运行：uv run python main.py"
    } finally {
        net.busy = false
    }
}

export async function joinRoom(code: string) {
    const c = (code || "").trim().toUpperCase()
    if (c.length < 4) {
        net.msgKind = "error"
        net.msg = "请输入 4 位房间码"
        return
    }
    const name = readName()
    net.busy = true
    net.msg = ""
    net.msgKind = "info"
    try {
        const sock = await connect()
        sock.send(JSON.stringify({ t: "join", room: c, name }))
    } catch {
        net.msgKind = "error"
        net.msg = "无法连接联机服务器，请先在 server 目录运行：uv run python main.py"
    } finally {
        net.busy = false
    }
}

/** 快速匹配：加入人数最多的等待中公开房间；没有则自动创建公开房间 */
export async function quickJoin() {
    const name = readName()
    net.busy = true
    net.msg = ""
    net.msgKind = "info"
    try {
        const sock = await connect()
        sock.send(JSON.stringify({ t: "quick", name }))
    } catch {
        net.msgKind = "error"
        net.msg = "无法连接联机服务器，请先在 server 目录运行：uv run python main.py"
    } finally {
        net.busy = false
    }
}

/** 刷新公共房间列表（静默：连接失败时只清空列表，不覆盖错误提示） */
export async function refreshRoomList() {
    if (net.room) return
    try {
        const sock = await connect()
        sock.send(JSON.stringify({ t: "rooms" }))
    } catch {
        net.rooms = []
    }
}

/** 房主切换当前房间是否公开 */
export function setRoomPublic(v: boolean) {
    if (!net.host || !net.room) return
    net.roomPublic = v
    sendTo({ t: "setpublic", public: v })
}

function closeSocket() {
    if (!ws) return
    const sock = ws
    ws = null
    try { sock.close() } catch { /* ignore */ }
    net.wsState = "closed"
}

function resetRoomState() {
    net.room = ""
    net.id = ""
    net.host = false
    net.players = []
    net.playing = false
    net.level = 0
    net.ping = 0
    net.roomPublic = true
    net.mpMax = -1
    remotePlayers.clear()
}

/** 主动离开房间（联机对局中离开会回到单人暂停菜单） */
export function leaveRoom() {
    const wasPlaying = mp.playing
    sendTo({ t: "leave" })
    closeSocket()
    resetRoomState()
    stopStateTimer()
    if (wasPlaying) {
        endMpGameToMenu(false)
    } else {
        mp.playing = false
        mp.host = false
        mp.guest = false
        resetMirrors()
    }
    net.msgKind = "info"
    net.msg = "已离开房间"
}

/** 联机可选的最远关卡：单机已解锁进度与本次联机通关进度取较大值，按关卡顺序解锁 */
export function mpMaxLevel(): number {
    const last = stageMaps.maplist.length - 1
    return Math.min(last, Math.max(saveState.unlocked, net.mpMax))
}

/** 房主开始（或重开）指定关卡（超出已解锁顺序时自动夹到最远可选关卡） */
export function mpStartLevel(level: number) {
    if (!net.host || !net.room) return
    const lv = Math.max(0, Math.min(mpMaxLevel(), level | 0))
    sendTo({ t: "start", level: lv })
}

/** 房主把房间切回准备状态（结算界面「返回房间」） */
export function mpReturnToLobby() {
    if (!net.host || !net.room) return
    sendTo({ t: "lobby" })
}

// ---------------------------------------------------------------- 消息处理
function handleMessage(msg: any) {
    if (!msg || typeof msg !== "object") return
    switch (msg.t) {
        case "room": {
            net.room = String(msg.room || "")
            net.id = String(msg.id || "")
            net.host = !!msg.host
            net.publicRoom = msg.public !== false
            net.roomPublic = msg.public !== false
            net.players = Array.isArray(msg.players) ? msg.players : []
            net.playing = !!msg.playing
            net.level = msg.level | 0
            syncRoster()
            break
        }
        case "rooms": {
            net.rooms = Array.isArray(msg.list) ? msg.list : []
            break
        }
        case "error": {
            net.msgKind = "error"
            net.msg = String(msg.msg || "联机出错")
            break
        }
        case "left": {
            const left = net.players.find(p => p.id === msg.id)
            if (left && msg.id !== net.id && !net.playing) {
                net.msgKind = "info"
                net.msg = `${left.name} 离开了房间`
            }
            remotePlayers.delete(String(msg.id))
            break
        }
        case "start":
            onStart(msg.level | 0)
            break
        case "lobby":
            net.msgKind = "info"
            net.msg = "房主已返回房间，等待下一局"
            endMpGameToMenu(true)
            break
        case "hostLeft":
            net.msgKind = "error"
            net.msg = "房主已离开房间，联机对局结束"
            endMpGameToMenu(true)
            break
        case "ps":
            onRemoteState(msg)
            break
        case "fx":
            if (mp.playing) applyRemoteFx(msg)
            break
        case "prop":
            if (mp.playing && mp.host) onGuestProp(msg)
            break
        case "snap":
            if (mp.playing && mp.guest) applySnapshot(msg)
            break
        case "hit":
            if (mp.playing && mp.host) onGuestHit(msg)
            break
        case "pick":
            if (mp.playing && mp.host) onGuestPick(msg)
            break
        case "pong":
            net.ping = Math.max(0, Math.round(performance.now() - (Number(msg.ts) || 0)))
            break
    }
}

function syncRoster() {
    const ids = new Set(net.players.map(p => p.id))
    for (const id of Array.from(remotePlayers.keys())) {
        if (!ids.has(id)) remotePlayers.delete(id)
    }
    for (const p of net.players) {
        if (p.id === net.id) continue
        let rp = remotePlayers.get(p.id)
        if (!rp) {
            rp = {
                id: p.id, name: p.name, color: p.color,
                x: -9999, y: -9999, tx: -9999, ty: -9999, dir: 0,
                hp: 200, maxHp: 200, mp: 0, maxMp: 100, weapon: "", wi: 0, alive: true,
                dash: false, shield: false, lv: 1,
                rf: 0, fz: 0, shSec: 0, vu: 0, sl: 0, bullets: [], seen: 0,
            }
            remotePlayers.set(p.id, rp)
        }
        rp.name = p.name
        rp.color = p.color
    }
}

function onRemoteState(msg: any) {
    const rp = remotePlayers.get(String(msg.id))
    if (!rp) return
    const x = Number(msg.x) || 0
    const y = Number(msg.y) || 0
    const now = performance.now()
    if (!rp.seen) {
        rp.x = x
        rp.y = y
    }
    rp.tx = x
    rp.ty = y
    rp.dir = msg.dir | 0
    rp.hp = msg.hp | 0
    rp.maxHp = (msg.mhp | 0) || 200
    rp.mp = msg.mp | 0
    rp.maxMp = (msg.mmp | 0) || 100
    rp.weapon = String(msg.w || "")
    rp.wi = msg.wi | 0
    rp.alive = !!msg.al
    rp.dash = !!msg.d
    rp.shSec = msg.sh | 0
    rp.shield = rp.shSec > 0
    rp.rf = msg.rf | 0
    rp.fz = msg.fz | 0
    rp.vu = msg.vu | 0
    rp.sl = msg.sl | 0
    rp.lv = msg.lv | 0 || 1
    // 队友弹幕（纯视觉）：按 id 合并，保留已有弹幕的插值位置
    const prev = new Map<number, RemoteBullet>()
    for (const b of rp.bullets) prev.set(b.id, b)
    const next: RemoteBullet[] = []
    const bl = Array.isArray(msg.bl) ? msg.bl : []
    for (const arr of bl) {
        if (!Array.isArray(arr) || arr.length < 5) continue
        const id = arr[0] | 0
        const ex = prev.get(id)
        if (ex) {
            ex.tx = Number(arr[1]) || 0
            ex.ty = Number(arr[2]) || 0
            ex.vx = Number(arr[3]) || 0
            ex.vy = Number(arr[4]) || 0
            ex.wi = arr[5] | 0
            ex.seen = now
            next.push(ex)
        } else {
            const bx = Number(arr[1]) || 0
            const by = Number(arr[2]) || 0
            next.push({
                id, x: bx, y: by, tx: bx, ty: by,
                vx: Number(arr[3]) || 0, vy: Number(arr[4]) || 0,
                wi: arr[5] | 0, seen: now,
            })
        }
    }
    rp.bullets = next
    rp.seen = now
}

// ---------------------------------------------------------------- 对局开始 / 结束
function onStart(level: number) {
    if (!(level >= 0 && level < stageMaps.maplist.length)) level = 0
    stopLoop()
    resetUpgrades()
    resetBag()
    resetMirrors()
    mp.playing = true
    mp.host = net.host
    mp.guest = !net.host
    net.playing = true
    net.level = level
    net.msg = ""
    net.msgKind = "info"
    lastSnapAt = 0
    nextEnemyNid = 1
    nextItemNid = 1
    for (const rp of remotePlayers.values()) rp.seen = 0
    Stage.play(level)
    startStateTimer()
    $("#cover").fadeOut({ duration: 300 })
    if (mp.host) sendSnapshot()
}

/** 结束联机对局并回到封面菜单（保持房间状态；不触碰单机存档） */
function endMpGameToMenu(showMpTab: boolean) {
    stopLoop()
    stopStateTimer()
    mp.playing = false
    mp.host = false
    mp.guest = false
    resetMirrors()
    remotePlayers.clear()
    net.playing = false
    // 清掉联机局的临时成长，重置为本地关卡初始状态，回到主菜单（单人存档保持原样）
    resetUpgrades()
    resetBag()
    const idx = Math.max(0, Math.min(stageMaps.maplist.length - 1, gameState.levelIndex))
    Stage.load(idx)
    gameState.status = "menu"
    $("#cover").fadeIn({ duration: 300 })
    if (showMpTab) net.tabRequest++
}

function resetMirrors() {
    mirrorEnemies.clear()
    mirrorItems.clear()
    pickedItems.clear()
    resetEnemyBullets()
}

// ---------------------------------------------------------------- 自身状态上报
/** 收集本机当前在飞的弹幕（给队友做视觉同步用：id、位置、速度、武器） */
function collectMyBullets(): any[] {
    const out: any[] = []
    for (const s of player.shootingList as any[]) {
        if (!s.alive) continue
        if (!s._fxid) s._fxid = nextFxBulletId++
        out.push([
            s._fxid,
            Math.round(s.x),
            Math.round(s.y),
            Math.round((s.speedx + s.initvx) * 10) / 10,
            Math.round((s.speedy + s.initvy) * 10) / 10,
            WEAPON_INDEX[s.weaponId] ?? 0,
        ])
        if (out.length >= 40) break
    }
    return out
}

function sendPlayerState() {
    sendTo({
        t: "state",
        x: Math.round(player1.x),
        y: Math.round(player1.y),
        dir: player.imgp ? player.imgp[1] | 0 : 0,
        hp: Math.ceil(Math.max(0, player1.HP)),
        mhp: Math.round(player.MaxHP),
        mp: Math.ceil(Math.max(0, player1.MP)),
        mmp: Math.round(player.MaxMP),
        w: currentWeapon().color,
        wi: weaponState.index,
        al: player1.alive ? 1 : 0,
        d: player1.dashTime > 0 ? 1 : 0,
        // 以下状态以剩余秒数上报
        sh: Math.ceil(Math.max(0, player1.shieldTimer) / 60),
        rf: Math.ceil(Math.max(0, player1.rangeBuffTimer) / 60),
        fz: Math.ceil(Math.max(0, player1.frenzyTimer) / 60),
        vu: Math.ceil(Math.max(0, player1.vulnTimer) / 60),
        sl: Math.ceil(Math.max(0, player1.slowTimer) / 60),
        lv: runState.level,
        bl: collectMyBullets(),
    })
}

function startStateTimer() {
    stopStateTimer()
    stateTick = 0
    sendPlayerState()
    stateTimer = window.setInterval(() => {
        if (!net.room) return
        if (mp.playing) sendPlayerState()
        if (stateTick++ % 40 === 0) sendTo({ t: "ping", ts: performance.now() })
    }, 50)
}
function stopStateTimer() {
    if (stateTimer) {
        window.clearInterval(stateTimer)
        stateTimer = 0
    }
}

// ---------------------------------------------------------------- 房主：世界快照 / 客机请求结算
/** 房主每个渲染帧调用（内部节流到约 12Hz） */
export function netHostTick() {
    if (!mp.playing || !mp.host) return
    // 联机通关后按关卡顺序解锁下一关（仅本次房间会话内）
    if (gameState.status === "clear" && net.mpMax < gameState.levelIndex + 1) {
        net.mpMax = Math.min(stageMaps.maplist.length - 1, gameState.levelIndex + 1)
    }
    const now = performance.now()
    if (now - lastSnapAt < 80) return
    lastSnapAt = now
    sendSnapshot()
}

function sendSnapshot() {
    const enemies: any[] = []
    for (const e of Enemy.list as any[]) {
        if (!e.alive) continue
        const kind = KIND_INDEX[e.conf.names] ?? 0
        if (!e._nid) e._nid = nextEnemyNid++
        enemies.push([e._nid, kind, Math.round(e.x), Math.round(e.y), Math.round(e.HP), Math.round(e.fuseTimer)])
    }
    const its: any[] = []
    for (const it of items.list as any[]) {
        let kind = -1
        let param = 0
        let extra = ""
        if (it instanceof items.supply) kind = 3
        else if (it instanceof items.heal) kind = 2
        else if (it instanceof items.relic) { kind = 1; extra = it.accId }
        else if (it instanceof items.gem) { kind = 0; param = it.value }
        if (kind < 0) continue
        if (!it._nid) it._nid = "i" + nextItemNid++
        its.push([it._nid, kind, Math.round(it.x), Math.round(it.y), param, extra])
    }
    const meta = {
        st: gameState.status === "clear" ? "clear" : "playing",
        kills: gameState.kills,
        score: gameState.score,
        left: gameState.enemiesLeft,
        total: gameState.totalEnemies,
        time: gameState.time,
        combo: gameState.combo,
        comboT: gameState.comboTimer,
    }
    const pr: any[] = []
    for (const p of props.list) {
        pr.push([Math.round(p.x), Math.round(p.y)])
        if (pr.length >= 80) break
    }
    sendTo({ t: "snap", enemies, items: its, meta, eb: snapshotBullets(), pr })
}

/** 房主：客机捡走了场地道具 → 移除对应道具并播放拾取光圈（随后快照同步给其他客机） */
function onGuestProp(msg: any) {
    const x = Number(msg.x) || 0
    const y = Number(msg.y) || 0
    let best = -1
    let bestD = 90
    for (let i = 0; i < props.list.length; i++) {
        const p = props.list[i]
        const d = Math.hypot(p.x - x, p.y - y)
        if (d <= bestD) { best = i; bestD = d }
    }
    if (best < 0) return
    const p = props.list[best]
    const s = PROP_STYLE[p.type]
    Effects.ring(p.x, p.y, 20, 110, s.color, 22, 6)
    props.list.splice(best, 1)
}

/** 收到队友的一次性特效事件：在本地按相同表现重放 */
function applyRemoteFx(msg: any) {
    const x = Number(msg.x) || 0
    const y = Number(msg.y) || 0
    const rp = remotePlayers.get(String(msg.id))
    const color = typeof msg.col === "string" && FX_HEX.test(msg.col) ? msg.col : (rp?.color ?? "#f59e0b")
    switch (msg.k) {
        case "slash": {
            const rad = (Number(msg.a) || 0) * Math.PI / 180
            const reach = Math.max(40, Math.min(600, Number(msg.b) || 180))
            Effects.slash(x, y, rad, reach, 2.24, color, 12)
            Effects.muzzle(x + Math.cos(rad) * 54, y + Math.sin(rad) * 54, rad, color)
            break
        }
        case "dash":
            Effects.ring(x, y, 20, 95, "#7dd3fc", 18, 6)
            Effects.burst(x, y, 12, ["#bae6fd", "#7dd3fc", "#ffffff"], { speed: 5, life: 16, size: 5, additive: true, glow: true })
            break
        case "nova":
            Effects.ring(x, y, 30, 340, "#7dd3fc", 22, 10)
            Effects.ring(x, y, 10, 238, "#e0f2fe", 16, 5)
            Effects.burst(x, y, 24, ["#e0f2fe", "#7dd3fc", "#38bdf8"], { speed: 12, life: 26, size: 6, friction: 0.9, additive: true, glow: true })
            Effects.text(ctx, x, y - 100, "霜爆新星", 900, "#7dd3fc")
            break
        case "blink": {
            const tx = Number(msg.c) || x
            const ty = Number(msg.d) || y
            for (let i = 1; i <= 6; i++) Effects.trail(x + (tx - x) * i / 6, y + (ty - y) * i / 6, "#c084fc")
            Effects.ring(tx, ty, 16, 100, "#c084fc", 16, 5)
            Effects.burst(tx, ty, 14, ["#e9d5ff", "#c084fc", "#ffffff"], { speed: 6, life: 18, size: 5, additive: true, glow: true })
            break
        }
        case "aegis":
            Effects.ring(x, y, 24, 150, "#facc15", 20, 8)
            Effects.burst(x, y, 20, ["#fef08a", "#facc15", "#ffffff"], { speed: 5, life: 24, size: 5, additive: true, glow: true })
            Effects.text(ctx, x, y - 90, "圣光壁垒", 900, "#facc15")
            break
        case "purify":
            Effects.ring(x, y, 24, 170, "#34d399", 22, 8)
            Effects.burst(x, y, 24, ["#a7f3d0", "#34d399", "#ffffff"], { speed: 5, life: 26, size: 5, additive: true, glow: true })
            Effects.text(ctx, x, y - 90, "净化祷言", 900, "#34d399")
            break
        case "hurt": {
            const dmg = Number(msg.b) || 0
            Effects.burst(x, y, 12, ["#ef4444", "#fca5a5", "#ffffff"], { speed: 6, life: 16, size: 5, additive: true, glow: true })
            if (dmg > 0) Effects.text(ctx, x, y - 40, "-" + dmg, 800, "#f87171")
            break
        }
        case "lvl":
            Effects.ring(x, y, 20, 120, "#fde047", 24, 6)
            Effects.text(ctx, x, y - 90, "升级！Lv." + (Number(msg.s) || 1), 1100, "#fde047")
            break
        case "wp": {
            const w = WEAPONS[Number(msg.s) | 0]
            if (w) {
                Effects.ring(x, y, 20, 95, w.color, 16, 5)
                Effects.text(ctx, x, y - 80, w.name, 900, w.color)
            }
            break
        }
        case "use": {
            const type = CONSUMABLE_ORDER[Number(msg.s) | 0]
            const info = type ? CONSUMABLE_INFO[type] : null
            if (info) {
                if (type === "bomb") {
                    Effects.ring(x, y, 40, 560, "#fb923c", 28, 12)
                    Effects.ring(x, y, 20, 392, "#fff7ed", 18, 6)
                    Effects.burst(x, y, 30, ["#fff7ed", "#fdba74", "#fb923c", "#f97316"], { speed: 14, life: 26, size: 6, friction: 0.9, additive: true, glow: true })
                } else {
                    Effects.ring(x, y, 20, 110, info.color, 22, 6)
                    Effects.burst(x, y, 14, [info.color, "#ffffff", info.color], { speed: 6, life: 20, size: 5, additive: true, glow: true })
                }
                Effects.text(ctx, x, y - 60, info.name, 900, info.color)
            }
            break
        }
        case "boss": {
            const orbs = (Number(msg.s) | 0) === 1
            const c = orbs ? "#f472b6" : "#c084fc"
            Effects.ring(x, y, 30, orbs ? 150 : 190, c, 22, 7)
            Effects.burst(x, y, 14, [c, "#ffffff"], { speed: 6, life: 18, size: 5, additive: true, glow: true })
            Effects.text(ctx, x, y - 110, orbs ? "终焉弹幕！" : "王者召唤！", 1100, c)
            break
        }
    }
}

function onGuestHit(msg: any) {
    const id = msg.id | 0
    const dmg = Number(msg.dmg) || 0
    if (dmg <= 0) return
    const e = (Enemy.list as any[]).find(en => en._nid === id && en.alive)
    if (!e) return
    e.hurt(dmg, 18, Number(msg.kx) || 0, Number(msg.ky) || 0)
}

function onGuestPick(msg: any) {
    const id = String(msg.id || "")
    if (!id) return
    const idx = (items.list as any[]).findIndex(it => it._nid === id)
    if (idx < 0) return
    const it = items.list[idx]
    Effects.burst(it.x, it.y, 8, ["#e0f2fe", "#ffffff", "#93c5fd"], { speed: 3, life: 14, size: 4, additive: true, glow: true })
    items.list.splice(idx, 1)
}

// ---------------------------------------------------------------- 客机：应用快照镜像
function applySnapshot(msg: any) {
    // 怪物
    const seen = new Set<number>()
    const list: any[] = Array.isArray(msg.enemies) ? msg.enemies : []
    for (const arr of list) {
        const nid = arr[0] | 0
        const kind = arr[1] | 0
        const x = Number(arr[2]) || 0
        const y = Number(arr[3]) || 0
        seen.add(nid)
        let e = mirrorEnemies.get(nid)
        if (!e) {
            e = Enemy.spawn(KIND_NAMES[kind] ?? "Zombie", x, y)
            if (!e) continue
            e.mirror = true
            e._nid = nid
            e.x = x
            e.y = y
            e.netTx = x
            e.netTy = y
            mirrorEnemies.set(nid, e)
        }
        e.netTx = x
        e.netTy = y
        e.HP = Number(arr[4]) || 0
        if (arr.length > 5) e.fuseTimer = arr[5] | 0
    }
    for (const [nid, e] of mirrorEnemies) {
        if (seen.has(nid)) continue
        // 苦力怕读条结束自爆：房主已移除该怪物，客机在本地结算爆炸伤害与特效
        if (e.conf.names === "苦力怕" && e.fuseTimer >= 0 && e.fuseTimer <= 8) {
            Effects.explosion(e.x, e.y, 170)
            if (player1.alive && P2Pdistance(player1.x, player1.y, e.x, e.y) <= 170) {
                player1.takeDamage(e.hitDamage, e.x, e.y, e.knockDistance)
            }
        }
        const idx = Enemy.list.indexOf(e)
        if (idx >= 0) Enemy.list.splice(idx, 1)
        mirrorEnemies.delete(nid)
    }

    // 掉落物
    const now = performance.now()
    for (const [id, t] of pickedItems) {
        if (now - t > 3000) pickedItems.delete(id)
    }
    const seenItems = new Set<string>()
    const its: any[] = Array.isArray(msg.items) ? msg.items : []
    for (const arr of its) {
        const id = String(arr[0])
        seenItems.add(id)
        if (mirrorItems.has(id) || pickedItems.has(id)) continue
        let it: any = null
        const x = Number(arr[2]) || 0
        const y = Number(arr[3]) || 0
        if (arr[1] === 0) it = new items.gem(x, y, Number(arr[4]) || 1)
        else if (arr[1] === 1) it = new items.relic(x, y, String(arr[5] || "boots"))
        else if (arr[1] === 2) it = new items.heal(x, y)
        else if (arr[1] === 3) it = new items.supply(x, y)
        if (!it) continue
        it._nid = id
        items.list.push(it)
        mirrorItems.set(id, it)
    }
    for (const [id, it] of mirrorItems) {
        if (seenItems.has(id)) continue
        const idx = items.list.indexOf(it)
        if (idx >= 0) items.list.splice(idx, 1)
        mirrorItems.delete(id)
    }

    // 敌方弹幕（骷髅射手的箭等）：房主模拟，客机镜像
    applySnapshotBullets(msg.eb)

    // 场地道具：房主快照里已不存在 → 被队友捡走，本地移除并播放拾取光圈
    if (Array.isArray(msg.pr)) {
        const alive = new Set<string>()
        for (const arr of msg.pr) {
            if (Array.isArray(arr) && arr.length >= 2) alive.add((arr[0] | 0) + "," + (arr[1] | 0))
        }
        for (let i = props.list.length - 1; i >= 0; i--) {
            const p = props.list[i]
            if (alive.has(Math.round(p.x) + "," + Math.round(p.y))) continue
            const s = PROP_STYLE[p.type]
            Effects.ring(p.x, p.y, 20, 110, s.color, 22, 6)
            props.list.splice(i, 1)
        }
    }

    // 同步房主的关卡数据（击杀 / 得分 / 剩余敌人 / 用时 / 连杀）
    const m = msg.meta
    if (m) {
        gameState.kills = m.kills | 0
        gameState.score = m.score | 0
        gameState.enemiesLeft = m.left | 0
        gameState.totalEnemies = m.total | 0
        gameState.time = m.time | 0
        gameState.combo = m.combo | 0
        gameState.comboTimer = m.comboT | 0
        if (m.st === "clear" && (gameState.status === "playing" || gameState.status === "levelup" || gameState.status === "dead" || gameState.status === "bag" || gameState.status === "mpmenu")) {
            gameState.status = "clear"
            stopLoop()
            sfx("win")
        }
    }
}

// 客机：本地子弹命中镜像敌人 / 拾取镜像掉落 → 上报房主
mpClientHooks.hit = (nid, dmg, kx, ky) => {
    if (!mp.playing || !mp.guest) return
    sendTo({ t: "hit", id: nid, dmg: Math.round(dmg * 10) / 10, kx: Math.round(kx), ky: Math.round(ky) })
}
mpClientHooks.pickup = (id) => {
    if (!mp.playing || !mp.guest) return
    pickedItems.set(id, performance.now())
    const it = mirrorItems.get(id)
    if (it) {
        mirrorItems.delete(id)
        const idx = items.list.indexOf(it)
        if (idx >= 0) items.list.splice(idx, 1)
    }
    sendTo({ t: "pick", id })
}
mpClientHooks.prop = (x, y) => {
    if (!mp.playing || !mp.guest) return
    sendTo({ t: "prop", x: Math.round(x), y: Math.round(y) })
}
mpClientHooks.fx = (kind, data) => {
    if (!mp.playing) return
    sendTo({ t: "fx", k: kind, ...data })
}

/** 调试信息（DEV 下由 world.ts 暴露） */
export function netDebug() {
    return { ...net, mirrorEnemies: mirrorEnemies.size, mirrorItems: mirrorItems.size }
}
