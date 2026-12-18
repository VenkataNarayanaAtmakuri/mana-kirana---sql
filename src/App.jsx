import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Check, CircleHelp, Mic, MicOff, Moon, Sun } from 'lucide-react'
import AuthDialog from './components/AuthDialog.jsx'
import AccountSwitcherDialog from './components/AccountSwitcherDialog.jsx'
import ChangePasswordDialog from './components/ChangePasswordDialog.jsx'
import EditProfileDialog from './components/EditProfileDialog.jsx'
import CartPanel from './components/CartPanel.jsx'
import CustomerOrderHistory from './components/CustomerOrderHistory.jsx'
import OrderNotificationControl from './components/OrderNotificationControl.jsx'
import InstallAppButton from './components/InstallAppButton.jsx'
import SavedShoppingLists from './components/SavedShoppingLists.jsx'
import Dashboard from './components/Dashboard.jsx'
import ProductCard from './components/ProductCard.jsx'
import { formatMoney, formatReadyTime, makeSampleOrders, MINIMUM_ORDER_VALUE, orderChannelLabel, PICKUP_SLOT_MINUTES, readCategories, readOrders, readProducts, STORAGE_KEY } from './data.js'
import {
  archiveLiveCategory,
  archiveLiveProduct,
  checkLiveAvailability,
  createLiveCategory,
  createLiveProduct,
  createLiveOffer,
  deleteLiveOffer,
  deleteLivePushSubscription,
  deleteLiveProductImage,
  downloadLiveReport,
  fetchRestockSuggestions,
  hideLiveOrder,
  fetchBackInStockSubscriptions,
  subscribeToBackInStock,
  unsubscribeFromBackInStock,
  cancelLivePendingOrder,
  editLivePendingOrder,
  proposeLiveSubstitution,
  respondLiveSubstitution,
  rateLivePickup,
  fetchCustomerMessages,
  fetchLiveAlerts,
  fetchPushSettings,
  fetchDailySales,
  fetchLiveCatalog,
  fetchLiveLoyaltyWallet,
  fetchLiveOrders,
  fetchProfile,
  updateLiveProfile,
  placeLiveOrder,
  setLiveRequestRate,
  saveLivePushSubscription,
  subscribeToAccount,
  subscribeToAlerts,
  subscribeToCatalog,
  updateLiveOrderStatus,
  updateLiveOffer,
  updateLiveProduct,
  uploadLiveProductImage,
  updateLiveStoreSettings,
  updateLiveStoreContact,
  validateLiveOffer,
} from './lib/liveData.js'
import { supabase, supabaseConfigured } from './lib/supabaseClient.js'
import { prepareProductImage } from './lib/productImage.js'
import { useVoiceRecognition } from './lib/useVoiceRecognition.js'
import { normalizeProductSearch, rankProductSuggestions } from './lib/productSearch.js'

function getInitialView() {
  const pathname = typeof window === 'undefined' ? '/' : window.location.pathname.replace(/\/+$/, '') || '/'
  if (pathname === '/shopkeeper') return 'dashboard'
  if (pathname === '/orders' || pathname === '/my-orders') return 'orders'
  return 'shop'
}

function viewPath(view) {
  if (view === 'dashboard') return '/shopkeeper'
  if (view === 'orders') return '/orders'
  return '/'
}

function getInitialChannel() {
  const requested = new URLSearchParams(window.location.search).get('mode')
  return requested === 'entrance' ? requested : 'online'
}

const DEMO_HIDDEN_ORDER_KEY = 'mana-kirana-hidden-orders-v1'
const THEME_PREFERENCE_KEY = 'mana-kirana-theme-v1'
const ORDER_ALERT_PREFERENCE_KEY = 'mana-kirana-order-alerts:v2:'

