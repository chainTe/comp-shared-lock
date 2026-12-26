import assert from "node:assert/strict"
import test from "node:test"
import { encodeMetadata, parseMetadata, isImmutableTransition } from "../lib/sponsor.mjs"

test("binary metadata round-trips name, kind and sponsor", () => {
  const bytes = encodeMetadata({ name: "小鲸", kind: "chat", sponsor: "鱼铺" })
  const parsed = parseMetadata(bytes)
  assert.equal(parsed.ok, true)
  assert.equal(parsed.version, 2)
  assert.equal(parsed.name, "小鲸")
  assert.equal(parsed.kind, "chat")
  assert.equal(parsed.sponsor, "鱼铺")
})

test("sponsor is optional", () => {
  const parsed = parseMetadata(encodeMetadata({ name: "小鲸", kind: "wall" }))
  assert.equal(parsed.ok, true)
  assert.equal(parsed.sponsor, null)
  assert.equal(parsed.kind, "wall")
})

test("legacy JSON metadata still parses", () => {
  const legacy = Buffer.from(JSON.stringify({ protocol: "comp", version: 1, type: "channel", name: "旧频道", kind: "chat", sponsor: { name: "老赞助" } }))
  const parsed = parseMetadata(legacy)
  assert.equal(parsed.ok, true)
  assert.equal(parsed.version, 1)
  assert.equal(parsed.sponsor, "老赞助")
})

test("rejects malformed and non-comp data", () => {
  assert.equal(parseMetadata(Buffer.from("not json")).ok, false)
  assert.equal(parseMetadata(Buffer.from(JSON.stringify({ hello: 1 }))).ok, false)
  const truncated = encodeMetadata({ name: "小鲸", kind: "chat" }).subarray(0, 5)
  assert.equal(parseMetadata(truncated).ok, false)
})

test("identical data is immutable, one byte change is not", () => {
  const a = encodeMetadata({ name: "小鲸", kind: "chat", sponsor: "鱼铺" })
  assert.equal(isImmutableTransition(a, Buffer.from(a)), true)
  const b = Buffer.from(a)
  b[b.length - 1] ^= 0x01
  assert.equal(isImmutableTransition(a, b), false)
  assert.equal(isImmutableTransition(a, Buffer.concat([a, Buffer.from([0])])), false)
})

test("rejects unknown kind byte instead of returning undefined", () => {
  const good = encodeMetadata({ name: "小鲸", kind: "chat" })
  const bad = Buffer.from(good)
  bad[4 + Buffer.byteLength("小鲸", "utf8")] = 9 // kind 位置塞个未知值
  const parsed = parseMetadata(bad)
  assert.equal(parsed.ok, false)
  assert.match(parsed.reason, /kind/)
})

test("flags and sponsor field must agree both ways", () => {
  const withSponsor = encodeMetadata({ name: "小鲸", kind: "chat", sponsor: "鱼铺" })
  const cleared = Buffer.from(withSponsor)
  cleared[1] = 0
  assert.equal(parseMetadata(cleared).ok, false)

  const noSponsor = encodeMetadata({ name: "小鲸", kind: "chat" })
  const flagged = Buffer.from(noSponsor)
  flagged[1] = 1
  assert.equal(parseMetadata(flagged).ok, false)
})

test("rejects reserved flag bits", () => {
  const d = Buffer.from(encodeMetadata({ name: "小鲸", kind: "chat" }))
  d[1] = 0x80
  const parsed = parseMetadata(d)
  assert.equal(parsed.ok, false)
  assert.match(parsed.reason, /flags/)
})

test("rejects invalid UTF-8 in name instead of replacing it", () => {
  const b = Buffer.from(encodeMetadata({ name: "ab", kind: "chat" }))
  b[4] = 0xff
  b[5] = 0xfe
  const parsed = parseMetadata(b)
  assert.equal(parsed.ok, false)
  assert.match(parsed.reason, /UTF-8/i)
})

test("rejects invalid UTF-8 in sponsor too", () => {
  const b = Buffer.from(encodeMetadata({ name: "ab", kind: "chat", sponsor: "xy" }))
  b[b.length - 1] = 0xff
  const parsed = parseMetadata(b)
  assert.equal(parsed.ok, false)
  assert.match(parsed.reason, /UTF-8/i)
})

test("different legacy JSON metadata is not immutable", () => {
  const a = JSON.stringify({ protocol: "comp", version: 1, name: "甲" })
  const b = JSON.stringify({ protocol: "comp", version: 1, name: "乙" })
  assert.equal(isImmutableTransition(a, b), false)
  assert.equal(isImmutableTransition(a, a), true)
})
