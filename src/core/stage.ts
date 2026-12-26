import { config, WORLD } from "./config";
import { Effects } from "./effects";
import { Enemy, type EnemyKind } from "./entities/enemy";
import { items } from "./entities/Items";
import { player } from "./entities/myself";
import { Wall } from "./entities/wall";
import { props } from "./entities/props";
import { traps } from "./entities/traps";
import { startLoop, stopLoop } from "./game";
import { gameState, isSimLive, runState, hud, triggerLevelIntro } from "./state";
import { stageMap, stageMaps } from "./utils/stageloader";
import { catapultspeedcontrol, ctx, player1, playerspeedcontrol } from "./world";
import { resetMouse } from "./input";
import { resetUpgrades, rollUpgradeChoices, runUpgrades } from "./upgrades";
import { snapCamera, resetShake } from "./camera";
import { recordClear, saveRun } from "./save";
import { resetBag } from "./bag";
import { mp as mpState, remotePlayers } from "./remote";
import { resetAbility, tickAbility } from "./ability";
import { resetEnemyBullets, updateHostBullets, updateMirrorBullets } from "./entities/ebullets";
import { applyLevelMod, levelMod, tickLevelMod } from "./levelMods";
import { sfx } from "./utils/audio";

// 当前关卡（复制不是引用）
var cmp: stageMap
//本关初始怪物数
var enemyTotal = 0
//计时累加器
var timeAcc = 0
var lastRunTime = 0

// ---------------- 怪物潮（吸血鬼幸存者风格）----------------
interface Wave {
  tick: number
  count: number
}
var waves: Wave[] = []
var waveIndex = 0
var tick = 0
// 关卡机制计时（仅房主 / 单人推进）
var mechTick = 0

const MAX_ALIVE_ENEMIES = 70

/** 联机人数倍率：每多 1 名玩家，敌人数量 +50%（单人 = 1，2 人 1.5，3 人 2，4 人 2.5） */
function playerMul(): number {
  return 1 + 0.5 * remotePlayers.size
}

/** 场上同时存活怪物上限：随队伍人数提高，避免多人时怪物潮被上限卡住 */
function maxAliveEnemies(): number {
  return Math.min(140, MAX_ALIVE_ENEMIES + 15 * remotePlayers.size)
}

/** 联机人数增加时，在原有固定怪物附近补充同类怪物（Boss 不额外复制） */
function scaleInitialList(list: Array<{ names: string, x: number, y: number }>, mul: number, spawn: number[]): Array<{ names: string, x: number, y: number }> {
  if (mul <= 1.0001 || !list.length) return list
  const pool = list.filter(e => e.names !== "ZombieKing")
  if (!pool.length) return list
  const extraCount = Math.min(48, Math.round(pool.length * (mul - 1)))
  const out = list.slice()
  for (let i = 0; i < extraCount; i++) {
    const src = pool[Math.floor(Math.random() * pool.length)]
    let x = src.x
    let y = src.y
    for (let tries = 0; tries < 30; tries++) {
      const a = Math.random() * Math.PI * 2
      const d = 90 + Math.random() * 150
      const nx = Math.max(140, Math.min(WORLD.W - 140, src.x + Math.cos(a) * d))
      const ny = Math.max(140, Math.min(WORLD.H - 140, src.y + Math.sin(a) * d))
      const inWall = (Wall.walllist as any[]).some(w =>
        Math.abs(w.x - nx) < (w.w + 110) / 2 + 10 && Math.abs(w.y - ny) < (w.h + 110) / 2 + 10
      )
      if (inWall) continue
      if (Math.hypot(nx - spawn[0], ny - spawn[1]) < 480) continue
      x = nx
      y = ny
      break
    }
    out.push({ names: src.names, x: Math.round(x), y: Math.round(y) })
  }
  return out
}

function buildWaves(mp: stageMap): Wave[] {
  const diff = Math.min(mp.difficulty ?? 1, 5) // 5 星以上波次规模封顶，高星关卡改用更高的血量 / 伤害与精英比例
  const mul = playerMul()
  const count = 2 + diff
  const list: Wave[] = []
  for (let i = 0; i < count; i++) {
    const size = Math.round((3 + diff + Math.floor(i / 2)) * mul)
    list.push({ tick: 360 + i * Math.max(330, 560 - diff * 26), count: size })
  }
  return list
}

function pendingWaveCount(): number {
  let n = 0
  for (let i = waveIndex; i < waves.length; i++) n += waves[i].count
  return n
}

