import type { Exercise } from './model.ts'

const orderSteps = [
  { id: 'step-portion', label: '先求一份水量：18 ÷ 3 = 6 升' },
  { id: 'step-capacity', label: '再求满箱水量：18 ÷ 3/4 = 24 升' },
  { id: 'step-per-round', label: '明确每轮浇灌用水 4 升' },
  { id: 'step-rounds', label: '用满箱水量除以每轮水量：24 ÷ 4' },
  { id: 'step-answer', label: '写出可浇灌 6 轮的结论' },
]

export const sample: Exercise = {
  title: '温室用水 · 比例与单位',
  entry: 'tank',
  nodes: [
    {
      id: 'tank', title: '水箱刻度', prompt: '水箱的 3/4 对应 18 升，满箱是多少升？',
      prerequisites: [],
      kind: 'text',
      outcomes: [
        { id: 'capacity', label: '已求出满箱', aliases: ['24', '24 升', '24升'], points: 4, feedback: '18 ÷ 3/4 = 24 升。', next: 'ordering' },
        { id: 'filled', label: '填写了当前水量', aliases: ['18', '18 升', '18升'], points: 1, feedback: '18 升是目前的水量，先算一份是多少。', next: 'portion' },
      ],
      fallback: { id: 'fallback', label: '其他答案', aliases: [], points: 0, feedback: '把满箱分成相同的四份。', next: 'portion' },
    },
    {
      id: 'portion', title: '一份水量', prompt: '三份水是 18 升，一份水是多少升？',
      prerequisites: ['tank'],
      kind: 'text',
      outcomes: [{ id: 'one', label: '算出一份', aliases: ['6', '6升', '6 升'], points: 2, feedback: '一份水是 18 ÷ 3 = 6 升。', next: 'ordering' }],
      fallback: { id: 'fallback', label: '其他答案', aliases: [], points: 0, feedback: '一份水需要把 18 升除以三。', next: 'ordering' },
    },
    {
      id: 'ordering',
      title: '排推理步骤',
      prompt: '把求出可浇灌轮次的推理步骤排成正确顺序。互不依赖的步骤可以交换位置。',
      prerequisites: ['tank'],
      kind: 'order',
      steps: orderSteps,
      constraints: [
        { id: 'pc-portion-capacity', before: 'step-portion', after: 'step-capacity' },
        { id: 'pc-capacity-rounds', before: 'step-capacity', after: 'step-rounds' },
        { id: 'pc-per-round-rounds', before: 'step-per-round', after: 'step-rounds' },
        { id: 'pc-rounds-answer', before: 'step-rounds', after: 'step-answer' },
      ],
      success: {
        id: 'order-success', label: '顺序正确', aliases: [], points: 5,
        feedback: '各步先后关系全部满足，独立步骤的合理换位同样正确。', next: 'schedule',
      },
      fallback: {
        id: 'fallback', label: '顺序待修正', aliases: [], points: 0,
        feedback: '回放中会标出被违反的先后关系，请按提示调整后重新提交。', next: 'schedule',
      },
    },
    {
      id: 'schedule', title: '估算浇灌轮次', prompt: '每轮浇灌用 4 升水，满箱可浇灌几轮？',
      prerequisites: ['tank', 'ordering'],
      kind: 'text',
      outcomes: [{ id: 'rounds', label: '轮次正确', aliases: ['6', '6轮', '6 轮'], points: 4, feedback: '24 ÷ 4 = 6 轮。', next: null }],
      fallback: { id: 'fallback', label: '其他答案', aliases: [], points: 0, feedback: '先用满箱水量，再除以每轮水量。', next: null },
    },
  ],
}
