# LessonLattice

LessonLattice helps teachers compose and publish branching practice exercises. The sample is a synthetic lesson about the capacity of a greenhouse water tank. Everything is stored per browser origin in IndexedDB.

## Start

Use Node.js 22.18 or later.

```sh
npm ci
npm run check
npm test
npm run build
npm run dev -- --host 0.0.0.0
```

Open the local URL printed by Vite. After the initial dependency install, the app, data, and tests do not make network requests. The Node test suite uses fake-indexeddb for deterministic transaction tests. The browser uses native IndexedDB.

## Use the sample

1. In **编排**, pick a question in **分支地图**. Its outgoing arrows show which answer category advances to each destination and which ends the exercise. Text questions are edited in **问题编辑**; ordering questions in **排序题编辑**, where you manage the sortable steps and precedence pairs. **检查分支** detects cycles, unreachable nodes, conflicting aliases, prerequisites that some incoming route skips, and ordering precedence graphs with no valid order.
2. Choose **试答草稿**. Enter **18** at the first question to see the remediation question and 1 point. Enter **6** there to reach **排推理步骤**. Move the steps so every “先于” pair holds (the independent steps may trade places) and submit for 5 points, then answer **6** at the final question for 12 points total. Submit a broken order to see the fallback branch name the exact violated pair.
3. Open **发布与回放** and choose **发布当前草稿**. Start the latest edition and answer **18** to reach **一份水量**. Exit the session without answering that question.
4. In the editor, select **水箱刻度**. In **填写了当前水量**, replace all aliases by **18 当前升**. Under **兜底规则**, set the score to 3 and choose **估算浇灌轮次** as the next question. In **一份水量**, change the points for **算出一份** from 2 to 9. Publish again.
5. Resume the first attempt and answer **6**, then complete the ordering question. A new attempt from the latest edition with first answer **18** follows the edited fallback. Reload and use **回放** to inspect each attempt's original question, branch choice, score, feedback and — for ordering questions — the submitted order with the pairs it violated at the time, even after steps were renamed or constraints changed.

## Rules

- A question can match one named category after Unicode NFKC normalization, lowercasing and whitespace normalization. Unmatched text uses the fallback rule.
- Every path to a question must have answered all its prerequisites. A visited question cannot be revisited within a single attempt. A score is awarded for the matched rule, even in a remediation branch.
- An **ordering question** asks the learner to arrange reasoning steps. The teacher adds steps and precedence pairs (“X must come before Y”); steps with no precedence between them are independent and may be swapped. Grading works only on stable step IDs, never on displayed names:
  - Every topological order of the precedence graph takes the same success branch with the same points and next question — swapping two independent steps cannot change the result.
  - A swap that breaks a required predecessor flips the submission onto the fallback branch. The stored result names the exact violated pair and each step's position, so replay can point at which swap changed the destination.
  - Missing steps, repeated steps, foreign step IDs, or a cyclic precedence graph can never produce a passing result: they always land on the fallback branch with the structural reason recorded. A cyclic graph also blocks publication, since no order could ever be correct.
  - Each ordering submission stores the chosen order and the violations at submit time. Replay reads the edition snapshot, so renaming a step or editing constraints afterwards still shows the original order and the original violated pairs.
- Publication saves the exact current draft and assigns a new edition. By default, learners start from the latest edition. A teacher can also explicitly open a previous edition.
- Formal attempts store an edition ID and accepted steps. A competing tab cannot overwrite a step already saved. A historical replay reads the original edition and the accepted grades.

