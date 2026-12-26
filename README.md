
github https://2412322029.github.io/mctato/

bilibili video https://www.bilibili.com/video/BV1gu4y1F7sY/

![alt text](image.png)

### 操作

- `W A S D` 移动
- `↑ ↓ ← →` 八方向连射（可斜向同时按住两个方向键）
- `Shift` 冲刺（消耗体力）
- `ESC` 暂停 / 打开菜单

### 玩法

- 蓝量（MP）随射击消耗，并每秒自动恢复；击杀敌人掉落血包与蓝包，靠近会吸附拾取
- 敌人拥有「游荡 / 跟随 / 仇恨寻路 / 回家」状态机，会绕墙追击
- 敌人种类：僵尸（均衡）、骷髅（高速）、苦力怕（贴身自爆）、僵尸王（Boss）
- 5 个关卡：初来乍到、僵尸走廊、骷髅营地、苦力怕工坊、僵尸王座
- 通关结算显示击杀、得分与用时，可进入下一关；死亡可原地复活或重开本关
- 支持菜单内导入自定义 JSON 关卡

### 开发

```bash
npm install
npm run dev
```

校验关卡数据（墙体 / 寻路节点 / 出生点）：

```bash
npm run validate:maps
```

### 构建

```
npm install
npm run build
```
