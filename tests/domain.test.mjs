import { deepEqual, equal, match, notEqual, ok, throws } from 'node:assert/strict'
import { test } from 'node:test'
import { answer, begin, replay, submitOrder, total } from '../src/attempts/run.ts'
import { sample } from '../src/graph/sample.ts'
import { gradeOrder } from '../src/grading/grade.ts'
import { evaluateOrder, shuffledSteps } from '../src/ordering/evaluate.ts'
import { checkExercise } from '../src/graph/validate.ts'

test('the synthetic exercise has a reachable, valid branching graph', () => {
  deepEqual(checkExercise(sample), [])
})

test('normalized aliases and remediation use their own path and score', () => {
  const direct = answer(begin(sample, 'release-a'), sample, ' ２４　升 ')
  equal(direct.currentNodeId, 'ordering')
  equal(total(direct), 4)
  let remedial = answer(begin(sample, 'release-a'), sample, '18')
  equal(remedial.currentNodeId, 'portion')
  remedial = answer(remedial, sample, '6 升')
  equal(remedial.currentNodeId, 'ordering')
  const ordered = submitOrder(remedial, sample, [
    'step-portion', 'step-capacity', 'step-per-round', 'step-rounds', 'step-answer',
  ])
  equal(ordered.currentNodeId, 'schedule')
  equal(ordered.steps.at(-1).points, 5)
  const finished = answer(ordered, sample, '6 轮')
  deepEqual(finished.steps.map(({ nodeId, points }) => [nodeId, points]), [
    ['tank', 1], ['portion', 2], ['ordering', 5], ['schedule', 4],
  ])
  equal(total(finished), 12)
  equal(finished.currentNodeId, null)
  throws(() => answer(finished, sample, '6 轮'), /已完成/)
})

test('independent steps swapping positions take the same success branch', () => {
  const node = sample.nodes.find((item) => item.id === 'ordering')
  const canonical = ['step-portion', 'step-capacity', 'step-per-round', 'step-rounds', 'step-answer']
  // step-per-round 与 step-capacity 互不依赖：把它上移到 capacity 之前仍是合法拓扑序。
  const swapped = ['step-portion', 'step-per-round', 'step-capacity', 'step-rounds', 'step-answer']
  const first = evaluateOrder(node, canonical)
  const second = evaluateOrder(node, swapped)
  equal(first.pass, true)
  equal(second.pass, true)
  deepEqual(first.violations, [])
  deepEqual(second.violations, [])
  equal(gradeOrder(node, canonical).outcomeId, gradeOrder(node, swapped).outcomeId)
  equal(gradeOrder(node, canonical).next, gradeOrder(node, swapped).next)
  equal(gradeOrder(node, canonical).points, gradeOrder(node, swapped).points)
})

test('a swap that breaks a prerequisite names the exact pair and reroutes to fallback', () => {
  const node = sample.nodes.find((item) => item.id === 'ordering')
  // 把 step-rounds 挪到 step-capacity 之前：破坏 capacity 先于 rounds 这一对。
  const broken = ['step-portion', 'step-rounds', 'step-capacity', 'step-per-round', 'step-answer']
  const evaluation = evaluateOrder(node, broken)
  equal(evaluation.pass, false)
  equal(evaluation.reason, null)
  const capacityPair = evaluation.violations.find((violation) =>
    violation.before === 'step-capacity' && violation.after === 'step-rounds')
  ok(capacityPair, '必须指出 capacity → rounds 这一对')
  equal(capacityPair.beforePosition, 2)
  equal(capacityPair.afterPosition, 1)
  const perRoundPair = evaluation.violations.find((violation) =>
    violation.before === 'step-per-round' && violation.after === 'step-rounds')
  ok(perRoundPair, 'per-round → rounds 同样被违反，也要指出')
  const grade = gradeOrder(node, broken)
  equal(grade.outcomeId, 'fallback')
  equal(grade.points, 0)
  equal(grade.evaluation.pass, false)
  // 同一对步骤的合法顺序走成功分支，去向因此改变。
  const good = gradeOrder(node, ['step-portion', 'step-capacity', 'step-per-round', 'step-rounds', 'step-answer'])
  equal(good.outcomeId, 'order-success')
  notEqual(good.outcomeId, grade.outcomeId)
  notEqual(good.label, grade.label)
})

