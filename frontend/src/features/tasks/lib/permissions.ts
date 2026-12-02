// UI hints only: the server enforces every rule (including which rows a user
// may see or edit), so these just decide which controls to show.

function has(permissions: string[] | undefined, codename: string): boolean {
  if (!permissions) return false
  return permissions.includes('*') || permissions.includes(codename)
}

export const canViewTasks = (p: string[] | undefined) => has(p, 'tasks.view_task')
export const canCreateTasks = (p: string[] | undefined) => has(p, 'tasks.add_task')
export const canEditTasks = (p: string[] | undefined) => has(p, 'tasks.change_task')
export const canDeleteTasks = (p: string[] | undefined) => has(p, 'tasks.delete_task')
/** Handing a task to someone other than yourself. */
export const canAssignOthers = (p: string[] | undefined) => has(p, 'tasks.assign_task')
export const canManageTaskLists = (p: string[] | undefined) => has(p, 'tasks.add_tasklist')
