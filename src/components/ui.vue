<template>
    <div id="cover">
        <aside id="menu_left">
            <div class="brand">
                <span class="brand-mark">M</span>
                <span class="brand-name">MCTATO</span>
            </div>
            <div v-for="name, index in tabname" :key="name" class="nav-item" :class="{ active: id == index }"
                @click="id = index">
                {{ name }}
            </div>
            <div class="nav-footer">v0.2</div>
        </aside>

        <main id="menu_content">
            <!-- 主页 -->
            <section v-show="id == 0" class="tab-page tab-home">
                <div class="hero">
                    <div class="hero-badge">MINECRAFT · 弹幕射击</div>
                    <h1 class="hero-title">MCTATO</h1>
                    <p class="hero-sub">在僵尸、骷髅与苦力怕的围城中杀出一条血路</p>
                    <div class="hero-actions">
                        <template v-if="gameState.status === 'paused' || gameState.status === 'mpmenu'">
                            <button class="btn-primary big" @click="start()">继续游戏</button>
                        </template>
                        <template v-else-if="saveState.run">
                            <button class="btn-primary big" @click="continueRun()">
                                继续上局 · 第 {{ saveState.run.levelIndex + 1 }} 关 · Lv.{{ saveState.run.level }}
                            </button>
                            <button class="btn-ghost big" @click="startNew()">开始新游戏</button>
                        </template>
                        <template v-else>
                            <button class="btn-primary big" @click="startNew()">开始游戏</button>
                        </template>
                        <button class="btn-ghost big" @click="id = 1">选择关卡</button>
                        <button class="btn-ghost big" @click="id = 3">成长天赋</button>
                        <button class="btn-ghost big" @click="id = 6">多人联机</button>
                    </div>
                    <div v-if="gameState.status === 'mpmenu'" class="save-hint mp-live-hint">
                        联机中打开菜单不会暂停战斗，角色仍在战场上，请尽快点击「继续游戏」返回！
                    </div>
                    <div v-if="saveState.run && gameState.status !== 'paused'" class="save-hint">
                        检测到未完成的冒险：第 {{ saveState.run.levelIndex + 1 }} 关 · Lv.{{ saveState.run.level }} · 强化 {{ ownedCount }} 项 · 饰品 {{ saveState.run.equipment?.owned?.length ?? 0 }} 件
                    </div>
                </div>
                <div class="keys">
                    <div v-if="!even.userAgent_pc" class="key-card mobile-card">
                        <div class="key-row"><kbd>左摇杆</kbd><kbd>右摇杆</kbd><kbd>闪避</kbd></div>
                        <span>移动 · 手动瞄准射击（松开后自动瞄准最近敌人）· 冲刺闪避</span>
                    </div>
                    <div class="key-card">
                        <div class="key-row"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></div>
                        <span>移动</span>
                    </div>
                    <div class="key-card">
                        <div class="key-row"><kbd>鼠标左键</kbd></div>
                        <span>朝准星连续射击（默认自动瞄准最近敌人）</span>
                    </div>
                    <div class="key-card">
                        <div class="key-row"><kbd>鼠标右键</kbd><kbd>空格</kbd></div>
                        <span>冲刺闪避（短暂无敌，消耗体力）</span>
                    </div>
                    <div class="key-card">
                        <div class="key-row"><kbd>场地</kbd></div>
                        <span>拾取道具与饰品、躲避地刺与毒沼、吸收经验宝石升级</span>
                    </div>
                    <div class="key-card">
                        <div class="key-row"><kbd>Q</kbd><kbd>E</kbd><kbd>滚轮</kbd></div>
                        <span>切换武器（5 种武器各有不同攻击方式）</span>
                    </div>
                    <div class="key-card">
                        <div class="key-row"><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd><kbd>4</kbd><kbd>5</kbd><kbd>6</kbd></div>
                        <span>使用背包里的消耗品</span>
                    </div>
                    <div class="key-card">
                        <div class="key-row"><kbd>B</kbd><kbd>Tab</kbd></div>
                        <span>打开背包（消耗品 / 饰品 / 强化 / 属性）</span>
                    </div>
                    <div class="key-card">
                        <div class="key-row"><kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd></div>
                        <span>八方向连射</span>
                    </div>
                    <div class="key-card">
                        <div class="key-row"><kbd>Shift</kbd></div>
                        <span>持续加速（消耗体力）</span>
                    </div>
                    <div class="key-card">
                        <div class="key-row"><kbd>ESC</kbd></div>
                        <span>暂停 / 菜单</span>
                    </div>
                </div>
            </section>

            <!-- 关卡 -->
            <section v-show="id == 1" class="tab-page">
                <h2 class="tab-title">关卡选择</h2>
                <div class="level-grid">
                    <div v-for="(map, index) in stageMaps.maplist" :key="map.id" class="level-card" :class="{ locked: !isUnlocked(index) }">
                        <div class="level-head">
                            <span class="level-no">{{ String(index + 1).padStart(2, '0') }}</span>
                            <span class="level-diff">
                                <span class="star on">{{ '★'.repeat(Math.min(7, map.difficulty ?? 1)) }}</span>
                                <span class="star">{{ '★'.repeat(Math.max(0, 7 - (map.difficulty ?? 1))) }}</span>
                            </span>
                        </div>
                        <div class="level-name">{{ map.name }}</div>
                        <div class="level-desc">{{ map.desc ?? '自定义关卡' }}</div>
                        <div class="level-mech" :style="{ '--c': mechOf(index).color }">
                            <b>{{ mechOf(index).glyph }} {{ mechOf(index).name }}</b>{{ mechOf(index).desc }}
                        </div>
                        <div v-if="getRecord(index).cleared" class="level-record">
                            已通关 · 最高分 {{ getRecord(index).bestScore }} · 最快 {{ fmtTime(getRecord(index).bestTime) }}
                        </div>
                        <div class="level-foot">
                            <span class="level-enemies">
                                {{ isUnlocked(index)
                                    ? '敌人 × ' + (map.enemyinfo.type == 'fixed' ? map.enemyinfo.list.length : map.enemyinfo.number)
                                    : '未解锁：通关上一关后开放' }}
                            </span>
                            <div class="level-actions">
                                <button class="btn-primary sm" :disabled="!isUnlocked(index)" @click="selectLevel(index)">
                                    {{ isUnlocked(index) ? '开始' : '未解锁' }}
                                </button>
                                <button class="btn-ghost sm" @click="openModal(map)">详情</button>
                            </div>
                        </div>
                    </div>
                </div>

                <JsonModal v-model="isModalOpen" :jsonData="currentMap" />

                <details class="import-box">
                    <summary>导入自定义关卡 (JSON)</summary>
                    <textarea v-model="jss" rows="8" spellcheck="false"></textarea>
                    <div class="import-actions">
                        <button class="btn-primary sm" @click="redd(jss)">载入并开始</button>
                        <img :src="imgload.t.src" alt="关卡数据定义">
                    </div>
                </details>
            </section>

            <!-- 属性 / 图鉴 -->
            <section v-show="id == 2" class="tab-page">
                <h2 class="tab-title">角色属性</h2>
                <div class="stat-grid">
                    <div class="stat-card"><div class="stat-label">生命上限 HP</div><div class="stat-value">{{ player.MaxHP }}</div></div>
                    <div class="stat-card"><div class="stat-label">蓝量上限 MP</div><div class="stat-value">{{ player.MaxMP }}</div></div>
                    <div class="stat-card"><div class="stat-label">体力上限</div><div class="stat-value">{{ player.Maxstamina }}</div></div>
                    <div class="stat-card"><div class="stat-label">基础移速</div><div class="stat-value">{{ player.baseSpeed }}</div></div>
                    <div class="stat-card"><div class="stat-label">冲刺加成</div><div class="stat-value">+{{ player.speedAdd }}</div></div>
                    <div class="stat-card"><div class="stat-label">每秒回蓝</div><div class="stat-value">{{ player.MPRegenRate }}</div></div>
                    <div class="stat-card"><div class="stat-label">射击间隔</div><div class="stat-value">{{ player.ShootInterval }}<small>ms</small></div></div>
                    <div class="stat-card"><div class="stat-label">最大弹幕</div><div class="stat-value">{{ player.Maxshot }}</div></div>
                    <div class="stat-card"><div class="stat-label">当前武器</div><div class="stat-value" :style="{ color: currentWeapon().color }">{{ currentWeapon().name }}</div></div>
                    <div class="stat-card"><div class="stat-label">单发伤害</div><div class="stat-value">{{ (currentWeapon().damage * player.damageMul).toFixed(1) }}</div></div>
                    <div class="stat-card"><div class="stat-label">攻击间隔</div><div class="stat-value">{{ Math.round(currentWeapon().interval * player.ShootInterval / 100) }}<small>ms</small></div></div>
                    <div class="stat-card"><div class="stat-label">吸附距离</div><div class="stat-value">{{ player.adsorbentPosition }}</div></div>
                    <div class="stat-card"><div class="stat-label">主动能力</div><div class="stat-value small">{{ abilityName }}</div></div>
                    <div class="stat-card"><div class="stat-label">传承强化</div><div class="stat-value small">{{ legacyName }}</div></div>
                </div>

                <h2 class="tab-title">武器</h2>
                <div class="enemy-grid">
                    <div v-for="w in weaponList" :key="w.id" class="enemy-card" :class="{ 'weapon-locked': !w.unlocked }">
                        <div class="enemy-info">
                            <div class="enemy-name" :style="{ color: w.unlocked ? w.color : '#64748b' }">
                                {{ w.unlocked ? w.glyph : '锁' }} · {{ w.unlocked ? w.name : '未解锁武器' }}
                                <span v-if="w.unlocked" class="weapon-lv">熟练度 Lv.{{ w.level }} / {{ WEAPON_MAX_LEVEL }}</span>
                            </div>
                            <div v-if="w.unlocked" class="enemy-desc">{{ w.desc }}（伤害 {{ w.damage }}<template v-if="w.melee"> · 近战范围 {{ w.melee }} · 间隔 {{ w.interval }}ms</template><template v-else> · 间隔 {{ w.interval }}ms · 弹数 {{ w.count }} · 射程 {{ w.range }}</template>）</div>
                            <div v-else class="enemy-desc">解锁条件：{{ w.req }}（{{ weaponProgressText(w) }}）</div>
                        </div>
                    </div>
                </div>

                <h2 class="tab-title">敌人图鉴</h2>
                <div class="enemy-grid">
                    <div v-for="e in enemies" :key="e.name" class="enemy-card">
                        <div class="enemy-sprite" :style="spriteStyle(e.col, e.row)"></div>
                        <div class="enemy-info">
                            <div class="enemy-name">{{ e.name }}<span class="enemy-score">+{{ e.score }} 分</span></div>
                            <div class="enemy-desc">{{ e.desc }}</div>
                        </div>
                    </div>
                </div>
            </section>

            <!-- 成长：永久天赋 / 主动能力 / 传承强化 -->
            <section v-show="id == 3" class="tab-page tab-growth">
                <h2 class="tab-title">成长 · 天赋与传承</h2>
                <div class="talent-head">
                    <div class="talent-points">
                        <span>可用天赋点</span>
                        <b>{{ talentState.points }}</b>
                        <small>累计获得 {{ talentState.earned }}</small>
                    </div>
                    <p class="talent-tip">通关关卡获得天赋点：首次通关 = 关卡难度星级（1~5 点，6 星以上关卡仍按 5 点），重复通关 +1。永久天赋、主动能力每次开局都会生效（单人与联机均可使用）。</p>
                </div>

                <h3 class="sub-title">永久天赋</h3>
                <div class="talent-grid">
                    <div v-for="t in TALENTS" :key="t.id" class="talent-card" :style="{ '--c': t.color }">
                        <span class="talent-glyph">{{ t.glyph }}</span>
                        <div class="talent-info">
                            <div class="talent-name">{{ t.name }} <b>Lv.{{ talentState.owned[t.id] || 0 }} / {{ t.maxLevel }}</b></div>
                            <div class="talent-desc">{{ t.desc }}</div>
                            <div class="talent-pips">
                                <i v-for="n in t.maxLevel" :key="n" :class="{ on: (talentState.owned[t.id] || 0) >= n }"></i>
                            </div>
                        </div>
                        <button class="btn-primary sm" :disabled="!canBuyTalent(t.id)" @click="buy(t.id)">
                            {{ (talentState.owned[t.id] || 0) >= t.maxLevel ? '已满' : '升级 ' + talentCost(t.id) + ' 点' }}
                        </button>
                    </div>
                </div>

                <h3 class="sub-title">武器精通 <small>初始只有凋零法球，通关与击杀逐步解锁新武器；使用武器击杀累积熟练度，每级 +8% 伤害 / -3% 间隔 / +3% 射程</small></h3>
                <div class="talent-grid weapon-growth-grid">
                    <div v-for="w in weaponList" :key="w.id" class="talent-card weapon-growth-card"
                        :class="{ locked: !w.unlocked }" :style="{ '--c': w.color }">
                        <span class="talent-glyph">{{ w.unlocked ? w.glyph : '锁' }}</span>
                        <div class="talent-info">
                            <div class="talent-name">
                                {{ w.name }}
                                <b v-if="w.unlocked">Lv.{{ w.level }} · 熟练度 {{ w.xp }}<template v-if="w.next > 0"> / {{ w.next }}</template></b>
                                <b v-else>未解锁</b>
                            </div>
                            <div v-if="w.unlocked" class="talent-desc">
                                <template v-if="w.melee">近战横扫（范围 {{ w.melee }}） · 伤害 {{ w.damage }} · 间隔 {{ w.interval }}ms</template>
                                <template v-else>{{ w.desc }} · 伤害 {{ w.damage }} · 射程 {{ w.range }} · 间隔 {{ w.interval }}ms</template>
                            </div>
                            <div v-else class="talent-desc">{{ w.req }}（{{ weaponProgressText(w) }}）</div>
                            <div v-if="w.unlocked" class="weapon-xp-bar"><i :style="{ width: weaponXpPct(w) }"></i></div>
                        </div>
                    </div>
                </div>

                <h3 class="sub-title">主动能力 <small>解锁后装备一个，对局中按 R 或点击 HUD 按钮释放</small></h3>
                <div class="ability-grid">
                    <div v-for="a in ABILITY_DEFS" :key="a.id" class="talent-card ability-card"
                        :class="{ equipped: talentState.ability === a.id }" :style="{ '--c': a.color }">
                        <span class="talent-glyph">{{ a.glyph }}</span>
                        <div class="talent-info">
                            <div class="talent-name">
                                {{ a.name }}
                                <b v-if="talentState.abilities[a.id]" class="ab-owned">已解锁</b>
                                <b v-else>冷却 {{ Math.round(a.cooldown / 60) }} 秒</b>
                            </div>
                            <div class="talent-desc">{{ a.desc }}</div>
                        </div>
                        <button v-if="!talentState.abilities[a.id]" class="btn-primary sm"
                            :disabled="talentState.points < a.cost" @click="unlockAbility(a.id)">解锁 {{ a.cost }} 点</button>
                        <button v-else class="btn-ghost sm" :disabled="talentState.ability === a.id"
                            @click="equipAbility(a.id)">{{ talentState.ability === a.id ? '已装备' : '装备' }}</button>
                    </div>
                </div>

                <h3 class="sub-title">传承强化 <small>下一局开局自带所选强化 Lv.1（可选择本局已有的强化，或任意一项强化）</small></h3>
                <div class="legacy-grid">
                    <button class="legacy-item" :class="{ on: !talentState.legacy }" @click="setLegacy('')">不传承</button>
                    <button v-for="u in UPGRADES" :key="u.id" class="legacy-item"
                        :class="{ on: talentState.legacy === u.id }" :style="{ '--c': u.color }"
                        :title="u.name + '：' + u.desc" @click="setLegacy(u.id)">
                        <span class="lg-glyph">{{ u.glyph }}</span>{{ u.name }}
                    </button>
                </div>
                <p class="talent-tip legacy-now">当前传承：<b>{{ legacyName }}</b></p>
            </section>

            <!-- 设置 -->
            <section v-show="id == 4" class="tab-page">
                <h2 class="tab-title">设置</h2>
                <div class="settings-grid">
                    <div class="setting-card">
                        <label>帧率上限</label>
                        <select v-model.number="settings.fps">
                            <option :value="30">30 FPS（省电）</option>
                            <option :value="60">60 FPS</option>
                        </select>
                    </div>
                    <div class="setting-card">
                        <label>自动瞄准射击</label>
                        <label class="toggle-row">
                            <input type="checkbox" v-model="settings.autoFire">
                            <span>不按鼠标时自动攻击最近的敌人（类吸血鬼幸存者）</span>
                        </label>
                    </div>
                    <div class="setting-card">
                        <label>音量 <span class="setting-val">{{ Math.round(settings.volumes * 100) }}%</span></label>
                        <input type="range" min="0" max="1" step="0.01" v-model.number="settings.volumes">
                    </div>
                    <div class="setting-card">
                        <label>显示</label>
                        <div class="btn-row">
                            <button class="btn-ghost sm" @click="enterFullscreen()">全屏</button>
                            <button class="btn-ghost sm" @click="exitFullscreen()">退出全屏</button>
                            <button class="btn-ghost sm" @click="$(gui.domElement).toggle()">调试面板</button>
                        </div>
                    </div>
                    <div class="setting-card wide">
                        <label>存档</label>
                        <div class="save-info">
                            <span>已解锁关卡：<b>{{ saveState.unlocked + 1 }} / {{ stageMaps.maplist.length }}</b></span>
                            <span>累计击杀：<b>{{ saveState.totals.kills }}</b></span>
                            <span>游戏局数：<b>{{ saveState.totals.runs }}</b></span>
                            <span>天赋点：<b>{{ talentState.points }}（累计 {{ talentState.earned }}）</b></span>
                            <span>当前进度：<b>{{ saveState.run ? '第 ' + (saveState.run.levelIndex + 1) + ' 关 · Lv.' + saveState.run.level : '无进行中的对局' }}</b></span>
                        </div>
                        <div class="btn-row">
                            <button class="btn-ghost sm" :class="{ 'confirm-danger': resetConfirm }" @click="onResetSave()">{{ resetConfirm ? '再次点击确认清除' : '清除存档' }}</button>
                            <span v-if="resetConfirm" class="reset-warn">将清空关卡进度、天赋、武器熟练度与未完成的一局</span>
                        </div>
                    </div>
                    <div class="setting-card wide">
                        <label>虚拟手柄静止位置</label>
                        <p class="setting-tip">左右两侧 38% 为摇杆安全区（避开刘海与顶部 HUD），触屏时摇杆会在落点处生成，下面只调整未触控时的提示位置。</p>
                        <div class="slider-row">
                            <span>左摇杆 左 {{ wz.L.left }}%</span>
                            <input type="range" min="0" max="38" v-model.number="wz.L.left">
                        </div>
                        <div class="slider-row">
                            <span>左摇杆 底 {{ wz.L.bottom }}%</span>
                            <input type="range" min="0" max="60" v-model.number="wz.L.bottom">
                        </div>
                        <div class="slider-row">
                            <span>右摇杆 右 {{ wz.R.right }}%</span>
                            <input type="range" min="0" max="38" v-model.number="wz.R.right">
                        </div>
                        <div class="slider-row">
                            <span>右摇杆 底 {{ wz.R.bottom }}%</span>
                            <input type="range" min="0" max="60" v-model.number="wz.R.bottom">
                        </div>
                        <button class="btn-ghost sm" @click="resetWz()">重置手柄位置</button>
                    </div>
                </div>
            </section>

            <!-- 关于 -->
            <section v-show="id == 5" class="tab-page">
                <h2 class="tab-title">关于</h2>
                <div class="about-card">
                    <p class="about-title">MCTATO</p>
                    <p>基于 Vue 3 + Vite + TypeScript + Canvas 2D 的 Minecraft 风格俯视角弹幕射击小游戏。</p>
                    <ul>
                        <li>武器系统：凋零法球 / 骨矛散射 / 迅捷连弩 / 烈焰火球 / 追踪魂弹 / 回旋骨镖 / 重岩战斧（近战横扫），Q / E 或滚轮切换；武器通过通关与击杀逐步解锁，并用击杀累积熟练度永久变强（最高 Lv.5）</li>
                        <li>鼠标瞄准射击、右键 / 空格冲刺闪避、自动瞄准</li>
                        <li>类 Rogue / 幸存者成长：怪物潮、经验宝石、升级三选一，14 种强化 + 16 种饰品护符可叠加，每 10 连杀掉落奖励</li>
                        <li>增益与负面状态：鹰眼药剂（射程 +50%）、狂暴、护盾；被撞 / 被踩会陷入易伤、减速，霜冻护符可反过来减速敌人</li>
                        <li>永久成长：通关获得天赋点提升永久属性、解锁 4 个主动能力（R 释放：霜爆新星 / 相位闪现 / 圣光壁垒 / 净化祷言）、选择一项「传承」强化带入下一局</li>
                        <li>10 张关卡，6 套风格化像素主题场景（草原 / 砂岩 / 雪原 / 下界 / 末地 / 矿洞）；难度星级 1~7 逐关递增，敌人血量 / 伤害随难度成长</li>
                        <li>每关独特机制：补给空投、横风走廊、沙暴、连锁引爆、王者召唤、黑暗矿洞、熔岩喷发、幽灵增援、亡灵不息、终焉弹幕</li>
                        <li>阵亡后没有原地复活：单人重开本关（保留本局强化与饰品）；联机中阵亡会化作幽灵，可穿墙自由移动观战，等待房主重开或进入下一关</li>
                        <li>关卡开场过渡：单人进入关卡前弹出战备界面（关卡标题、注意事项、可切换护符与武器），联机显示不阻塞战斗的标题横幅；HUD 右侧显示已装备护符（像素贴图）</li>
                        <li>联机按关卡顺序解锁：房主只能选择已解锁关卡，通关后本次房间自动解锁下一关；联机背包以右侧抽屉显示，不遮挡左侧战场</li>
                        <li>敌人：僵尸、骷髅、苦力怕（读条自爆）、冲锋野猪（蓄力冲撞 + 易伤）、幽灵（穿墙 + 减速）、骷髅射手（远程放箭）、巨型僵尸（抗击退精英）与僵尸王 Boss</li>
                        <li>背包系统：场地道具拾取入包（1-7 快捷使用），B / Tab 打开背包装备饰品护符、查看强化与属性</li>
                        <li>存档系统：关卡解锁、最佳战绩、永久天赋、武器熟练度、设置与当前一局自动保存（localStorage）</li>
                        <li>多人联机（最多 4 人）：公共房间大厅 / 快速匹配 / 房间码，房主模拟怪物与掉落；联机中升级、背包、菜单都不会暂停或无敌</li>
                        <li>移动端：左右两侧安全区虚拟摇杆（支持多点触控）、右摇杆瞄准、闪避与能力按钮，横屏自适应界面</li>
                    </ul>
                    <a href="https://github.com/2412322029/mctato" target="_blank">github.com/2412322029/mctato</a>
                </div>
            </section>

            <!-- 联机 -->
            <section v-show="id == 6" class="tab-page tab-mp">
                <h2 class="tab-title">多人联机</h2>

                <!-- 未进入房间 -->
                <div v-if="!net.room" class="mp-card">
                    <div class="mp-field">
                        <label class="mp-label">玩家昵称</label>
                        <input class="mp-input" v-model="net.name" maxlength="12" placeholder="输入昵称（最多 12 字）" spellcheck="false">
                    </div>
                    <label class="toggle-row mp-public-toggle">
                        <input type="checkbox" v-model="net.publicRoom">
                        <span>公开房间（会出现在下方公共房间列表，其他人可以直接搜索加入）</span>
                    </label>
                    <div class="mp-row">
                        <button class="btn-primary big" :disabled="net.busy" @click="createRoom()">创建房间</button>
                        <button class="btn-ghost big" :disabled="net.busy" @click="quickJoin()">快速加入</button>
                        <div class="mp-join">
                            <input class="mp-input code" v-model="joinCode" maxlength="4" placeholder="房间码"
                                spellcheck="false" @keyup.enter="joinRoom(joinCode)">
                            <button class="btn-ghost big" :disabled="net.busy" @click="joinRoom(joinCode)">加入房间</button>
                        </div>
                    </div>
                    <p v-if="net.msg" class="mp-msg" :class="net.msgKind">{{ net.msg }}</p>
                    <p v-else-if="net.busy" class="mp-msg">正在连接联机服务器…</p>

                    <div class="mp-rooms">
                        <div class="mp-rooms-head">
                            <span class="mp-label">公共房间 <small>（每 3 秒自动刷新）</small></span>
                            <button class="btn-ghost sm" :disabled="net.busy" @click="refreshRooms()">刷新</button>
                        </div>
                        <div v-if="!net.rooms.length" class="mp-empty">暂时没有公开房间，创建一个或点「快速加入」自动开局吧</div>
                        <div v-for="r in net.rooms" :key="r.code" class="mp-room-row">
                            <span class="mp-room-code">{{ r.code }}</span>
                            <span class="mp-room-host">{{ r.host }}</span>
                            <span class="mp-room-count">{{ r.players }}/{{ r.max }} 人</span>
                            <span class="mp-room-state" :class="{ playing: r.playing }">{{ r.playing ? '游戏中' : '等待中' }}</span>
                            <button class="btn-primary sm" :disabled="r.playing || r.players >= r.max || net.busy"
                                @click="joinRoom(r.code)">{{ r.playing ? '游戏中' : (r.players >= r.max ? '已满' : '加入') }}</button>
                        </div>
                    </div>

                    <ul class="mp-help">
                        <li>最多 4 人合作：房主负责怪物、波次与掉落，队友各自操作角色、拾取经验独立升级。</li>
                        <li>联机中不会暂停：选强化、开背包、打开菜单时战斗继续，请不要挂机。</li>
                        <li>人数越多怪物越多：每多 1 名玩家，本关初始怪物与怪物潮规模 +50%（Boss 不额外复制），4 人约 2.5 倍。</li>
                        <li>打开同一网址（如 <code>https://unrun.top/mctato/</code>）的好友点「快速加入」或输入房间码即可联机，无需额外配置。</li>
                        <li>自建服务器：在 <code>server</code> 目录执行 <code>uv run python main.py</code>（端口由环境变量 <code>MCTATO_PORT</code> 指定，默认 8765），浏览器访问该地址即可。</li>
                    </ul>
                </div>

                <!-- 已在房间 -->
                <div v-else class="mp-card">
                    <div class="mp-room-head">
                        <div>
                            <div class="mp-label">房间码（告诉朋友）</div>
                            <div class="mp-code">{{ net.room }}</div>
                        </div>
                        <div class="mp-room-meta">
                            <span class="mp-tag host" v-if="net.host">你是房主</span>
                            <span class="mp-tag" v-else>你是队友</span>
                            <span class="mp-tag">{{ net.roomPublic ? '公开房间' : '私密房间' }}</span>
                            <span v-if="net.ping > 0" class="mp-ping">延迟 {{ net.ping }}ms</span>
                        </div>
                    </div>
                    <div class="mp-players">
                        <div v-for="p in net.players" :key="p.id" class="mp-player">
                            <span class="mp-dot" :style="{ background: p.color }"></span>
                            <span class="mp-pname">{{ p.name }}</span>
                            <span v-if="p.host" class="mp-tag host">房主</span>
                            <span v-if="p.id === net.id" class="mp-tag me">你</span>
                        </div>
                    </div>
                    <label v-if="net.host" class="toggle-row mp-public-toggle">
                        <input type="checkbox" :checked="net.roomPublic" @change="setRoomPublic(($event.target as HTMLInputElement).checked)">
                        <span>公开房间（出现在大厅列表，其他玩家可直接加入）</span>
                    </label>
                    <p v-if="net.msg" class="mp-msg" :class="net.msgKind">{{ net.msg }}</p>

                    <template v-if="net.playing">
                        <p class="mp-help single">对局进行中：关闭菜单（继续游戏）即可回到战场。联机中打开菜单不会暂停战斗；房主离开房间会结束本局联机。</p>
                    </template>
                    <template v-else-if="net.host">
                        <div class="mp-field row">
                            <label class="mp-label">选择关卡</label>
                            <select v-model.number="mpLevel">
                                <option v-for="(m, i) in stageMaps.maplist" :key="m.id" :value="i" :disabled="i > mpMax">
                                    {{ i + 1 }}. {{ m.name }}（{{ mechOf(i).name }}）{{ i > mpMax ? ' · 未解锁' : '' }}
                                </option>
                            </select>
                        </div>
                        <p class="mp-mech" :style="{ '--c': mpMech.color }"><b>{{ mpMech.glyph }} {{ mpMech.name }}</b>：{{ mpMech.desc }}</p>
                        <p class="mp-progress-hint">按关卡顺序解锁：已可选至第 {{ mpMax + 1 }} 关（通关后本次房间自动解锁下一关）</p>
                    </template>
                    <p v-else class="mp-wait">等待房主选择关卡并开始游戏…</p>

                    <div class="mp-row">
                        <button v-if="net.host && !net.playing" class="btn-primary big" @click="startMp()">开始游戏</button>
                        <button class="btn-ghost big" @click="leaveRoom()">离开房间</button>
                    </div>
                </div>
            </section>
        </main>
    </div>
