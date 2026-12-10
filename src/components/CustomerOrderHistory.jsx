import { useEffect, useState } from 'react'
import { Check, Pencil, Printer, RotateCcw, Star, Trash2, X } from 'lucide-react'
import { formatMoney, formatQuantity, formatReadyTime } from '../data.js'
import { fetchCustomerSpendingSummary } from '../lib/liveData.js'

const ORDER_STATUS = {
  pending: { label: 'Order received', className: 'pending' },
  preparing: { label: 'Being prepared', className: 'preparing' },
  ready: { label: 'Ready for pickup', className: 'ready' },
  collected: { label: 'Collected', className: 'collected' },
  rejected: { label: 'Declined', className: 'rejected' },
  cancelled: { label: 'Cancelled', className: 'rejected' },
}

function formatReceiptDate(value) {
  const date = new Date(value || '')
  return Number.isNaN(date.getTime())
    ? 'Collection date unavailable'
    : new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(date)
}

function receiptText(order) {
  const lines = [
    'Mana Kirana — Digital receipt',
    'Order ' + order.id,
    'Collected on ' + formatReceiptDate(order.updatedAt || order.createdAt),
    '',
    ...order.items.map((item) => {
      const amount = item.lineTotal == null ? 'Price confirmed at shop' : formatMoney(item.lineTotal)
      return item.name + ' · ' + formatQuantity(item.quantity, item.unit) + ' · ' + amount
    }),
    '',
    'Subtotal: ' + formatMoney(order.subtotal ?? order.total),
  ]
  if (order.offerCode) lines.push('Offer: ' + order.offerCode)
  if (order.discountAmount > 0) lines.push('Discount: −' + formatMoney(order.discountAmount))
  if (order.loyaltyRedeemedPoints > 0) lines.push('Loyalty points used: ' + order.loyaltyRedeemedPoints + ' (₹' + order.loyaltyRedeemedPoints + ')')
  if (order.loyaltyEarnedPoints > 0) lines.push('Loyalty points earned: ' + order.loyaltyEarnedPoints)
  if (order.items.some((item) => item.lineTotal == null)) lines.push('Unpriced item requests are not included in this confirmed total.')
  lines.push('Confirmed total: ' + formatMoney(order.total))
  lines.push('Payment option: ' + (order.payment || 'Pay at pickup'))
  return lines.join('\n')
}

function loyaltyActivityLabel(entry) {
  if (entry.type === 'earned') return 'Earned after collection'
  if (entry.type === 'restored') return 'Points restored'
  if (entry.pointsRestored) return ['pending', 'preparing'].includes(entry.orderStatus) ? 'Returned after order edit' : 'Returned after order ended'
  if (['cancelled', 'rejected'].includes(entry.orderStatus)) return 'Released after order ended'
  return entry.orderStatus === 'collected' ? 'Redeemed' : 'Reserved for order'
}

function PickupRating({ order, busy, onSave }) {
  const [rating, setRating] = useState(Number(order.rating?.value) || 0)
  const [comment, setComment] = useState(order.rating?.comment || '')
  useEffect(() => {
    setRating(Number(order.rating?.value) || 0)
    setComment(order.rating?.comment || '')
  }, [order.rating?.value, order.rating?.comment])
  return (
    <form className="pickup-rating" onSubmit={(event) => { event.preventDefault(); if (rating) onSave(order.dbId, rating, comment) }}>
      <strong>{order.rating ? 'Your pickup rating' : 'Rate the pickup experience'}</strong>
      <div className="pickup-rating-stars" role="group" aria-label="Pickup rating from 1 to 5 stars">
        {[1, 2, 3, 4, 5].map((value) => <button key={value} type="button" className={value <= rating ? 'is-selected' : ''} onClick={() => setRating(value)} aria-label={value + (value === 1 ? ' star' : ' stars')} aria-pressed={rating === value}><Star size={19} fill={value <= rating ? 'currentColor' : 'none'} /></button>)}
      </div>
      <label><span>Optional comment</span><textarea value={comment} maxLength={500} onChange={(event) => setComment(event.target.value)} placeholder="Anything we could improve?" rows={2} /></label>
      <button className="pickup-rating-submit" type="submit" disabled={!rating || busy}>{busy ? 'Saving…' : order.rating ? 'Update rating' : 'Send rating'}</button>
    </form>
  )
}

