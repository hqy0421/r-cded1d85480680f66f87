import 'fake-indexeddb/auto'
import { deepEqual, equal, ok, rejects } from 'node:assert/strict'
import { test } from 'node:test'
import { answer, begin, replay, submitOrder, total } from '../src/attempts/run.ts'
import { sample } from '../src/graph/sample.ts'
import { openWorkspace } from '../src/storage/workspace.ts'

test('an in-flight attempt resumes under its original snapshot after edit and republish', async (t) => {
  const name = crypto.randomUUID()
  const workspace = await openWorkspace(name)
  const draft = await workspace.loadDraft(sample)
  const original = await workspace.publish(draft, '2026-09-01T08:00:00Z', 'original')
  const current = begin(original.exercise, original.id, '2026-09-01T08:30:00Z', 'old-attempt')
  await workspace.createAttempt(current)
  const started = answer(current, original.exercise, '18', '2026-09-01T08:31:00Z')
  await workspace.saveAnswer(current, started)

  draft.nodes[0].outcomes[1].aliases = ['18 当前升']
  draft.nodes[0].fallback.points = 3
  draft.nodes[0].fallback.next = 'ordering'
  draft.nodes[1].title = '拆分水量'
  draft.nodes[1].outcomes[0].points = 9
  const edited = await workspace.publish(draft, '2026-09-02T08:00:00Z', 'edited')
  workspace.close()

  const reopened = await openWorkspace(name)
  t.after(() => reopened.close())
  const [newest, oldest] = await reopened.listReleases()
  const [saved] = await reopened.listAttempts()
  equal(newest.id, edited.id)
  equal(oldest.id, original.id)
  equal(saved.currentNodeId, 'portion')
  const continued = answer(saved, oldest.exercise, '6')
  await reopened.saveAnswer(saved, continued)
  equal(continued.currentNodeId, 'ordering')
  const ordered = submitOrder(continued, oldest.exercise, [
    'step-portion', 'step-capacity', 'step-per-round', 'step-rounds', 'step-answer',
  ])
  await reopened.saveAnswer(continued, ordered)
  equal(total(ordered), 3 + 5)
  deepEqual(replay(ordered, oldest).map((step) => step.question.title), ['水箱刻度', '一份水量', '排推理步骤'])
  const fresh = begin(newest.exercise, newest.id)
  await reopened.createAttempt(fresh)
  const next = answer(fresh, newest.exercise, '18')
  equal(next.currentNodeId, 'ordering')
  equal(total(next), 3)
  equal(next.steps[0].outcomeId, 'fallback')
  equal((await reopened.loadDraft(sample)).nodes[1].title, '拆分水量')
})

test('an ordering replay keeps the submitted order and violated pairs after renames and constraint edits', async (t) => {
  const name = crypto.randomUUID()
  const workspace = await openWorkspace(name)
  t.after(() => workspace.close())
  const release = await workspace.publish(structuredClone(sample), '2026-09-01T08:00:00Z', 'order-original')
  const attempt = begin(release.exercise, release.id)
  await workspace.createAttempt(attempt)
  const reached = answer(attempt, release.exercise, '24')
  await workspace.saveAnswer(attempt, reached)
  // 故意把 rounds 提到 capacity 之前，破坏 capacity → rounds、per-round → rounds 两对。
  const brokenOrder = ['step-portion', 'step-rounds', 'step-capacity', 'step-per-round', 'step-answer']
  const graded = submitOrder(reached, release.exercise, brokenOrder)
  await workspace.saveAnswer(reached, graded)
  equal(graded.steps.at(-1).outcomeId, 'fallback')

  // 发布后改名、改反馈、改约束（删除一条关系并新增一条），历史尝试引用的旧版不受影响。
  const draft = structuredClone(sample)
  const orderNode = draft.nodes.find((node) => node.id === 'ordering')
  orderNode.steps.find((step) => step.id === 'step-capacity').label = '满箱换算（已改名）'
  orderNode.constraints = orderNode.constraints.filter((constraint) => constraint.id !== 'pc-per-round-rounds')
  orderNode.constraints.push({ id: 'pc-new', before: 'step-portion', after: 'step-per-round' })
  orderNode.fallback.feedback = '改写后的反馈'
  await workspace.publish(draft, '2026-09-03T08:00:00Z', 'order-edited')

  const [saved] = await workspace.listAttempts()
  const [, oldRelease] = await workspace.listReleases()
  const replayed = replay(saved, oldRelease)
  const orderStep = replayed.find((step) => step.kind === 'order')
  deepEqual(orderStep.submitted, brokenOrder)
  // 旧版快照保留旧名称与旧约束，回放仍能指出当时违反的两对。
  const pairIds = orderStep.evaluation.violations.map((violation) => violation.constraintId).sort()
  deepEqual(pairIds, ['pc-capacity-rounds', 'pc-per-round-rounds'])
  const capacityPair = orderStep.evaluation.violations.find((violation) => violation.constraintId === 'pc-capacity-rounds')
  equal(capacityPair.beforePosition, 2)
  equal(capacityPair.afterPosition, 1)
  equal(orderStep.question.steps.find((step) => step.id === 'step-capacity').label, '再求满箱水量：18 ÷ 3/4 = 24 升')
  ok(!orderStep.evaluation.violations.some((violation) => violation.constraintId === 'pc-new'))
})

test('failed publication rolls back and concurrent editions receive unique numbers', async (t) => {
  const name = crypto.randomUUID()
  const first = await openWorkspace(name)
  const second = await openWorkspace(name)
  t.after(() => { first.close(); second.close() })
  const draft = structuredClone(sample)
  const releases = await Promise.all([first.publish(draft), second.publish(draft)])
  deepEqual(releases.map((release) => release.number).sort(), [1, 2])
  draft.title = '无法替换已保存草稿'
  await rejects(first.publish(draft, '2026-09-01T08:00:00Z', releases[0].id))
  equal((await first.loadDraft(sample)).title, sample.title)
  equal((await first.listReleases()).length, 2)
})

test('a losing tab cannot overwrite an answer or save a draft preview as formal work', async (t) => {
  const name = crypto.randomUUID()
  const first = await openWorkspace(name)
  const second = await openWorkspace(name)
  t.after(() => { first.close(); second.close() })
  const release = await first.publish(sample)
  const attempt = begin(sample, release.id)
  await first.createAttempt(attempt)
  const [stale] = await second.listAttempts()
  const direct = answer(attempt, sample, '24')
  await first.saveAnswer(attempt, direct)
  await rejects(second.saveAnswer(stale, answer(stale, sample, '18')), /其他标签页/)
  await rejects(first.createAttempt(begin(sample, null)), /正式尝试/)
  deepEqual(await second.listAttempts(), [direct])
})
