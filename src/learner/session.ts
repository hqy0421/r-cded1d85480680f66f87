import { answer, submitOrder, total, type Attempt, type OrderStep, type Step, type TextStep } from '../attempts/run.ts'
import { question, type Exercise, type OrderQuestion } from '../graph/model.ts'
import { button, el, errorText, field, status } from '../ui.ts'

export interface Session {
  exercise: Exercise
  attempt: Attempt
  label: string
  save: (previous: Attempt, next: Attempt) => Promise<void>
}

export function renderSession(session: Session, leave: () => void) {
  const page = el('section', 'surface session')
  const live = status('alert')
  const content = el('div')
  page.append(el('p', 'eyebrow', session.label), el('h2', '', session.exercise.title), content, live)
  page.append(button('退出答题', leave))
  function show(focus = false) {
    const attempt = session.attempt
    const last = attempt.steps.at(-1)
    content.replaceChildren()
    if (last) content.append(renderStepGrade(last))
    content.append(el('p', 'score', '累计 ' + total(attempt) + ' 分 · 已答 ' + attempt.steps.length + ' 题'))
    if (attempt.currentNodeId === null) {
      const done = el('h3', '', '练习完成')
      done.tabIndex = -1
      content.append(done)
      if (focus) done.focus()
      return
    }
    const node = question(session.exercise, attempt.currentNodeId)
    const heading = el('h3', '', node.title)
    heading.tabIndex = -1
    content.append(heading, el('p', 'prompt', node.prompt))
    if (node.kind === 'text') {
      content.append(renderAnswerForm(session, live, submit))
    } else {
      content.append(renderOrderForm(session, node, live, submit))
    }
    if (focus) heading.focus()
  }
  function submit(next: Attempt) {
    return session.save(session.attempt, next).then(() => {
      session.attempt = next
      show(true)
    })
  }
  show()
  return page
}

function renderAnswerForm(
  session: Session, live: HTMLElement,
  submit: (next: Attempt) => Promise<void>,
) {
  const form = el('form', 'answer-form')
  const response = el('input')
  response.name = 'answer'
  response.required = true
  response.autocomplete = 'off'
  const send = el('button', 'primary', '提交答案')
  send.type = 'submit'
  form.append(field('你的答案', response), send)
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (send.disabled) return
    live.textContent = ''
    send.disabled = true
    try {
      const next = answer(session.attempt, session.exercise, response.value)
      void submit(next).catch((error) => {
        live.textContent = errorText(error)
        send.disabled = false
      })
    } catch (error) {
      live.textContent = errorText(error)
      send.disabled = false
    }
  })
  return form
}

function renderOrderForm(
  session: Session, node: OrderQuestion, live: HTMLElement,
  submit: (next: Attempt) => Promise<void>,
) {
  // 每次进入该题重新打乱；工作顺序仅保存在本面板内，提交后才写入尝试。
  let working = shuffle(node.steps.map((step) => step.id))
  const form = el('form', 'answer-form order-form')
  const list = el('ol', 'order-list')
  const draw = () => {
    list.replaceChildren()
    const nameOf = (id: string) => node.steps.find((step) => step.id === id)?.label ?? id
    working.forEach((id, index) => {
      const row = el('li', 'order-row')
      row.append(el('span', 'order-index', String(index + 1)), el('span', 'order-label', nameOf(id)))
      const controls = el('div', 'actions')
      const up = button('上移', () => {
        working.splice(index, 1)
        working.splice(index - 1, 0, id)
        draw()
      })
      up.disabled = index === 0
      const down = button('下移', () => {
        working.splice(index, 1)
        working.splice(index + 1, 0, id)
        draw()
      })
      down.disabled = index === working.length - 1
      controls.append(up, down)
      row.append(controls)
      list.append(row)
    })
  }
  draw()
  const send = el('button', 'primary', '提交顺序')
  send.type = 'submit'
  form.append(list, send)
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (send.disabled) return
    live.textContent = ''
    send.disabled = true
    try {
      const next = submitOrder(session.attempt, session.exercise, working)
      void submit(next).catch((error) => {
        live.textContent = errorText(error)
        send.disabled = false
      })
    } catch (error) {
      live.textContent = errorText(error)
      send.disabled = false
    }
  })
  return form
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items]
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1))
    ;[copy[index], copy[swap]] = [copy[swap], copy[index]]
  }
  // 极小概率打乱后与原序相同，再保证至少挪一位。
  if (copy.length > 1 && copy.every((item, index) => item === items[index])) {
    ;[copy[0], copy[1]] = [copy[1], copy[0]]
  }
  return copy
}

export function renderStepGrade(step: Step) {
  return step.kind === 'order' ? renderOrderGrade(step) : renderTextGrade(step)
}

function renderTextGrade(step: TextStep) {
  const feedback = el('div', 'feedback')
  feedback.append(el('strong', '', step.label + ' · ' + step.points + ' 分'))
  if (step.feedback) feedback.append(el('p', '', step.feedback))
  return feedback
}

function renderOrderGrade(step: OrderStep) {
  const feedback = el('div', 'feedback order-feedback')
  feedback.append(el('strong', '', step.label + ' · ' + step.points + ' 分'))
  if (step.feedback) feedback.append(el('p', '', step.feedback))
  feedback.append(renderEvaluationNote(step, undefined))
  return feedback
}

/** 把违反的先后关系具体到“哪一对、各在第几位”，便于学生判断是哪次换位改变了去向。 */
export function renderEvaluationNote(step: OrderStep, node: OrderQuestion | undefined) {
  const note = el('div', 'order-note')
  const evaluation = step.evaluation
  if (evaluation.pass) {
    note.append(el('p', 'ok', '提交的顺序满足全部先后关系。'))
    return note
  }
  const nameOf = (id: string) => node?.steps.find((item) => item.id === id)?.label ?? id
  if (evaluation.cyclic) note.append(el('p', 'alert-text', '本题先后关系存在循环，不存在可排对的顺序，请联系老师。'))
  if (evaluation.missing.length) {
    note.append(el('p', 'alert-text', '缺少步骤：' + evaluation.missing.map(nameOf).join('、')))
  }
  if (evaluation.duplicate.length) {
    note.append(el('p', 'alert-text', '重复步骤：' + evaluation.duplicate.map(nameOf).join('、')))
  }
  if (evaluation.extra.length) {
    note.append(el('p', 'alert-text', '出现了题目之外的步骤：' + evaluation.extra.map(nameOf).join('、')))
  }
  for (const violation of evaluation.violations) {
    note.append(el('p', 'alert-text',
      '违反先后关系：“' + nameOf(violation.before) + '”（第 ' + (violation.beforePosition! + 1) + ' 位）'
      + '本应先于“' + nameOf(violation.after) + '”（第 ' + (violation.afterPosition! + 1) + ' 位）。'))
  }
  return note
}
