import { describe, expect, it } from 'bun:test'
import { isOwprojectName } from '../src/core/filenames.ts'

describe('owproject trailing dot', () => {
  it('accepts a project backup whose name has a trailing dot', () => {
    expect(isOwprojectName('project.owproject.')).toBe(true)
  })
})
