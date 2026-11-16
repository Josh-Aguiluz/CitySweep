# CitySweep status lifecycles

How report, route and stop statuses change, taken from the code in `server/src/routes/` and the enums in `server/db/schema.sql`. Line numbers are for the files as they are now.

Short names used below:

- **reports.routes** = [server/src/routes/reports.routes.ts](../server/src/routes/reports.routes.ts)
- **dispatch.routes** = [server/src/routes/dispatch.routes.ts](../server/src/routes/dispatch.routes.ts)

## How side effects are written

There are two code paths that change a report's status, and they write different things.

| Code path | Used by | Status history row | Citizen notification | Audit entry |
|---|---|---|---|---|
| Review handler (reports.routes:276-356) | `PATCH /reports/:id/review` | Always, even when the status did not change (:343) | Only when the status changed (:347) | `status_change` on the report (:344) |
| `setReportStatus()` (dispatch.routes:15-29) | Assign, driver stop updates, draft cleanup | Only when the status changed (:18, :20-23) | Only when the status changed (:24-28) | None by itself; the calling endpoint writes its own entry on the route or stop |

`setReportStatus()` does not check what the current status is. It moves the report to the new status from any status, and does nothing when the report is already there (:18). Which source statuses can really occur depends on the checks made earlier in each endpoint.

Notifications always go to the citizen who owns the report. Staff never receive one.

---

## 1. Report status

Enum `report_status`: `submitted`, `under_validation`, `validated`, `rejected`, `duplicate`, `assigned`, `in_progress`, `resolved`.

```mermaid
stateDiagram-v2
    [*] --> submitted: citizen submits
    submitted --> validated: review
    submitted --> rejected: review
    submitted --> duplicate: review
    validated --> rejected: review
    validated --> duplicate: review
    rejected --> validated: review
    rejected --> duplicate: review
    duplicate --> validated: review
    duplicate --> rejected: review
    validated --> assigned: route assigned to a driver
    assigned --> in_progress: driver arrived
    assigned --> resolved: driver collected
    in_progress --> resolved: driver collected
    assigned --> validated: driver skipped
    in_progress --> validated: driver skipped
    under_validation --> validated: review
    under_validation --> rejected: review
    under_validation --> duplicate: review
    resolved --> [*]
```

No code path ever sets `under_validation` (see Observations). The review endpoint also accepts a decision equal to the current status; those self-transitions are left out of the diagram and listed in the table.

| # | From | To | Who / endpoint | Side effects | Enforced at |
|---|---|---|---|---|---|
| R1 | (new) | `submitted` | Citizen, `POST /reports` | History row `NULL → submitted`. No notification, no audit entry. | reports.routes:130-135 (column default), :153-157 |
| R2 | `submitted`, `under_validation`, `validated`, `rejected`, `duplicate` | `validated`, `rejected` or `duplicate` (any of the three, including the current one) | Dispatcher, `PATCH /reports/:id/review` | History row always; `status_change` audit entry; notification only if the status changed. Also sets `dispatcher_verified_severity` and sets or clears `duplicate_of`. | reports.routes:307-312 (refuses `assigned`, `in_progress`, `resolved` with 409), :338-347 |
| R3 | `validated` | `assigned` | Dispatcher, `POST /routes/:id/assign` | History row and notification per report; one `route_assigned` audit entry on the route. | dispatch.routes:259-274 (every report on the route must be `validated`, else 409), :280 |
| R4 | `assigned` | `in_progress` | Driver, `PATCH /driver/stops/:id` with `arrived` | History row and notification; `stop_arrived` audit entry on the stop. | dispatch.routes:537 |
| R5 | `assigned`, `in_progress` | `resolved` | Driver, `PATCH /driver/stops/:id` with `collected` | History row and notification; `stop_collected` audit entry. | dispatch.routes:538 |
| R6 | `assigned`, `in_progress` | `validated` | Driver, `PATCH /driver/stops/:id` with `skipped` | History row and notification ("is now Validated"); `stop_skipped` audit entry. | dispatch.routes:544 |
| R7 | `assigned`, `in_progress` | `validated` | Dispatcher or admin, `DELETE /routes/:id` (draft route only) | History row and notification; `route_deleted` audit entry on the route. | dispatch.routes:358-363 (only these two statuses, and only when no other open route holds the report, :312-320) |
| R8 | `assigned`, `in_progress` | `validated` | Dispatcher or admin, `DELETE /routes/:id/stops/:stopId` (draft route only) | History row and notification; `route_stop_removed` audit entry on the route. | dispatch.routes:417-420 |