</template>

<script setup lang="ts">
import $ from "jquery";
import { computed, onMounted, onUnmounted, reactive, ref, watch } from "vue";
import { setting, even, stickHome } from "../core/config";
import { player } from "../core/entities/myself";
import { gameState } from "../core/state";
import { Stage } from "../core/stage";
import { playLevel, startGame, togglePause, newGame, continueSavedRun } from "../core/flow";
import { saveState, isUnlocked, getRecord, resetSave, saveSettings, clearRunSave } from "../core/save";
import { Howler } from "../core/utils/audio";
import { gui } from "../core/utils/gui";
import { imgload } from "../core/utils/imgloader";
import { stageMaps, stageMap } from "../core/utils/stageloader";
import { WEAPONS, currentWeapon } from "../core/weapons";
import {
    weaponProgress, weaponXp, weaponLevelBounds, isWeaponUnlocked,
    WEAPON_UNLOCKS, WEAPON_MAX_LEVEL,
} from "../core/weaponProgress";
import { UPGRADES, getUpgrade, recomputeStats } from "../core/upgrades";
import { mechanicFor, type LevelMechanicDef } from "../core/levelMods";
import {
    TALENTS, ABILITY_DEFS, talentState, talentCost, canBuyTalent, buyTalent,
    unlockAbility, equipAbility, setLegacy, getAbility,
} from "../core/talents";
import {
    net, createRoom, joinRoom, quickJoin, refreshRoomList, setRoomPublic, leaveRoom, mpStartLevel,
} from "../core/net";
import JsonModal from './JsonModal.vue';

