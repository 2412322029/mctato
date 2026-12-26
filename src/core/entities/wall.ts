import { baseSquare } from "./base";
import { ctx } from '../world'
import { lineIntersect, P2Pdistance, XYtest } from "../math";

interface awall {
    x: number,
    y: number,
    L: number,
    v?: boolean
}
export interface wallInfo {
    list: Array<awall>
    node: Record<string, [number, number]>,
    adj: Record<string, number[]>
}
const INF = 1e9

class Wall extends baseSquare {
    v: boolean;
    p: number[];
    L: number;
    static adjMatrix: any;
    constructor(ctx: CanvasRenderingContext2D, x: number, y: number, L: number, v = true) {//垂直
        super(ctx, x, y);
        this.v = v
        this.L = L
        if (v) {
            this.w = 10
            this.h = L
            // 寻路用的线段，两端各向外延伸 55（半个身位），避免贴墙走时被判定为穿墙
            this.p = [this.x, this.y + L / 2 + 55, this.x, this.y - L / 2 - 55]
        } else {
            this.h = 10
            this.w = L
            this.p = [this.x - L / 2 - 55, this.y, this.x + L / 2 + 55, this.y]
        }

    }
    static creat(wallInfoList: wallInfo) {
        Wall.walllist = []
        Wall.nodeCoords = wallInfoList.node
        Wall.adjList = wallInfoList.adj
        Wall.adjMatrix = Wall.adjListToMatrix(Wall.adjList, Wall.nodeCoords)
        Wall.buildAllPairs()
        wallInfoList.list.forEach(e => {
            Wall.walllist.push(new Wall(ctx, e.x, e.y, e.L, e.v))
        });

    }
    static walllist: Array<baseSquare> = []
    static drawall() {
        Wall.walllist.forEach((e) => {
            e.draw()
        })
    }
    /** 石墙外观：主体 + 高光 + 砖缝 + 投影（碰撞仍为 10px 宽） */
    draw() {
        if (this.isOutOfRange()) return this
        const c = this.ctx
        const t = 18
        const x = Math.round(this.x), y = Math.round(this.y)
        c.save()
        c.fillStyle = "rgba(0,0,0,0.32)"
        if (this.v) c.fillRect(x - t / 2 + 6, y - this.h / 2 + 8, t, this.h)
        else c.fillRect(x - this.w / 2 + 6, y - t / 2 + 8, this.w, t)
        c.fillStyle = "#26262f"
        if (this.v) c.fillRect(x - t / 2, y - this.h / 2, t, this.h)
        else c.fillRect(x - this.w / 2, y - t / 2, this.w, t)
        c.fillStyle = "#4b4b5e"
        if (this.v) c.fillRect(x - t / 2, y - this.h / 2, 4, this.h)
        else c.fillRect(x - this.w / 2, y - t / 2, this.w, 4)
        c.fillStyle = "rgba(0,0,0,0.45)"
        if (this.v) {
            for (let yy = y - this.h / 2 + 44; yy < y + this.h / 2 - 4; yy += 48) c.fillRect(x - t / 2, yy, t, 3)
        } else {
            for (let xx = x - this.w / 2 + 44; xx < x + this.w / 2 - 4; xx += 48) c.fillRect(xx, y - t / 2, 3, t)
        }
        c.restore()
        return this
    }
    static checkWall<T extends baseSquare>(obj: T) {
        XYtest(Wall.walllist, obj).forEach(e => {
            //@ts-ignore
            if (e.v) {
                if (obj.x > e.x && obj.x - obj.w / 2 - e.w / 2 < e.x) {
                    obj.x = e.x + e.w / 2 + obj.w / 2 + 1//右
                    return
                }
                if (obj.x < e.x && obj.x + obj.w / 2 + e.w / 2 > e.x) {
                    obj.x = e.x - e.w / 2 - obj.w / 2 - 1//左
                    return
                }
            } else {
                if (obj.y > e.y && obj.y - obj.h / 2 - e.h / 2 < e.y) {
                    obj.y = e.y + e.h / 2 + obj.h / 2 + 1//下
                    return
                }
                if (obj.y < e.y && obj.y + obj.h / 2 + e.h / 2 > e.y) {
                    obj.y = e.y - e.h / 2 - obj.h / 2 - 1//上
                    return
                }
            }
        })
    }
    /**
     *   1---2
     *  | \6/ \
     *  0     3
     *  \    |
     *   5--4
    */
    //节点坐标
    static nodeCoords: Record<string, [number, number]>
    //邻接表
    static adjList: Record<string, number[]>
    //任意两节点间最短路长度（Floyd 预计算，寻路时 O(1) 查询）
    static distMatrix: number[][] = []
    //任意两节点最短路的下一跳，用于还原路径
    static nextHop: number[][] = []

