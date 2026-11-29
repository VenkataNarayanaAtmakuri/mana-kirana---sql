export default function OrderNotificationControl({ enabled, permission, pushConfigured = false, onToggle }) {
  const unsupported = permission === 'unsupported'
  const blocked = permission === 'denied'
  return (
    <section className="order-notifications" aria-label="Order notifications">
      <div><strong>Order alerts</strong><p>{unsupported ? 'Background notifications are not supported here. On iPhone, install Mana Kirana to your Home Screen first.' : blocked ? 'Notifications are blocked. Allow them in your browser or phone settings, then reload Mana Kirana.' : !pushConfigured ? 'Background alerts are not connected yet. Keep Mana Kirana open to receive fast in-app updates.' : 'Receive new order alerts on this device, even when Mana Kirana is closed. If you clear site data, sign in and enable alerts again.'}</p></div>
      {!unsupported && !blocked && <button className="btn" type="button" disabled={!pushConfigured} onClick={onToggle}>{enabled ? 'Disable alerts' : 'Enable alerts'}</button>}
    </section>
  )
}
