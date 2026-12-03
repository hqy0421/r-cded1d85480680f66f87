export type NodeId = string
export type Destination = NodeId | null

export interface Outcome {
  id: string
  label: string
  aliases: string[]
  points: number
  feedback: string
  next: Destination
}

/** 排序题中的一个可排序推理步骤。 */
export interface OrderStep {
  id: string
  label: string
}

/** 一条先后关系：before 必须排在 after 之前。 */
export interface Precedence {
  id: string
  before: NodeId
  after: NodeId
}

interface BaseNode {
  id: NodeId
  title: string
  prompt: string
  prerequisites: NodeId[]
}

export interface TextQuestion extends BaseNode {
  kind: 'text'
  outcomes: Outcome[]
  fallback: Outcome
}

export interface OrderQuestion extends BaseNode {
  kind: 'order'
  steps: OrderStep[]
  constraints: Precedence[]
  success: Outcome
  fallback: Outcome
}

export type Question = TextQuestion | OrderQuestion

export interface Exercise {
  title: string
  entry: NodeId
  nodes: Question[]
}

export interface Release {
  id: string
  number: number
  publishedAt: string
  exercise: Exercise
}

export function question(exercise: Exercise, id: NodeId): Question {
  const node = exercise.nodes.find((candidate) => candidate.id === id)
  if (!node) throw new Error('找不到问题 ' + id)
  return node
}

export function routes(node: Question): Outcome[] {
  return node.kind === 'text' ? [...node.outcomes, node.fallback] : [node.success, node.fallback]
}

export function newOutcome(): Outcome {
  return { id: crypto.randomUUID(), label: '新答案类别', aliases: [], points: 0, feedback: '', next: null }
}

export function newQuestion(): Question {
  return {
    id: crypto.randomUUID(), kind: 'text', title: '新问题', prompt: '', prerequisites: [],
    outcomes: [newOutcome()],
    fallback: { id: 'fallback', label: '其他答案', aliases: [], points: 0, feedback: '请检查思路。', next: null },
  }
}

export function newOrderQuestion(): Question {
  const first = newOrderStep()
  const second = newOrderStep()
  return {
    id: crypto.randomUUID(), kind: 'order', title: '新排序题', prompt: '请把下列推理步骤排成正确的先后顺序。',
    prerequisites: [],
    steps: [first, second],
    constraints: [newPrecedence(first.id, second.id)],
    success: {
      id: 'order-success', label: '顺序正确', aliases: [], points: 5,
      feedback: '各步先后关系全部满足。', next: null,
    },
    fallback: {
      id: 'fallback', label: '顺序待修正', aliases: [], points: 0,
      feedback: '请根据提示调整步骤顺序后再提交。', next: null,
    },
  }
}

export function newOrderStep(): OrderStep {
  return { id: crypto.randomUUID(), label: '新步骤' }
}

export function newPrecedence(before: NodeId, after: NodeId): Precedence {
  return { id: crypto.randomUUID(), before, after }
}