const isModalOpen = ref(false); // 控制弹窗显示
const currentMap = ref<stageMap | null>(null); // 当前显示的关卡数据

const openModal = (map: stageMap) => {
    currentMap.value = map;
    isModalOpen.value = true;
};
$(document).on("keydown", (ev) => {
    const e = ev as unknown as KeyboardEvent
    const target = e.target as HTMLElement | null
    const typing = !!target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")
    if (e.key == "Escape") {
        // 输入框内按 ESC 只退出输入，不切换暂停状态
        if (typing) { target!.blur(); return }
        togglePause()
        return
    }
    // 主页 / 暂停时按 Enter：继续或开始游戏（焦点在按钮上时交给按钮自身，避免触发两次）
    if (e.key === "Enter" && !e.repeat && !typing && id.value === 0) {
        if (target && target.tagName === "BUTTON") return
        const s = gameState.status
        if (s === "menu" || s === "paused" || s === "mpmenu") {
            e.preventDefault()
            start()
        }
    }
})
function start() {
    startGame()
}
function startNew() {
    newGame()
}
function continueRun() {
    continueSavedRun()
}
function selectLevel(index: number) {
    playLevel(index)
}
const ownedCount = computed(() => Object.keys(saveState.run?.owned ?? {}).length)
const fmtTime = (sec: number) => {
    const t = Math.max(0, Math.floor(sec || 0))
    return String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0")
}
const resetConfirm = ref(false)
let resetConfirmTimer = 0
function onResetSave() {
    if (!resetConfirm.value) {
        resetConfirm.value = true
        resetConfirmTimer = window.setTimeout(() => { resetConfirm.value = false }, 3000)
        return
    }
    if (resetConfirmTimer) window.clearTimeout(resetConfirmTimer)
    resetConfirm.value = false
    resetSave()
    recomputeStats()
}
var tabname = ["主页", "关卡", "属性", "成长", "设置", "关于", "联机"]
var id = ref(0)
// 从战斗打开暂停菜单时回到主页，避免停留在上次看的页签
watch(() => gameState.status, (s) => {
    if (s === "paused" || s === "mpmenu") id.value = 0
})
// 联机房间：加入码、房主选关
const joinCode = ref("")
const mpLevel = ref(0)
watch(() => net.tabRequest, () => { id.value = 6 })
watch(() => net.room, (room) => {
    if (room) {
        net.msg = ""
        joinCode.value = ""
        if (net.host) mpLevel.value = Math.min(saveState.unlocked, stageMaps.maplist.length - 1)
    }
})
function startMp() {
    mpLevel.value = Math.min(mpLevel.value, mpMax.value)
    mpStartLevel(mpLevel.value)
}
const NO_MECH: LevelMechanicDef = { id: "", name: "无特殊机制", glyph: "·", color: "#94a3b8", desc: "常规战斗" }
function mechOf(index: number): LevelMechanicDef {
    return mechanicFor(index) ?? NO_MECH
}
const mpMech = computed(() => mechOf(mpLevel.value))
/** 联机可选的最远关卡（按关卡顺序解锁） */
const mpMax = computed(() => Math.min(stageMaps.maplist.length - 1, Math.max(saveState.unlocked, net.mpMax)))
// 成长页签
function buy(talentId: string) {
    buyTalent(talentId)
}
const legacyName = computed(() => {
    if (!talentState.legacy) return "无"
    const u = getUpgrade(talentState.legacy)
    return u ? u.glyph + " " + u.name + "（开局 Lv.1）" : "无"
})
const abilityName = computed(() => {
    const a = getAbility(talentState.ability)
    return a ? a.name : "未装备"
})
// 武器成长（解锁进度 + 熟练度）
const clearedNum = computed(() => {
    let n = 0
    for (const key of Object.keys(saveState.levels)) {
        if (saveState.levels[key]?.cleared) n++
    }
    return n
})
const weaponList = computed(() => {
    void weaponProgress.xp
    const cleared = clearedNum.value
    const kills = saveState.totals.kills
    return WEAPONS.map(w => {
        const bounds = weaponLevelBounds(w.id)
        const rule = WEAPON_UNLOCKS[w.id]
        return {
            ...w,
            unlocked: isWeaponUnlocked(w.id),
            level: bounds.level,
            xp: weaponXp(w.id),
            next: bounds.next,
            cur: bounds.cur,
            req: rule?.text ?? "",
            reqCleared: rule?.cleared ?? 0,
            reqKills: rule?.kills ?? 0,
            cleared,
            kills,
        }
    })
})
function weaponProgressText(w: { reqCleared: number; reqKills: number; cleared: number; kills: number }) {
    if (w.reqCleared > 0) return `已通关 ${Math.min(w.cleared, w.reqCleared)} / ${w.reqCleared} 关`
    if (w.reqKills > 0) return `累计击杀 ${Math.min(w.kills, w.reqKills)} / ${w.reqKills}`
    return ""
}
function weaponXpPct(w: { level: number; xp: number; cur: number; next: number }) {
    if (w.next < 0) return "100%"
    const span = Math.max(1, w.next - w.cur)
    return Math.max(0, Math.min(100, Math.round((w.xp - w.cur) / span * 100))) + "%"
}
// 公共房间大厅：未进房且停留在联机页签时每 3 秒刷新
function refreshRooms() {
    refreshRoomList()
}
let roomsTimer = 0
watch([id, () => net.room], () => {
    if (id.value === 6 && !net.room) refreshRoomList()
})
onMounted(() => {
    roomsTimer = window.setInterval(() => {
        if (id.value === 6 && !net.room) refreshRoomList()
    }, 3000)
})
onUnmounted(() => {
    if (roomsTimer) window.clearInterval(roomsTimer)
})
var settings = reactive(setting)
watch(settings, (e) => {
    Howler.volume(e.volumes)
    saveSettings()
}, { deep: true, immediate: true })

