import {
  newOrderQuestion, newOrderStep, newOutcome, newPrecedence, newQuestion,
  question, routes, type Exercise, type OrderQuestion, type Outcome, type Question, type TextQuestion,
} from '../graph/model.ts'
import { checkExercise } from '../graph/validate.ts'
import { button, el, errorText, field, input, select, status } from '../ui.ts'
import { renderMap } from './map.ts'

interface StudioOptions {
  draft: Exercise
  selected: string
  pick: (id: string) => void
  refresh: () => void
  save: () => Promise<void>
  preview: () => void
}

export function renderStudio({ draft, selected, pick, refresh, save, preview }: StudioOptions) {
  const page = el('div', 'studio')
  const info = el('section', 'surface toolbar')
  const commands = el('div', 'actions')
  const message = status()
  const map = el('div')
  const redrawMap = () => map.replaceChildren(renderMap(draft, selected, pick))
  const check = () => {
    const issues = checkExercise(draft)
    message.textContent = issues.length ? issues.join(' ') : '结构有效，可以发布。'
  }
  const saveButton = button('保存草稿', () => {
    saveButton.disabled = true
    void save().then(() => {
      message.textContent = '草稿已保存。'
    }, (error) => {
      message.textContent = errorText(error)
    }).finally(() => {
      saveButton.disabled = false
    })
  }, 'primary')
  commands.append(
    saveButton, button('检查分支', check), button('试答草稿', preview),
    button('添加文本题', () => {
      const node = newQuestion()
      draft.nodes.push(node)
      pick(node.id)
    }),
    button('添加排序题', () => {
      const node = newOrderQuestion()
      draft.nodes.push(node)
      pick(node.id)
    }),
  )
  info.append(field('练习名称', input(draft.title, (value) => { draft.title = value })), commands, message)
  page.append(info)
  const layout = el('div', 'studio-layout')
  redrawMap()
  // refresh 会重渲染整个编排页（地图 + 编辑面板），结构性增删走它。
  layout.append(map, renderNode(draft, question(draft, selected), refresh, pick, redrawMap, message))
  page.append(layout)
  return page
}

function renderNode(
  draft: Exercise, node: Question, refresh: () => void, pick: (id: string) => void,
  redrawMap: () => void, message: HTMLElement,
) {
  const section = el('section', 'surface editor')
  section.append(
    el('h2', '', node.kind === 'order' ? '排序题编辑' : '问题编辑'),
    el('p', 'secondary', node.kind === 'order' ? '学生通过调整步骤顺序作答。' : '学生通过填写文本答案作答。'),
  )
  section.append(
    field('题名', input(node.title, (value) => { node.title = value; redrawMap() })),
    field('题干', input(node.prompt, (value) => { node.prompt = value }, true)),
  )
  const entry = button('设为起始题', () => { draft.entry = node.id; refresh() })
  entry.disabled = draft.entry === node.id
  const remove = button('删除问题', () => {
    const hasReferences = draft.nodes.some((other) => other.id !== node.id &&
      (other.prerequisites.includes(node.id) || routes(other).some((rule) => rule.next === node.id)))
    if (hasReferences) {
      message.textContent = '请先解除指向该题的分支及先修引用。'
      return
    }
    draft.nodes = draft.nodes.filter((other) => other.id !== node.id)
    pick(draft.entry)
  })
  remove.disabled = draft.entry === node.id
  const actions = el('div', 'actions')
  actions.append(entry, remove)
  section.append(actions)
  renderPrerequisites(draft, node, section, redrawMap)
  if (node.kind === 'text') {
    for (const rule of routes(node)) section.append(renderOutcome(draft, node, rule, refresh, redrawMap))
    section.append(button('添加答案类别', () => { node.outcomes.push(newOutcome()); refresh() }))
  } else {
    renderOrderEditor(draft, node, section, refresh, redrawMap)
  }
  return section
}

function renderPrerequisites(draft: Exercise, node: Question, section: HTMLElement, redrawMap: () => void) {
  const prerequisites = el('fieldset')
  prerequisites.append(el('legend', '', '先修题'))
  for (const other of draft.nodes) {
    if (other.id === node.id) continue
    const check = el('input')
    check.type = 'checkbox'
    check.checked = node.prerequisites.includes(other.id)
    check.addEventListener('change', () => {
      node.prerequisites = check.checked ? [...node.prerequisites, other.id] : node.prerequisites.filter((id) => id !== other.id)
      redrawMap()
    })
    const label = el('label', 'checkbox')
    label.append(check, document.createTextNode(other.title || '未命名问题'))
    prerequisites.append(label)
  }
  section.append(prerequisites)
}

