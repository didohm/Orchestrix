/** Valid sample plan used by unit tests: T1(w1), T2(w2), T3(w2), T4(w3). */
export function WORKFLOW_FIXTURE_TASK() {
  const mk = (id, agent, dependencies, writes) => ({
    id, title: `Task ${id}`, description: `Implement ${id} with tests`,
    agent, dependencies, writes, deliverables: [`out/${id}.txt`],
    acceptance: [`${id} meets acceptance criteria`], verify: ["npm test"],
  });
  return [
    mk("T1", "database-engineer", [], ["db/**"]),
    mk("T2", "frontend-engineer", ["T1"], ["src/shell/**"]),
    mk("T3", "backend-engineer", ["T1"], ["server/**"]),
    mk("T4", "qa-engineer", ["T2", "T3"], ["tests/**"]),
  ];
}
