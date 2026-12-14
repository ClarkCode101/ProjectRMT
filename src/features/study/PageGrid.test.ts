import { describe, expect, it } from 'vitest'
import { fitTiles, MIN_TILE } from './PageGrid'

describe('fitTiles', () => {
  it('a box too short for usable pages: they keep a usable size and scroll', () => {
    const fit = fitTiles(12, 560, 120, 1.3)
    expect(fit.scroll).toBe(true)
    expect(fit.tile).toBeGreaterThanOrEqual(MIN_TILE)
    expect(fit.cols * fit.tile + (fit.cols - 1) * 12).toBeLessThanOrEqual(560.01)
  })

  it('fits every page inside the box, rows included', () => {
    for (const [count, w, h] of [[5, 700, 300], [12, 700, 300], [12, 560, 520], [1, 400, 200], [8, 900, 180]] as const) {
      const { cols, tile } = fitTiles(count, w, h, 1.3)
      const rows = Math.ceil(count / cols)
      expect(cols * tile + (cols - 1) * 12).toBeLessThanOrEqual(w + 0.01)
      expect(rows * tile * 1.3 + rows * 30 - 8).toBeLessThanOrEqual(h + 0.01)
      expect(tile).toBeGreaterThan(0)
    }
  })

  it('puts 5 pages in one row when the box is wide', () => {
    expect(fitTiles(5, 900, 320, 1.3).cols).toBe(5)
  })

  it('uses more rows when the box is tall and narrow', () => {
    expect(fitTiles(6, 500, 700, 1.3).cols).toBeLessThan(6)
  })

  it('never grows past the largest tile', () => {
    expect(fitTiles(1, 2000, 2000, 1.3).tile).toBe(170)
  })

  it('phones (no height limit): 3 across', () => {
    expect(fitTiles(5, 300, null, 1.3)).toEqual({ cols: 3, tile: (300 - 24) / 3, scroll: false })
    expect(fitTiles(2, 300, null, 1.3).cols).toBe(2)
  })
})
