// API serializes mutations per scope. Worker runs dispatch and maintenance,
// intake runs a long poll and a heartbeat. Combined mode is the local lab.
export function runtimePoolSize(role: string) {
  switch (role) {
    case "all":
      return 10;
    case "api":
      return 4;
    case "worker":
    case "intake":
      return 2;
    default:
      throw new Error("Unknown runtime role");
  }
}
export function poolBudget(roles: string[]) {
  const database = roles.reduce((n, r) => n + runtimePoolSize(r), 0);
  const diagnostics = roles.length * 2;
  return { database, diagnostics, maximum: database + diagnostics };
}
