import { Router } from 'express'
import { requireAuth, requireRole } from '../../middleware/auth.js'
import { toId } from '../../utils/validate.js'
import { checkRefund, listRefunds, markRefundedByHand, refundViaPaymongo } from './refunds.service.js'

// Staff Refunds page (refunds.service.js). Mounted at /api/staff/refunds. Operators and the admin.
const router = Router()
router.use(requireAuth, requireRole('operator')) // the admin passes too

// GET /api/staff/refunds -> { refunds } (getRefunds): every refund still to pay back (oldest first), then the ones done
// in the last 14 days. Each has the order number, customer name and contact, payment method, PayMongo status.
router.get('/', async (req, res) => {
  res.json({ refunds: await listRefunds() })
})

// POST /api/staff/refunds/:id/paymongo -> { refund } (refundViaPaymongo): PayMongo sends it back to the same GCash /
// QR Ph account. 409 payments_unavailable, not_pending, already_sent, not_online; 502 payment_provider_error.
router.post('/:id/paymongo', async (req, res) => {
  res.json({ refund: await refundViaPaymongo(toId(req.params.id, 'refund id'), req.user.user_id) })
})

// POST /api/staff/refunds/:id/check -> { refund } (checkRefundStatus): asks PayMongo how a sent refund is doing.
// 409 not_sent.
router.post('/:id/check', async (req, res) => {
  res.json({ refund: await checkRefund(toId(req.params.id, 'refund id'), req.user.user_id) })
})

// POST /api/staff/refunds/:id/manual { reference_number } -> { refund } (markRefundedByHand): staff sent it themselves.
// 400 reference_required; 409 not_pending, already_sent (PayMongo is still on it).
router.post('/:id/manual', async (req, res) => {
  res.json({ refund: await markRefundedByHand(toId(req.params.id, 'refund id'), req.user.user_id, req.body?.reference_number) })
})

export default router
