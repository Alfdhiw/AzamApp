package com.azam.billing

import android.os.Handler
import android.os.Looper
import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.BillingFlowParams
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.PendingPurchasesParams
import com.android.billingclient.api.ProductDetails
import com.android.billingclient.api.Purchase
import com.android.billingclient.api.QueryProductDetailsParams
import com.android.billingclient.api.QueryPurchasesParams
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Single BillingClient; Play owns checkout, backend owns entitlements and acknowledgement. */
class AzamBillingModule : Module() {
  private var client: BillingClient? = null
  private var connecting = false
  private val waiting = mutableListOf<Pair<Promise, (BillingClient) -> Unit>>()
  private var product: ProductDetails? = null
  private val handler = Handler(Looper.getMainLooper())
  private val connectionTimeout = Runnable {
    val callbacks = waiting.toList()
    waiting.clear()
    connecting = false
    client?.endConnection()
    client = null
    callbacks.forEach { it.first.reject("BILLING_TIMEOUT", "Google Play belum tersambung. Coba lagi.", null) }
  }

  override fun definition() = ModuleDefinition {
    Name("AzamBilling")
    Events("purchasesUpdated")
    AsyncFunction("getProducts") { promise: Promise ->
      connect(promise) { billing ->
        val query = QueryProductDetailsParams.newBuilder().setProductList(listOf(
          QueryProductDetailsParams.Product.newBuilder().setProductId("azam_pro")
            .setProductType(BillingClient.ProductType.SUBS).build()
        )).build()
        billing.queryProductDetailsAsync(query) { result, details ->
          if (result.responseCode != BillingClient.BillingResponseCode.OK) {
            reject(promise, result)
          } else {
            product = details.productDetailsList.firstOrNull { it.productId == "azam_pro" }
            val offers = product?.subscriptionOfferDetails.orEmpty().mapNotNull { offer ->
              if (offer.basePlanId !in listOf("monthly", "annual")) return@mapNotNull null
              val phases = offer.pricingPhases.pricingPhaseList
              val price = phases.lastOrNull() ?: return@mapNotNull null
              val trial = phases.firstOrNull { it.priceAmountMicros == 0L }
              mapOf("productId" to "azam_pro", "basePlanId" to offer.basePlanId,
                "offerId" to offer.offerId, "offerToken" to offer.offerToken,
                "price" to price.formattedPrice, "priceMicros" to price.priceAmountMicros.toDouble(),
                "currency" to price.priceCurrencyCode, "period" to price.billingPeriod,
                "trialDays" to if (trial?.billingPeriod == "P3D") 3 else 0)
            }
            promise.resolve(offers)
          }
        }
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("getPurchases") { promise: Promise ->
      connect(promise) { billing ->
        billing.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.SUBS).build()) { result, purchases ->
          if (result.responseCode == BillingClient.BillingResponseCode.OK) promise.resolve(purchases.map(::purchaseMap))
          else reject(promise, result)
        }
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("purchase") { offerToken: String, accountId: String, oldToken: String?, promise: Promise ->
      connect(promise) { billing ->
        val activity = appContext.currentActivity
        val currentProduct = product
        val offer = currentProduct?.subscriptionOfferDetails?.firstOrNull { it.offerToken == offerToken }
        if (activity == null || currentProduct == null || offer == null || accountId.length != 64) {
          promise.reject("BILLING_NOT_READY", "Muat ulang pilihan paket sebelum membeli.", null)
        } else {
          val params = BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(currentProduct).setOfferToken(offerToken)
          val flow = BillingFlowParams.newBuilder().setObfuscatedAccountId(accountId)
          if (!oldToken.isNullOrEmpty()) {
            // Same-product base plan changes support WITHOUT_PRORATION, not DEFERRED.
            params.setSubscriptionProductReplacementParams(
              BillingFlowParams.ProductDetailsParams.SubscriptionProductReplacementParams.newBuilder()
                .setOldProductId("azam_pro")
                .setReplacementMode(BillingFlowParams.ProductDetailsParams.SubscriptionProductReplacementParams.ReplacementMode.WITHOUT_PRORATION)
                .build())
            flow.setSubscriptionUpdateParams(BillingFlowParams.SubscriptionUpdateParams.newBuilder().setOldPurchaseToken(oldToken).build())
          }
          val result = billing.launchBillingFlow(activity, flow.setProductDetailsParamsList(listOf(params.build())).build())
          if (result.responseCode in listOf(BillingClient.BillingResponseCode.OK, BillingClient.BillingResponseCode.USER_CANCELED)) {
            promise.resolve(mapOf("code" to result.responseCode))
          } else reject(promise, result)
        }
      }
    }.runOnQueue(Queues.MAIN)

    OnDestroy {
      handler.removeCallbacks(connectionTimeout)
      waiting.forEach { it.first.reject("BILLING_CLOSED", "Sesi pembayaran ditutup.", null) }
      waiting.clear()
      client?.endConnection()
      client = null
    }
  }

  private fun connect(promise: Promise, ready: (BillingClient) -> Unit) {
    val billing = client ?: BillingClient.newBuilder(requireNotNull(appContext.reactContext))
      .setListener { result, purchases ->
        sendEvent("purchasesUpdated", mapOf("code" to result.responseCode, "purchases" to purchases.orEmpty().map(::purchaseMap)))
      }
      .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
      .enableAutoServiceReconnection()
      .build().also { client = it }
    if (billing.isReady) { ready(billing); return }
    waiting.add(promise to ready)
    if (connecting) return
    connecting = true
    handler.postDelayed(connectionTimeout, 20000L)
    billing.startConnection(object : BillingClientStateListener {
      override fun onBillingSetupFinished(result: BillingResult) {
        if (client !== billing) return
        handler.removeCallbacks(connectionTimeout)
        connecting = false
        val callbacks = waiting.toList()
        waiting.clear()
        callbacks.forEach { (pending, action) ->
          if (result.responseCode == BillingClient.BillingResponseCode.OK) action(billing) else reject(pending, result)
        }
      }
      override fun onBillingServiceDisconnected() { connecting = false }
    })
  }

  private fun reject(promise: Promise, result: BillingResult) {
    // Do not log provider debug strings containing purchase/account data.
    promise.reject("PLAY_BILLING_${result.responseCode}", "Google Play belum dapat memproses pembayaran. Coba lagi.", null)
  }

  private fun purchaseMap(purchase: Purchase): Map<String, Any?> = mapOf(
    "purchaseToken" to purchase.purchaseToken, "products" to purchase.products,
    "accountId" to purchase.accountIdentifiers?.obfuscatedAccountId,
    "state" to when (purchase.purchaseState) {
      Purchase.PurchaseState.PURCHASED -> "purchased"
      Purchase.PurchaseState.PENDING -> "pending"
      else -> "unspecified"
    }
  )
}