function decodePushApplicationKey(encodedKey) {
  const padding = '='.repeat((4 - encodedKey.length % 4) % 4)
  const base64 = (encodedKey + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = window.atob(base64)
  return Uint8Array.from(raw, (character) => character.charCodeAt(0))
}

function readThemePreference() {
  try {
    return localStorage.getItem(THEME_PREFERENCE_KEY) === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

function readDemoHiddenOrders() {
  try {
    const saved = JSON.parse(localStorage.getItem(DEMO_HIDDEN_ORDER_KEY) || '{}')
    return {
      customer: Array.isArray(saved.customer) ? saved.customer : [],
      shopkeeper: Array.isArray(saved.shopkeeper) ? saved.shopkeeper : [],
    }
  } catch {
    return { customer: [], shopkeeper: [] }
  }
}

function calculateReadyAt(currentOrders) {
  const activeOrders = currentOrders.filter((order) => !order.sample && ['pending', 'preparing'].includes(order.status))
  const now = Date.now()
  const unscheduledOrders = activeOrders.filter((order) => !order.estimatedReadyAt).length
  const latestScheduledTime = activeOrders.reduce((latest, order) => Math.max(latest, Date.parse(order.estimatedReadyAt) || 0), 0)
  const nextAfterQueue = now + (unscheduledOrders + 1) * PICKUP_SLOT_MINUTES * 60_000
  const nextAfterScheduled = latestScheduledTime ? latestScheduledTime + PICKUP_SLOT_MINUTES * 60_000 : 0
  return new Date(Math.max(nextAfterQueue, nextAfterScheduled)).toISOString()
}

function AppHeader({ view, onViewChange, itemCount, pendingCount, authUser, profileRole, theme, onToggleTheme, onCustomerSignIn, onShopkeeperSignIn, onEditProfile, onChangePassword, onAddAccount, onSwitchAccount, accountSwitchBusy, onSignOut }) {
  return (
    <header className="top">
      <div className="wrap top-inner">
        <a className="brand" href="#top" onClick={(event) => { event.preventDefault(); onViewChange('shop') }} aria-label="Mana Kirana home">
          <span className="mark" lang="te" aria-hidden="true">మ</span>
          <span className="brand-copy">
            <strong>Mana Kirana</strong>
            <small><span lang="te">మన కిరాణా</span> · Venkata Kusuma Haranth General Stores</small>
          </span>
        </a>
        <div className="tabs" role="group" aria-label="Switch view">
          <button className="tab" type="button" aria-pressed={view === 'shop'} onClick={() => onViewChange('shop')}>
            Customer{itemCount > 0 && <span className="count">{itemCount}</span>}
          </button>
          {supabaseConfigured && authUser && <button className="tab" type="button" aria-pressed={view === 'orders'} onClick={() => onViewChange('orders')}>My Orders</button>}
          <button className="tab" type="button" aria-pressed={view === 'dashboard'} onClick={() => onViewChange('dashboard')}>
            Shopkeeper{pendingCount > 0 && <span className="count">{pendingCount}</span>}
          </button>
        </div>
        <div className="account-actions">
          <button className="account-button theme-toggle" type="button" aria-pressed={theme === 'dark'} aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} onClick={onToggleTheme}>
            {theme === 'dark' ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
            <span>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</span>
          </button>
          {view !== 'dashboard' && <InstallAppButton />}
          {supabaseConfigured && (authUser
            ? <>
                <button className="account-button account-switch-button" type="button" disabled={accountSwitchBusy} onClick={authUser.linkedAccount ? onSwitchAccount : onAddAccount}>
                  {accountSwitchBusy ? 'Switching…' : authUser.linkedAccount ? 'Switch to ' + (authUser.linkedAccount.role === 'shopkeeper' ? 'Shopkeeper' : 'Customer') : 'Link other account'}
                </button>
                <button className="account-button" type="button" onClick={onEditProfile}>Edit profile</button>
                <button className="account-button" type="button" onClick={onChangePassword}>Change password</button>
                <button className="account-button" type="button" onClick={onSignOut}>Sign out · {authUser.phone?.slice(-4)}</button>
              </>
            : <>
                <button className="account-button" type="button" onClick={onCustomerSignIn}>Customer Sign In</button>
                <button className="account-button shopkeeper-signin-button" type="button" onClick={onShopkeeperSignIn}>Shopkeeper Sign In</button>
              </>)}
        </div>
      </div>
    </header>
  )
}

function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="wrap site-footer-inner">
        <div className="site-footer-brand">
          <strong>Mana Kirana</strong>
          <span>Venkata Kusuma Haranth General Stores</span>
        </div>
        <nav aria-label="Information and contact links">
          <a href="/about/">About</a>
          <a href="/#faq">FAQs</a>
          <a href="/contact/">Contact</a>
          <a href="https://wa.me/917032946299" target="_blank" rel="noreferrer">WhatsApp</a>
        </nav>
        <small>Pickup orders are collected and paid for at the store.</small>
      </div>
    </footer>
  )
}

function OrderMode({ channel }) {
  return (
    <p className="mode-note">
      {channel === 'entrance'
        ? 'Place your order from the entrance QR, then collect it at the shop when it is ready.'
        : 'Place your order online, then collect it at the shop when it is ready.'}
    </p>
  )
}

function UnlistedItemForm({ onAdd }) {
  const [name, setName] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [unit, setUnit] = useState('piece')

  function submit(event) {
    event.preventDefault()
    const parsedQuantity = Number(quantity)
    if (!name.trim() || !Number.isFinite(parsedQuantity) || parsedQuantity <= 0) return
    onAdd({ name: name.trim(), quantity: parsedQuantity, unit })
    setName('')
    setQuantity('1')
    setUnit('piece')
  }

  return (
    <form className="unlisted-form" onSubmit={submit}>
      <div className="unlisted-heading"><div><h2>Request an unlisted item</h2><p>Tell the shopkeeper what you need. No price is added until they confirm it.</p></div><span aria-hidden="true">✎</span></div>
      <div className="unlisted-fields">
        <label><span>Item name</span><input value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Jaggery" required /></label>
        <label><span>Quantity</span><input type="number" min="0.25" step={unit === 'kg' ? '0.25' : '1'} value={quantity} onChange={(event) => setQuantity(event.target.value)} required /></label>
        <label><span>Unit</span><select value={unit} onChange={(event) => { setUnit(event.target.value); setQuantity('1') }}><option value="piece">Piece</option><option value="kg">kg</option><option value="pack">Pack</option><option value="litre">Litre</option></select></label>
        <button className="btn" type="submit">Add request</button>
      </div>
    </form>
  )
}

function App() {
  const [view, setView] = useState(getInitialView)
  const [theme, setTheme] = useState(readThemePreference)
  const [channel] = useState(getInitialChannel)
  const [category, setCategory] = useState('All items')
  const [search, setSearch] = useState('')
  const [voiceSearchLanguage, setVoiceSearchLanguage] = useState('en-IN')
  const {
    listening: voiceSearchActive,
    message: voiceSearchMessage,
    supported: voiceSearchSupported,
    toggle: toggleVoiceSearch,
  } = useVoiceRecognition({ language: voiceSearchLanguage, onTranscript: setSearch })
  const [cart, setCart] = useState({})
  const [customItems, setCustomItems] = useState([])
  const [orders, setOrders] = useState(() => supabaseConfigured ? [] : readOrders())
  const [customerOrders, setCustomerOrders] = useState([])
  const [products, setProducts] = useState(() => supabaseConfigured ? [] : readProducts())
  const [customCategories, setCustomCategories] = useState(() => supabaseConfigured ? [] : readCategories())
  const [remoteCategories, setRemoteCategories] = useState([])
  const [offers, setOffers] = useState([])
  const [storeStatus, setStoreStatus] = useState(null)
  const [loyaltyWallet, setLoyaltyWallet] = useState(null)
  const [loyaltyPointsToRedeem, setLoyaltyPointsToRedeem] = useState('')
  const [couponCode, setCouponCode] = useState('')
  const [coupon, setCoupon] = useState(null)
  const [couponError, setCouponError] = useState('')
  const [couponBusy, setCouponBusy] = useState(false)
  const [customerMessages, setCustomerMessages] = useState([])
  const [authUser, setAuthUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [profileLoading, setProfileLoading] = useState(false)
  const [showAuthDialog, setShowAuthDialog] = useState(false)
  const [authDialogRole, setAuthDialogRole] = useState('customer')
  const [showChangePasswordDialog, setShowChangePasswordDialog] = useState(false)
  const [showEditProfileDialog, setShowEditProfileDialog] = useState(false)
  const [showSignOutDialog, setShowSignOutDialog] = useState(false)
  const [showAccountSwitcherDialog, setShowAccountSwitcherDialog] = useState(false)
  const [accountSwitchBusy, setAccountSwitchBusy] = useState(false)
  const [signOutBusy, setSignOutBusy] = useState(false)
  const [signOutError, setSignOutError] = useState('')
  const [liveLoading, setLiveLoading] = useState(supabaseConfigured)
  const [liveError, setLiveError] = useState('')
  const [realtimeConnected, setRealtimeConnected] = useState(false)
  const [customerName, setCustomerName] = useState('')
  const [phone, setPhone] = useState('')
  const [alternatePickupPhone, setAlternatePickupPhone] = useState('')
  const [successOrderId, setSuccessOrderId] = useState('')
  const [successOrderSnapshot, setSuccessOrderSnapshot] = useState(null)
  const [mobileCartOpen, setMobileCartOpen] = useState(false)
  const [notice, setNotice] = useState('')
  const [customerWelcome, setCustomerWelcome] = useState('')
  const [deletingOrderId, setDeletingOrderId] = useState('')
  const [stockAlertProductIds, setStockAlertProductIds] = useState(() => new Set())
  const [stockAlertBusyProductId, setStockAlertBusyProductId] = useState('')
  const [editingOrderId, setEditingOrderId] = useState('')
  const [editingOrderLabel, setEditingOrderLabel] = useState('')
  const [editingDiscountAmount, setEditingDiscountAmount] = useState(0)
  const [editingOfferCode, setEditingOfferCode] = useState('')
  const [substitutionBusyId, setSubstitutionBusyId] = useState('')
  const [ratingBusyId, setRatingBusyId] = useState('')
  const [demoHiddenOrders, setDemoHiddenOrders] = useState(readDemoHiddenOrders)
  const [notificationsEnabled, setNotificationsEnabled] = useState(false)
  const [pushConfigured, setPushConfigured] = useState(false)
  const [notificationPermission, setNotificationPermission] = useState(() => typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window ? window.Notification.permission : 'unsupported')
  const notificationEnabledRef = useRef(false)
  const availabilitySequence = useRef(new Map())
  const catalogSnapshotRef = useRef('')
  const savedShoppingListsKey = 'mana-kirana-saved-lists:v1:' + (authUser?.id || 'guest')

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme
    try { localStorage.setItem(THEME_PREFERENCE_KEY, theme) } catch { /* Theme still applies for this session. */ }
  }, [theme])

  useEffect(() => {
    if (!storeStatus) return
    const schemaElement = document.getElementById('business-schema')
    if (!schemaElement) return
    try {
      const schema = JSON.parse(schemaElement.textContent || '{}')
      if (storeStatus.storeName) schema.name = storeStatus.storeName
      if (storeStatus.contactPhone) schema.telephone = storeStatus.contactPhone
      if (storeStatus.contactAddress?.trim()) schema.address = storeStatus.contactAddress.trim()
      else delete schema.address
      if (storeStatus.mapsUrl) {
        const mapUrl = new URL(storeStatus.mapsUrl)
        if (mapUrl.protocol === 'https:' && ['maps.app.goo.gl', 'maps.google.com', 'google.com', 'www.google.com'].includes(mapUrl.hostname.toLowerCase())) {
          schema.hasMap = mapUrl.toString()
        }
      }
      const weekdayNames = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' }
      const openingHours = Object.entries(weekdayNames).flatMap(([day, name]) => {
        const hours = storeStatus.hours?.[day]
        return hours && !hours.closed && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(hours.open) && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(hours.close)
          ? [{ '@type': 'OpeningHoursSpecification', dayOfWeek: 'https://schema.org/' + name, opens: hours.open, closes: hours.close }]
          : []
      })
      if (openingHours.length) schema.openingHoursSpecification = openingHours
      else delete schema.openingHoursSpecification
      schemaElement.textContent = JSON.stringify(schema)
    } catch { /* Keep the static business details if the live settings are unavailable. */ }
  }, [storeStatus])

  useEffect(() => {
    setLoyaltyWallet(null)
    setLoyaltyPointsToRedeem('')
  }, [authUser?.id])

  function selectView(nextView) {
    setView(nextView)
    const nextPath = viewPath(nextView)
    if (window.location.pathname !== nextPath) {
      const nextUrl = new URL(window.location.href)
      nextUrl.pathname = nextPath
      window.history.pushState({ manaKiranaView: nextView }, '', nextUrl.pathname + nextUrl.search + nextUrl.hash)
    }
  }

  useEffect(() => {
    const handlePopState = () => setView(getInitialView())
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  useEffect(() => {
    if (window.location.hash === '#faq') document.getElementById('faq')?.scrollIntoView()
  }, [])

  useEffect(() => {
    if (supabaseConfigured) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 3, orders, products, categories: customCategories }))
      localStorage.setItem(DEMO_HIDDEN_ORDER_KEY, JSON.stringify(demoHiddenOrders))
    } catch {
      // The app remains usable if browser storage is unavailable.
    }
  }, [orders, products, customCategories, demoHiddenOrders])

  useEffect(() => {
    if (!supabaseConfigured) return undefined
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      const nextUser = session?.user || null
      setAuthUser(nextUser)
      if (!nextUser) {
        setProfile(null)
        setOrders([])
        setCustomerOrders([])
        setCustomerMessages([])
      }
      if (event === 'SIGNED_IN' || event === 'ACCOUNT_SWITCHED') {
        const name = String(nextUser?.full_name || '').trim()
        setProfile(null)
        setProfileLoading(true)
        setOrders([])
        setCustomerOrders([])
        setCustomerMessages([])
        setCustomerWelcome(event === 'SIGNED_IN' && nextUser?.role === 'customer' ? name || 'there' : '')
        setCustomerName(nextUser?.full_name || '')
        setPhone(nextUser?.phone || '')
        setAlternatePickupPhone('')
      }
      if (event === 'SIGNED_OUT') {
        setCustomerWelcome('')
        setCustomerName('')
        setPhone('')
        setAlternatePickupPhone('')
        setNotice('You are signed out.')
      }
    })
    supabase.auth.getSession().then(({ data, error }) => {
      if (error) setLiveError(error.message)
      const restoredUser = data.session?.user || null
      setAuthUser(restoredUser)
      if (restoredUser) {
        setCustomerName(restoredUser.full_name || '')
        setPhone(restoredUser.phone || '')
      }
    })
    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!supabaseConfigured || !authUser) {
      setProfile(null)
      setProfileLoading(false)
      return undefined
    }
    let active = true
    setProfileLoading(true)
    fetchProfile(authUser.id).then((nextProfile) => {
      if (active) setProfile(nextProfile)
    }).catch((error) => {
      if (active) setLiveError('Could not load account permissions: ' + error.message)
    }).finally(() => { if (active) setProfileLoading(false) })
    return () => { active = false }
  }, [authUser])

  function handleProfileUpdated(updatedProfile) {
    setAuthUser((current) => current ? { ...current, ...updatedProfile } : current)
    setProfile(updatedProfile)
    setCustomerName(updatedProfile.full_name || '')
    setPhone(updatedProfile.phone || '')
    if (updatedProfile.role === 'customer') setCustomerWelcome(updatedProfile.full_name || 'there')
    setShowEditProfileDialog(false)
    setNotice('Profile information updated.')
  }

  function handleAccountLinked(user) {
    setShowAccountSwitcherDialog(false)
    selectView(user?.role === 'shopkeeper' ? 'dashboard' : 'shop')
    setNotice('Linked your ' + (user?.role === 'shopkeeper' ? 'shopkeeper' : 'customer') + ' account. Use the header button to switch back.')
  }

  async function handleAccountSwitch() {
    if (!authUser?.linkedAccount || accountSwitchBusy) return
    setAccountSwitchBusy(true)
    setLiveError('')
    try {
      const result = await supabase.auth.switchAccount()
      if (result?.error) {
        setLiveError('Could not switch accounts: ' + result.error.message)
        return
      }
      const nextUser = result?.data?.user
      if (!nextUser) {
        setLiveError('Could not switch accounts. Please sign in again.')
        return
      }
      selectView(nextUser.role === 'shopkeeper' ? 'dashboard' : 'shop')
      setNotice('Switched to your ' + (nextUser.role === 'shopkeeper' ? 'shopkeeper' : 'customer') + ' account.')
    } catch (error) {
      setLiveError('Could not switch accounts: ' + (error?.message || 'Please try again.'))
    } finally {
      setAccountSwitchBusy(false)
    }
  }

  async function handleConfirmedSignOut() {
    if (!authUser || signOutBusy) return

    setSignOutBusy(true)
    setSignOutError('')

    try {
      // Verify the active account before ending this session.
      const verifiedProfile = await fetchProfile(authUser.id)
      if (!verifiedProfile || !['customer', 'shopkeeper'].includes(verifiedProfile.role)) {
        setSignOutError('Could not verify this account. Please try again.')
        return
      }

      const result = await supabase.auth.signOut()
      if (result?.error) {
        setSignOutError(result.error.message || 'Could not sign out. Please try again.')
        return
      }

      setShowSignOutDialog(false)
      selectView('shop')
      setProfile(null)
      setOrders([])
      setCustomerOrders([])
      setCustomerMessages([])
      setCart({})
      setCustomItems([])
      removeCoupon()
      setNotice('You are signed out.')
    } catch (error) {
      setSignOutError(error?.message || 'Could not verify the account or sign out. Please try again.')
    } finally {
      setSignOutBusy(false)
    }
  }

  const applyLiveCatalog = useCallback((result) => {
    const categories = result.categories || []
    const nextProducts = result.products || []
    const nextOffers = result.offers || []
    const nextStoreStatus = result.storeStatus || null
    const snapshot = JSON.stringify([categories, nextProducts, nextOffers, nextStoreStatus])
    if (snapshot === catalogSnapshotRef.current) return false
    catalogSnapshotRef.current = snapshot
    setRemoteCategories(categories)
    setProducts(nextProducts)
    setOffers(nextOffers)
    setStoreStatus(nextStoreStatus)
    return true
  }, [])

  const refreshLiveCatalog = useCallback(async () => {
    const result = await fetchLiveCatalog()
    applyLiveCatalog(result)
    setLiveError('')
    return result
  }, [applyLiveCatalog])

  const refreshLiveAccount = useCallback(async () => {
    if (!authUser) return
    const isShopkeeper = profile?.role === 'shopkeeper'
    const [nextOrders, nextCustomerOrders, nextMessages, nextWallet] = await Promise.all([
      fetchLiveOrders(isShopkeeper ? 'shopkeeper' : 'customer'),
      isShopkeeper ? fetchLiveOrders('customer') : Promise.resolve(null),
      fetchCustomerMessages(),
      fetchLiveLoyaltyWallet().catch(() => null),
    ])
    setOrders(nextOrders)
    setCustomerOrders(isShopkeeper ? nextCustomerOrders : nextOrders)
    setCustomerMessages(nextMessages)
    setLoyaltyWallet(nextWallet)
  }, [authUser, profile?.role])

  useEffect(() => {
    if (!supabaseConfigured) return undefined
    let active = true
    const loadCatalog = async () => {
      setLiveLoading(true)
      try {
        const result = await fetchLiveCatalog()
        if (active) {
          applyLiveCatalog(result)
          setLiveError('')
        }
      } catch (error) {
        if (active) setLiveError('Could not load the live catalogue. Check the API URL, database connection, and schema. ' + error.message)
      } finally {
        if (active) setLiveLoading(false)
      }
    }
    void loadCatalog()
    const unsubscribe = subscribeToCatalog(() => refreshLiveCatalog().catch((error) => {
      if (active) setLiveError('Catalogue update failed: ' + error.message)
      throw error
    }), (status, error) => {
      if (status === 'SUBSCRIBED') {
        setRealtimeConnected(true)
        setLiveError((current) => current.startsWith('Realtime connection') ? '' : current)
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        setRealtimeConnected(false)
        setLiveError('Realtime connection failed. Check the API server and database connection.' + (error?.message ? ' ' + error.message : ''))
      }
    })
    return () => { active = false; unsubscribe() }
  }, [applyLiveCatalog, refreshLiveCatalog])

  useEffect(() => {
    notificationEnabledRef.current = notificationsEnabled
  }, [notificationsEnabled])

  useEffect(() => {
    if (!authUser || !profile?.role) {
      setNotificationsEnabled(false)
      setPushConfigured(false)
      notificationEnabledRef.current = false
      return
    }
    const key = ORDER_ALERT_PREFERENCE_KEY + authUser.id + ':' + profile.role
    let enabled = false
    try { enabled = localStorage.getItem(key) === 'enabled' } catch { enabled = false }
    const granted = typeof window !== 'undefined' && 'Notification' in window && window.Notification.permission === 'granted'
    setNotificationsEnabled(enabled && granted)
    notificationEnabledRef.current = enabled && granted
  }, [authUser?.id, profile?.role])

  useEffect(() => {
    let active = true
    if (!supabaseConfigured || !authUser || !profile?.role) {
      setPushConfigured(false)
      return () => { active = false }
    }
    fetchPushSettings()
      .then((settings) => { if (active) setPushConfigured(Boolean(settings.enabled && settings.publicKey)) })
      .catch(() => { if (active) setPushConfigured(false) })
    return () => { active = false }
  }, [authUser?.id, profile?.role])

  useEffect(() => {
    let active = true
    if (!supabaseConfigured || !authUser || !profile?.role) {
      setStockAlertProductIds(new Set())
      return () => { active = false }
    }
    fetchBackInStockSubscriptions()
      .then((productIds) => { if (active) setStockAlertProductIds(new Set(productIds)) })
      .catch((error) => { if (active && error.status !== 503) setLiveError('Could not load back-in-stock alerts: ' + error.message) })
    return () => { active = false }
  }, [authUser?.id, profile?.role])

  useEffect(() => {
    if (!supabaseConfigured || !authUser || !profile?.role) return undefined
    let active = true
    let baseline = null
    let alertBaselineReady = false
    const seenAlertIds = new Set()
    const loadAccount = async () => {
      try {
        const isShopkeeper = profile.role === 'shopkeeper'
        const [nextOrders, nextCustomerOrders, nextMessages] = await Promise.all([
          fetchLiveOrders(isShopkeeper ? 'shopkeeper' : 'customer'),
          isShopkeeper ? fetchLiveOrders('customer') : Promise.resolve(null),
          fetchCustomerMessages(),
        ])
        if (!active) return
        const snapshot = JSON.stringify([nextOrders, nextCustomerOrders, nextMessages])
        if (baseline?.snapshot === snapshot) return
        baseline = { snapshot }
        setOrders(nextOrders)
        setCustomerOrders(isShopkeeper ? nextCustomerOrders : nextOrders)
        setCustomerMessages(nextMessages)
      } catch (error) {
        if (active) setLiveError('Could not load account updates: ' + error.message)
      }
    }
    const loadAlerts = async () => {
      try {
        const alerts = await fetchLiveAlerts()
        if (!active) return
        setLiveError((current) => current.startsWith('Could not check order alerts:') ? '' : current)
        if (!alertBaselineReady) {
          alerts.forEach((alert) => seenAlertIds.add(alert.id))
          alertBaselineReady = true
          return
        }
        const unseen = alerts.filter((alert) => !seenAlertIds.has(alert.id))
        if (!unseen.length) return
        unseen.forEach((alert) => seenAlertIds.add(alert.id))
        const newest = unseen[0]
        const title = unseen.length === 1 ? newest.title : `${unseen.length} new order updates`
        const body = unseen.length === 1 ? newest.body : `${newest.body} (+${unseen.length - 1} more)`
        setNotice(`${title}: ${body}`)
        showOrderNotification(title, body, newest.url, newest.id)
        void refreshLiveAccount().catch((error) => setLiveError('An alert arrived, but the order list could not refresh: ' + error.message))
      } catch (error) {
        if (active) setLiveError('Could not check order alerts: ' + error.message)
      }
    }
    void loadAccount()
    void loadAlerts()
    const unsubscribe = subscribeToAccount(loadAccount, (status, error) => {
      if (status === 'SUBSCRIBED') setRealtimeConnected(true)
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        setRealtimeConnected(false)
        setLiveError('Realtime account updates failed. Check the API server and database connection.' + (error?.message ? ' ' + error.message : ''))
      }
    })
    const unsubscribeAlerts = subscribeToAlerts(loadAlerts)
    return () => { active = false; unsubscribe(); unsubscribeAlerts() }
  }, [authUser, profile?.role, refreshLiveAccount])

  useEffect(() => {
    if (!notice) return undefined
    const timeout = window.setTimeout(() => setNotice(''), 3200)
    return () => window.clearTimeout(timeout)
  }, [notice])

  function showOrderNotification(title, body, destination = '/orders', alertId = '') {
    if (!notificationEnabledRef.current || typeof window === 'undefined' || !('Notification' in window) || window.Notification.permission !== 'granted') return
    const safeNotificationBody = body.replace(/4-digit pickup PIN is \d{4}/gi, 'Your pickup PIN is available in your order history.')
    const options = {
      body: safeNotificationBody,
      icon: '/pwa-icon-192.png',
      badge: '/pwa-icon-192.png',
      tag: alertId ? 'mana-kirana-order-' + alertId : 'mana-kirana-order-update',
      data: { url: destination },
    }
    const showFallback = () => {
      try {
        const notification = new window.Notification(title, options)
        notification.onclick = () => { window.focus(); window.location.assign(destination) }
      } catch {
        // In-page order updates remain available when system notifications are unsupported.
      }
    }
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker.ready
        .then((registration) => registration.showNotification(title, options))
        .catch(showFallback)
    } else showFallback()
  }

  async function toggleOrderNotifications() {
    if (!authUser || !profile?.role || typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      setNotificationPermission('unsupported')
      setNotice('Background notifications are not supported by this browser. On iPhone, install Mana Kirana to your Home Screen first.')
      return
    }
    const key = ORDER_ALERT_PREFERENCE_KEY + authUser.id + ':' + profile.role
    if (notificationsEnabled) {
      try {
        const registration = await navigator.serviceWorker.ready
        const subscription = await registration.pushManager.getSubscription()
        if (subscription) {
          await deleteLivePushSubscription(subscription.endpoint)
          await subscription.unsubscribe()
        }
      } catch (error) {
        setNotice('Could not turn off background alerts: ' + (error.message || 'Please try again.'))
        return
      }
      try { localStorage.removeItem(key) } catch { /* Keep the in-app experience available if storage is blocked. */ }
      notificationEnabledRef.current = false
      setNotificationsEnabled(false)
      setNotice('Background order alerts disabled on this device.')
      return
    }
    let permission = window.Notification.permission
    if (permission === 'default') {
      try { permission = await window.Notification.requestPermission() } catch { permission = 'denied' }
    }
    setNotificationPermission(permission)
    if (permission !== 'granted') {
      setNotice(permission === 'denied' ? 'Allow notifications for this site in your browser settings to enable alerts.' : 'Notification permission was not granted.')
      return
    }
    let subscription
    let createdSubscription = false
    try {
      const settings = await fetchPushSettings()
      if (!settings.enabled || !settings.publicKey) {
        setNotice('Background alerts are not connected yet. Keep Mana Kirana open to see order updates.')
        return
      }
      const registration = await navigator.serviceWorker.ready
      subscription = await registration.pushManager.getSubscription()
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodePushApplicationKey(settings.publicKey),
        })
        createdSubscription = true
      }
      await saveLivePushSubscription(subscription.toJSON())
    } catch (error) {
      if (createdSubscription && subscription) await subscription.unsubscribe().catch(() => {})
      setNotice('Could not enable background alerts: ' + (error.message || 'Please try again.'))
      return
    }
    try { localStorage.setItem(key, 'enabled') } catch { /* The setting applies for this open session. */ }
    notificationEnabledRef.current = true
    setNotificationsEnabled(true)
    try {
      const registration = await navigator.serviceWorker.ready
      await registration.showNotification('Mana Kirana alerts are on', {
        body: 'This device will receive order updates, even when Mana Kirana is closed.',
        icon: '/pwa-icon-192.png',
        badge: '/pwa-icon-192.png',
        tag: 'mana-kirana-alerts-enabled',
      })
    } catch {
      // Keep alerts enabled if this browser cannot show the confirmation notification.
    }
    setNotice('Background order alerts are on for this device and account.')
  }

  const catalogCategories = useMemo(() => [...new Set(products.map((product) => product.category))], [products])
  const categories = useMemo(() => supabaseConfigured
    ? remoteCategories.map((item) => item.name)
    : [...new Set([...catalogCategories, ...customCategories])], [catalogCategories, customCategories, remoteCategories])
  const cartItems = useMemo(() => products.filter((product) => cart[product.id] > 0).map((product) => ({ ...product, quantity: cart[product.id] })), [cart, products])
  const itemCount = cartItems.length + customItems.length
  const orderViewRole = supabaseConfigured ? profile?.role : (view === 'dashboard' ? 'shopkeeper' : 'customer')
  const visibleOrders = useMemo(() => {
    if (supabaseConfigured) {
      return view === 'orders' && profile?.role === 'shopkeeper' ? customerOrders : orders
    }
    const hiddenIds = new Set(demoHiddenOrders[orderViewRole] || [])
    return orders.filter((order) => !hiddenIds.has(order.id))
  }, [orders, customerOrders, demoHiddenOrders, orderViewRole, view, profile?.role])
  const pendingCountOrders = supabaseConfigured && profile?.role === 'shopkeeper' ? orders : visibleOrders
  const pendingCount = pendingCountOrders.filter((order) => order.status === 'pending').length
  const cartTotal = Math.round(cartItems.reduce((total, item) => total + item.price * item.quantity, 0) * 100) / 100
  const couponDiscount = coupon && cartTotal >= coupon.minimumOrder ? Math.round(cartTotal * coupon.discountPercent) / 100 : 0
  const activeDiscountAmount = editingOrderId ? editingDiscountAmount : couponDiscount
  const discountedTotal = Math.max(0, Math.round((cartTotal - activeDiscountAmount) * 100) / 100)
  const successOrderSource = supabaseConfigured && profile?.role === 'shopkeeper' && view !== 'dashboard' ? customerOrders : orders
  const successOrder = successOrderId ? successOrderSource.find((order) => order.id === successOrderId) || (successOrderSnapshot?.id === successOrderId ? successOrderSnapshot : null) : null
  const visibleProducts = useMemo(() => products.filter((product) => {
    const matchesCategory = category === 'All items' || product.category === category
    const searchText = normalizeProductSearch(product.name + ' ' + product.local + ' ' + product.category)
    return matchesCategory && searchText.includes(normalizeProductSearch(search))
  }), [category, search, products])
  const suggestedProducts = useMemo(() => {
    if (!search.trim() || visibleProducts.length) return []
    return rankProductSuggestions(search, products, {
      limit: 3,
      getFields: (product) => [product.name, product.local],
      filter: (product) => category === 'All items' || product.category === category,
    })
  }, [category, products, search, visibleProducts.length])
  const availableOffers = useMemo(() => offers.filter((offer) =>
    offer.active && new Date(offer.starts_at).getTime() <= Date.now() && (!offer.ends_at || new Date(offer.ends_at).getTime() > Date.now())
  ), [offers])

  async function applyCoupon() {
    if (!couponCode.trim()) { setCouponError('Enter an offer code first.'); return false }
    setCouponBusy(true)
    setCouponError('')
    try {
      const result = await validateLiveOffer(couponCode.trim(), cartTotal)
      setCoupon(result)
      setCouponCode(result.code)
      setNotice(result.code + ' applied. You save ₹' + Number(result.discountAmount).toFixed(2) + '.')
      return true
    } catch (error) {
      setCoupon(null)
      setCouponError(error.message || 'Could not apply this offer code.')
      return false
    } finally { setCouponBusy(false) }
  }

  function removeCoupon() {
    setCoupon(null)
    setCouponCode('')
    setCouponError('')
  }

  async function createOffer(details) {
    try {
      await createLiveOffer(details)
      await refreshLiveCatalog()
      setNotice('Offer ' + details.code.toUpperCase() + ' created.')
      return true
    } catch (error) { setLiveError(error.message); setNotice('Could not create offer: ' + error.message); return false }
  }

  async function toggleOffer(offerId, active) {
    try {
      await updateLiveOffer(offerId, active)
      await refreshLiveCatalog()
      setNotice(active ? 'Offer activated.' : 'Offer paused.')
    } catch (error) { setLiveError(error.message); setNotice('Could not update offer: ' + error.message) }
  }

  async function deleteOffer(offerId, offerCode) {
    try {
      await deleteLiveOffer(offerId)
      await refreshLiveCatalog()
      setNotice('Offer ' + offerCode.toUpperCase() + ' deleted. Past orders are unchanged.')
      return true
    } catch (error) {
      setLiveError(error.message)
      setNotice('Could not delete offer: ' + error.message)
      return false
    }
  }

  async function saveStoreSettings(details) {
    try {
      await updateLiveStoreSettings(details)
      await refreshLiveCatalog()
      setNotice('Store hours and status saved.')
      return true
    } catch (error) { setLiveError(error.message); setNotice('Could not save store hours: ' + error.message); return false }
  }

  async function saveLoyaltySettings(enabled) {
    try {
      await updateLiveStoreSettings({ loyaltyEnabled: enabled })
      await Promise.all([refreshLiveCatalog(), refreshLiveAccount()])
      setNotice(enabled
        ? 'Loyalty points are on. Customers earn points after collected orders.'
        : 'Loyalty points are off. Customers can still redeem points they already have.')
      return true
    } catch (error) {
      setLiveError(error.message)
      setNotice('Could not update loyalty settings: ' + error.message)
      return false
    }
  }

  async function saveStoreContact(details) {
    try {
      await updateLiveStoreContact(details)
      await refreshLiveCatalog()
      setNotice('Shop contact details saved.')
      return true
    } catch (error) {
      setLiveError(error.message)
      setNotice('Could not save shop contact details: ' + error.message)
      return false
    }
  }

  async function exportReport(type, date) {
    try {
      await downloadLiveReport(type, date)
      setNotice(type === 'inventory' ? 'Inventory CSV downloaded.' : 'Sales CSV downloaded.')
    } catch (error) { setLiveError(error.message); setNotice('Could not download CSV: ' + error.message) }
  }

  const changeQuantity = useCallback(async (productId, quantity) => {
    const product = products.find((item) => item.id === productId)
    if (!product) return
    const stockKnown = product.stock !== null && product.stock !== undefined && Number.isFinite(Number(product.stock))
    const requestVersion = (availabilitySequence.current.get(productId) || 0) + 1
    availabilitySequence.current.set(productId, requestVersion)
    if (!stockKnown && quantity > 0.001) {
      if (product.inStock !== true) {
        setNotice(product.name + ' is out of stock.')
        return
      }
      if (supabaseConfigured) {
        try {
          const result = await checkLiveAvailability([{ productId, quantity }])
          if (availabilitySequence.current.get(productId) !== requestVersion) return
          if (!result.items?.[0]?.available) {
            setNotice(product.name + ' is not available in that quantity. Choose a smaller amount and try again.')
            return
          }
        } catch (error) {
          if (availabilitySequence.current.get(productId) === requestVersion) {
            setNotice('Could not check stock. Try again in a moment.')
          }
          return
        }
      }
    }
    if (stockKnown && quantity > Number(product.stock) + 0.001) {
      setNotice('That amount isn’t available. Choose a smaller quantity or try again later.')
      const precision = product.unit === 'kg' ? 100 : 1
      quantity = Math.floor((Number(product.stock) + 0.000001) * precision) / precision
    }
    setCart((current) => {
      const next = { ...current }
      if (quantity <= 0.001) delete next[productId]
      else next[productId] = Math.round(quantity * 100) / 100
      return next
    })
    setSuccessOrderId('')
  }, [products])

  async function addSavedItemsToCart(savedItems) {
    const originalCart = { ...cart }
    const nextCart = { ...cart }
    let added = 0
    let skipped = 0
    const availabilityChecks = new Set()
    for (const savedItem of savedItems) {
      const product = products.find((item) => item.id === savedItem.productId)
      if (!product || (product.stock == null && product.inStock !== true)) { skipped += 1; continue }
      const requested = Number(savedItem.quantity) || 0
      const alreadyInCart = Number(nextCart[product.id]) || 0
      const stockKnown = product.stock !== null && product.stock !== undefined && Number.isFinite(Number(product.stock))
      const available = stockKnown ? Math.max(0, Number(product.stock) - alreadyInCart) : requested
      const precision = product.unit === 'kg' ? 100 : 1
      const quantity = Math.floor((Math.min(requested, available) + 0.000001) * precision) / precision
      if (quantity <= 0) { skipped += 1; continue }
      nextCart[product.id] = Math.round((alreadyInCart + quantity) * 100) / 100
      added += 1
      if (!stockKnown && supabaseConfigured) availabilityChecks.add(product.id)
      if (quantity + 0.001 < requested) skipped += 1
    }
    if (availabilityChecks.size) {
      try {
        const checked = await checkLiveAvailability([...availabilityChecks].map((productId) => ({ productId, quantity: nextCart[productId] })))
        const unavailable = new Set(checked.items.filter((item) => !item.available).map((item) => item.productId))
        for (const productId of unavailable) {
          if (Object.prototype.hasOwnProperty.call(originalCart, productId)) nextCart[productId] = originalCart[productId]
          else delete nextCart[productId]
          added = Math.max(0, added - 1)
          skipped += 1
        }
      } catch {
        setNotice('Could not check stock. Try again in a moment.')
        return
      }
    }
    setCart(nextCart)
    selectView('shop')
    setSuccessOrderId('')
    setNotice(added ? added + ' saved item' + (added === 1 ? '' : 's') + ' added at today’s prices.' + (skipped ? ' Some unavailable quantities were skipped.' : '') : 'Those saved items are no longer available.')
  }

  async function reorderCollectedOrder(order) {
    if (order.status !== 'collected') return
    const originalCart = { ...cart }
    const nextCart = { ...cart }
    let added = 0
    let skipped = 0
    const availabilityChecks = new Set()
    for (const item of order.items || []) {
      if (item.custom || !item.productId) { skipped += 1; continue }
      const product = products.find((entry) => entry.id === item.productId)
      if (!product || (product.stock == null && product.inStock !== true)) { skipped += 1; continue }
      const requested = Number(item.quantity) || 0
      const inCart = Number(nextCart[product.id]) || 0
      const stockKnown = product.stock !== null && product.stock !== undefined && Number.isFinite(Number(product.stock))
      const available = stockKnown ? Math.max(0, Number(product.stock) - inCart) : requested
      const precision = product.unit === 'kg' ? 100 : 1
      const quantity = Math.floor((Math.min(requested, available) + 0.000001) * precision) / precision
      if (quantity <= 0) { skipped += 1; continue }
      nextCart[product.id] = Math.round((inCart + quantity) * 100) / 100
      added += 1
      if (!stockKnown && supabaseConfigured) availabilityChecks.add(product.id)
      if (quantity + 0.001 < requested) skipped += 1
    }
    if (availabilityChecks.size) {
      try {
        const checked = await checkLiveAvailability([...availabilityChecks].map((productId) => ({ productId, quantity: nextCart[productId] })))
        const unavailable = new Set(checked.items.filter((item) => !item.available).map((item) => item.productId))
        for (const productId of unavailable) {
          if (Object.prototype.hasOwnProperty.call(originalCart, productId)) nextCart[productId] = originalCart[productId]
          else delete nextCart[productId]
          added = Math.max(0, added - 1)
          skipped += 1
        }
      } catch {
        setNotice('Could not check stock. Try again in a moment.')
        return
      }
    }
    setCart(nextCart)
    selectView('shop')
    setSuccessOrderId('')
    setNotice(added ? 'Previous order added to your basket at current prices.' + (skipped ? ' Some items or quantities were unavailable.' : '') : 'No items from this order are currently available.')
  }

  function changeFromCart(productId, quantity) {
    const product = products.find((item) => item.id === productId)
    if (product) changeQuantity(productId, quantity)
  }

  async function saveProduct(productId, changes) {
    const product = products.find((item) => item.id === productId)
    if (!product) return
    if (supabaseConfigured) {
      try {
        await updateLiveProduct(productId, changes)
        await refreshLiveCatalog()
        setNotice(product.name + ' rate and stock updated for everyone.')
      } catch (error) { setLiveError(error.message); setNotice('Could not save item: ' + error.message) }
      return
    }
    setProducts((current) => current.map((item) => item.id === productId ? { ...item, ...changes } : item))
    if (changes.stock < (cart[productId] || 0)) {
      const precision = product.unit === 'kg' ? 100 : 1
      const safeQuantity = Math.floor((changes.stock + 0.000001) * precision) / precision
      setCart((current) => {
        const next = { ...current }
        if (safeQuantity <= 0) delete next[productId]
        else next[productId] = safeQuantity
        return next
      })
      setNotice('Stock updated. The basket was adjusted to the available quantity.')
    } else {
      setNotice(product.name + ' rate and stock updated.')
    }
  }

  async function addProduct(details) {
    if (supabaseConfigured) {
      try {
        const categoryRow = remoteCategories.find((item) => item.name === details.category)
        if (!categoryRow) throw new Error('Choose an active category.')
        await createLiveProduct(details, categoryRow.id)
        await refreshLiveCatalog()
        setCategory('All items')
        setSearch('')
        setNotice(details.name + ' added to the shared catalogue.')
        return true
      } catch (error) { setLiveError(error.message); setNotice('Could not add item: ' + error.message); return false }
    }
    const baseId = details.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item'
    const id = baseId + '-' + Date.now().toString().slice(-5)
    const emoji = details.category.toLowerCase().includes('dairy') ? '🥛' : details.category.toLowerCase().includes('fresh') ? '🥬' : details.category.toLowerCase().includes('snack') ? '🥨' : '🛍️'
    const product = { ...details, id, step: details.unit === 'kg' ? 0.25 : 1, emoji, tint: 'new', note: 'Added by the shopkeeper' }
    setProducts((current) => [...current, product])
    setCategory('All items')
    setSearch('')
    setNotice(product.name + ' added to the customer catalogue.')
    return true
  }

  async function toggleBackInStockAlert(productId) {
    if (!supabaseConfigured) return
    if (!authUser) {
      setAuthDialogRole('customer')
      setShowAuthDialog(true)
      setNotice('Sign in to get a back-in-stock alert.')
      return
    }
    if (stockAlertBusyProductId) return
    setStockAlertBusyProductId(productId)
    try {
      if (stockAlertProductIds.has(productId)) {
        await unsubscribeFromBackInStock(productId)
        setStockAlertProductIds((current) => { const next = new Set(current); next.delete(productId); return next })
        setNotice('Back-in-stock alert removed.')
      } else {
        await subscribeToBackInStock(productId)
        setStockAlertProductIds((current) => new Set([...current, productId]))
        setNotice('We’ll let you know when this item is back in stock.')
      }
    } catch (error) {
      if (error.status === 409) {
        await refreshLiveCatalog().catch(() => {})
        setNotice(error.message)
      } else {
        setLiveError(error.message)
        setNotice('Could not update the stock alert: ' + error.message)
      }
    } finally { setStockAlertBusyProductId('') }
  }

  function beginEditPendingOrder(order) {
    if (!order || order.status !== 'pending' || !order.dbId) return
    if (itemCount > 0 && !window.confirm('Replace your current basket with the items from ' + order.id + ' so you can edit that order?')) return
    const nextCart = {}
    const nextCustomItems = []
    let unavailableCount = 0
    for (const item of order.items || []) {
      if (item.custom) {
        nextCustomItems.push({ id: item.id, orderItemId: item.id, name: item.name, quantity: item.quantity, unit: item.unit, price: item.price, priced: item.priced })
      } else if (item.productId && products.some((product) => product.id === item.productId)) {
        nextCart[item.productId] = (Number(nextCart[item.productId]) || 0) + Number(item.quantity || 0)
      } else unavailableCount += 1
    }
    setCart(nextCart)
    setCustomItems(nextCustomItems)
    removeCoupon()
    setEditingOrderId(order.dbId)
    setLoyaltyPointsToRedeem('')
    setEditingOrderLabel(order.id)
    setEditingDiscountAmount(Number(order.discountAmount) || 0)
    setEditingOfferCode(order.offerCode || '')
    setSuccessOrderId('')
    setMobileCartOpen(true)
    selectView('shop')
    setNotice(unavailableCount ? unavailableCount + ' unavailable item' + (unavailableCount === 1 ? ' was' : 's were') + ' omitted from the edit basket. Review carefully before saving.' : 'Edit the items for ' + order.id + ', then save the updated order.')
    window.setTimeout(() => document.querySelector('.cart-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
  }

  function stopEditingOrder() {
    setEditingOrderId('')
    setLoyaltyPointsToRedeem('')
    setEditingOrderLabel('')
    setEditingDiscountAmount(0)
    setEditingOfferCode('')
    setCart({})
    setCustomItems([])
    setMobileCartOpen(false)
    selectView('orders')
  }

  async function cancelPendingOrder(order) {
    if (!order || order.status !== 'pending' || deletingOrderId) return
    if (!window.confirm('Cancel pending order ' + order.id + '? The shopkeeper will be notified.')) return
    setDeletingOrderId(order.id)
    try {
      await cancelLivePendingOrder(order.dbId)
      await Promise.all([refreshLiveAccount(), refreshLiveCatalog()])
      setNotice('Order ' + order.id + ' cancelled.')
    } catch (error) {
      setLiveError(error.message)
      setNotice('Could not cancel the order: ' + error.message)
    } finally { setDeletingOrderId('') }
  }

  async function sendSubstitutionProposal(orderId, orderItemId, productId) {
    if (substitutionBusyId) return
    setSubstitutionBusyId(orderItemId)
    try {
      await proposeLiveSubstitution(orderId, orderItemId, productId)
      await refreshLiveAccount()
      setNotice('Substitution sent to the customer for approval.')
    } catch (error) {
      setLiveError(error.message)
      setNotice('Could not suggest a substitution: ' + error.message)
    } finally { setSubstitutionBusyId('') }
  }

  async function answerSubstitution(proposalId, response) {
    if (substitutionBusyId) return
    setSubstitutionBusyId(proposalId)
    try {
      await respondLiveSubstitution(proposalId, response)
      await Promise.all([refreshLiveAccount(), refreshLiveCatalog()])
      setNotice(response === 'accepted' ? 'Substitution approved. The order total and stock are updated.' : 'Substitution declined. The shopkeeper will review the item.')
    } catch (error) {
      setLiveError(error.message)
      setNotice('Could not save your substitution choice: ' + error.message)
    } finally { setSubstitutionBusyId('') }
  }

  async function savePickupRating(orderId, rating, comment) {
    if (ratingBusyId) return
    setRatingBusyId(orderId)
    try {
      await rateLivePickup(orderId, rating, comment)
      await refreshLiveAccount()
      setNotice('Thanks for rating your pickup experience.')
    } catch (error) {
      setLiveError(error.message)
      setNotice('Could not save your rating: ' + error.message)
    } finally { setRatingBusyId('') }
  }

  async function addCategory(value) {
    const name = value.trim()
    if (!name) return false
    if (categories.some((categoryName) => categoryName.toLowerCase() === name.toLowerCase())) {
      setNotice(name + ' category already exists.')
      return false
    }
    if (supabaseConfigured) {
      try {
        await createLiveCategory(name)
        await refreshLiveCatalog()
      } catch (error) { setLiveError(error.message); setNotice('Could not add category: ' + error.message); return false }
    } else setCustomCategories((current) => [...current, name])
    setNotice(name + ' category added. It is ready to use for products.')
    return true
  }

  async function removeCategory(name) {
    if (supabaseConfigured) {
      try {
        const categoryRow = remoteCategories.find((item) => item.name === name)
        if (!categoryRow) return
        const result = await archiveLiveCategory(categoryRow.id)
        await refreshLiveCatalog()
        setCategory((current) => current === name ? 'All items' : current)
        setNotice(result.moved_products
          ? `${name} removed. ${result.moved_products} catalogue item${result.moved_products === 1 ? '' : 's'} moved to ${result.fallback}.`
          : `${name} category removed.`)
      } catch (error) { setLiveError(error.message); setNotice('Could not remove category: ' + error.message) }
      return
    }
    const matchingProducts = products.filter((product) => product.category === name)
    const replacement = name.toLowerCase() === 'other' ? 'Uncategorized' : 'Other'
    const fallback = categories.find((categoryName) => categoryName.toLowerCase() === replacement.toLowerCase()) || replacement
    setProducts((current) => current.map((product) => product.category === name ? { ...product, category: fallback } : product))
    setCustomCategories((current) => {
      const withoutRemoved = current.filter((categoryName) => categoryName.toLowerCase() !== name.toLowerCase())
      if (matchingProducts.length && !categories.some((categoryName) => categoryName.toLowerCase() === fallback.toLowerCase())) return [...withoutRemoved, fallback]
      return withoutRemoved
    })
    setCategory((current) => current === name ? 'All items' : current)
    setNotice(matchingProducts.length
      ? `${name} removed. ${matchingProducts.length} catalogue ${matchingProducts.length === 1 ? 'item was' : 'items were'} moved to ${fallback}.`
      : `${name} category removed.`)
  }

  function addCustomItem(item) {
    setCustomItems((current) => [...current, { ...item, id: 'request-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6) }])
    setPayment('pickup')
    setSuccessOrderId('')
    setNotice('Request added. The shopkeeper will set its rate at the shop.')
  }

  function removeCustomItem(id) {
    setCustomItems((current) => current.filter((item) => item.id !== id))
  }

  async function uploadProductImage(productId, file) {
    const product = products.find((item) => item.id === productId)
    try {
      const preparedImage = await prepareProductImage(file)
      await uploadLiveProductImage(productId, preparedImage)
      await refreshLiveCatalog()
      setNotice((product?.name || 'Product') + ' photo uploaded.')
      return true
    } catch (error) {
      setLiveError(error.message)
      setNotice('Could not upload product photo: ' + error.message)
      return false
    }
  }

  async function removeProductImage(productId) {
    const product = products.find((item) => item.id === productId)
    try {
      await deleteLiveProductImage(productId)
      await refreshLiveCatalog()
      setNotice((product?.name || 'Product') + ' photo removed.')
      return true
    } catch (error) {
      setLiveError(error.message)
      setNotice('Could not remove product photo: ' + error.message)
      return false
    }
  }

  async function removeProduct(productId) {
    const product = products.find((item) => item.id === productId)
    if (!product) return
    if (supabaseConfigured) {
      try {
        await archiveLiveProduct(productId)
        await refreshLiveCatalog()
        setCart((current) => { const next = { ...current }; delete next[productId]; return next })
        setNotice(product.name + ' removed from the shared catalogue.')
      } catch (error) { setLiveError(error.message); setNotice('Could not remove item: ' + error.message) }
      return
    }
    setProducts((current) => current.filter((item) => item.id !== productId))
    setCart((current) => {
      const next = { ...current }
      delete next[productId]
      return next
    })
    setNotice(product.name + ' removed from the customer catalogue.')
  }

  async function submitOrder(event) {
    event.preventDefault()
    if (!cartItems.length && !customItems.length) return
    if (supabaseConfigured && storeStatus && !storeStatus.acceptingOrders) {
      setNotice(storeStatus.message || 'The shop is closed right now.')
      return
    }
    if (cartTotal < MINIMUM_ORDER_VALUE) {
      setNotice('The confirmed item subtotal must be at least ₹100. Unpriced requests do not count toward the minimum.')
      return
    }
    if (editingOrderId && discountedTotal < MINIMUM_ORDER_VALUE) {
      setNotice('Add more items so the existing offer still leaves at least ₹100 to pay at pickup.')
      return
    }
    if (coupon && discountedTotal < MINIMUM_ORDER_VALUE) {
      setNotice('Add more items so the order remains at least ₹100 after the offer.')
      return
    }
    const pointsToRedeem = editingOrderId ? 0 : Number(loyaltyPointsToRedeem || 0)
    const pointsBalance = Number(loyaltyWallet?.pointsBalance || 0)
    if (!Number.isSafeInteger(pointsToRedeem) || pointsToRedeem < 0
      || (pointsToRedeem > 0 && (pointsToRedeem < 50 || pointsToRedeem > pointsBalance || pointsToRedeem > discountedTotal))) {
      setNotice(pointsToRedeem > 0 && pointsToRedeem < 50
        ? 'Use at least 50 loyalty points at a time.'
        : 'Check your loyalty points balance and the amount due after offers.')
      return
    }
    if (supabaseConfigured && !authUser) {
      setAuthDialogRole('customer')
      setShowAuthDialog(true)
      setNotice('Sign in with your mobile number to confirm and submit this order.')
      return
    }

    const primaryPhone = supabaseConfigured ? authUser?.phone : phone
    const digits = String(primaryPhone || '').replace(/\D/g, '').slice(-10)
    if (!/^[6-9]\d{9}$/.test(digits)) {
      setNotice(supabaseConfigured
        ? 'Your account mobile number is missing or invalid. Update it in Edit profile before ordering.'
        : 'Enter a valid 10-digit Indian mobile number.')
      return
    }
    const pickupDigits = String(alternatePickupPhone || '').replace(/\D/g, '')
    if (alternatePickupPhone.trim() && !/^[6-9]\d{9}$/.test(pickupDigits)) {
      setNotice('Enter a valid 10-digit alternate pickup number or clear the optional field.')
      return
    }

    if (supabaseConfigured) {
      const accountDigits = String(authUser.phone || '').replace(/\D/g, '').slice(-10)
      if (accountDigits !== digits) {
        setNotice('Your account number changed. Refresh the page and try again.')
        return
      }
      try {
        const orderDetails = {
          name: customerName.trim(),
          phone: digits,
          pickupPhone: pickupDigits ? '+91' + pickupDigits : null,
          channel,
          payment: 'pickup',
          offerCode: coupon?.code || '',
          loyaltyPointsToRedeem: pointsToRedeem,
          items: [
            ...cartItems.map((item) => ({ product_id: item.id, name: item.name, emoji: item.emoji, quantity: item.quantity, unit: item.unit, price: item.price, line_total: Math.round(item.price * item.quantity * 100) / 100, custom: false, price_confirmed: true })),
            ...customItems.map((item) => ({ product_id: null, order_item_id: item.orderItemId || null, name: item.name, emoji: '📝', quantity: item.quantity, unit: item.unit, price: null, line_total: null, custom: true, price_confirmed: false })),
          ],
        }
        const acceptedPriceChanges = new Map()
        let result
        while (!result) {
          try {
            const requestDetails = {
              ...orderDetails,
              acceptedPriceChanges: Array.from(acceptedPriceChanges, ([product_id, price]) => ({ product_id, price })),
            }
            result = editingOrderId
              ? await editLivePendingOrder(editingOrderId, requestDetails)
              : await placeLiveOrder(requestDetails)
          } catch (error) {
            const changes = error.payload?.priceChanges
            if (error.status !== 409 || !Array.isArray(changes) || !changes.length) throw error
            const details = changes.map((change) => {
              const previous = change.old_price == null ? 'price unavailable' : formatMoney(change.old_price)
              return '• ' + change.name + ': ' + previous + ' → ' + formatMoney(change.new_price) + ' per ' + change.unit
            }).join('\n')
            const confirmed = window.confirm('Some catalogue prices changed since you added these items:\n\n' + details + '\n\n' + (editingOrderId ? 'Save the updated order' : 'Place the order') + ' using these current prices?')
            if (!confirmed) {
              await refreshLiveCatalog().catch(() => {})
              setNotice('Price changes were not accepted. Review the refreshed basket before ordering.')
              return
            }
            for (const change of changes) acceptedPriceChanges.set(String(change.product_id), Number(change.new_price))
          }
        }
        const wasEditing = Boolean(editingOrderId)
        const editedLabel = editingOrderLabel
        const id = 'MK-' + String(result.order_number).padStart(6, '0')
        if (!wasEditing) setSuccessOrderSnapshot({ id, estimatedReadyAt: result.estimated_ready_at, status: 'pending', pickupPin: result.pickup_pin, total: Number(result.total), subtotal: Number(result.subtotal), discountAmount: Number(result.discount_amount || 0) })
        setCart({})
        setCustomItems([])
        setAlternatePickupPhone('')
        removeCoupon()
        setEditingOrderId('')
        setLoyaltyPointsToRedeem('')
        setEditingOrderLabel('')
        setEditingDiscountAmount(0)
        setEditingOfferCode('')
        setSuccessOrderId(wasEditing ? '' : id)
        setMobileCartOpen(false)
        await Promise.all([refreshLiveCatalog(), refreshLiveAccount()])
        setNotice(wasEditing ? 'Order ' + editedLabel + ' updated. The shopkeeper can now review the new item list.' : 'Order ' + id + ' placed. Your account will show preparation updates.')
      } catch (error) {
        setLiveError(error.message)
        setNotice('Order not placed: ' + error.message)
      }
      return
    }

    const id = 'MK-' + String(Date.now()).slice(-6)
    const order = {
      id,
      name: customerName.trim(),
      phone: digits.slice(0, 5) + ' ' + digits.slice(5),
      pickupPhone: pickupDigits ? '+91 ' + pickupDigits : '',
      channel,
      status: 'pending',
      payment: customItems.length ? 'Pay at pickup · requested prices pending' : 'Pay at pickup · demo',
      total: cartTotal,
      estimatedReadyAt: calculateReadyAt(orders),
      createdAt: new Date().toISOString(),
      sample: false,
      stockDeducted: cartItems.length > 0,
      items: [...cartItems.map((item) => ({
        productId: item.id,
        name: item.name,
        emoji: item.emoji,
        quantity: item.quantity,
        unit: item.unit,
        price: item.price,
        lineTotal: Math.round(item.price * item.quantity * 100) / 100,
        custom: false,
      })), ...customItems.map((item) => ({
        productId: item.id,
        name: item.name,
        emoji: '📝',
        quantity: item.quantity,
        unit: item.unit,
        price: null,
        lineTotal: null,
        custom: true,
        priced: false,
      }))],
    }
    setProducts((current) => current.map((product) => {
      const orderedItem = order.items.find((item) => item.productId === product.id)
      return orderedItem ? { ...product, stock: Math.max(0, Math.round((product.stock - orderedItem.quantity) * 100) / 100) } : product
    }))
    setOrders((current) => [order, ...current])
    setCart({})
    setCustomItems([])
    setAlternatePickupPhone('')
    setSuccessOrderId(id)
    setMobileCartOpen(false)
    setNotice('Order ' + id + ' sent to ' + orderChannelLabel(channel).toLowerCase() + '.')
  }

  async function updateOrder(id, status, pickupPin) {
    if (supabaseConfigured) {
      const existingOrder = orders.find((order) => order.id === id)
      try {
        await updateLiveOrderStatus(existingOrder?.dbId, status, pickupPin)
        await Promise.all([refreshLiveAccount(), status === 'rejected' ? refreshLiveCatalog() : Promise.resolve()])
        setNotice(status === 'rejected' ? 'Order declined.' : 'Order updated to ' + (status === 'preparing' ? 'Preparing' : status === 'ready' ? 'Ready for pickup' : 'Collected') + '.')
      } catch (error) { setLiveError(error.message); setNotice('Could not update order: ' + error.message) }
      return
    }
    const existingOrder = orders.find((order) => order.id === id)
    if (status === 'rejected' && existingOrder?.stockDeducted && !existingOrder.stockRestored) {
      setProducts((current) => current.map((product) => {
        const returnedItem = existingOrder.items.find((item) => item.productId === product.id)
        return returnedItem ? { ...product, stock: Math.round((product.stock + returnedItem.quantity) * 100) / 100 } : product
      }))
    }
    setOrders((current) => current.map((order) => order.id === id ? { ...order, status, updatedAt: new Date().toISOString() } : order))
    setNotice(status === 'rejected' ? 'Order declined.' : 'Order updated to ' + (status === 'preparing' ? 'Preparing' : status === 'ready' ? 'Ready for pickup' : 'Collected') + '.')
  }

  async function deleteOrder(id) {
    const historyScope = supabaseConfigured
      ? profile?.role === 'shopkeeper' && view === 'dashboard' ? 'shopkeeper' : 'customer'
      : view === 'dashboard' ? 'shopkeeper' : 'customer'
    const historyOrders = supabaseConfigured && historyScope === 'customer' && profile?.role === 'shopkeeper' ? customerOrders : orders
    const existingOrder = historyOrders.find((order) => order.id === id)
    const actorRole = historyScope
    const readyAtMs = Date.parse(existingOrder?.readyAt || '')
    const shopkeeperReadyExpired = actorRole === 'shopkeeper'
      && existingOrder?.status === 'ready'
      && Number.isFinite(readyAtMs)
      && Date.now() - readyAtMs >= 24 * 60 * 60 * 1000
    const customerReleasedOrder = actorRole === 'customer'
      && existingOrder?.status === 'ready'
      && existingOrder?.shopkeeperRemoved
    const declinedOrder = existingOrder?.status === 'rejected'
    const cancelledOrder = existingOrder?.status === 'cancelled'
    const canDelete = declinedOrder || cancelledOrder || existingOrder?.status === 'collected' || shopkeeperReadyExpired || customerReleasedOrder
    if (!existingOrder || !canDelete || deletingOrderId || !['customer', 'shopkeeper'].includes(actorRole)) return

    const otherSide = actorRole === 'customer' ? 'shopkeeper' : 'customer'
    const confirmation = declinedOrder
      ? 'Remove declined order ' + id + ' from your ' + actorRole + ' history? It will remain visible in the ' + otherSide + ' history. The order and its item details will not be deleted.'
      : cancelledOrder
        ? 'Remove cancelled order ' + id + ' from your ' + actorRole + ' history? It will remain visible in the ' + otherSide + ' history. The order and its item details will not be deleted.'
      : shopkeeperReadyExpired
        ? 'Remove uncollected order ' + id + ' from the shopkeeper admin list? It has been ready for over 24 hours. The customer can then remove it from their own history. The order record and item details remain stored.'
        : customerReleasedOrder
          ? 'Remove order ' + id + ' from your customer history? The shopkeeper has already removed it from their active list. The order record remains stored.'
          : 'Remove collected order ' + id + ' from your ' + actorRole + ' history? It will remain visible in the ' + otherSide + ' history. The order and its item details will not be deleted.'
    if (!window.confirm(confirmation)) return

    setDeletingOrderId(id)
    try {
      if (supabaseConfigured) {
        if (!existingOrder.dbId) throw new Error('Could not identify this order.')
        await hideLiveOrder(existingOrder.dbId, actorRole)
        if (actorRole === 'customer') {
          setCustomerOrders((current) => current.filter((order) => order.id !== id))
          if (profile?.role !== 'shopkeeper') setOrders((current) => current.filter((order) => order.id !== id))
          setCustomerMessages((current) => current.filter((message) => message.order_id !== existingOrder.dbId))
        } else {
          setOrders((current) => current.filter((order) => order.id !== id))
        }
        if (successOrderId === id) {
          setSuccessOrderId('')
          setSuccessOrderSnapshot(null)
        }
        const noticeMessage = shopkeeperReadyExpired
          ? 'Order ' + id + ' removed from the admin list. The customer can now remove it from their history.'
          : customerReleasedOrder
            ? 'Order ' + id + ' removed from your customer history.'
            : 'Order ' + id + ' removed from your ' + actorRole + ' history. It remains in the ' + otherSide + ' history.'
        setNotice(noticeMessage)
        void refreshLiveAccount().catch((error) => setLiveError('History updated, but account data could not refresh: ' + error.message))
        return
      }
      setDemoHiddenOrders((current) => ({
        ...current,
        [actorRole]: [...new Set([...(current[actorRole] || []), existingOrder.id])],
      }))
      if (successOrderId === id) {
        setSuccessOrderId('')
        setSuccessOrderSnapshot(null)
      }
      setNotice('Order ' + id + ' removed from your ' + actorRole + ' history. It remains in the ' + otherSide + ' history.')
    } catch (error) {
      setLiveError(error.message)
      setNotice('Could not update your order history: ' + error.message)
    } finally {
      setDeletingOrderId('')
    }
  }

  async function setRequestedItemRate(orderId, itemId, rate) {
    const parsedRate = Number(rate)
    if (!Number.isFinite(parsedRate) || parsedRate <= 0) return
    if (supabaseConfigured) {
      try {
        await setLiveRequestRate(itemId, parsedRate)
        await refreshLiveAccount()
        setNotice('Requested item rate added. The customer account shows the updated total.')
      } catch (error) { setLiveError(error.message); setNotice('Could not set rate: ' + error.message) }
      return
    }
    setOrders((current) => current.map((order) => {
      if (order.id !== orderId) return order
      const items = order.items.map((item) => {
        if (item.productId !== itemId || !item.custom || item.priced) return item
        return { ...item, price: parsedRate, lineTotal: Math.round(parsedRate * item.quantity * 100) / 100, priced: true }
      })
      const total = items.reduce((sum, item) => sum + (Number(item.lineTotal) || 0), 0)
      return { ...order, items, total }
    }))
    setNotice('Requested item rate added to the order total.')
  }

  function resetSamples() {
    if (supabaseConfigured) return
    setOrders(makeSampleOrders())
    setNotice('Demo orders restored.')
  }

  function cartPanelProps() {
    return {
      items: cartItems,
      customItems,
      total: cartTotal,
      discountAmount: activeDiscountAmount,
      discountedTotal,
      loyaltyWallet,
      loyaltyPointsToRedeem,
      onLoyaltyPointsChange: setLoyaltyPointsToRedeem,
      coupon,
      editOrderLabel: editingOrderLabel,
      editOfferCode: editingOfferCode,
      couponCode,
      couponError,
      couponBusy,
      onCouponCodeChange: (value) => { setCouponCode(value); setCoupon(null); setCouponError('') },
      onApplyCoupon: applyCoupon,
      onRemoveCoupon: removeCoupon,
      storeStatus,
      storeAcceptingOrders: !supabaseConfigured || storeStatus?.acceptingOrders === true,
      onChange: changeFromCart,
      onClear: () => { setCart({}); setCustomItems([]); setSuccessOrderId(''); setLoyaltyPointsToRedeem(''); removeCoupon() },
      onRemoveCustomItem: removeCustomItem,
      customerName,
      onNameChange: setCustomerName,
      phone,
      onPhoneChange: setPhone,
      accountPhone: authUser?.phone || '',
      alternatePickupPhone,
      onAlternatePickupPhoneChange: setAlternatePickupPhone,
      onSubmit: submitOrder,
      onCancelEdit: stopEditingOrder,
      channelLabel: orderChannelLabel(channel),
      successOrderId,
      successOrder,
      minimumOrderValue: MINIMUM_ORDER_VALUE,
      liveMode: supabaseConfigured,
    }
  }

  return (
    <div className="app-shell min-h-screen" id="top">
      <AppHeader view={view} onViewChange={selectView} itemCount={itemCount} pendingCount={pendingCount} authUser={authUser} profileRole={profile?.role} theme={theme} onToggleTheme={() => setTheme((currentTheme) => currentTheme === 'dark' ? 'light' : 'dark')} onCustomerSignIn={() => { setAuthDialogRole('customer'); setShowAuthDialog(true) }} onShopkeeperSignIn={() => { setAuthDialogRole('shopkeeper'); setShowAuthDialog(true) }} onEditProfile={() => setShowEditProfileDialog(true)} onChangePassword={() => setShowChangePasswordDialog(true)} onAddAccount={() => setShowAccountSwitcherDialog(true)} onSwitchAccount={handleAccountSwitch} accountSwitchBusy={accountSwitchBusy} onSignOut={() => { setSignOutError(''); setShowSignOutDialog(true) }} />
      {notice && <div className="toast" role="status"><Check size={16} />{notice}<button type="button" onClick={() => setNotice('')} aria-label="Dismiss message">×</button></div>}
      <main className="wrap">
        {view === 'shop' && <p className="answer-first-copy">Mana Kirana is the online grocery catalogue and pickup ordering service for Venkata Kusuma Haranth General Stores. Browse listed products and prices, request unlisted items, then collect your order at the shop.</p>}
        {supabaseConfigured ? <p className="note live-note"><span className={"store-status-dot" + (realtimeConnected ? "" : " is-connecting")} aria-hidden="true" /><strong>Venkata Kusuma Haranth General Stores</strong><span>{realtimeConnected ? 'Live prices and availability' : 'Connecting to live prices'}</span></p> : <p className="note"><strong>Sample catalogue.</strong> Orders and changes stay in this browser only.</p>}
        {liveError && <p className="live-error" role="alert">{liveError}</p>}
        {authUser && view === 'shop' && (customerWelcome || profile?.role === 'shopkeeper') && (
          <section className="customer-welcome" role="status" aria-live="polite">
            <div className="customer-welcome-icon" aria-hidden="true">👋</div>
            <div className="customer-welcome-copy">
              <p className="customer-welcome-kicker">Glad you’re here</p>
              <h2>Welcome, {customerWelcome || profile?.full_name || authUser.full_name || 'there'}!</h2>
              <p>Your neighbourhood groceries are ready when you are.</p>
            </div>
            <button className="customer-welcome-dismiss" type="button" onClick={() => setCustomerWelcome('')} aria-label="Dismiss welcome message">×</button>
          </section>
        )}
        {view === 'dashboard' ? (
          profileLoading
            ? <section className="access-gate"><h2>Checking account access…</h2><p>Please wait while the selected profile loads.</p></section>
            : !supabaseConfigured || profile?.role === 'shopkeeper'
              ? <Dashboard orders={visibleOrders} products={products} categories={categories} onAddCategory={addCategory} onRemoveCategory={removeCategory} onUpdateOrder={updateOrder} onDeleteOrder={deleteOrder} deletingOrderId={deletingOrderId} onSetRequestedItemRate={setRequestedItemRate} onProposeSubstitution={sendSubstitutionProposal} substitutionBusyId={substitutionBusyId} onResetSamples={resetSamples} onSaveProduct={saveProduct} onUploadProductImage={uploadProductImage} onRemoveProductImage={removeProductImage} onAddProduct={addProduct} onRemoveProduct={removeProduct} liveMode={supabaseConfigured} realtimeConnected={realtimeConnected} shopkeeperName={profile?.full_name || (supabaseConfigured ? 'Shopkeeper' : 'Ramesh')} notificationEnabled={notificationsEnabled} notificationPermission={notificationPermission} pushConfigured={pushConfigured} onToggleNotifications={toggleOrderNotifications} onLoadDailySales={fetchDailySales} onLoadRestock={fetchRestockSuggestions} offers={offers} storeStatus={storeStatus} onCreateOffer={createOffer} onToggleOffer={toggleOffer} onDeleteOffer={deleteOffer} onSaveStoreSettings={saveStoreSettings} onSaveLoyaltySettings={saveLoyaltySettings} onSaveStoreContact={saveStoreContact} onExportReport={exportReport} />
             : <section className="access-gate">
               <h1>Shopkeeper access</h1>
               <p>{!authUser
                 ? 'Sign in with your shopkeeper account to manage orders, stock, rates, and categories.'
                 : authUser.role === 'customer'
                   ? authUser.linkedAccount?.role === 'shopkeeper'
                     ? 'Your customer account is active. Switch to your linked shopkeeper account to manage orders and stock.'
                     : 'Your customer account is active. Link your shopkeeper account once to manage store orders and stock.'
                   : 'Shopkeeper access could not be confirmed. Refresh the page or contact support.'}</p>
               {!authUser
                 ? <button className="btn primary" type="button" onClick={() => { setAuthDialogRole('shopkeeper'); setShowAuthDialog(true) }}>Sign in as Shopkeeper</button>
                 : authUser.role === 'customer'
                   ? authUser.linkedAccount?.role === 'shopkeeper'
                     ? <button className="btn primary" type="button" disabled={accountSwitchBusy} onClick={handleAccountSwitch}>Switch to Shopkeeper</button>
                     : <button className="btn primary" type="button" onClick={() => setShowAccountSwitcherDialog(true)}>Link Shopkeeper Account</button>
                   : null}
             </section>
        ) : view === 'orders' ? (
          <section className="view customer-page customer-order-page" aria-label="Previous orders">
            <div className="page-heading">
              <h1>Previous orders</h1>
              <p className="muted">Review orders placed from this account. Delete buttons are available for collected orders.</p>
            </div>
            {profileLoading ? <div className="empty-results"><strong>Loading your orders…</strong></div> : (profile?.role === 'customer' || profile?.role === 'shopkeeper')
              ? <CustomerOrderHistory orders={visibleOrders} loyaltyWallet={loyaltyWallet} onDeleteOrder={deleteOrder} deletingOrderId={deletingOrderId} onReorderOrder={reorderCollectedOrder} onEditOrder={beginEditPendingOrder} onCancelOrder={cancelPendingOrder} onRespondSubstitution={answerSubstitution} substitutionBusyId={substitutionBusyId} onSaveRating={savePickupRating} ratingBusyId={ratingBusyId} liveMode={supabaseConfigured} />
              : <section className="access-gate"><h2>Sign in to view order history</h2><p>Sign in to see orders placed from this account.</p><button className="btn primary" type="button" onClick={() => { setAuthDialogRole('customer'); setShowAuthDialog(true) }}>Sign in as Customer</button></section>}
          </section>
        ) : (
          <section className="view customer-page" aria-label="Customer ordering">
            <div className="page-heading store-hero">
              <div className="store-hero-copy">
                <span className="store-hero-kicker">YOUR NEIGHBOURHOOD KIRANA</span>
                <h1>Everyday groceries, made easier.</h1>
                <p>Add groceries to your basket, place your order, and visit the shop once it is ready.</p>
                <a className="store-hero-cta" href="#shop-products">Browse groceries <ArrowRight size={17} /></a>
              </div>
              <div className="store-hero-art" aria-hidden="true"><span className="store-hero-orbit" /><span className="store-hero-bag">🛍️</span><span className="store-hero-tag">LOCAL<br />PICKUP</span></div>
            </div>
            {storeStatus && <section className={'store-status-banner ' + (storeStatus.acceptingOrders ? 'is-open' : 'is-closed')} aria-live="polite">
              <span className="store-status-indicator">{storeStatus.acceptingOrders ? 'OPEN' : 'CLOSED'}</span>
              <div><strong>{storeStatus.acceptingOrders ? 'Taking orders now' : 'Orders are paused'}</strong><p>{storeStatus.message}</p></div>
            </section>}
            {availableOffers.length > 0 && <section className="public-offers" aria-label="Available offers">
              <div><p className="eyebrow">SAVE ON YOUR BASKET</p><h2>Offers at this store</h2></div>
              <ul>{availableOffers.map((offer) => <li key={offer.id}><strong>{offer.discountPercent}% off</strong><span>{offer.title}</span><code>{offer.code}</code><small>On orders above {formatMoney(offer.minimumOrder)}</small></li>)}</ul>
            </section>}
            {supabaseConfigured && authUser && customerMessages.length > 0 && <section className="account-messages" aria-label="Order updates"><div><h2>Your order updates</h2><span>Live messages for this account</span></div><ul>{customerMessages.slice(0, 4).map((message) => <li key={message.id}><span>{message.body}</span><time>{new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', month: 'short', day: 'numeric' }).format(new Date(message.created_at))}</time></li>)}</ul></section>}
            <div className="shopping-info-bar" aria-label="Pickup and ordering information">
              <div><span className="shopping-info-icon">₹</span><span><strong>Minimum order ₹100</strong><small>Pending-price requests don’t count</small></span></div>
              <div><span className="shopping-info-icon">15m</span><span><strong>Quick store pickup</strong><small>Slots are scheduled every 15 minutes</small></span></div>
              <div><span className="shopping-info-icon">+</span><span><strong>Need another item?</strong><small>Request it below; the shop confirms the price</small></span></div>
            </div>
            <OrderMode channel={channel} />
            {supabaseConfigured && !authUser && <p className="account-prompt"><strong>Ready to order?</strong> Sign in once to check out with your account mobile number. <button type="button" onClick={() => { setAuthDialogRole('customer'); setShowAuthDialog(true) }}>Sign in</button></p>}
            {liveLoading && products.length === 0 ? <div className="empty-results"><strong>Loading the shared catalogue…</strong></div> : <div className="shop-layout" id="shop-products">
              <section className="catalog-section" aria-label="Products">
                <div className="catalog-toolbar">
                  <div className="search-control">
                    <label htmlFor="product-search">Search the shop</label>
                    <div className="search-entry">
                      <input id="product-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Try rice, dal or పాలు" />
                      <select className="voice-language-select" value={voiceSearchLanguage} onChange={(event) => setVoiceSearchLanguage(event.target.value)} aria-label="Voice search language">
                        <option value="te-IN">తెలుగు</option>
                        <option value="en-IN">English</option>
                      </select>
                      <button className="voice-search-button" type="button" onClick={toggleVoiceSearch} aria-label={voiceSearchActive ? 'Stop voice search' : 'Start voice search'} aria-pressed={voiceSearchActive} title={voiceSearchSupported ? 'Speak a product name in Telugu or English' : 'Voice recognition may not be available in this browser'}>
                        {voiceSearchActive ? <MicOff size={16} aria-hidden="true" /> : <Mic size={16} aria-hidden="true" />}
                        <span>{voiceSearchActive ? 'Stop listening' : 'Speak'}</span>
                      </button>
                    </div>
                    {voiceSearchMessage && <p className="voice-search-message" data-listening={voiceSearchActive ? 'true' : 'false'} role="status" aria-live="polite" aria-atomic="true">{voiceSearchMessage}</p>}
                  </div>
                  <div className="category-list" role="group" aria-label="Product categories">
                    {['All items', ...catalogCategories].map((item) => (
                      <button key={item} type="button" className="chip" aria-pressed={category === item} onClick={() => setCategory(item)}>{item}</button>
                    ))}
                  </div>
                </div>
                <p className="results-label">{category === 'All items' ? 'Everyday essentials' : category}<span> · {visibleProducts.length} items</span></p>
                {visibleProducts.length ? (
                  <ul className="product-list">{visibleProducts.map((product) => (
                    <ProductCard key={product.id} product={product} quantity={cart[product.id] || 0} onChange={changeQuantity} liveMode={supabaseConfigured} stockAlertSubscribed={stockAlertProductIds.has(product.id)} stockAlertBusy={stockAlertBusyProductId === product.id} onToggleBackInStock={toggleBackInStockAlert} />
                  ))}</ul>
                ) : suggestedProducts.length ? (
                  <div className="voice-search-suggestions" role="group" aria-label="Closest catalogue matches">
                    <strong>No exact match. Did you mean one of these?</strong>
                    <div>{suggestedProducts.map(({ item: product }) => <button type="button" key={product.id} onClick={() => setSearch(product.name)}><span>{product.name}</span>{product.local && <small lang="te">{product.local}</small>}</button>)}</div>
                  </div>
                ) : (
                  <div className="empty-results"><strong>Nothing matches that search.</strong><span>Try another word or pick a category.</span></div>
                )}
                <UnlistedItemForm onAdd={addCustomItem} />
              </section>
              <aside className="desktop-cart"><CartPanel {...cartPanelProps()} /></aside>
            </div>}
            <div className="customer-secondary-tools">
              <details className="saved-list-disclosure">
                <summary><span>Your regular shopping lists</span><small>Save a basket for a quick repeat order</small></summary>
                <div className="saved-list-disclosure-body"><SavedShoppingLists key={savedShoppingListsKey} storageKey={savedShoppingListsKey} items={cartItems} products={products} onLoadItems={addSavedItemsToCart} /></div>
              </details>
              {supabaseConfigured && authUser && <OrderNotificationControl enabled={notificationsEnabled} permission={notificationPermission} pushConfigured={pushConfigured} onToggle={toggleOrderNotifications} />}
            </div>
            <section className="public-faq" id="faq" aria-labelledby="public-faq-heading">
              <div className="public-faq-heading"><p className="eyebrow">ORDERING AT MANA KIRANA</p><h2 id="public-faq-heading">Frequently asked questions</h2></div>
              <div className="public-faq-grid">
                <article><h3>How do I place a grocery pickup order?</h3><p>Browse the catalogue, add items to your basket, then sign in and submit your order. The order is sent to Venkata Kusuma Haranth General Stores for preparation and in-store pickup.</p></article>
                <article><h3>What is the minimum order?</h3><p>The minimum order is ₹100 in items with confirmed prices. Requests without confirmed prices do not count until the shopkeeper confirms their price.</p></article>
                <article><h3>When do I pay for my order?</h3><p>Pay at Venkata Kusuma Haranth General Stores when you collect your order. Mana Kirana does not process online payments.</p></article>
                <article><h3>How do I collect my order?</h3><p>Wait until your order shows Ready for pickup, then visit the shop and show the four-digit pickup PIN to the shopkeeper for verification.</p></article>
                <article><h3>Can I request an item that is not listed?</h3><p>Yes. Use Request an unlisted item in the catalogue. The shopkeeper confirms its price before it is added to your order total.</p></article>
                <article><h3>How do I contact or find the shop?</h3><p>Call +91 70329 46299 or use the Google Maps directions link on the Contact page.</p></article>
              </div>
            </section>
          </section>
        )}
      </main>

      <SiteFooter />

      {view === 'shop' && itemCount > 0 && (
        <button className="mobile-cart-bar" type="button" onClick={() => setMobileCartOpen(true)}>
          <span>{itemCount} {itemCount === 1 ? 'item' : 'items'} · {customItems.length ? formatMoney(discountedTotal) + ' confirmed + price pending' : formatMoney(discountedTotal)}</span><strong>View bill <ArrowRight size={16} /></strong>
        </button>
      )}
      {mobileCartOpen && (
        <div className="mobile-cart-overlay" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) setMobileCartOpen(false) }}>
          <div className="mobile-cart-drawer">
            <div className="drawer-handle" /><button className="drawer-close" type="button" onClick={() => setMobileCartOpen(false)} aria-label="Close bill">×</button>
            <CartPanel {...cartPanelProps()} />
          </div>
        </div>
      )}
      <a className="help-button" href="/contact/"><CircleHelp size={16} /><span>Need help?</span></a>
      {showSignOutDialog && (
        <div
          className="auth-overlay"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !signOutBusy) {
              setShowSignOutDialog(false)
              setSignOutError('')
            }
          }}
        >
          <section
            className="auth-dialog signout-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="signout-title"
          >
            <button
              className="auth-close"
              type="button"
              aria-label="Close sign-out dialog"
              disabled={signOutBusy}
              onClick={() => {
                setShowSignOutDialog(false)
                setSignOutError('')
              }}
            >
              ×
            </button>
            <p className="eyebrow">MANA KIRANA ACCOUNT</p>
            <h2 id="signout-title">Sign out of Mana Kirana?</h2>
            <p className="muted">This will end your current session on this device. You can sign in again anytime.</p>
            <div className="auth-form">
              <button
                className="btn primary"
                type="button"
                disabled={signOutBusy || !authUser}
                onClick={() => { void handleConfirmedSignOut() }}
              >
                {signOutBusy ? 'Signing out…' : 'Sign out'}
              </button>
              <button
                className="btn"
                type="button"
                disabled={signOutBusy}
                onClick={() => {
                  setShowSignOutDialog(false)
                  setSignOutError('')
                }}
              >
                Cancel
              </button>
            </div>
            {signOutError && <p className="auth-error" role="alert">{signOutError}</p>}
          </section>
        </div>
      )}
      {showAuthDialog && <AuthDialog role={authDialogRole} onClose={() => setShowAuthDialog(false)} />}
      {showAccountSwitcherDialog && authUser && <AccountSwitcherDialog currentUser={authUser} onClose={() => setShowAccountSwitcherDialog(false)} onLinked={handleAccountLinked} />}
      {showChangePasswordDialog && <ChangePasswordDialog onClose={() => setShowChangePasswordDialog(false)} />}
      {showEditProfileDialog && authUser && <EditProfileDialog authUser={authUser} onClose={() => setShowEditProfileDialog(false)} onUpdated={handleProfileUpdated} />}
    </div>
  )
}

export default App

