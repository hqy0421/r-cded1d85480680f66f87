import { routes, type Exercise, type Question } from '../graph/model.ts'
import { button, el } from '../ui.ts'

export function renderMap(draft: Exercise, selected: string, pick: (id: string) => void) {
  const section = el('section', 'surface')
  section.append(el('h2', '', '分支地图'))
  const names = new Map(draft.nodes.map((node) => [node.id, node.title]))
  const cards = el('ul', 'map')
  for (const node of draft.nodes) {
    const card = el('li', 'map-card')
    if (node.id === selected) card.dataset.selected = 'true'
    const choice = button(node.title || '未命名问题', () => pick(node.id), 'map-title')
    choice.dataset.mapNode = node.id
    choice.setAttribute('aria-pressed', String(node.id === selected))
    card.append(choice)
    if (node.id === draft.entry) card.append(el('span', 'entry-mark', '起始题'))
    card.append(el('span', 'kind-mark', node.kind === 'order' ? '排序题' : '文本题'))
    if (node.prerequisites.length) {
      card.append(el('p', 'secondary', '先修 · ' + node.prerequisites.map((id) => names.get(id) ?? id).join('、')))
    }
    if (node.kind === 'order') card.append(renderOrderSummary(node))
    const links = el('ul', 'routes')
    for (const rule of routes(node)) {
      const row = el('li', 'route')
      const next = rule.next
      row.append(el('span', '', rule.label + '（' + rule.points + ' 分）'), el('span', 'arrow', '→'))
      row.append(next === null
        ? el('span', 'terminal', '结束')
        : button(names.get(next) || '未命名问题', () => pick(next), 'route-target'))
      links.append(row)
    }
    card.append(links)
    cards.append(card)
  }
  section.append(cards)
  return section
}

function renderOrderSummary(node: Extract<Question, { kind: 'order' }>) {
  const stepNames = new Map(node.steps.map((step) => [step.id, step.label]))
  const detail = el('div', 'order-summary')
  detail.append(el('p', 'secondary', '可排序步骤 · ' + node.steps.length + ' 项'))
  const constraints = el('ul', 'constraints')
  for (const constraint of node.constraints) {
    const before = stepNames.get(constraint.before) ?? constraint.before
    const after = stepNames.get(constraint.after) ?? constraint.after
    constraints.append(el('li', 'route', before + ' 先于 ' + after))
  }
  detail.append(constraints)
  return detail
}
