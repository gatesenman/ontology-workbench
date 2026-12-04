import { describe, expect, it } from 'bun:test'
import { safeDownloadName } from '../src/core/filenames.ts'

describe('extension whitespace', () => {
  it('trims spaces around the download extension', () => {
    expect(safeDownloadName('hello', 'fb', ' yaml ')).toBe('hello.yaml')
  })
})