test('missing, duplicated and foreign steps can never produce a passing result', () => {
  const node = sample.nodes.find((item) => item.id === 'ordering')
  const allIds = node.steps.map((step) => step.id)
  const missingOrder = allIds.filter((id) => id !== 'step-per-round')
  const missing = evaluateOrder(node, missingOrder)
  equal(missing.pass, false)
  equal(missing.reason, 'missing')
  deepEqual(missing.missing, ['step-per-round'])
  const duplicateOrder = ['step-portion', ...allIds]
  const duplicated = evaluateOrder(node, duplicateOrder)
  equal(duplicated.pass, false)
  equal(duplicated.reason, 'duplicate')
  deepEqual(duplicated.duplicate, ['step-portion'])
  const foreignOrder = allIds.map((id) => id === 'step-answer' ? 'ghost' : id)
  const foreign = evaluateOrder(node, foreignOrder)
  equal(foreign.pass, false)
  equal(foreign.reason, 'extra')
  deepEqual(foreign.extra, ['ghost'])
  deepEqual(foreign.missing, ['step-answer'])
  for (const order of [missingOrder, duplicateOrder, foreignOrder]) {
    equal(gradeOrder(node, order).outcomeId, 'fallback')
    equal(gradeOrder(node, order).evaluation.pass, false)
  }
})

test('a cyclic precedence graph has no valid order and blocks publication', () => {
  const draft = structuredClone(sample)
  const node = draft.nodes.find((item) => item.id === 'ordering')
  node.constraints.push({ id: 'pc-loop', before: 'step-answer', after: 'step-portion' })
  const issues = checkExercise(draft).join(' ')
  match(issues, /先后关系存在循环/)
  const evaluation = evaluateOrder(node, node.steps.map((step) => step.id))
  equal(evaluation.cyclic, true)
  equal(evaluation.pass, false)
  equal(evaluation.reason, 'cyclic')
  equal(gradeOrder(node, node.steps.map((step) => step.id)).outcomeId, 'fallback')
})

test('the shuffled start order keeps every step exactly once', () => {
  const node = sample.nodes.find((item) => item.id === 'ordering')
  let seed = 0
  const random = () => {
    seed = (seed * 9301 + 49297) % 233280
    return seed / 233280
  }
  const order = shuffledSteps(node, random)
  deepEqual([...order].sort(), node.steps.map((step) => step.id).sort())
})

test('a draft with a bypassed prerequisite is rejected and preview will block the bypass', () => {
  const draft = structuredClone(sample)
  const ordering = draft.nodes.find((node) => node.id === 'ordering')
  // 直达路径 tank→ordering 没经过 portion，因此该先修无法被所有路径保证。
  ordering.prerequisites.push('portion')
  match(checkExercise(draft).join(' '), /路径并非都完成先修/)
  const attempt = begin(draft, null)
  // 直达分支跳过 portion，运行时同样拦截。
  throws(() => answer(attempt, draft, '24'), /尚未完成/)
  deepEqual(attempt.steps, [])
  equal(answer(attempt, draft, '18').currentNodeId, 'portion')
})

test('a cross-category alias collision and an actual branch cycle each prevent publication', () => {
  const draft = structuredClone(sample)
  draft.nodes[0].outcomes[1].aliases.push('２４　升')
  draft.nodes[1].fallback.next = 'tank'
  const issues = checkExercise(draft).join(' ')
  match(issues, /命中多个类别/)
  match(issues, /分支存在循环/)
})

test('historical replay rejects a foreign release before using its metadata', () => {
  const attempt = answer(begin(sample, 'old'), sample, '18')
  deepEqual(replay(attempt, { id: 'old', number: 1, exercise: sample })[0].destination, '一份水量')
  throws(() => replay(attempt, { id: 'new', number: 2, exercise: sample }), /其他版本/)
})