var wz = reactive(stickHome)
const resetWz = () => {
    wz.L.left = 14
    wz.L.bottom = 22
    wz.R.right = 15
    wz.R.bottom = 28
}

const enterFullscreen = () => {
    const el = document.documentElement as any
    if (el.requestFullscreen) {
        el.requestFullscreen()
    } else if (el.webkitRequestFullScreen) {
        el.webkitRequestFullScreen()
    }
}
const exitFullscreen = () => {
    if (document.fullscreenElement) {
        document.exitFullscreen()
    }
}

const enemies = [
    { name: "僵尸", col: 7, row: 0, score: 10, desc: "均衡的近战敌人，血量 300、伤害 22，靠近后会转入狂暴追击。" },
    { name: "骷髅", col: 4, row: 0, score: 15, desc: "移动速度极快，血量 170、伤害 26，注意保持距离风筝。" },
    { name: "苦力怕", col: 3, row: 0, score: 20, desc: "贴近玩家后自爆，血量 100，自爆造成 65 点范围伤害，优先集火。" },
    { name: "僵尸王", col: 7, row: 1, score: 100, desc: "Boss，生命 1800、伤害 55，残血狂暴，击败后掉落大量补给。" },
    { name: "冲锋野猪", col: 2, row: 0, score: 25, desc: "蓄力后沿直线高速冲锋，被撞中会陷入「易伤」（4 秒内受伤 +25%），看粉色预警线侧移躲避。" },
    { name: "幽灵", col: 4, row: 0, score: 25, desc: "无视石墙直线飘向玩家，血量 150、伤害 20，触碰会施加「减速」，很难靠卡墙甩开。" },
    { name: "骷髅射手", col: 4, row: 0, score: 30, desc: "保持中距离放箭，靠太近会后撤；高难度关卡三连射。掉落补给，优先切入或利用掩体。" },
    { name: "巨型僵尸", col: 8, row: 0, score: 30, desc: "精英敌人，生命 620、伤害 32，抗击退，命中施加「易伤」，残血后移速提升。" },
]
const SPRITE_CELL = 56
const spriteStyle = (col: number, row: number) => ({
    backgroundImage: `url(${imgload.spirit.src})`,
    backgroundPosition: `${-col * SPRITE_CELL}px ${-row * SPRITE_CELL}px`,
    backgroundSize: `${SPRITE_CELL * 10}px ${SPRITE_CELL * 10}px`,
})