function SubstitutionUpdates({ order, busyId, onRespond }) {
  if (!order.substitutions?.length) return null
  return <section className="customer-substitution-updates" aria-label="Suggested substitutions">
    <strong>Suggested replacements</strong>
    {order.substitutions.map((proposal) => (
      <article key={proposal.id} className="customer-substitution-card">
        <p><span>{proposal.originalName}</span><span aria-hidden="true">→</span><strong>{proposal.proposedName}</strong></p>
        <small>{formatQuantity(proposal.quantity, proposal.unit)} · {formatMoney(proposal.proposedUnitPrice)} per {proposal.unit} · {formatMoney(proposal.proposedLineTotal)} total</small>
        {proposal.status === 'pending' && order.status !== 'ready' && <div className="customer-substitution-actions">
          <button type="button" className="substitution-accept-button" onClick={() => onRespond(proposal.id, 'accepted')} disabled={Boolean(busyId)}><Check size={14} />{busyId === proposal.id ? 'Saving…' : 'Approve'}</button>
          <button type="button" className="substitution-decline-button" onClick={() => onRespond(proposal.id, 'declined')} disabled={Boolean(busyId)}><X size={14} />Decline</button>
        </div>}
        {proposal.status === 'pending' && order.status === 'ready' && <small role="status">Ask the shopkeeper about this replacement before pickup.</small>}
        {proposal.status === 'accepted' && <small className="substitution-result">Approved</small>}
        {proposal.status === 'declined' && <small className="substitution-result">Declined · the shopkeeper will review the item</small>}
      </article>
    ))}
  </section>
}

