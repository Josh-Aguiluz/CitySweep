// SPDX-License-Identifier: HAU
// Readable labels para sa audit log actions. Nilipat dito galing sa Audit Logs page kasi ginagamit
// na rin ng My Activity (dispatcher) at ng Admin Dashboard.

const ACTION_LABEL: Record<string, string> = {
  login: "Signed in",
  logout: "Signed out",
  password_changed: "Password changed",
  status_change: "Report status changed",
  route_created: "Route created",
  route_assigned: "Route assigned",
  user_suspended: "User suspended",
  user_active: "User activated",
  user_deactivated: "User deactivated",
  user_created_dispatcher: "Dispatcher account created",
  user_created_driver: "Driver account created",
  user_created_admin: "Admin account created",
  role_changed_citizen: "Role changed to citizen",
  role_changed_dispatcher: "Role changed to dispatcher",
  role_changed_driver: "Role changed to driver",
  role_changed_admin: "Role changed to admin",
};

/** Kapag walang label yung action, ginagawa na lang nating "Some action" yung "some_action". */
export function actionLabel(action: string): string {
  if (ACTION_LABEL[action]) return ACTION_LABEL[action];
  const text = action.replace(/_/g, " ").trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : action;
}

const ENTITY_LABEL: Record<string, string> = {
  user: "User", route: "Route", route_stop: "Route stop", waste_report: "Waste report",
};
export const entityLabel = (t: string) => ENTITY_LABEL[t] ?? t.replace(/_/g, " ");