Notes:

- R4 to R6 rely on the stop lookup (dispatch.routes:515-525): the stop must be on a route assigned to the calling driver, and not already `collected` or `skipped`. The report's own status is not checked there.
- R7 and R8 normally change nothing. A draft route never moves its reports out of `validated`, so a report on a draft is only `assigned` / `in_progress` when another route put it there (old data from before the create-route race fix).
- Creating a draft route (`POST /routes`) does not change any report status. It only requires `validated` (dispatch.routes:103).
- The database adds one rule of its own: `duplicate_of` is set exactly when the status is `duplicate` (`duplicate_only_when_duplicate` check in `schema.sql`).

---

## 2. Route status

Enum `route_status`: `draft`, `dispatched`, `completed`.

```mermaid
stateDiagram-v2
    [*] --> draft: dispatcher creates route
    draft --> dispatched: dispatcher assigns a driver
    dispatched --> completed: driver finishes the last open stop
    draft --> [*]: dispatcher or admin deletes the draft
    completed --> [*]
```

| # | From | To | Who / endpoint | Side effects | Enforced at |
|---|---|---|---|---|---|
| T1 | (new) | `draft` | Dispatcher, `POST /routes` | Stops created as `pending`; `route_created` audit entry. Reports unchanged. | dispatch.routes:119 (column default), :143-146 |
| T2 | `draft` | `dispatched` | Dispatcher, `POST /routes/:id/assign` | Assignment row created (`assigned`); reports become `assigned` (R3); `route_assigned` audit entry. | dispatch.routes:233-236 (must be `draft`, else 409), :279 |
| T3 | `dispatched` | `completed` | Driver, `PATCH /driver/stops/:id`, when no stop is left `pending` or `arrived` | Assignment becomes `completed`. No audit entry for the route itself, only the stop's entry. | dispatch.routes:547-556 |
| T4 | `draft` | (deleted) | Dispatcher or admin, `DELETE /routes/:id` | Stops and route rows deleted; reports released as in R7; `route_deleted` audit entry. | dispatch.routes:323-328 (must be `draft`, else 409), :364-365 |

A route never goes backwards, and a `dispatched` route cannot be deleted, changed or reassigned.

### Assignment status (goes with the route)

Enum `assignment_status`: `assigned`, `in_progress`, `completed`. The assignment row is created as `assigned` in T2 (dispatch.routes:275-278). Every driver stop update then sets it to `in_progress`, or to `completed` together with the route in T3 (dispatch.routes:552-555).

---

## 3. Stop status

Enum `stop_status`: `pending`, `arrived`, `collected`, `skipped`.

```mermaid
stateDiagram-v2
    [*] --> pending: route created
    pending --> arrived: driver
    pending --> collected: driver
    pending --> skipped: driver
    arrived --> arrived: driver (repeat)
    arrived --> collected: driver
    arrived --> skipped: driver
    pending --> [*]: stop removed from draft route
    collected --> [*]
    skipped --> [*]
```

