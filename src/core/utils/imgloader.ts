import spiriturl from "../../assets/spirit.png"
import turl from '../../assets/2023-03-11 003040.jpg'

const tintCache: Record<string, HTMLCanvasElement> = {}

const imgload: {
    spirit: HTMLImageElement,
    t: HTMLImageElement,
    init: () => Promise<void>,
    tintCell: (col: number, row: number, color: string) => HTMLCanvasElement,
} = {
    spirit: new Image(),
    t: new Image(),
    init: () => Promise.resolve(),
    tintCell: (col: number, row: number, color: string) => {
        const key = `${col},${row},${color}`
        let c = tintCache[key]
        if (!c) {
            c = document.createElement('canvas')
            c.width = 100
            c.height = 100
            const g = c.getContext('2d')!
            g.drawImage(imgload.spirit, col * 100, row * 100, 100, 100, 0, 0, 100, 100)
            g.globalCompositeOperation = 'source-atop'
            g.fillStyle = color
            g.fillRect(0, 0, 100, 100)
            tintCache[key] = c
        }
        return c
    },
}

imgload.init = () => {
    const imgs = [
        { img: imgload.spirit, src: spiriturl },
        { img: imgload.t, src: turl },
    ]
    return Promise.all(imgs.map(({ img, src }) => new Promise<void>((resolve, reject) => {
        img.onload = () => resolve()
        img.onerror = () => reject(new Error("图片加载失败: " + src))
        img.src = src
    }))).then(() => undefined)
}

export { imgload }
