# Notifications – ERD change

**No new tables and no new columns.** Only the enum `notification_type` gets new values.

## Why
Before, only two things created a notification (an order status change for the customer and a rider assignment
for the rider), and no page showed them. Now every role is told when something needs their attention. The
`type` says what kind of event it is, so the page can show the right icon and link.

## The enum

| Value | New? | Used for |
|---|---|---|
| `order_status` | | Order status changes (customer), cancel by customer (staff), delivered (staff), cancelled by Sonic (rider) |
| `rider_assignment` | | Dispatch for the rider, "your rider is …" for the customer, rider accepted / rejected (staff), moved to another rider, waiting for a free rider |
| `payment` | | Online payment received (customer + staff), refund on a rejected paid order |
| `general` | | Not used by the system yet |
| `new_order` | ✓ | A customer placed an order (staff) |
| `review` | ✓ | A review of 2★ or less (staff) |
| `shift` | ✓ | A rider started / ended a shift (staff) |
| `petty_cash` | ✓ | Petty cash issued, GCash top-up, cash returned, adjustment (rider) |
| `settlement` | ✓ | A shift was settled (rider) |
| `savings` | ✓ | A savings withdrawal was recorded (rider) |
| `application` | ✓ | A new rider application (staff) or operator application (admin only) |
| `account` | ✓ | An account was approved or made active again (that user) |
| `rates` | ✓ | New rate settings (every active rider) |
| `store` | ✓ | A to-pickup order must be sent to the store on Messenger (staff) |

dbdiagram.io (DBML):

```
Enum notification_type {
  order_status
  rider_assignment
  payment
  general
  new_order
  review
  shift
  petty_cash
  settlement
  savings
  application
  account
  rates
  store
}
```

## Reminders are not stored
Reminders such as "3 orders pending for more than 5 minutes" are **calculated by a query every time they are read**
(`GET /api/notifications/reminders` and `/summary`). They disappear by themselves once the problem is fixed, and no
scheduler or timer is needed (Cloud Run may put the server to sleep, so a timer in the server is unreliable).
This follows the project rule "store facts, calculate everything else".

## Upgrading a database that has data
`npm run db:migrate:notifications` in `backend/` (`db/migrations/notification-types.sql`) adds the new values with
`ALTER TYPE ... ADD VALUE IF NOT EXISTS`. A fresh database just runs `db/schema.sql`.