var jss = ref(JSON.stringify(stageMaps.maplist[0], null, 4))

function redd(s: string) {
    try {
        Stage.playMap(JSON.parse(s))
        clearRunSave()
        $("#cover").fadeOut({ duration: 300 })
    } catch {
        alert("失败,请检查json格式")
    }
}

</script>
<style scoped>
#cover {
    position: fixed;
    inset: 0;
    z-index: 1000;
    display: flex;
    color: #e2e8f0;
    background:
        radial-gradient(1200px 600px at 70% 20%, rgba(1, 183, 255, 0.12), transparent 60%),
        radial-gradient(900px 500px at 20% 90%, rgba(74, 222, 128, 0.08), transparent 60%),
        rgba(8, 10, 14, 0.82);
    backdrop-filter: blur(10px);
}

/* 左侧导航 */
#menu_left {
    width: 190px;
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    padding: 22px 14px;
    gap: 6px;
    border-right: 1px solid rgba(255, 255, 255, 0.08);
    background: rgba(10, 12, 16, 0.55);
    box-sizing: border-box;
}

.brand {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 4px 10px 22px;
}

.brand-mark {
    width: 34px;
    height: 34px;
    border-radius: 8px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 900;
    font-size: 20px;
    color: #06202b;
    background: linear-gradient(135deg, #38bdf8, #01b7ff);
    box-shadow: 0 0 18px rgba(1, 183, 255, 0.45);
}

.brand-name {
    font-weight: 900;
    font-size: 19px;
    letter-spacing: 3px;
    color: #f8fafc;
}

.nav-item {
    position: relative;
    padding: 12px 16px;
    border-radius: 8px;
    cursor: pointer;
    font-size: 15px;
    color: #94a3b8;
    transition: background 0.2s, color 0.2s;
    user-select: none;
}

.nav-item:hover {
    background: rgba(255, 255, 255, 0.06);
    color: #e2e8f0;
}

.nav-item.active {
    background: rgba(1, 183, 255, 0.16);
    color: #7dd3fc;
    font-weight: 700;
}

.nav-item.active::before {
    content: "";
    position: absolute;
    left: 0;
    top: 10px;
    bottom: 10px;
    width: 3px;
    border-radius: 2px;
    background: #01b7ff;
}

.nav-footer {
    margin-top: auto;
    padding: 10px 16px;
    font-size: 12px;
    color: #475569;
}

/* 右侧内容 */
#menu_content {
    flex: 1;
    min-width: 0;
    height: 100vh;
    overflow-y: auto;
    padding: 26px 36px 36px;
    box-sizing: border-box;
}

