/**
 * 一次性迁移脚本：把 2000x1125 的旧关卡坐标按 1.8 倍放大到 3600x2025 世界，
 * 并为每张地图生成场地道具（props）与陷阱（traps）数据。
 *
 * 用法: node scripts/rescale-maps.mjs
 */
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const mapDir = path.join(__dirname, "..", "src", "map")
const SCALE = 1.8
const OLD_W = 2000
const OLD_H = 1125
const WORLD_W = OLD_W * SCALE
const WORLD_H = OLD_H * SCALE

function scalePoint(x, y) {
    return [Math.round(x * SCALE), Math.round(y * SCALE)]
}

function wallRect(w) {
    const v = w.v !== false
    return v
        ? { x: w.x - 5, y: w.y - w.L / 2, w: 10, h: w.L }
        : { x: w.x - w.L / 2, y: w.y - 5, w: w.L, h: 10 }
}

function seededRandom(seed) {
    let s = seed * 9301 + 49297
    return () => {
        s = (s * 9301 + 49297) % 233280
        return s / 233280
    }
}

for (const file of fs.readdirSync(mapDir).filter(f => f.endsWith(".json")).sort()) {
    const full = path.join(mapDir, file)
    const map = JSON.parse(fs.readFileSync(full, "utf8"))
    const alreadyScaled = map.playerPos[0] > OLD_W
    if (!alreadyScaled) {
        map.playerPos = scalePoint(map.playerPos[0], map.playerPos[1])
        map.enemyinfo.list?.forEach(e => { [e.x, e.y] = scalePoint(e.x, e.y) })
        map.wallinfo.list?.forEach(w => {
            [w.x, w.y] = scalePoint(w.x, w.y)
            w.L = Math.round(w.L * SCALE)
        })
        for (const key of Object.keys(map.wallinfo.node ?? {})) {
            map.wallinfo.node[key] = scalePoint(map.wallinfo.node[key][0], map.wallinfo.node[key][1])
        }
    }
    // 生成道具 / 陷阱（仅当缺失时）
    if (!map.props || !map.traps) {
        const walls = map.wallinfo.list.map(wallRect)
        const occupied = []
        occupied.push({ x: map.playerPos[0], y: map.playerPos[1], r: 220 })
        ;(map.enemyinfo.list ?? []).forEach(e => occupied.push({ x: e.x, y: e.y, r: 150 }))
        const rand = seededRandom(map.id * 37 + 11)
        const candidates = []
        const step = 180
        for (let y = 220; y <= WORLD_H - 220; y += step) {
            for (let x = 240; x <= WORLD_W - 240; x += step) {
                const jitterX = x + (rand() - 0.5) * 120
                const jitterY = y + (rand() - 0.5) * 120
                const hitWall = walls.some(w =>
                    jitterX > w.x - 90 && jitterX < w.x + w.w + 90 &&
                    jitterY > w.y - 90 && jitterY < w.y + w.h + 90
                )
                if (hitWall) continue
                const nearSpawn = occupied.some(o => Math.hypot(o.x - jitterX, o.y - jitterY) < o.r)
                if (nearSpawn) continue
                candidates.push([Math.round(jitterX), Math.round(jitterY)])
            }
        }
        // 打乱候选点
        for (let i = candidates.length - 1; i > 0; i--) {
            const j = Math.floor(rand() * (i + 1))
            const t = candidates[i]; candidates[i] = candidates[j]; candidates[j] = t
        }
        const diff = map.difficulty ?? 1
        const trapCount = 2 + Math.floor(diff / 2) // 2~4 个陷阱
        const propTypes = ["heal", "mana", "frenzy", "shield", "magnet", "bomb"]
        if (!map.traps) {
            map.traps = []
            for (let i = 0; i < trapCount && candidates.length; i++) {
                const [x, y] = candidates.pop()
                map.traps.push({ type: i % 2 === 0 ? "spike" : "poison", x, y })
            }
        }
        if (!map.props) {
            map.props = []
            // 道具数量随难度略增：6~8
            const propCount = Math.min(propTypes.length, 5 + Math.floor(diff / 2))
            for (let i = 0; i < propCount && candidates.length; i++) {
                const [x, y] = candidates.pop()
                map.props.push({ type: propTypes[i % propTypes.length], x, y })
            }
        }
    }
    fs.writeFileSync(full, JSON.stringify(map, null, 4) + "\n")
    console.log(`[${file}] ${map.name}: player=${map.playerPos}, props=${map.props.length}, traps=${map.traps.length}`)
}