function pickWaveKind(diff: number): EnemyKind {
  const r = Math.random()
  let acc = 0
  const pick = (kind: EnemyKind, w: number): EnemyKind | null => {
    acc += w
    return r < acc ? kind : null
  }
  if (diff >= 5) {
    const k = pick("Brute", diff >= 7 ? 0.13 : diff >= 6 ? 0.1 : 0.07)
    if (k) return k
  }
  if (diff >= 4) {
    const c = pick("Charger", 0.13)
    if (c) return c
    const g = pick("Ghost", 0.13)
    if (g) return g
  }
  if (diff >= 3) {
    const c = pick("Creeper", 0.15)
    if (c) return c
    const a = pick("Archer", 0.14)
    if (a) return a
  }
  if (diff >= 2) {
    const k = pick("Skeleton", 0.28)
    if (k) return k
  }
  return "Zombie"
}

function randomSpawnPos(px: number, py: number, minD: number, maxD: number): [number, number] {
  for (let tries = 0; tries < 40; tries++) {
    const a = Math.random() * Math.PI * 2
    const d = minD + Math.random() * (maxD - minD)
    let x = px + Math.cos(a) * d
    let y = py + Math.sin(a) * d
    x = Math.max(140, Math.min(WORLD.W - 140, x))
    y = Math.max(140, Math.min(WORLD.H - 140, y))
    const inWall = (Wall.walllist as any[]).some(w =>
      Math.abs(w.x - x) < (w.w + 110) / 2 + 10 && Math.abs(w.y - y) < (w.h + 110) / 2 + 10
    )
    if (!inWall) return [x, y]
  }
  return [px + 320, py]
}

function spawnWave(count: number, diff: number, label = "怪物潮来袭！") {
  const real = Math.min(count, Math.max(0, maxAliveEnemies() - Enemy.list.length))
  for (let k = 0; k < real; k++) {
    const [x, y] = randomSpawnPos(player1.x, player1.y, 620, 940)
    const z = Enemy.spawn(pickWaveKind(diff), x, y)
    if (z) {
      z.hunter = true
      z.setStatus(1)
      Effects.ring(x, y, 10, 80, "#f97316", 24, 5)
      Effects.burst(x, y, 8, ["#f97316", "#7c2d12", "#ffffff"], { speed: 4, life: 18, size: 5, additive: true })
    }
  }
  if (real > 0) {
    Effects.text(ctx, player1.x, player1.y - 150, label, 1400, "#fb923c")
  }
}

/** 第一关机制：补给空投 */
function supplyDrop() {
  const [x, y] = randomSpawnPos(player1.x, player1.y, 210, 460)
  Effects.ring(x, y, 16, 110, "#4ade80", 24, 6)
  Effects.burst(x, y, 14, ["#4ade80", "#38bdf8", "#ffffff"], { speed: 5, life: 22, size: 5, additive: true, glow: true })
  Effects.text(ctx, x, y - 56, "补给空投！", 1100, "#4ade80")
  if (Math.random() < 0.5) items.list.push(new items.heal(x, y))
  else items.list.push(new items.supply(x, y))
}

/** 第八关机制：幽灵增援（人数越多增援越多） */
function ghostReinforce() {
  const count = Math.max(2, Math.round(2 * playerMul()))
  for (let i = 0; i < count; i++) {
    const [x, y] = randomSpawnPos(player1.x, player1.y, 660, 980)
    const g = Enemy.spawn("Ghost", x, y)
    if (g) {
      g.hunter = true
      g.setStatus(1)
      Effects.ring(x, y, 10, 84, "#a5f3fc", 24, 5)
      Effects.burst(x, y, 10, ["#a5f3fc", "#67e8f9", "#ffffff"], { speed: 3.5, life: 22, size: 5, additive: true, glow: true })
    }
  }
  Effects.text(ctx, player1.x, player1.y - 150, "幽灵增援！", 1400, "#a5f3fc")
}

/** 房主 / 单人的关卡机制计时（依赖快照同步或本地模拟） */
function runHostMechanic() {
  mechTick++
  const diff = cmp.difficulty ?? 1
  if (levelMod.id === "supply") {
    if (mechTick === 360 || (mechTick > 360 && (mechTick - 360) % 720 === 0)) supplyDrop()
  } else if (levelMod.id === "ghost") {
    if (mechTick === 480 || (mechTick > 480 && (mechTick - 480) % 840 === 0)) ghostReinforce()
  } else if (levelMod.id === "undead") {
    if (mechTick === 720 || (mechTick > 720 && (mechTick - 720) % 1320 === 0)) {
      spawnWave(Math.round((2 + diff) * playerMul()), diff, "亡灵增援！")
    }
  }
}

