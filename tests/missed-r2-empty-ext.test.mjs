import { describe, expect, it } from 'bun:test'
import { safeDownloadName } from '../src/core/filenames.ts'

describe('safe download extension', () => {
  it('does not leave a trailing dot when the extension is empty', () => {
    expect(safeDownloadName('Report', 'fb', '')).toBe('Report')
  })
})