.tab-page {
    max-width: 1080px;
}

.tab-title {
    margin: 0 0 16px;
    font-size: 22px;
    font-weight: 800;
    letter-spacing: 2px;
    color: #f1f5f9;
}

.tab-title:not(:first-child) {
    margin-top: 28px;
}

/* 主页 */
.tab-home {
    height: calc(100vh - 62px);
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 40px;
}

.hero {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
}

.hero-badge {
    padding: 5px 12px;
    border-radius: 999px;
    font-size: 12px;
    letter-spacing: 2px;
    color: #7dd3fc;
    background: rgba(1, 183, 255, 0.12);
    border: 1px solid rgba(1, 183, 255, 0.3);
}

.hero-title {
    margin: 16px 0 8px;
    font-size: 76px;
    line-height: 1;
    font-weight: 900;
    letter-spacing: 8px;
    background: linear-gradient(180deg, #ffffff 20%, #7dd3fc 70%, #01b7ff 100%);
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
    filter: drop-shadow(0 6px 24px rgba(1, 183, 255, 0.3));
}

.hero-sub {
    margin: 0 0 28px;
    font-size: 16px;
    color: #94a3b8;
    letter-spacing: 1px;
}

.hero-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 14px;
}

.save-hint {
    margin-top: 12px;
    font-size: 13px;
    color: #7dd3fc;
}

.btn-primary:disabled {
    opacity: 0.4;
    cursor: not-allowed;
    filter: grayscale(0.6);
    transform: none;
}

.level-card.locked {
    opacity: 0.55;
}

.level-card.locked:hover {
    transform: none;
    border-color: rgba(255, 255, 255, 0.08);
    background: rgba(255, 255, 255, 0.045);
}

.level-record {
    margin: -6px 0 10px;
    font-size: 12px;
    color: #fbbf24;
}

.level-mech {
    margin: -6px 0 12px;
    padding: 6px 8px;
    border-radius: 6px;
    font-size: 11.5px;
    line-height: 1.55;
    color: #cbd5e1;
    background: color-mix(in srgb, var(--c, #38bdf8) 10%, rgba(255, 255, 255, 0.02));
    border: 1px dashed color-mix(in srgb, var(--c, #38bdf8) 50%, transparent);
}

.level-mech b {
    display: block;
    color: var(--c, #38bdf8);
    font-weight: 800;
}

.mp-mech {
    margin: 0;
    font-size: 12px;
    line-height: 1.6;
    color: #cbd5e1;
}

.mp-mech b {
    color: var(--c, #38bdf8);
}

.mp-progress-hint {
    margin: 4px 0 0;
    font-size: 11px;
    color: #94a3b8;
}

.save-info {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 18px;
    font-size: 13px;
    color: #94a3b8;
}

.save-info b {
    color: #e2e8f0;
}

.keys {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
    gap: 12px;
}

.key-card {
    padding: 14px 16px;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(255, 255, 255, 0.07);
}

.key-row {
    display: flex;
    gap: 6px;
    margin-bottom: 8px;
    min-height: 28px;
    align-items: center;
}

.key-card span {
    font-size: 13px;
    color: #94a3b8;
}

kbd {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 26px;
    height: 26px;
    padding: 0 7px;
    border-radius: 6px;
    font-family: inherit;
    font-size: 12px;
    font-weight: 700;
    color: #e2e8f0;
    background: rgba(255, 255, 255, 0.08);
    border: 1px solid rgba(255, 255, 255, 0.18);
    border-bottom-width: 2px;
    box-sizing: border-box;
}

/* 按钮 */
button {
    font-family: inherit;
}

.btn-primary,
.btn-ghost {
    cursor: pointer;
    border-radius: 8px;
    font-weight: 700;
    letter-spacing: 1px;
    transition: transform 0.12s, background 0.2s, border-color 0.2s, box-shadow 0.2s;
}

.btn-primary {
    border: 1px solid #01b7ff;
    background: linear-gradient(135deg, #38bdf8, #01b7ff);
    color: #06202b;
    box-shadow: 0 4px 20px rgba(1, 183, 255, 0.35);
}

.btn-primary:hover {
    background: linear-gradient(135deg, #7dd3fc, #38bdf8);
    transform: translateY(-1px);
}

.btn-ghost {
    border: 1px solid rgba(255, 255, 255, 0.2);
    background: rgba(255, 255, 255, 0.05);
    color: #e2e8f0;
}

.btn-ghost:hover {
    border-color: #01b7ff;
    background: rgba(1, 183, 255, 0.12);
    transform: translateY(-1px);
}

.btn-primary.big,
.btn-ghost.big {
    padding: 14px 34px;
    font-size: 17px;
}

.btn-primary.sm,
.btn-ghost.sm {
    padding: 7px 14px;
    font-size: 13px;
}

.btn-ghost.confirm-danger {
    border-color: #ef4444;
    color: #fecaca;
    background: rgba(239, 68, 68, 0.16);
}

.reset-warn {
    font-size: 12px;
    color: #fca5a5;
    align-self: center;
}

/* 关卡 */
.level-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
    gap: 14px;
}

.level-card {
    display: flex;
    flex-direction: column;
    padding: 16px;
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.045);
    border: 1px solid rgba(255, 255, 255, 0.08);
    transition: border-color 0.2s, transform 0.2s, background 0.2s;
}

.level-card:hover {
    border-color: rgba(1, 183, 255, 0.55);
    background: rgba(1, 183, 255, 0.07);
    transform: translateY(-2px);
}

.level-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 8px;
}

.level-no {
    font-size: 13px;
    font-weight: 800;
    letter-spacing: 2px;
    color: #38bdf8;
}

.level-diff {
    font-size: 13px;
    letter-spacing: 2px;
}

.level-diff .star {
    color: rgba(255, 255, 255, 0.16);
}

.level-diff .star.on {
    color: #fbbf24;
}

.level-name {
    font-size: 17px;
    font-weight: 800;
    color: #f8fafc;
}

.level-desc {
    flex: 1;
    margin: 8px 0 14px;
    font-size: 13px;
    line-height: 1.6;
    color: #94a3b8;
}

.level-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
}

.level-enemies {
    font-size: 12px;
    color: #64748b;
}

.level-actions {
    display: flex;
    gap: 8px;
}

.import-box {
    margin-top: 20px;
    padding: 12px 16px;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.03);
    border: 1px solid rgba(255, 255, 255, 0.08);
}

.import-box summary {
    cursor: pointer;
    font-size: 14px;
    color: #94a3b8;
    user-select: none;
}

.import-box textarea {
    width: 100%;
    margin: 12px 0;
    padding: 10px;
    border-radius: 8px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    background: rgba(0, 0, 0, 0.35);
    color: #cbd5e1;
    font-family: Consolas, monospace;
    font-size: 12px;
    box-sizing: border-box;
    resize: vertical;
}

.import-actions {
    display: flex;
    align-items: flex-start;
    gap: 16px;
}

.import-actions img {
    width: 240px;
    border-radius: 8px;
}

/* 属性 / 图鉴 */
.stat-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: 10px;
}

.stat-card {
    padding: 14px 16px;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.045);
    border: 1px solid rgba(255, 255, 255, 0.08);
}

.stat-label {
    font-size: 12px;
    color: #94a3b8;
}

.stat-value {
    margin-top: 4px;
    font-size: 26px;
    font-weight: 800;
    color: #f8fafc;
    font-variant-numeric: tabular-nums;
}

.stat-value small {
    margin-left: 2px;
    font-size: 13px;
    font-weight: 600;
    color: #94a3b8;
}

.stat-value.small {
    font-size: 17px;
    line-height: 1.6;
    font-weight: 700;
}

/* ---------- 成长（天赋 / 能力 / 传承） ---------- */
.talent-head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px 20px;
    margin-bottom: 14px;
    padding: 12px 16px;
    border-radius: 12px;
    background: linear-gradient(135deg, rgba(250, 204, 21, 0.1), rgba(56, 189, 248, 0.06));
    border: 1px solid rgba(250, 204, 21, 0.3);
}

.talent-points {
    display: flex;
    align-items: baseline;
    gap: 8px;
    font-size: 13px;
    color: #cbd5e1;
}

