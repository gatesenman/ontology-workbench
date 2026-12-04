import { describe, expect, it } from 'bun:test'
import { safeDownloadName } from '../src/core/filenames.ts'

describe('reserved fallback stem', () => {
  it('does not return a reserved Windows device name from the fallback', () => {
    const name = safeDownloadName('con', 'nul', 'yaml')
    expect(name.toLowerCase()).not.toBe('nul.yaml')
    expect(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(name)).toBe(false)
  })
})