function renderOutcome(draft: Exercise, node: TextQuestion, rule: Outcome, refresh: () => void, redrawMap: () => void) {
  const group = el('fieldset', 'rule')
  const fallback = rule === node.fallback
  group.append(el('legend', '', fallback ? '兜底规则' : '答案类别'))
  group.append(field('类别名称', input(rule.label, (value) => { rule.label = value; redrawMap() })))
  if (!fallback) {
    group.append(field('等价答案（每行一个）', input(rule.aliases.join('\n'), (value) => {
      rule.aliases = value.split(/\r?\n/).map((alias) => alias.trim()).filter(Boolean)
    }, true)))
  }
  const score = input(String(rule.points), (value) => {
    rule.points = value === '' ? NaN : Number(value)
    redrawMap()
  })
  score.type = 'number'
  score.min = '0'
  score.max = '100'
  const next: [string, string][] = [['', '结束练习'], ...draft.nodes.map((other): [string, string] => [other.id, other.title])]
  group.append(
    field('分数', score),
    field('反馈', input(rule.feedback, (value) => { rule.feedback = value }, true)),
    field('下一题', select(rule.next ?? '', next, (value) => { rule.next = value || null; redrawMap() })),
  )
  if (!fallback) group.append(button('移除此类别', () => {
    node.outcomes = node.outcomes.filter((item) => item.id !== rule.id)
    refresh()
  }))
  return group
}

function renderOrderEditor(draft: Exercise, node: OrderQuestion, section: HTMLElement, refresh: () => void, redrawMap: () => void) {
  const stepGroup = el('fieldset', 'rule')
  stepGroup.append(el('legend', '', '可排序推理步骤'))
  const stepList = el('ol', 'edit-steps')
  for (const [index, step] of node.steps.entries()) {
    const row = el('li', 'edit-step')
    row.append(input(step.label, (value) => { step.label = value; redrawMap() }))
    const stepActions = el('div', 'actions')
    const up = button('上移', () => {
      node.steps.splice(index, 1)
      node.steps.splice(index - 1, 0, step)
      refresh()
    })
    up.disabled = index === 0
    const down = button('下移', () => {
      node.steps.splice(index, 1)
      node.steps.splice(index + 1, 0, step)
      refresh()
    })
    down.disabled = index === node.steps.length - 1
    const remove = button('删除步骤', () => {
      node.constraints = node.constraints.filter((constraint) =>
        constraint.before !== step.id && constraint.after !== step.id)
      node.steps = node.steps.filter((item) => item.id !== step.id)
      refresh()
    })
    remove.disabled = node.steps.length <= 2
    stepActions.append(up, down, remove)
    row.append(stepActions)
    stepList.append(row)
  }
  stepGroup.append(stepList, button('添加步骤', () => {
    node.steps.push(newOrderStep())
    refresh()
  }))
  section.append(stepGroup)

  const constraintGroup = el('fieldset', 'rule')
  constraintGroup.append(el('legend', '', '先后关系（前者必须先于后者）'))
  const constraintList = el('ul', 'edit-constraints')
  const nameOf = (id: string) => node.steps.find((step) => step.id === id)?.label ?? id
  for (const constraint of node.constraints) {
    const row = el('li', 'edit-constraint')
    row.append(el('span', '', nameOf(constraint.before) + ' 先于 ' + nameOf(constraint.after)))
    row.append(button('移除', () => {
      node.constraints = node.constraints.filter((item) => item.id !== constraint.id)
      refresh()
    }))
    constraintList.append(row)
  }
  const stepOptions = (): [string, string][] => node.steps.map((step) => [step.id, step.label || '未命名步骤'])
  const builder = el('div', 'constraint-builder')
  const beforeSelect = select('', stepOptions(), () => {})
  const afterSelect = select('', stepOptions(), () => {})
  const addConstraint = button('添加先后关系', () => {
    if (!beforeSelect.value || !afterSelect.value || beforeSelect.value === afterSelect.value) return
    const duplicated = node.constraints.some((constraint) =>
      constraint.before === beforeSelect.value && constraint.after === afterSelect.value)
    if (duplicated) return
    node.constraints.push(newPrecedence(beforeSelect.value, afterSelect.value))
    refresh()
  })
  builder.append(field('必须先做', beforeSelect), field('必须再做', afterSelect), addConstraint)
  constraintGroup.append(constraintList, builder)
  section.append(constraintGroup)

  const resultGroup = el('fieldset', 'rule')
  resultGroup.append(el('legend', '', '顺序正确时'))
  resultGroup.append(renderOrderOutcome(draft, node.success, redrawMap))
  section.append(resultGroup)
  const fallbackGroup = el('fieldset', 'rule')
  fallbackGroup.append(el('legend', '', '顺序未通过时（缺步骤、重复、违反先后或约束无解）'))
  fallbackGroup.append(renderOrderOutcome(draft, node.fallback, redrawMap))
  section.append(fallbackGroup)
}

function renderOrderOutcome(draft: Exercise, rule: Outcome, redrawMap: () => void) {
  const group = el('div', 'rule')
  const score = input(String(rule.points), (value) => {
    rule.points = value === '' ? NaN : Number(value)
    redrawMap()
  })
  score.type = 'number'
  score.min = '0'
  score.max = '100'
  const next: [string, string][] = [['', '结束练习'], ...draft.nodes.map((other): [string, string] => [other.id, other.title])]
  group.append(
    field('结果名称', input(rule.label, (value) => { rule.label = value; redrawMap() })),
    field('分数', score),
    field('反馈', input(rule.feedback, (value) => { rule.feedback = value }, true)),
    field('下一题', select(rule.next ?? '', next, (value) => { rule.next = value || null; redrawMap() })),
  )
  return group
}
