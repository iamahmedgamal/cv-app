package cv.app

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.remember
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.Dispatchers
import androidx.compose.ui.Modifier
import cv.core.AccountController
import cv.core.AccountState

@Composable
internal fun StorageRecoveryScreen(vm:AppViewModel,accounts:AccountController) {
    val env=LocalEnv.current
    val scope=rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    val ar=env.lang=="ar"
    fun local(en:String,a:String)=if(ar)a else en
    Page(local("Storage recovery required","محتاجين نسترجع البيانات"),null){pad->
        ListPage(pad){
            item { RowTitle(local("Editing paused","التعديل متوقف")) }
            item { Muted(local("A local recovery could not finish, or this workspace is already open elsewhere. Editing and syncing are paused to prevent replacing your CVs. Do not uninstall the app or clear its data.","الاسترجاع المحلي ما اكتملش، أو مساحة العمل مفتوحة في مكان تاني. وقفنا التعديل والمزامنة علشان ما نستبدلش سيرك. ما تحذفش التطبيق أو تمسح بياناته.")) }
            item { if(busy)StatusText(local("Recovering…","جاري الاسترجاع…")) else PrimaryButton(local("Retry recovery","حاول الاسترجاع تاني"),{
                busy=true
                scope.launch { withContext(Dispatchers.IO){vm.retryStorageRecovery()};busy=false }
            },Modifier.fillMaxWidth()) }
            if(!busy && accounts.state() is AccountState.SignedIn) item { SecondaryButton(env.t("ui.account.signOut"),{accounts.signOut()},Modifier.fillMaxWidth()) }
            item { SecondaryButton(if(ar)"English" else "العربية",{vm.setUiLang(if(ar)"en" else "ar")},Modifier.fillMaxWidth()) }
        }
    }
}