.talent-points b {
    font-size: 28px;
    color: #fbbf24;
    font-variant-numeric: tabular-nums;
}

.talent-points small {
    font-size: 12px;
    color: #94a3b8;
}

.talent-tip {
    flex: 1;
    min-width: 220px;
    margin: 0;
    font-size: 12px;
    line-height: 1.6;
    color: #94a3b8;
}

.sub-title {
    margin: 18px 0 10px;
    font-size: 16px;
    font-weight: 800;
    letter-spacing: 1px;
    color: #f1f5f9;
}

.sub-title small {
    margin-left: 6px;
    font-size: 12px;
    font-weight: 400;
    color: #94a3b8;
    letter-spacing: 0;
}

.talent-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
    gap: 10px;
}

.talent-card {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 14px;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.045);
    border: 1px solid color-mix(in srgb, var(--c, #38bdf8) 30%, rgba(255, 255, 255, 0.08));
}

.talent-card.equipped {
    border-color: var(--c, #38bdf8);
    background: color-mix(in srgb, var(--c, #38bdf8) 12%, rgba(255, 255, 255, 0.04));
    box-shadow: 0 0 18px color-mix(in srgb, var(--c, #38bdf8) 22%, transparent);
}

.talent-glyph {
    width: 40px;
    height: 40px;
    flex-shrink: 0;
    border-radius: 50%;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 18px;
    font-weight: 900;
    color: #0b1220;
    background: var(--c, #38bdf8);
    box-shadow: 0 0 14px color-mix(in srgb, var(--c, #38bdf8) 45%, transparent);
}

.talent-info {
    flex: 1;
    min-width: 0;
}

.talent-name {
    font-size: 14px;
    font-weight: 800;
    color: #f8fafc;
}

.talent-name b {
    margin-left: 4px;
    font-size: 12px;
    font-weight: 700;
    color: var(--c, #94a3b8);
}

.talent-name b.ab-owned {
    color: #4ade80;
}

.talent-desc {
    margin-top: 2px;
    font-size: 12px;
    line-height: 1.5;
    color: #94a3b8;
}

.talent-pips {
    display: flex;
    gap: 4px;
    margin-top: 6px;
}

.talent-pips i {
    width: 18px;
    height: 5px;
    border-radius: 3px;
    background: rgba(255, 255, 255, 0.12);
}

.talent-pips i.on {
    background: var(--c, #38bdf8);
    box-shadow: 0 0 6px color-mix(in srgb, var(--c, #38bdf8) 60%, transparent);
}

.talent-card button {
    flex-shrink: 0;
    white-space: nowrap;
}

.legacy-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}

.legacy-item {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 7px 12px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: rgba(255, 255, 255, 0.04);
    color: #cbd5e1;
    font-family: inherit;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
    transition: border-color 0.2s, background 0.2s;
}

.legacy-item:hover {
    border-color: var(--c, #38bdf8);
}

.weapon-growth-card.locked {
    opacity: 0.6;
    border-style: dashed;
}

.weapon-growth-card .talent-glyph {
    filter: grayscale(0);
}

.weapon-xp-bar {
    margin-top: 6px;
    height: 5px;
    border-radius: 3px;
    background: rgba(255, 255, 255, 0.12);
    overflow: hidden;
}

.weapon-xp-bar i {
    display: block;
    height: 100%;
    border-radius: 3px;
    background: var(--c, #38bdf8);
    box-shadow: 0 0 6px color-mix(in srgb, var(--c, #38bdf8) 60%, transparent);
}

.weapon-locked {
    opacity: 0.6;
    border-style: dashed;
}

.weapon-lv {
    margin-left: 6px;
    padding: 1px 7px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 700;
    color: #fde047;
    background: rgba(250, 204, 21, 0.12);
}

.legacy-item.on {
    border-color: var(--c, #38bdf8);
    background: color-mix(in srgb, var(--c, #38bdf8) 18%, rgba(255, 255, 255, 0.04));
    color: #f8fafc;
    box-shadow: 0 0 12px color-mix(in srgb, var(--c, #38bdf8) 25%, transparent);
}

.lg-glyph {
    font-weight: 900;
    color: var(--c, #38bdf8);
}

.legacy-now {
    margin-top: 10px;
}

.legacy-now b {
    color: #fbbf24;
}

.mp-live-hint {
    color: #fca5a5;
}

/* ---------- 公共房间大厅 ---------- */
.mp-public-toggle {
    justify-content: flex-start !important;
}

.mp-rooms {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px 14px;
    border-radius: 10px;
    background: rgba(0, 0, 0, 0.22);
    border: 1px solid rgba(255, 255, 255, 0.08);
}

.mp-rooms-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
}

.mp-rooms-head small {
    font-weight: 400;
    color: #64748b;
    letter-spacing: 0;
}

.mp-empty {
    padding: 8px 2px;
    font-size: 13px;
    color: #64748b;
}

.mp-room-row {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(255, 255, 255, 0.07);
    font-size: 13px;
}

.mp-room-code {
    font-size: 18px;
    font-weight: 900;
    letter-spacing: 4px;
    color: #7dd3fc;
    font-variant-numeric: tabular-nums;
}

.mp-room-host {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: #e2e8f0;
    font-weight: 700;
}

.mp-room-count {
    color: #94a3b8;
    white-space: nowrap;
}

.mp-room-state {
    padding: 1px 8px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 700;
    color: #4ade80;
    background: rgba(74, 222, 128, 0.12);
    white-space: nowrap;
}

.mp-room-state.playing {
    color: #fbbf24;
    background: rgba(251, 191, 36, 0.12);
}

.mp-room-row button {
    flex-shrink: 0;
}

.enemy-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
    gap: 12px;
}

.enemy-card {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 12px 14px;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.045);
    border: 1px solid rgba(255, 255, 255, 0.08);
}

.enemy-sprite {
    width: 56px;
    height: 56px;
    flex-shrink: 0;
    border-radius: 8px;
    background-color: rgba(0, 0, 0, 0.35);
    image-rendering: pixelated;
    overflow: hidden;
}

.enemy-name {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 15px;
    font-weight: 800;
    color: #f8fafc;
}

.enemy-score {
    font-size: 11px;
    font-weight: 600;
    color: #fbbf24;
}

.enemy-desc {
    margin-top: 4px;
    font-size: 12px;
    line-height: 1.6;
    color: #94a3b8;
}

/* 设置 */
.settings-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
    gap: 14px;
}

.setting-card {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 16px;
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.045);
    border: 1px solid rgba(255, 255, 255, 0.08);
}

.setting-card.wide {
    grid-column: 1 / -1;
}

.setting-card label {
    display: flex;
    justify-content: space-between;
    font-size: 13px;
    font-weight: 700;
    color: #cbd5e1;
    letter-spacing: 1px;
}

.setting-val {
    color: #38bdf8;
    font-variant-numeric: tabular-nums;
}

.toggle-row {
    display: flex !important;
    align-items: center;
    gap: 10px;
    cursor: pointer;
    font-weight: 400 !important;
    font-size: 13px;
    color: #94a3b8;
    letter-spacing: 0 !important;
}

.toggle-row input {
    width: 18px;
    height: 18px;
    accent-color: #01b7ff;
    cursor: pointer;
}

.btn-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}

.slider-row {
    display: flex;
    align-items: center;
    gap: 14px;
    font-size: 13px;
    color: #94a3b8;
}

.slider-row span {
    width: 130px;
    flex-shrink: 0;
}

.slider-row input {
    flex: 1;
    max-width: 380px;
}

.setting-tip {
    margin: 0;
    font-size: 12px;
    line-height: 1.6;
    color: #94a3b8;
}

/* ---------- 多人联机 ---------- */
.mp-card {
    display: flex;
    flex-direction: column;
    gap: 16px;
    max-width: 760px;
    padding: 20px 22px;
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.045);
    border: 1px solid rgba(255, 255, 255, 0.08);
}

.mp-label {
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 1px;
    color: #cbd5e1;
}

.mp-field {
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.mp-field.row {
    flex-direction: row;
    align-items: center;
    gap: 14px;
}

.mp-input {
    height: 44px;
    padding: 0 14px;
    border-radius: 8px;
    border: 1px solid rgba(255, 255, 255, 0.16);
    background: rgba(0, 0, 0, 0.35);
    color: #e2e8f0;
    font-size: 15px;
    font-family: inherit;
    outline: none;
    box-sizing: border-box;
}

.mp-input:focus {
    border-color: #01b7ff;
    box-shadow: 0 0 0 3px rgba(1, 183, 255, 0.18);
}

.mp-input.code {
    width: 132px;
    text-align: center;
    font-size: 22px;
    font-weight: 900;
    letter-spacing: 6px;
    text-transform: uppercase;
}

.mp-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
}

.mp-join {
    display: flex;
    align-items: center;
    gap: 10px;
}

.mp-msg {
    margin: 0;
    font-size: 13px;
    color: #7dd3fc;
}

.mp-msg.error {
    color: #f87171;
}

.mp-help {
    margin: 0;
    padding-left: 18px;
    font-size: 12px;
    line-height: 1.8;
    color: #94a3b8;
}

.mp-help.single {
    padding-left: 0;
}

.mp-help code {
    padding: 1px 6px;
    border-radius: 4px;
    background: rgba(0, 0, 0, 0.4);
    color: #7dd3fc;
    font-size: 11px;
}

.mp-room-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 12px;
}

.mp-code {
    margin-top: 2px;
    font-size: 44px;
    font-weight: 900;
    line-height: 1.1;
    letter-spacing: 10px;
    color: #7dd3fc;
    text-shadow: 0 0 22px rgba(56, 189, 248, 0.45);
}

.mp-room-meta {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    color: #94a3b8;
}

.mp-players {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}

.mp-player {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 7px 12px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.1);
    font-size: 13px;
    color: #e2e8f0;
}

.mp-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    flex-shrink: 0;
}

.mp-tag {
    padding: 1px 7px;
    border-radius: 999px;
    font-size: 10px;
    font-weight: 700;
    color: #94a3b8;
    background: rgba(255, 255, 255, 0.08);
}

.mp-tag.host {
    color: #fbbf24;
    background: rgba(251, 191, 36, 0.14);
}

.mp-tag.me {
    color: #7dd3fc;
    background: rgba(56, 189, 248, 0.16);
}

.mp-wait {
    margin: 0;
    font-size: 14px;
    color: #7dd3fc;
}

select {
    height: 38px;
    padding: 0 12px;
    border-radius: 8px;
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: rgba(0, 0, 0, 0.35);
    color: #e2e8f0;
    font-size: 14px;
    font-family: inherit;
    outline: none;
}

input[type="range"] {
    accent-color: #01b7ff;
}

/* 关于 */
.about-card {
    padding: 20px 24px;
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.045);
    border: 1px solid rgba(255, 255, 255, 0.08);
    line-height: 1.9;
    font-size: 14px;
    color: #cbd5e1;
}

.about-title {
    margin: 0 0 6px;
    font-size: 22px;
    font-weight: 900;
    letter-spacing: 3px;
    color: #7dd3fc;
}

.about-card ul {
    padding-left: 20px;
    color: #94a3b8;
}

.about-card a {
    color: #38bdf8;
    text-decoration: none;
}

.about-card a:hover {
    text-decoration: underline;
}

/* ---------- 手机横屏 / 小屏紧凑排版 ---------- */
@media (max-height: 480px), (max-width: 760px) {
    #cover {
        backdrop-filter: none;
        background: rgba(8, 10, 14, 0.94);
    }
    #menu_left {
        width: 118px;
        padding: 8px 6px;
        gap: 2px;
    }
    .brand {
        padding: 2px 6px 8px;
        gap: 6px;
    }
    .brand-mark {
        width: 26px;
        height: 26px;
        font-size: 15px;
        border-radius: 6px;
    }
    .brand-name {
        font-size: 14px;
        letter-spacing: 1px;
    }
    .nav-item {
        padding: 9px 10px;
        font-size: 13px;
    }
    .nav-footer {
        padding: 6px 10px;
        font-size: 10px;
    }
    #menu_content {
        padding: 10px 14px 18px;
        -webkit-overflow-scrolling: touch;
    }
    .tab-home {
        height: auto;
        gap: 14px;
        justify-content: flex-start;
    }
    .hero-badge {
        padding: 2px 8px;
        font-size: 10px;
    }
    .hero-title {
        margin: 6px 0 4px;
        font-size: 38px;
        letter-spacing: 4px;
    }
    .hero-sub {
        margin-bottom: 12px;
        font-size: 12px;
    }
    .hero-actions {
        gap: 8px;
    }
    .btn-primary.big,
    .btn-ghost.big {
        padding: 9px 18px;
        font-size: 14px;
        touch-action: manipulation;
    }
    .btn-primary.sm,
    .btn-ghost.sm {
        padding: 7px 12px;
        touch-action: manipulation;
    }
    .save-hint {
        margin-top: 6px;
        font-size: 11px;
    }
    .keys {
        grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
        gap: 8px;
    }
    .key-card {
        padding: 8px 10px;
    }
    .key-row {
        margin-bottom: 4px;
        min-height: 24px;
        gap: 4px;
    }
    kbd {
        min-width: 22px;
        height: 22px;
        padding: 0 5px;
        font-size: 10px;
    }
    .key-card span {
        font-size: 11px;
    }
    .mobile-card {
        border-color: rgba(1, 183, 255, 0.45);
        background: rgba(1, 183, 255, 0.08);
    }
    .tab-title {
        margin-bottom: 10px;
        font-size: 18px;
    }
    .tab-title:not(:first-child) {
        margin-top: 16px;
    }
    .level-grid {
        grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
        gap: 8px;
    }
    .level-card {
        padding: 10px;
    }
    .level-desc {
        margin: 4px 0 8px;
        font-size: 11px;
    }
    .level-mech {
        margin: -2px 0 8px;
        padding: 4px 6px;
        font-size: 10px;
        line-height: 1.45;
    }
    .mp-mech {
        font-size: 11px;
    }
    .stat-grid {
        grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
        gap: 6px;
    }
    .stat-card {
        padding: 8px 10px;
    }
    .stat-value {
        font-size: 18px;
    }
    .enemy-grid {
        grid-template-columns: 1fr;
        gap: 6px;
    }
    .enemy-card {
        padding: 8px 10px;
    }
    .enemy-sprite {
        width: 42px;
        height: 42px;
    }
    .settings-grid {
        grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
        gap: 8px;
    }
    .setting-card {
        padding: 10px;
        gap: 8px;
    }
    .import-actions img {
        width: 150px;
    }
    .about-card {
        padding: 12px 14px;
        font-size: 12px;
        line-height: 1.7;
    }
    input[type="range"] {
        height: 28px;
    }
    /* 联机页紧凑排版 */
    .mp-card {
        padding: 12px 14px;
        gap: 10px;
    }
    .mp-input {
        height: 36px;
        font-size: 13px;
    }
    .mp-input.code {
        width: 108px;
        font-size: 18px;
        height: 38px;
    }
    .mp-code {
        font-size: 30px;
        letter-spacing: 7px;
    }
    .mp-help {
        font-size: 11px;
        line-height: 1.6;
    }
    .mp-player {
        padding: 5px 10px;
        font-size: 12px;
    }
    .mp-msg,
    .mp-wait {
        font-size: 12px;
    }
    /* 成长页紧凑排版 */
    .talent-head {
        padding: 8px 10px;
        margin-bottom: 8px;
        gap: 6px 12px;
    }
    .talent-points b {
        font-size: 20px;
    }
    .talent-tip {
        font-size: 11px;
        line-height: 1.5;
    }
    .sub-title {
        margin: 10px 0 6px;
        font-size: 14px;
    }
    .talent-grid {
        grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
        gap: 6px;
    }
    .talent-card {
        padding: 8px 10px;
        gap: 8px;
    }
    .talent-glyph {
        width: 30px;
        height: 30px;
        font-size: 14px;
    }
    .talent-name {
        font-size: 12px;
    }
    .talent-desc {
        font-size: 10.5px;
    }
    .talent-pips i {
        width: 12px;
        height: 4px;
    }
    .legacy-item {
        padding: 5px 9px;
        font-size: 11px;
        touch-action: manipulation;
    }
    .mp-room-row {
        gap: 6px;
        padding: 6px 8px;
        font-size: 11px;
    }
    .mp-room-code {
        font-size: 14px;
        letter-spacing: 2px;
    }
    .mp-rooms {
        padding: 8px 10px;
        gap: 6px;
    }
}
</style>
