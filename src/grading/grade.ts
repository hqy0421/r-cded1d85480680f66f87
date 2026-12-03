import type { NodeId, OrderQuestion, Outcome, Question, TextQuestion } from '../graph/model.ts'
import { evaluateOrder, type OrderEvaluation } from '../ordering/evaluate.ts'

export interface Grade {
  outcomeId: string
  label: string
  points: number
  feedback: string
  next: string | null
}

export interface OrderGrade extends Grade {
  kind: 'order'
  submitted: NodeId[]
  evaluation: OrderEvaluation
}

export interface TextGrade extends Grade {
  kind: 'text'
}

export function normalizeAnswer(value: string): string {
  return value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase()
}

export function selectOutcome(node: TextQuestion, answer: string): Outcome {
  const normalized = normalizeAnswer(answer)
  return node.outcomes.find((rule) =>
    rule.aliases.some((alias) => normalizeAnswer(alias) === normalized),
  ) ?? node.fallback
}

export function gradeAnswer(node: TextQuestion, answer: string): TextGrade {
  const match = selectOutcome(node, answer)
  return { kind: 'text', outcomeId: match.id, label: match.label, points: match.points, feedback: match.feedback, next: match.next }
}

/**
 * 排序题评分：结构缺陷（缺步骤/重复/多余/约束成环）一律走兜底分支，
 * 且记录为未通过，任何分数都不能被当成正确结果；只有全部先后关系满足才走成功分支。
 */
export function gradeOrder(node: OrderQuestion, submitted: NodeId[]): OrderGrade {
  const evaluation = evaluateOrder(node, submitted)
  const match = evaluation.pass ? node.success : node.fallback
  return {
    kind: 'order',
    outcomeId: match.id,
    label: match.label,
    points: match.points,
    feedback: match.feedback,
    next: match.next,
    submitted: [...submitted],
    evaluation,
  }
}

export function grade(node: Question, payload: string | NodeId[]): TextGrade | OrderGrade {
  if (node.kind === 'text') {
    if (typeof payload !== 'string') throw new Error('文本题需要文本答案。')
    return gradeAnswer(node, payload)
  }
  if (typeof payload === 'string') throw new Error('排序题需要步骤顺序。')
  return gradeOrder(node, payload)
}
