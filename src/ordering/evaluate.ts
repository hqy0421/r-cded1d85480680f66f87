import type { NodeId, OrderQuestion } from '../graph/model.ts'

export type InvalidReason = 'missing' | 'duplicate' | 'extra' | 'cyclic'

export interface OrderViolation {
  constraintId: string
  before: NodeId
  after: NodeId
  /** 两项在提交序列中首次出现的位置（从 0 起）；缺步骤无法定位时为 null。 */
  beforePosition: number | null
  afterPosition: number | null
}

export interface OrderEvaluation {
  pass: boolean
  /** 未通过的结构性原因；顺序本身不满足先后关系时 reason 为 null，仅由 violations 说明。 */
  reason: InvalidReason | null
  missing: NodeId[]
  duplicate: NodeId[]
  extra: NodeId[]
  cyclic: boolean
  violations: OrderViolation[]
}

/** 检测先后关系图本身是否有环（有环则不存在任何正确顺序）。 */
export function hasConstraintCycle(node: OrderQuestion): boolean {
  const adjacency = new Map<NodeId, NodeId[]>()
  for (const step of node.steps) adjacency.set(step.id, [])
  for (const constraint of node.constraints) {
    if (adjacency.has(constraint.before) && adjacency.has(constraint.after)) {
      adjacency.get(constraint.before)!.push(constraint.after)
    }
  }
  const visited = new Set<NodeId>()
  const active = new Set<NodeId>()
  let cyclic = false
  function visit(id: NodeId) {
    if (active.has(id)) { cyclic = true; return }
    if (visited.has(id)) return
    visited.add(id)
    active.add(id)
    for (const next of adjacency.get(id) ?? []) visit(next)
    active.delete(id)
  }
  for (const id of adjacency.keys()) visit(id)
  return cyclic
}

/**
 * 评判一次排序提交。只按步骤 ID 工作：步骤改名或反馈文案变化都不影响结论，
 * 历史回放凭发布版快照里的 ID 即可还原当时违反的究竟是哪一对。
 */
export function evaluateOrder(node: OrderQuestion, submitted: NodeId[]): OrderEvaluation {
  const expected = node.steps.map((step) => step.id)
  const counts = new Map<NodeId, number>()
  for (const id of submitted) counts.set(id, (counts.get(id) ?? 0) + 1)
  const firstPosition = new Map<NodeId, number>()
  submitted.forEach((id, index) => { if (!firstPosition.has(id)) firstPosition.set(id, index) })

  const missing = expected.filter((id) => !counts.has(id))
  const duplicate = expected.filter((id) => (counts.get(id) ?? 0) > 1)
  const extra = [...counts.keys()].filter((id) => !expected.includes(id))

  const violations: OrderViolation[] = []
  for (const constraint of node.constraints) {
    const beforePosition = firstPosition.has(constraint.before) ? firstPosition.get(constraint.before)! : null
    const afterPosition = firstPosition.has(constraint.after) ? firstPosition.get(constraint.after)! : null
    if (beforePosition !== null && afterPosition !== null && beforePosition > afterPosition) {
      violations.push({ constraintId: constraint.id, before: constraint.before, after: constraint.after, beforePosition, afterPosition })
    }
  }

  const cyclic = hasConstraintCycle(node)
  const reason: InvalidReason | null = cyclic
    ? 'cyclic'
    : extra.length ? 'extra'
      : missing.length ? 'missing'
        : duplicate.length ? 'duplicate'
          : null
  const pass = !cyclic && !missing.length && !duplicate.length && !extra.length && !violations.length
  return { pass, reason, missing, duplicate, extra, cyclic, violations }
}

/** 学生打开排序题时的初始打乱顺序；注入随机源以便测试确定化。 */
export function shuffledSteps(node: OrderQuestion, random: () => number = Math.random): NodeId[] {
  const ids = node.steps.map((step) => step.id)
  for (let index = ids.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1))
    ;[ids[index], ids[swap]] = [ids[swap], ids[index]]
  }
  return ids
}