// TODO: Implement the connectNodes function
function connectNodes(stage: stageMap, color: string = "green"): void {
  if (config.showpath) {

    const { node, adj } = stage.wallinfo;
    // 遍历所有节点
    for (const nodeId in adj) {
      const nodePos = node[nodeId]; // 当前节点的坐标
      const connections = adj[nodeId]; // 当前节点连接的所有节点
      // 遍历当前节点的所有连接
      for (const connectedNodeId of connections) {
        const connectedNodePos = node[connectedNodeId.toString()]; // 连接节点的坐标
        ctx.lineWidth = 5
        ctx.beginPath()
        ctx.moveTo(nodePos[0], nodePos[1])
        ctx.lineTo(connectedNodePos[0], connectedNodePos[1])
        ctx.strokeStyle = color
        ctx.closePath()
        ctx.stroke()
        ctx.lineWidth = 1
        ctx.strokeStyle = "black"
      }
    }
  }
}

function spawnEnemies(mp: stageMap) {
  const mul = playerMul()
  if (mp.enemyinfo.type == "fixed") {
    Enemy.craet(scaleInitialList(mp.enemyinfo.list, mul, mp.playerPos));
  } else if (mp.enemyinfo.type == "random") {
    Enemy.random(Math.round((<number>mp.enemyinfo.number) * mul));
  }
  enemyTotal = Enemy.list.length
  gameState.totalEnemies = enemyTotal
  gameState.enemiesLeft = enemyTotal
  gameState.kills = 0
  gameState.score = 0
  gameState.time = 0
  gameState.combo = 0
  gameState.comboTimer = 0
  timeAcc = 0
  lastRunTime = 0
}

/** 载入怪物潮 / 道具 / 陷阱并重置关卡计时 */
function setupStage(mp: stageMap) {
  Enemy.setDifficulty(mp.difficulty ?? 1)
  resetAbility()
  mechTick = 0
  if (mpState.guest) {
    // 客机：怪物潮由房主快照驱动
    waves = []
    waveIndex = 0
    tick = 0
    props.load(mp.props)
    traps.load(mp.traps)
    return
  }
  waves = buildWaves(mp)
  waveIndex = 0
  tick = 0
  enemyTotal = Enemy.list.length + waves.reduce((s, w) => s + w.count, 0)
  gameState.totalEnemies = enemyTotal
  gameState.enemiesLeft = enemyTotal
  props.load(mp.props)
  traps.load(mp.traps)
}

function init() {
  cmp = JSON.parse(JSON.stringify(stageMaps.maplist[0]));
  gameState.levelIndex = 0
  gameState.levelName = cmp.name
  applyLevelMod(0)
  Enemy.setDifficulty(cmp.difficulty ?? 1)
  const p = new player(ctx, cmp.playerPos[0], cmp.playerPos[1]);
  Wall.creat(cmp.wallinfo);
  spawnEnemies(cmp)
  setupStage(cmp)
  snapCamera(p.x, p.y)
  return p;
}

/**
 * 重置并载入关卡（不启动循环）
 */
function restage(mp: stageMap, index?: number) {
  cmp = JSON.parse(JSON.stringify(mp));
  if (index !== undefined) {
    gameState.levelIndex = index
  }
  gameState.levelName = cmp.name || "自定义关卡"
  applyLevelMod(gameState.levelIndex)
  mechTick = 0

  // 重置玩家状态
  player1.x = mp.playerPos[0]
  player1.y = mp.playerPos[1]
  player1.HP = player.MaxHP
  player1.MP = player.MaxMP
  player1.stamina = player.Maxstamina
  player1.alive = true
  player1.vx = 0
  player1.vy = 0
  player.moveSpeed = player.baseSpeed
  player.isInvincible = false
  player.invincibleTimer = 0
  player.hurtFlash = 0
  player.atShootInterval = false
  player.lastShootTime = 0
  player.lastRegenTime = 0
  player.imgp = player.imgcenter
  player.shootingList.length = 0
  player1.dashTime = 0
  player1.dashCooldown = 0
  player1.shieldTimer = 0
  player1.frenzyTimer = 0
  player1.rangeBuffTimer = 0
  player1.vulnTimer = 0
  player1.slowTimer = 0
  playerspeedcontrol.set(0, 0)
  catapultspeedcontrol.on = false
  catapultspeedcontrol.set(0, 0)
  resetMouse()

  // 重置场景
  Enemy.list = []
  Wall.walllist = []
  items.list.length = 0
  Effects.clear()
  resetEnemyBullets()
  resetShake()
  hud.bossName = ""
  hud.bossCount = 0
  hud.bossHp = 0
  hud.bossMax = 0
  // 先重建石墙：后续按人数补充怪物时用墙体做落点校验
  Wall.creat(mp.wallinfo)

  if (mpState.guest) {
    // 客机：不生成本地怪物，等待房主快照镜像
    enemyTotal = 0
    gameState.totalEnemies = 0
    gameState.enemiesLeft = 0
    gameState.kills = 0
    gameState.score = 0
    gameState.time = 0
    gameState.combo = 0
    gameState.comboTimer = 0
    timeAcc = 0
    lastRunTime = 0
  } else {
    Enemy.setDifficulty(mp.difficulty ?? 1)
    spawnEnemies(mp)
  }
  setupStage(mp)
  snapCamera(player1.x, player1.y)
}

