package cv.app

import android.content.Context
import cv.core.Account
import cv.core.AccountController
import cv.core.AccountState

/** Test-only no-network provider seam. Cannot activate in a real/default app or access Firebase. */
internal class SyntheticOnboardingController(context: Context): AccountController {
    init { check(BuildConfig.CV_ONBOARDING_LAB && BuildConfig.CV_OFFLINE_LAB && context.packageName == "app.cvbuilder.local.lab.onboarding") }
    private val prefs=context.getSharedPreferences("synthetic-onboarding",Context.MODE_PRIVATE)
    private var current: AccountState=if(prefs.getBoolean("signed-in",false)) signed() else AccountState.SignedOut
    private val listeners=linkedSetOf<(AccountState)->Unit>()
    private fun signed()=AccountState.SignedIn(Account("synthetic-onboarding-uid",displayName="Synthetic QA"))
    private fun update(next:AccountState){current=next;listeners.toList().forEach{it(next)}}
    override fun state()=current
    override fun observe(listener:(AccountState)->Unit):()->Unit {listeners+=listener;listener(current);return {listeners-=listener}}
    override fun signIn(){
        if(!prefs.getBoolean("failure-tested",false)){
            prefs.edit().putBoolean("failure-tested",true).commit()
            update(AccountState.Failed("ui.account.failed"));return
        }
        if(prefs.edit().putBoolean("signed-in",true).commit())update(signed()) else update(AccountState.Failed("ui.account.failed"))
    }
    override fun signOut(){if(prefs.edit().remove("signed-in").commit())update(AccountState.SignedOut)}
}
