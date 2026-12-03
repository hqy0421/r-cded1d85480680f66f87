import { question, type Exercise, type NodeId, type Question, type Release } from '../graph/model.ts'
import { grade, gradeOrder, type Grade, type OrderGrade, type TextGrade } from '../grading/grade.ts'

export interface TextStep extends TextGrade {
  nodeId: string
  kind: 'text'
  answer: string
  answeredAt: string
}

export interface OrderStep extends OrderGrade {
  nodeId: string
  kind: 'order'
  answeredAt: string
}

export type Step = TextStep | OrderStep

export interface Attempt {
  id: string
  releaseId: string | null
  startedAt: string
  finishedAt: string | null
  currentNodeId: string | null
  steps: Step[]
}

export function begin(exercise: Exercise, releaseId: string | null, now = new Date().toISOString(), id: string = crypto.randomUUID()): Attempt {
  const entry = question(exercise, exercise.entry)
  if (entry.prerequisites.length) throw new Error('起始题不能有未完成的先修。')
  return { id, releaseId, startedAt: now, finishedAt: null, currentNodeId: entry.id, steps: [] }
}

/** 分支推进的共同校验：不能回到已完成题，目标题的全部先修必须已经完成。 */
function advance(attempt: Attempt, exercise: Exercise, node: Question, grade: Grade, now: string): Attempt {
  const steps = [...attempt.steps, { ...grade, nodeId: node.id, answeredAt: now } as Step]
  if (grade.next !== null) {
    const next = question(exercise, grade.next)
    const done = new Set(steps.map((entry) => entry.nodeId))
    if (done.has(next.id)) throw new Error('分支回到了已完成的题目。')
    const missing = next.prerequisites.filter((id) => !done.has(id))
    if (missing.length) {
      throw new Error('无法进入“' + next.title + '”，尚未完成' + missing.map((id) => '“' + question(exercise, id).title + '”').join('、') + '。')
    }
  }
  return { ...attempt, steps, currentNodeId: grade.next, finishedAt: grade.next === null ? now : null }
}

export function answer(attempt: Attempt, exercise: Exercise, value: string, now = new Date().toISOString()): Attempt {
  if (attempt.finishedAt !== null || attempt.currentNodeId === null) throw new Error('练习已完成。')
  if (!value.trim()) throw new Error('请输入答案。')
  const current = question(exercise, attempt.currentNodeId)
  if (current.kind !== 'text') throw new Error('当前题目是排序题，请提交步骤顺序。')
  return advance(attempt, exercise, current, grade(current, value), now)
}

export function submitOrder(attempt: Attempt, exercise: Exercise, order: NodeId[], now = new Date().toISOString()): Attempt {
  if (attempt.finishedAt !== null || attempt.currentNodeId === null) throw new Error('练习已完成。')
  const current = question(exercise, attempt.currentNodeId)
  if (current.kind !== 'order') throw new Error('当前题目不是排序题。')
  return advance(attempt, exercise, current, gradeOrder(current, order), now)
}

export function total(attempt: Attempt): number {
  return attempt.steps.reduce((sum, step) => sum + step.points, 0)
}

export function replay(attempt: Attempt, release: Release) {
  if (attempt.releaseId !== release.id) throw new Error('无法用其他版本回放这次尝试。')
  return attempt.steps.map((step) => ({
    ...step,
    question: question(release.exercise, step.nodeId),
    destination: step.next === null ? null : question(release.exercise, step.next).title,
  }))
}
