package cv.app

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import cv.core.AccountController
import cv.core.AccountState

@Composable
internal fun StorageRecoveryScreen(vm:AppViewModel,accounts:AccountController) {
    val env=LocalEnv.current
    val ar=env.lang=="ar"
    fun local(en:String,a:String)=if(ar)a else en
    Page(local("Storage recovery required","محتاجين نسترجع البيانات"),null){pad->
        ListPage(pad){
            item { RowTitle(local("Your data is protected","بياناتك لسه محفوظة")) }
            item { Muted(local("A local recovery could not finish, or this workspace is already open elsewhere. Editing and syncing are paused to prevent replacing your CVs. Do not uninstall the app or clear its data.","الاسترجاع المحلي ما اكتملش، أو مساحة العمل مفتوحة في مكان تاني. وقفنا التعديل والمزامنة علشان ما نستبدلش سيرك. ما تحذفش التطبيق أو تمسح بياناته.")) }
            item { PrimaryButton(local("Retry recovery","حاول الاسترجاع تاني"),{vm.retryStorageRecovery()},Modifier.fillMaxWidth()) }
            if(accounts.state() is AccountState.SignedIn) item { SecondaryButton(env.t("ui.account.signOut"),{accounts.signOut()},Modifier.fillMaxWidth()) }
            item { SecondaryButton(if(ar)"English" else "العربية",{vm.setUiLang(if(ar)"en" else "ar")},Modifier.fillMaxWidth()) }
        }
    }
}