| # | From | To | Who / endpoint | Side effects | Enforced at |
|---|---|---|---|---|---|
| S1 | (new) | `pending` | Dispatcher, `POST /routes` | None of its own (part of T1). | dispatch.routes:123-129 (column default) |
| S2 | `pending`, `arrived` | `arrived` | Driver, `PATCH /driver/stops/:id` | `actual_arrival` set if empty; report → `in_progress` (R4); assignment → `in_progress`; `stop_arrived` audit entry. | dispatch.routes:526-529 (refuses `collected` / `skipped` with 409), :531-537 |
| S3 | `pending`, `arrived` | `collected` | Driver, same endpoint | `actual_arrival` set if empty; report → `resolved` (R5); route may complete (T3); `stop_collected` audit entry. | dispatch.routes:526-529, :531-538 |
| S4 | `pending`, `arrived` | `skipped` | Driver, same endpoint | `actual_arrival` left as it is; report → `validated` (R6); route may complete (T3); `stop_skipped` audit entry. | dispatch.routes:526-529, :531-544 |
| S5 | `pending` | (deleted) | Dispatcher or admin, `DELETE /routes/:id/stops/:stopId` | Remaining stops renumbered, line and distance recalculated; report released as in R8; `route_stop_removed` audit entry. Refused for the last stop (409). | dispatch.routes:392-409 (draft route only, stop must be on it), :422-444 |
| S6 | `pending` | (deleted) | Dispatcher or admin, `DELETE /routes/:id` | All stops of the draft deleted (part of T4). | dispatch.routes:364 |

Only the driver assigned to the stop's route can do S2 to S4; anyone else gets 404 (dispatch.routes:515-525). `collected` and `skipped` are final.

---

## Observations

Transitions the code allows that look unintended or worth a decision. Nothing here was changed.

1. **A rejected or duplicate report can be reviewed again.** R2 refuses only `assigned`, `in_progress` and `resolved` (reports.routes:307), so `rejected → validated`, `duplicate → validated` and `rejected → duplicate` all work through the API. The web app hides the review controls for those statuses, so this is only reachable by calling the API directly.
2. **`under_validation` is never set.** No endpoint moves a report into it. It exists in the enum, in the filters and as an accepted source for review, but a report can only have it if it was written straight into the database.
3. **A review that changes nothing still writes a history row.** Re-validating a `validated` report (to change the severity) adds a `validated → validated` row to the status history and a `status_change` audit entry (reports.routes:343-344). The citizen sees it in the report timeline, but gets no notification.
4. **`duplicateOf` can point at any report.** The original only has to exist and not form a cycle (reports.routes:313-336). It can be `rejected`, `resolved`, or itself a `duplicate`. The original can also be rejected later while other reports still point at it.
5. **A dispatched route has no way back.** If its driver is suspended, deactivated or given another role, nobody can update the stops, the route cannot be deleted or reassigned (T2 and T4 need `draft`), and its reports stay `assigned` / `in_progress`, where review is refused. Only reactivating the driver unblocks it.
6. **A route where every stop was skipped becomes `completed`.** T3 counts `skipped` the same as `collected` (dispatch.routes:547-556), so a route can be completed with nothing collected.
7. **A skip tells the citizen the report "is now Validated".** R6 reuses the normal status notification, so after "Assigned" or "In Progress" the citizen gets "Validated" with no hint that the pickup was skipped.
8. **`collected` does not need `arrived` first.** S3 from `pending` takes the report from `assigned` straight to `resolved` with no `in_progress` step in its history. This may be intended as a shortcut.
9. **`arrived` can be sent repeatedly.** S2 accepts a stop that is already `arrived`. Nothing changes except one more `stop_arrived` audit entry each time.
10. **Driver updates do not check the report's status.** R4 to R6 go through `setReportStatus()`, which overwrites any status. This is safe only while a report is never on two open routes at once; for old data that already shares a report between routes, one driver's update can overwrite the other route's state.
11. **Admins can undo drafts but not make them.** `DELETE /routes/:id` and `DELETE /routes/:id/stops/:stopId` allow dispatcher and admin, while `POST /routes` and `POST /routes/:id/assign` are dispatcher only.
12. **Route completion leaves no audit entry of its own.** T3 is only visible in the audit log as the last stop's `stop_collected` / `stop_skipped` entry.
