/**
 * 校验 src/map/*.json 关卡数据：
 * - 墙与寻路节点、邻接边的可见性（与游戏内 lineIntersect 逻辑一致）
 * - 节点编号、连通性
 * - 玩家 / 怪物出生点是否合法
 *
 * 用法: node scripts/validate-maps.mjs
 */
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const mapDir = path.join(__dirname, "..", "src", "map")

const CANVAS_W = 3600
const CANVAS_H = 2025
const ENEMY_NAMES = ["Zombie", "Skeleton", "Creeper", "ZombieKing", "Brute", "Charger", "Ghost", "Archer"]
const ENEMY_SIZE = { Zombie: 100, Skeleton: 100, Creeper: 100, ZombieKing: 150, Brute: 130, Charger: 104, Ghost: 96, Archer: 100 }
const PROP_TYPES = ["heal", "mana", "magnet", "bomb", "shield", "frenzy", "range"]
const TRAP_TYPES = ["spike", "poison"]

function lineIntersect(p1, p2) {
    const [x1, y1, x2, y2] = p1
    const [x3, y3, x4, y4] = p2
    const denominator = (y4 - y3) * (x2 - x1) - (x4 - x3) * (y2 - y1)
    if (denominator == 0) return false
    const a = y1 - y3
    const b = x1 - x3
    const numerator1 = (x4 - x3) * a - (y4 - y3) * b
    const numerator2 = (x2 - x1) * a - (y2 - y1) * b
    const t1 = numerator1 / denominator
    const t2 = numerator2 / denominator
    return t1 > 0 && t1 < 1 && t2 > 0 && t2 < 1
}

function wallRect(w) {
    const v = w.v !== false
    const lw = 10
    return v
        ? { x: w.x - lw / 2, y: w.y - w.L / 2, w: lw, h: w.L }
        : { x: w.x - w.L / 2, y: w.y - lw / 2, w: w.L, h: lw }
}

function wallSeg(w) {
    const v = w.v !== false
    return v
        ? [w.x, w.y + w.L / 2 + 55, w.x, w.y - w.L / 2 - 55]
        : [w.x - w.L / 2 - 55, w.y, w.x + w.L / 2 + 55, w.y]
}

function rectOverlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
}

function pointInRect(px, py, r, pad = 0) {
    return px > r.x - pad && px < r.x + r.w + pad && py > r.y - pad && py < r.y + r.h + pad
}

