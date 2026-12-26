package cv.app

import cv.core.Account
import cv.core.AccountState
import org.junit.Assert.assertEquals
import org.junit.Test

class OnboardingGateTest {
    @Test fun noGuestAccessBeforeResolvedIdentity() {
        assertEquals(OnboardingDestination.CHECKING,onboardingDestination(AccountState.Unknown,false))
        assertEquals(OnboardingDestination.SIGN_IN,onboardingDestination(AccountState.SignedOut,false))
        assertEquals(OnboardingDestination.SIGN_IN,onboardingDestination(AccountState.Failed("cancel"),false))
        assertEquals(OnboardingDestination.SIGN_IN,onboardingDestination(AccountState.SignedIn(Account("")),false))
    }
    @Test fun noUneditedOrAlreadyPersistedGuestRewrite() {
        assertEquals(false,needsSessionFlush(0,0))
        assertEquals(false,needsSessionFlush(3,3))
        assertEquals(true,needsSessionFlush(4,3))
    }
    @Test fun cachedProviderIdentityCanEditOfflineButDeletionCannot() {
        val cached = AccountState.SignedIn(Account("synthetic-account"))
        assertEquals(OnboardingDestination.WORKSPACE,onboardingDestination(cached,false))
        assertEquals(OnboardingDestination.DELETION_RECOVERY,onboardingDestination(cached,true))
        assertEquals(OnboardingDestination.SIGN_IN,onboardingDestination(AccountState.SignedOut,false))
    }
}