export default function CustomerOrderHistory({ orders, loyaltyWallet = null, onDeleteOrder, deletingOrderId, onReorderOrder, onEditOrder, onCancelOrder, onRespondSubstitution, substitutionBusyId, onSaveRating, ratingBusyId, liveMode = false }) {
  const [spendPeriod, setSpendPeriod] = useState('month')
  const [spending, setSpending] = useState(null)
  const [spendingLoading, setSpendingLoading] = useState(true)
  const [spendingError, setSpendingError] = useState('')
  const [receiptMessage, setReceiptMessage] = useState('')
  const sortedOrders = [...orders].sort((a, b) => {
    const aActive = ['pending', 'preparing', 'ready'].includes(a.status)
    const bActive = ['pending', 'preparing', 'ready'].includes(b.status)
    if (aActive !== bActive) return aActive ? -1 : 1
    return new Date(b.createdAt) - new Date(a.createdAt)
  })

  useEffect(() => {
    let active = true
    setSpendingLoading(true)
    setSpendingError('')
    fetchCustomerSpendingSummary(spendPeriod)
      .then((summary) => { if (active) setSpending(summary) })
      .catch((error) => { if (active) setSpendingError(error.message || 'Could not load spending summary.') })
      .finally(() => { if (active) setSpendingLoading(false) })
    return () => { active = false }
  }, [spendPeriod])

  function printReceipt(event) {
    const receipt = event.currentTarget.closest('.digital-receipt')
    if (!receipt || typeof window.print !== 'function') return
    receipt.setAttribute('data-printing', 'true')
    window.print()
    receipt.removeAttribute('data-printing')
  }

  async function shareReceipt(order) {
    const text = receiptText(order)
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title: 'Mana Kirana receipt ' + order.id, text })
        setReceiptMessage('Receipt shared.')
      } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text)
        setReceiptMessage('Receipt copied. You can paste it into a message.')
      } else {
        setReceiptMessage('Receipt sharing is not available in this browser.')
      }
    } catch (error) {
      if (error.name !== 'AbortError') setReceiptMessage('Could not share the receipt. Try again.')
    }
  }

  return (
    <section className="customer-order-history" aria-label="Your orders">
      <div className="customer-order-history-heading">
        <div><h2>Your orders</h2><span>Orders from this account</span></div>
        <span>{orders.length} {orders.length === 1 ? 'order' : 'orders'}</span>
      </div>
      {sortedOrders.length ? (
        <ul className="customer-order-list">
          {sortedOrders.map((order) => {
            const status = ORDER_STATUS[order.status] || ORDER_STATUS.pending
            return (
              <li key={order.id}>
                <div className="customer-order-top">
                  <strong>{order.id}</strong>
                  <span className={'status-pill status-' + status.className}>{status.label}</span>
                </div>
                <p className="customer-order-items">{order.items.map((item) => item.name + ' · ' + formatQuantity(item.quantity, item.unit)).join(', ')}</p>
                <SubstitutionUpdates order={order} busyId={substitutionBusyId} onRespond={onRespondSubstitution} />
                {order.status === 'ready' && /^\d{4}$/.test(String(order.pickupPin || '')) && <div className="customer-pickup-pin customer-history-pickup-pin"><span>Show this 4-digit PIN at pickup</span><strong>{order.pickupPin}</strong></div>}
                {order.discountAmount > 0 && <p className="customer-order-discount">{order.offerCode} saved {formatMoney(order.discountAmount)} on this order.</p>}
                {order.loyaltyRedeemedPoints > 0 && <p className="customer-order-discount">Used {order.loyaltyRedeemedPoints} loyalty points · ₹{order.loyaltyRedeemedPoints} off.</p>}
                {order.status === 'collected' && order.loyaltyEarnedPoints > 0 && <p className="customer-order-loyalty-earned">Earned {order.loyaltyEarnedPoints} loyalty points.</p>}
                <div className="customer-order-bottom">
                  <time dateTime={order.createdAt}>{formatReadyTime(order.createdAt)}</time>
                  <strong>{formatMoney(order.total)}</strong>
                </div>
                {order.status === 'ready' && order.shopkeeperRemoved && <p className="customer-order-expiry-note">The shopkeeper removed this uncollected order from their active list after 24 hours. You can now remove it from your history.</p>}
                {order.status === 'pending' && liveMode && <div className="customer-order-actions customer-pending-order-actions">
                  <button className="customer-order-edit" type="button" onClick={() => onEditOrder(order)}><Pencil size={15} />Edit order</button>
                  <button className="customer-order-delete" type="button" onClick={() => onCancelOrder(order)} disabled={deletingOrderId === order.id}><X size={15} />{deletingOrderId === order.id ? 'Cancelling…' : 'Cancel order'}</button>
                </div>}
                {(order.status === 'collected' || order.status === 'rejected' || order.status === 'cancelled' || (order.status === 'ready' && order.shopkeeperRemoved)) && (
                  <div className="customer-order-actions">
                    {order.status === 'collected' && (
                      <button className="customer-order-reorder" type="button" onClick={() => onReorderOrder(order)} aria-label={'Reorder ' + order.id}>
                        <RotateCcw size={15} />Order again
                      </button>
                    )}
                    <button className="customer-order-delete" type="button" onClick={() => onDeleteOrder(order.id)} disabled={deletingOrderId === order.id} aria-label={'Remove order ' + order.id + ' from customer history'}>
                      <Trash2 size={15} />{deletingOrderId === order.id ? 'Deleting…' : order.status === 'rejected' ? 'Remove declined order' : order.status === 'cancelled' ? 'Remove cancelled order' : 'Remove from my history'}
                    </button>
                  </div>
                )}
                {order.status === 'collected' && (
                  <>
                  {liveMode && <PickupRating order={order} busy={ratingBusyId === order.dbId} onSave={onSaveRating} />}
                  <details className="digital-receipt">
                    <summary>View digital receipt</summary>
                    <div className="digital-receipt-body">
                      <div className="digital-receipt-heading"><div><strong>Mana Kirana</strong><span>Receipt · {order.id}</span></div><time>{formatReceiptDate(order.updatedAt || order.createdAt)}</time></div>
                      <ul className="digital-receipt-lines">
                        {order.items.map((item) => (
                          <li key={item.id || item.name}>
                            <div><strong>{item.name}</strong><span>{formatQuantity(item.quantity, item.unit)}{item.price == null ? '' : ' × ' + formatMoney(item.price)}</span></div>
                            <strong>{item.lineTotal == null ? 'Price pending at shop' : formatMoney(item.lineTotal)}</strong>
                          </li>
                        ))}
                      </ul>
                      <div className="digital-receipt-totals">
                        <div><span>Subtotal</span><strong>{formatMoney(order.subtotal ?? order.total)}</strong></div>
                        {order.discountAmount > 0 && <div><span>Discount {order.offerCode ? '(' + order.offerCode + ')' : ''}</span><strong>−{formatMoney(order.discountAmount)}</strong></div>}
                        {order.loyaltyRedeemedPoints > 0 && <div><span>Loyalty points used</span><strong>−{formatMoney(order.loyaltyRedeemedPoints)}</strong></div>}
                        <div><span>Order total</span><strong>{formatMoney(order.total)}</strong></div>
                        {order.loyaltyEarnedPoints > 0 && <div><span>Loyalty points earned</span><strong>{order.loyaltyEarnedPoints}</strong></div>}
                      </div>
                      {order.items.some((item) => item.lineTotal == null) && <p className="customer-spend-note">Unpriced requests are not included in this confirmed total.</p>}
                      <div className="digital-receipt-actions">
                        <button className="digital-receipt-share" type="button" onClick={() => shareReceipt(order)}>Share receipt</button>
                        <button className="digital-receipt-print" type="button" onClick={printReceipt}><Printer size={15} aria-hidden="true" />Print or save PDF</button>
                      </div>
                      <p className="digital-receipt-message" role="status">{receiptMessage}</p>
                    </div>
                  </details>
                  </>
                )}
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="customer-order-empty">Orders you place will appear here.</p>
      )}
      {liveMode && loyaltyWallet && <section className="customer-loyalty-wallet" aria-label="Loyalty wallet">
        <div className="customer-loyalty-heading"><div><strong>Loyalty wallet</strong><span>1 point is worth ₹1</span></div><strong>{loyaltyWallet.pointsBalance} points</strong></div>
        <p>{loyaltyWallet.programEnabled
          ? 'Earn 25 points for each ₹1,000 paid on collected orders. Partial spend carries forward; points are credited after pickup.'
          : 'The shop has paused new point earning. Your existing balance remains available to redeem.'}</p>
        {loyaltyWallet.programEnabled && <div className="loyalty-progress" role="progressbar" aria-label="Spending carried toward next loyalty reward" aria-valuemin="0" aria-valuemax="1000" aria-valuenow={Number(loyaltyWallet.spendProgress || 0)}><span style={{ width: Math.min(100, Number(loyaltyWallet.spendProgress || 0) / 10) + '%' }} /></div>}
        {loyaltyWallet.programEnabled && <small>₹{Number(loyaltyWallet.spendProgress || 0).toFixed(0)} of eligible spending toward your next 25 points. Redeem from 50 points.</small>}
        {loyaltyWallet.entries?.length > 0 && <details className="loyalty-activity"><summary>Recent points activity</summary><ul>{loyaltyWallet.entries.map((entry) => <li key={entry.id}><span>{loyaltyActivityLabel(entry)}{entry.orderNumber ? ' · MK-' + String(entry.orderNumber).padStart(6, '0') : ''}</span><strong className={entry.pointsChange > 0 ? 'points-added' : 'points-used'}>{entry.pointsChange > 0 ? '+' : ''}{entry.pointsChange} points</strong></li>)}</ul></details>}
      </section>}
      <section className="customer-spend-summary" aria-label="Spending summary">
        <div className="customer-spend-heading">
          <div><strong>Grocery spending</strong><span>Recorded totals for collected orders</span></div>
          <div className="spend-period-toggle" role="group" aria-label="Spending period">
            <button type="button" aria-pressed={spendPeriod === 'week'} onClick={() => setSpendPeriod('week')}>This week</button>
            <button type="button" aria-pressed={spendPeriod === 'month'} onClick={() => setSpendPeriod('month')}>This month</button>
          </div>
        </div>
        {spendingLoading ? <p className="customer-spend-note">Loading spending summary…</p> : spendingError
          ? <p className="customer-spend-note" role="status">Could not load spending summary: {spendingError}</p>
          : <>
            <div className="customer-spend-total"><strong>{formatMoney(spending?.total || 0)}</strong><span>{spending?.orderCount || 0} collected {(spending?.orderCount || 0) === 1 ? 'order' : 'orders'} {spendPeriod === 'week' ? 'this week' : 'this month'}</span></div>
            {spending?.unpricedOrderCount > 0 && <p className="customer-spend-note">{spending.unpricedOrderCount} collected {spending.unpricedOrderCount === 1 ? 'order includes' : 'orders include'} an item whose price is not recorded; that amount is not included.</p>}
          </>}
      </section>
      <p className="customer-order-note">You can edit or cancel orders while they are still waiting for shopkeeper action. You can remove declined, cancelled, or collected orders from your history. Removing an order from your history does not erase its stored details.</p>
    </section>
  )
}