function run() {
  Wall.drawall();
  traps.loop();
  props.loop();
  if (mpState.guest) {
    Enemy.drawMirrors();
    updateMirrorBullets();
  } else {
    updateHostBullets();
    Enemy.movement();
  }
  items.loop();
  Effects.loop();
  connectNodes(cmp);
  tick++;
  const live = isSimLive()
  tickLevelMod(performance.now())
  tickAbility();
  // 怪物潮刷新 & 经验升级
  if (live) {
    // 联机中升级选择不会暂停世界（避免选强化时处于无敌），单人仍暂停
    if (runState.pendingLevels > 0 && player1.alive && (gameState.status === "playing" || gameState.status === "levelup")) {
      runState.pendingLevels--
      rollUpgradeChoices()
      if (!runUpgrades.picked) {
        gameState.status = "levelup"
        resetMouse()
        if (!mpState.playing) stopLoop()
      }
    }
    if (!mpState.guest) {
      while (waveIndex < waves.length && tick >= waves[waveIndex].tick && Enemy.list.length < maxAliveEnemies()) {
        spawnWave(waves[waveIndex].count, cmp.difficulty ?? 1)
        waveIndex++
      }
      runHostMechanic()
      if (tick % 600 === 0 && !mpState.playing) saveRun()
    }
  }
  if (!mpState.guest) {
    gameState.enemiesLeft = Enemy.list.length + pendingWaveCount()
    //连杀计时
    if (gameState.comboTimer > 0) {
      gameState.comboTimer--
      if (gameState.comboTimer <= 0) {
        gameState.comboTimer = 0
        gameState.combo = 0
      }
    }
    //按真实时间计时（暂停后的首帧间隔会被截断，不计入）
    var now = performance.now()
    if (lastRunTime > 0 && live) {
      timeAcc += Math.min(now - lastRunTime, 200)
      if (timeAcc >= 1000) {
        timeAcc -= 1000
        gameState.time++
      }
    }
    lastRunTime = now
    const canClear = gameState.status === "playing" || (mpState.playing && gameState.status === "dead")
    if (live && canClear && enemyTotal > 0 && Enemy.list.length == 0 && waveIndex >= waves.length) {
      gameState.status = "clear"
      rollUpgradeChoices()
      sfx("win")
      if (!mpState.playing) {
        recordClear(gameState.levelIndex, gameState.score, gameState.time, gameState.kills)
        // 通关后把存档进度记为下一关（若存在）
        const nextIndex = Math.min(stageMaps.maplist.length - 1, gameState.levelIndex + 1)
        saveRun(nextIndex)
        stopLoop()
      }
    }
  }
}

/** 载入指定关卡（不启动循环） */
function load(index: number) {
  const mp = stageMaps.maplist[index]
  if (!mp) {
    return
  }
  restage(mp, index)
}

/** 从头开始指定关卡 */
function play(index: number) {
  load(index)
  gameState.status = "playing"
  startLoop()
  // 关卡开场过渡：单人弹出战备界面（暂停世界直到点「开始战斗」），联机显示非阻塞标题横幅
  triggerLevelIntro(gameState.levelIndex, gameState.levelName, cmp.desc ?? "", cmp.difficulty ?? 1)
  if (!mpState.playing) saveRun()
}

/** 游玩导入/自定义关卡 */
function playMap(mp: stageMap) {
  resetUpgrades()
  resetBag()
  restage(mp)
  gameState.status = "playing"
  startLoop()
  triggerLevelIntro(gameState.levelIndex, gameState.levelName, mp.desc ?? "", mp.difficulty ?? 1)
}

function retry() {
  play(gameState.levelIndex)
}

function next() {
  if (gameState.levelIndex + 1 < stageMaps.maplist.length) {
    play(gameState.levelIndex + 1)
  }
}

export const Stage = {
  init,
  run,
  restage,
  load,
  play,
  playMap,
  retry,
  next,
};