    //计算邻接矩阵
    static adjListToMatrix(adjList: any, nodeCoords: any) {
        let adjMatrix: any = [];
        let n = Object.keys(adjList).length; // 顶点个数
        for (let i = 0; i < n; i++) {// 初始化
            adjMatrix[i] = [];
            for (let j = 0; j < n; j++) {
                adjMatrix[i][j] = 0;
            }
        }
        for (let u in adjList) { // 遍历邻接表中的每个顶点
            for (let v of adjList[u]) {
                let dx = nodeCoords[u][0] - nodeCoords[v][0]
                let dy = nodeCoords[u][1] - nodeCoords[v][1]
                adjMatrix[u][v] = Math.floor(Math.sqrt(dx ** 2 + dy ** 2));
            }
        }
        return adjMatrix;
    }

    /** Floyd-Warshall 预计算全源最短路 */
    static buildAllPairs() {
        const n = Wall.adjMatrix?.length ?? 0
        const dist: number[][] = []
        const next: number[][] = []
        for (let i = 0; i < n; i++) {
            dist[i] = []
            next[i] = []
            for (let j = 0; j < n; j++) {
                dist[i][j] = i == j ? 0 : INF
                next[i][j] = i == j ? i : -1
                const w = Number(Wall.adjMatrix[i]?.[j] ?? 0)
                if (i != j && w > 0 && w < dist[i][j]) {
                    dist[i][j] = w
                    next[i][j] = j
                }
            }
        }
        for (let k = 0; k < n; k++) {
            for (let i = 0; i < n; i++) {
                if (dist[i][k] >= INF) continue
                for (let j = 0; j < n; j++) {
                    const nd = dist[i][k] + dist[k][j]
                    if (nd < dist[i][j]) {
                        dist[i][j] = nd
                        next[i][j] = next[i][k]
                    }
                }
            }
        }
        Wall.distMatrix = dist
        Wall.nextHop = next
    }

    /** 两点连线是否不穿过任何墙；extraPad 为额外安全距离（大体型怪物 > 55 半径时需要） */
    static hasSight(x1: number, y1: number, x2: number, y2: number, extraPad = 0): boolean {
        const seg = [x1, y1, x2, y2]
        for (const e of Wall.walllist as any[]) {
            let p = e.p
            if (extraPad > 0) {
                if (e.v) p = [e.x, e.y + e.L / 2 + 55 + extraPad, e.x, e.y - e.L / 2 - 55 - extraPad]
                else p = [e.x - e.L / 2 - 55 - extraPad, e.y, e.x + e.L / 2 + 55 + extraPad, e.y]
            }
            if (lineIntersect(p, seg)) return false
        }
        return true
    }

    //可达节点
    static reachableNode(obj: any, extraPad = 0): { key: number; distence: number; }[] {
        var reachableNodelist: { key: number; distence: number; }[] = []
        for (const key in Wall.nodeCoords) {
            var node = Wall.nodeCoords[key]
            if (Wall.hasSight(obj.x, obj.y, node[0], node[1], extraPad)) {
                reachableNodelist.push({ key: Number(key), distence: P2Pdistance(obj.x, obj.y, node[0], node[1]) })
            }
        }
        return reachableNodelist
    }

    /**
     * 计算 from → to 的路径节点序列
     * 返回 [] 表示两点之间直线可达；返回 null 表示无法到达
     */
    static findPath(from: { x: number, y: number }, to: { x: number, y: number }, extraPad = 0): number[] | null {
        if (Wall.hasSight(from.x, from.y, to.x, to.y, extraPad)) return []
        const n = Wall.distMatrix.length
        if (!n) return null
        const A = Wall.reachableNode(from, extraPad)
        const B = Wall.reachableNode(to, extraPad)
        if (!A.length || !B.length) return null
        let best = INF
        let bestA = -1
        let bestB = -1
        for (let i = 0; i < A.length; i++) {
            const a = A[i]
            for (let j = 0; j < B.length; j++) {
                const b = B[j]
                const d = Wall.distMatrix[a.key][b.key]
                if (d >= INF) continue
                const total = a.distence + d + b.distence
                if (total < best) {
                    best = total
                    bestA = a.key
                    bestB = b.key
                }
            }
        }
        if (bestA < 0) return null
        const path: number[] = [bestA]
        let cur = bestA
        let guard = 0
        while (cur !== bestB && guard++ <= n) {
            const nxt = Wall.nextHop[cur]?.[bestB]
            if (nxt === undefined || nxt < 0) return null
            cur = nxt
            path.push(cur)
        }
        return path
    }

}


export { Wall }
