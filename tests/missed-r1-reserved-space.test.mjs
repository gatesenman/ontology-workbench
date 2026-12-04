import { describe, expect, it } from 'bun:test'
import { downloadFormat } from '../src/electron/download-format.ts'

describe('reserved download names', () => {
  it('rejects a reserved device name with a space before the extension', () => {
    expect(downloadFormat('con .yaml')).toBeNull()
  })
})