function validateMap(file, map) {
    const errors = []
    const warnings = []
    const walls = (map.wallinfo?.list ?? []).map(wallRect)
    const segs = (map.wallinfo?.list ?? []).map(wallSeg)
    const nodes = map.wallinfo?.node ?? {}
    const adj = map.wallinfo?.adj ?? {}

    if (!map.name) errors.push("缺少 name")
    if (!Array.isArray(map.playerPos) || map.playerPos.length != 2) errors.push("playerPos 非法")

    // 节点编号
    const ids = Object.keys(nodes).map(Number).sort((a, b) => a - b)
    for (let i = 0; i < ids.length; i++) {
        if (ids[i] !== i) {
            errors.push(`节点编号必须从 0 连续递增，发现 ${ids.join(",")}`)
            break
        }
    }
    if (Object.keys(adj).length != ids.length) {
        errors.push(`adj 的键数量(${Object.keys(adj).length})与节点数(${ids.length})不一致`)
    }

    // 节点位置
    for (const id of ids) {
        const [x, y] = nodes[id]
        if (x < 60 || x > CANVAS_W - 60 || y < 60 || y > CANVAS_H - 60) {
            errors.push(`节点 ${id} (${x},${y}) 过于靠近边界`)
        }
        walls.forEach((r, wi) => {
            if (pointInRect(x, y, r, 5)) {
                errors.push(`节点 ${id} (${x},${y}) 落在墙 #${wi} 内`)
            }
        })
    }

    // 邻接边可见性
    for (const u of Object.keys(adj)) {
        if (!(u in nodes)) {
            errors.push(`adj 引用了不存在的节点 ${u}`)
            continue
        }
        for (const v of adj[u]) {
            if (!(v in nodes)) {
                errors.push(`adj[${u}] 引用了不存在的节点 ${v}`)
                continue
            }
            if (Number(u) >= Number(v)) continue // 每条边只查一次
            const seg = [...nodes[u], ...nodes[v]]
            segs.forEach((s, wi) => {
                if (lineIntersect(s, seg)) {
                    errors.push(`边 ${u}-${v} 穿过了墙 #${wi} 的延长线`)
                }
            })
        }
    }
    // 对称性
    for (const u of Object.keys(adj)) {
        for (const v of adj[u]) {
            if (!(adj[v] ?? []).map(Number).includes(Number(u))) {
                warnings.push(`边 ${u}-${v} 不是双向的`)
            }
        }
    }
    // 连通性
    if (ids.length > 0) {
        const seen = new Set([0])
        const queue = [0]
        while (queue.length) {
            const cur = queue.shift()
            for (const v of adj[cur] ?? []) {
                if (!seen.has(v)) {
                    seen.add(v)
                    queue.push(v)
                }
            }
        }
        if (seen.size != ids.length) {
            errors.push(`邻接图不连通，节点 0 只能到达 ${[...seen].join(",")}`)
        }
    }

    // 出生点
    const checkSpawn = (label, x, y, halfW, halfH) => {
        // 与游戏内 noOut 一致：中心点距画布边缘至少 30 + 半个身位
        if (x < 30 + halfW || x > CANVAS_W - 30 - halfW || y < 30 + halfH || y > CANVAS_H - 30 - halfH) {
            errors.push(`${label} (${x},${y}) 超出可活动范围`)
        }
        const box = { x: x - halfW, y: y - halfH, w: halfW * 2, h: halfH * 2 }
        walls.forEach((r, wi) => {
            if (rectOverlap(box, r)) {
                errors.push(`${label} (${x},${y}) 与墙 #${wi} 重叠`)
            }
        })
    }
    if (Array.isArray(map.playerPos) && map.playerPos.length == 2) {
        checkSpawn("玩家出生点", map.playerPos[0], map.playerPos[1], 50, 50)
    }
    const info = map.enemyinfo ?? {}
    if (info.type == "fixed") {
        (info.list ?? []).forEach((e, i) => {
            if (!ENEMY_NAMES.includes(e.names)) {
                errors.push(`怪物 #${i} 名称非法: ${e.names}`)
            }
            const size = ENEMY_SIZE[e.names] ?? 100
            checkSpawn(`怪物 #${i} ${e.names}`, e.x, e.y, size / 2, size / 2)
        })
        if ((info.list ?? []).length == 0) errors.push("固定怪物列表为空")
    } else if (info.type == "random") {
        if (!(info.number > 0)) errors.push("随机怪物数量必须 > 0")
    } else {
        errors.push(`enemyinfo.type 非法: ${info.type}`)
    }

    // 场地道具 / 陷阱（可选）
    ;(map.props ?? []).forEach((p, i) => {
        if (!PROP_TYPES.includes(p.type)) errors.push(`道具 #${i} 类型非法: ${p.type}`)
        if (!(p.x >= 60 && p.x <= CANVAS_W - 60 && p.y >= 60 && p.y <= CANVAS_H - 60)) {
            errors.push(`道具 #${i} (${p.x},${p.y}) 超出场地`)
        }
        if (walls.some(r => pointInRect(p.x, p.y, r, 30))) errors.push(`道具 #${i} (${p.x},${p.y}) 与墙重叠`)
    })
    ;(map.traps ?? []).forEach((t, i) => {
        if (!TRAP_TYPES.includes(t.type)) errors.push(`陷阱 #${i} 类型非法: ${t.type}`)
        if (!(t.x >= 60 && t.x <= CANVAS_W - 60 && t.y >= 60 && t.y <= CANVAS_H - 60)) {
            errors.push(`陷阱 #${i} (${t.x},${t.y}) 超出场地`)
        }
        if (walls.some(r => pointInRect(t.x, t.y, r, 20))) errors.push(`陷阱 #${i} (${t.x},${t.y}) 与墙重叠`)
    })

    return { errors, warnings }
}

let failed = 0
const files = fs.readdirSync(mapDir).filter(f => f.endsWith(".json")).sort()
for (const file of files) {
    const map = JSON.parse(fs.readFileSync(path.join(mapDir, file), "utf8"))
    const { errors, warnings } = validateMap(file, map)
    const enemies = map.enemyinfo?.type == "fixed" ? (map.enemyinfo.list ?? []).length : map.enemyinfo?.number
    console.log(`\n[${file}] ${map.name} (id=${map.id}, 怪物=${enemies})`)
    warnings.forEach(w => console.log(`  ⚠ ${w}`))
    errors.forEach(e => console.log(`  ✗ ${e}`))
    if (errors.length == 0) console.log("  ✓ 校验通过")
    failed += errors.length
}
process.exit(failed > 0 ? 1 : 0)
