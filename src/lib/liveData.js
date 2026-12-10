import { API_URL, request } from './supabaseClient.js'

function orderLabel(orderNumber) { return 'MK-' + String(orderNumber).padStart(6, '0') }
export async function fetchLiveCatalog() {
  const data = await request('/api/catalog')
  return {
    categories: data.categories,
    products: data.products.map((row) => ({
      id: row.id, name: row.name, local: row.local || '', category: row.category || 'Other', categoryId: row.category_id,
      price: Number(row.price), unit: row.unit, step: Number(row.step) || 1,
      // Exact inventory is sent only to shopkeepers. Customer quantities are checked by the API at checkout.
      stock: row.stock == null ? null : Number(row.stock),
      inStock: row.stock == null ? row.in_stock === true : Number(row.stock) > 0,
      emoji: row.emoji || '🛍️', tint: row.tint || 'new', note: row.note || '',
      expiresOn: row.expires_on || '',
      imageUrl: row.image_updated_at ? API_URL + '/api/products/' + encodeURIComponent(row.id) + '/image?v=' + encodeURIComponent(row.image_updated_at) : '',
    })),
    offers: (data.offers || []).map((row) => ({ ...row, discountPercent: Number(row.discount_percent), minimumOrder: Number(row.minimum_order) })),
    storeStatus: data.storeStatus || null,
  }
}
export async function checkLiveAvailability(items) {
  if (!Array.isArray(items) || !items.length || items.length > 50) throw new Error('Choose between 1 and 50 catalogue items to check.')
  return request('/api/catalog/availability', { method: 'POST', body: JSON.stringify({ items }) })
}
export async function fetchCustomerSpendingSummary(period = 'month') {
  if (!['week', 'month'].includes(period)) throw new Error('Choose a valid spending period.')
  return request('/api/customer/spending-summary?period=' + encodeURIComponent(period))
}
export async function fetchLiveLoyaltyWallet() { return request('/api/customer/loyalty-wallet') }
export async function fetchLiveOrders(scope = 'customer') {
  if (!['customer', 'shopkeeper'].includes(scope)) throw new Error('Choose a valid order history.')
  const rows = await request('/api/orders?scope=' + encodeURIComponent(scope))
  return rows.map((row) => {
    const readyAt = row.ready_at || (row.status === 'ready' ? row.updated_at : '')
    return {
      id: orderLabel(row.order_number), dbId: row.id, name: row.customer_name,
      phone: row.customer_phone || '', pickupPhone: row.pickup_phone || '', channel: row.channel, status: row.status,
      payment: row.payment_method === 'upi_demo' ? 'UPI · demo only' : 'Pay at pickup', total: Number(row.total), subtotal: Number(row.subtotal ?? row.total), discountAmount: Number(row.discount_amount || 0), offerCode: row.offer_code || '', loyaltyRedeemedPoints: Number(row.loyalty_redeemed_points || 0), loyaltyEarnedPoints: Number(row.loyalty_earned_points || 0), pickupPin: row.pickup_pin || '', createdAt: row.created_at,
      estimatedReadyAt: row.estimated_ready_at, readyAt, shopkeeperRemoved: Boolean(row.shopkeeper_removed), updatedAt: row.updated_at, sample: false, stockDeducted: Boolean(row.stock_deducted),
      items: (row.items || []).map((item) => ({ id: item.id, productId: item.product_id || item.id, name: item.item_name, emoji: item.emoji || (item.custom_request ? '📝' : '🛍️'), quantity: Number(item.quantity), unit: item.unit, price: item.price == null ? null : Number(item.price), lineTotal: item.line_total == null ? null : Number(item.line_total), custom: item.custom_request, priced: item.price_confirmed })),
      substitutions: (row.substitutions || []).map((proposal) => ({ id: proposal.id, orderItemId: proposal.order_item_id, originalName: proposal.original_name, originalUnitPrice: Number(proposal.original_unit_price), proposedProductId: proposal.proposed_product_id, proposedName: proposal.proposed_name, proposedEmoji: proposal.proposed_emoji, quantity: Number(proposal.quantity), unit: proposal.unit, proposedUnitPrice: Number(proposal.proposed_unit_price), proposedLineTotal: Number(proposal.proposed_line_total), status: proposal.status, createdAt: proposal.created_at, respondedAt: proposal.responded_at })),
      rating: row.rating ? { value: Number(row.rating.value), comment: row.rating.comment || '', updatedAt: row.rating.updated_at } : null,
    }
  })
}
export async function fetchBackInStockSubscriptions() {
  const data = await request('/api/back-in-stock')
  return Array.isArray(data.productIds) ? data.productIds : []
}
export async function subscribeToBackInStock(productId) {
  return request('/api/back-in-stock/' + encodeURIComponent(productId), { method: 'POST', body: '{}' })
}
export async function unsubscribeFromBackInStock(productId) {
  return request('/api/back-in-stock/' + encodeURIComponent(productId), { method: 'DELETE' })
}
export async function fetchCustomerMessages() { return request('/api/messages') }
export async function fetchLiveAlerts() {
  const data = await request('/api/alerts')
  return Array.isArray(data.alerts) ? data.alerts : []
}
export async function fetchPushSettings() { return request('/api/push/public-key') }
export async function saveLivePushSubscription(subscription) {
  return request('/api/push/subscriptions', { method: 'POST', body: JSON.stringify({ subscription }) })
}
export async function deleteLivePushSubscription(endpoint) {
  return request('/api/push/subscriptions', { method: 'DELETE', body: JSON.stringify({ endpoint }) })
}
export async function fetchDailySales(date) { return request('/api/reports/daily-sales?date=' + encodeURIComponent(date)) }
export async function fetchRestockSuggestions() { return request('/api/reports/restock') }
export async function createLiveOffer(details) { return request('/api/offers', { method: 'POST', body: JSON.stringify(details) }) }
export async function updateLiveOffer(offerId, active) { return request('/api/offers/' + encodeURIComponent(offerId), { method: 'PATCH', body: JSON.stringify({ active }) }) }
export async function deleteLiveOffer(offerId) { return request('/api/offers/' + encodeURIComponent(offerId), { method: 'DELETE' }) }
export async function updateLiveStoreSettings(details) { return request('/api/store-settings', { method: 'PATCH', body: JSON.stringify(details) }) }
export async function updateLiveStoreContact(details) { return request('/api/store-contact', { method: 'PATCH', body: JSON.stringify(details) }) }
export async function validateLiveOffer(code, subtotal) { return request('/api/offers/validate', { method: 'POST', body: JSON.stringify({ code, subtotal }) }) }
export async function downloadLiveReport(type, date) {
  const query = new URLSearchParams({ type })
  if (date) query.set('date', date)
  const response = await fetch(`${API_URL}/api/reports/export.csv?${query}`, { credentials: 'include' })
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}))
    throw new Error(payload.error || 'Could not download the report.')
  }
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = type === 'inventory' ? 'mana-kirana-inventory.csv' : 'mana-kirana-sales-' + date + '.csv'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export async function fetchProfile(userId) { return request('/api/profile/' + encodeURIComponent(userId)) }
export async function updateLiveProfile(userId, details) { return request('/api/profile/' + encodeURIComponent(userId), { method: 'PATCH', body: JSON.stringify(details) }) }
export async function createLiveCategory(name) { return request('/api/categories', { method: 'POST', body: JSON.stringify({ name }) }) }
export async function archiveLiveCategory(categoryId) { return request('/api/categories/' + categoryId, { method: 'DELETE' }) }
export async function createLiveProduct(details, categoryId) { return request('/api/products', { method: 'POST', body: JSON.stringify({ ...details, categoryId }) }) }
export async function updateLiveProduct(productId, changes) { return request('/api/products/' + productId, { method: 'PATCH', body: JSON.stringify(changes) }) }
export async function archiveLiveProduct(productId) { return request('/api/products/' + productId, { method: 'DELETE' }) }
export async function uploadLiveProductImage(productId, file) {
  return request('/api/products/' + encodeURIComponent(productId) + '/image', { method: 'PUT', body: file, headers: { 'Content-Type': file.type } })
}
export async function deleteLiveProductImage(productId) {
  return request('/api/products/' + encodeURIComponent(productId) + '/image', { method: 'DELETE' })
}
export async function placeLiveOrder(details) { return request('/api/orders', { method: 'POST', body: JSON.stringify(details) }) }
export async function editLivePendingOrder(orderId, details) { return request('/api/orders/' + encodeURIComponent(orderId), { method: 'PUT', body: JSON.stringify(details) }) }
export async function cancelLivePendingOrder(orderId) { return request('/api/orders/' + encodeURIComponent(orderId) + '/cancel', { method: 'POST', body: '{}' }) }
export async function proposeLiveSubstitution(orderId, orderItemId, productId) {
  return request('/api/orders/' + encodeURIComponent(orderId) + '/substitutions', { method: 'POST', body: JSON.stringify({ orderItemId, productId }) })
}
export async function respondLiveSubstitution(proposalId, response) {
  return request('/api/substitutions/' + encodeURIComponent(proposalId), { method: 'PATCH', body: JSON.stringify({ response }) })
}
export async function rateLivePickup(orderId, rating, comment) {
  return request('/api/orders/' + encodeURIComponent(orderId) + '/rating', { method: 'POST', body: JSON.stringify({ rating, comment }) })
}
export async function updateLiveOrderStatus(orderId, nextStatus, pickupPin) {
  if (nextStatus === 'collected') return request('/api/orders/' + encodeURIComponent(orderId) + '/collect', { method: 'POST', body: JSON.stringify({ pickupPin }) })
  return request('/api/orders/' + encodeURIComponent(orderId) + '/status', { method: 'PATCH', body: JSON.stringify({ status: nextStatus }) })
}
export async function hideLiveOrder(orderId, scope = 'customer') {
  if (!['customer', 'shopkeeper'].includes(scope)) throw new Error('Choose a valid order history.')
  return request('/api/orders/' + encodeURIComponent(orderId) + '?scope=' + encodeURIComponent(scope), { method: 'DELETE' })
}
export async function setLiveRequestRate(orderItemId, rate) { return request('/api/order-items/' + orderItemId + '/price', { method: 'PATCH', body: JSON.stringify({ rate }) }) }
export async function changeLivePassword(currentPassword, newPassword) { return request('/api/auth/change-password', { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) }) }
export async function createLiveRecoveryCode(currentPassword) { return request('/api/auth/recovery-code', { method: 'POST', body: JSON.stringify({ currentPassword }) }) }
export async function issueCustomerRecoveryCode(phone, currentPassword) { return request('/api/auth/recovery-code/customer', { method: 'POST', body: JSON.stringify({ phone, currentPassword }) }) }
export async function resetLivePasswordWithRecoveryCode(phone, recoveryCode, newPassword) { return request('/api/auth/reset-password', { method: 'POST', body: JSON.stringify({ phone, recoveryCode, newPassword }) }) }
function poll(onChange, onStatus, intervalMs) {
  let active = true
  let inFlight = false
  let lastCompletedAt = Date.now()

  const check = async (force = false) => {
    if (!active || document.visibilityState === 'hidden' || inFlight) return
    const elapsed = Date.now() - lastCompletedAt
    if (!force && elapsed < intervalMs) return
    if (force && elapsed < Math.min(5000, intervalMs)) return

    inFlight = true
    try {
      await onChange()
      if (active) {
        lastCompletedAt = Date.now()
        onStatus?.('SUBSCRIBED')
      }
    } catch (error) {
      if (active) {
        lastCompletedAt = Date.now()
        onStatus?.('ERROR', error)
      }
    } finally {
      inFlight = false
    }
  }

  const timer = window.setInterval(() => { void check() }, intervalMs)
  const refreshWhenVisible = () => {
    if (document.visibilityState !== 'hidden') void check(true)
  }
  window.addEventListener('focus', refreshWhenVisible)
  document.addEventListener('visibilitychange', refreshWhenVisible)
  onStatus?.('SUBSCRIBED')

  return () => {
    active = false
    window.clearInterval(timer)
    window.removeEventListener('focus', refreshWhenVisible)
    document.removeEventListener('visibilitychange', refreshWhenVisible)
  }
}
export function subscribeToCatalog(onChange, onStatus) { return poll(onChange, onStatus, 30000) }
export function subscribeToAccount(onChange, onStatus) { return poll(onChange, onStatus, 20000) }
export function subscribeToAlerts(onChange, onStatus) { return poll(onChange, onStatus, 5000) }

